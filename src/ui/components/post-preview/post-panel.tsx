import { ReactNode, useState } from 'react';
import { DirPopover } from '../../../uikit/dir-popover';
import Checkbox from '../../../uikit/checkbox';
import type { SiteTargetExportAction } from '../../../targets/types';
import { ActionMenu } from '../action-menu';
import { LineIcon } from '../icons';
import { CopyToClipboardButton } from './copy-to-clipboard-button';
import { IssueList, issueCount } from './issue-list';
import type { PostData, PostPart, PostSkin } from './post-data';
import { formatSize, isNearLimit } from './size';
import './post-panel.css';

/** Beside each thing to paste: where it stands, in a dot and a few words. */
function Standing({ kind, children }: { kind: 'ok' | 'warn' | 'mute'; children: ReactNode }) {
    return (
        <span className={'i-standing is-' + kind}>
            <span className={'status-dot is-' + kind} />
            {children}
        </span>
    );
}

function partStanding(part: PostPart) {
    if (part.changed) return <Standing kind="warn">Edited since you last posted</Standing>;
    if (part.posted) return <Standing kind="ok">Posted {part.posted.at}</Standing>;
    if (part.copiedUnmarked) return <Standing kind="warn">Copied, not marked as posted</Standing>;
    return <Standing kind="mute">Not posted</Standing>;
}

function skinStanding(skin: PostSkin) {
    switch (skin.state) {
        case 'none':
            return <Standing kind="mute">Not needed: this work has no styles</Standing>;
        case 'new':
            return <Standing kind="mute">Not posted</Standing>;
        case 'same':
            return <Standing kind="ok">Same as when you last posted</Standing>;
        case 'changed':
            return <Standing kind="warn">Changed since you last posted</Standing>;
    }
}

/**
 * Everything to paste into the site, in the order it goes there: the shared stylesheet, the
 * chapter on screen, then the others.
 */
export function PostPanel({
    data,
    outOfDate,
    onSelectPart,
    onDownload,
    compact,
}: {
    data: PostData;
    /** Live update is off and the work has changed since. */
    outOfDate?: boolean;
    onSelectPart: (partId: string) => void;
    onDownload?: (format?: string) => void;
    /** On a phone, which has no status bar for the size and problems. */
    compact?: boolean;
}) {
    const { plugin, part, parts, skin, failed } = data;
    const site = plugin.shortTitle ?? plugin.title;
    const label = plugin.partLabel;
    const lower = label.toLowerCase();
    const partActions = plugin.exportActions.filter(
        (action) => plugin.outputs.find((o) => o.id === action.outputId)?.scope === 'part'
    );
    const skinOutput = plugin.outputs.find((o) => o.scope === 'work');
    const skinAction = plugin.exportActions.find((a) => a.outputId === skinOutput?.id);
    const others = parts.filter((p) => p.id !== part.id);
    const note = plugin.postNote?.(part.output.get(plugin.outputs[0].id) ?? '');
    const partName = `${label} ${part.index + 1}`;

    return (
        <div className="post-panel">
            {failed ? (
                <p className="i-lead is-warn">
                    This {lower} can’t be posted until the problem in the preview is fixed.
                </p>
            ) : outOfDate ? (
                <p className="i-lead is-warn">
                    Out of date: these copy your work as it was before your latest changes. Update
                    the preview first.
                </p>
            ) : (
                <p className="i-lead">
                    {skin && skin.state !== 'none'
                        ? `Paste these into ${site} in order.`
                        : `Paste this into ${site}.`}
                </p>
            )}

            {skin && skinOutput && skinAction && (
                <section aria-label={skinOutput.label}>
                    <div className="i-row">
                        <div className="i-what">
                            <h3>{skinOutput.label}</h3>
                            {skinStanding(skin)}
                        </div>
                        {skin.state !== 'none' && (
                            <CopyToClipboardButton
                                className={
                                    'shell-button' + (skin.state === 'same' ? '' : ' is-primary')
                                }
                                action={skinAction}
                                exportOutput={new Map([[skinOutput.id, skin.css]])}
                                disabled={failed}
                            />
                        )}
                    </div>
                    <SkinDetails skin={skin} />
                </section>
            )}

            <section aria-label={partName}>
                <div className="i-row">
                    <div className="i-what">
                        <h3>
                            {partName}
                            {part.title && `: ${part.title}`}
                        </h3>
                        {partStanding(part)}
                    </div>
                    {partActions.map((action) => (
                        <CopyToClipboardButton
                            key={action.id}
                            className={
                                'shell-button' + (part.posted && !part.changed ? '' : ' is-primary')
                            }
                            action={action}
                            exportOutput={part.output}
                            disabled={failed}
                            onCopied={(outputId) => data.onCopied(part.id, outputId)}
                        />
                    ))}
                </div>
                {compact && (
                    <p className="i-detail">
                        {data.words.toLocaleString()} {data.words === 1 ? 'word' : 'words'},{' '}
                        {formatSize(data.size, data.maxSize)}
                    </p>
                )}
                <SplitPrompt data={data} partName={partName} siteName={site} />
                {part.posted && !part.changed ? (
                    <button
                        type="button"
                        className="i-link"
                        onClick={() => data.unmarkPosted(part.id)}
                    >
                        Unmark as posted
                    </button>
                ) : (
                    <>
                        <button
                            type="button"
                            className="shell-button i-mark"
                            disabled={failed}
                            onClick={() => data.markPosted(part.id)}
                        >
                            <LineIcon name="check" />
                            {compact
                                ? `Mark ${lower} ${part.index + 1} as posted`
                                : 'Mark as posted'}
                        </button>
                        {part.copiedUnmarked && (
                            <p className="i-detail">
                                Mark it once it’s up, so fanf.ink can tell you when it changes and
                                keep the styles it uses.
                            </p>
                        )}
                        {part.posted && (
                            <button
                                type="button"
                                className="i-link"
                                onClick={() => data.unmarkPosted(part.id)}
                            >
                                It isn’t posted
                            </button>
                        )}
                    </>
                )}
                {compact && data.issues.length > 0 && (
                    <details className="i-issues">
                        <summary>{issueCount(data.issues.length)}</summary>
                        <IssueList issues={data.issues} plugin={plugin} />
                    </details>
                )}
                {note && <p className="i-detail">{note}</p>}
            </section>

            {others.length > 0 && (
                <section aria-label={`Other ${lower}s`}>
                    <h3>Other {lower}s</h3>
                    <ul className="i-others">
                        {others.map((other) => (
                            <OtherPart
                                key={other.id}
                                part={other}
                                name={`${label} ${other.index + 1}`}
                                data={data}
                                action={partActions[0]}
                                onOpen={() => onSelectPart(other.id)}
                            />
                        ))}
                    </ul>
                </section>
            )}

            {onDownload && (
                <section className="i-download">
                    <button type="button" onClick={() => onDownload()}>
                        <LineIcon name="file" />
                        Download work file
                    </button>
                    <ActionMenu
                        portal
                        label="Download as another format"
                        text=".toml"
                        actions={[
                            { label: 'TOML (.toml)', run: () => onDownload('toml') },
                            { label: 'JSON (.json)', run: () => onDownload('json') },
                            { label: 'PChost (.pchost)', run: () => onDownload('pchost') },
                        ]}
                    />
                </section>
            )}
        </div>
    );
}

function OtherPart({
    part,
    name,
    data,
    action,
    onOpen,
}: {
    part: PostPart;
    name: string;
    data: PostData;
    action: SiteTargetExportAction | undefined;
    onOpen: () => void;
}) {
    return (
        <li>
            <button type="button" className="i-open" title={`Open ${name}`} onClick={onOpen}>
                <span className="i-number">{part.index + 1}</span>
                <span className="i-title">{part.title || name}</span>
            </button>
            {part.copiedUnmarked ? (
                <button type="button" className="i-link" onClick={() => data.markPosted(part.id)}>
                    Mark as posted
                </button>
            ) : (
                <Standing kind={part.changed ? 'warn' : part.posted ? 'ok' : 'mute'}>
                    {part.changed ? 'Edited' : part.posted ? 'Posted' : 'Not posted'}
                </Standing>
            )}
            {action && data.canCopyOthers && (
                <CopyToClipboardButton
                    className="icon-button"
                    iconOnly
                    action={{ ...action, label: `${action.label} of ${name.toLowerCase()}` }}
                    exportOutput={part.output}
                    disabled={data.failed}
                    onCopied={(outputId) => data.onCopied(part.id, outputId)}
                />
            )}
        </li>
    );
}

/** "Chapter 3 is 96% of AO3's limit." once a part nears the site's size limit. */
function SplitPrompt({
    data,
    partName,
    siteName,
}: {
    data: PostData;
    partName: string;
    siteName: string;
}) {
    const [problem, setProblem] = useState<string | null>(null);
    if (!data.maxSize || !isNearLimit(data.size, data.maxSize)) return null;

    const percent = Math.round((data.size / data.maxSize) * 100);
    return (
        <div className="i-split">
            <p className="i-detail is-warn">
                {partName} is {percent}% of {siteName}’s size limit.
            </p>
            <button
                type="button"
                className="shell-button is-small"
                onClick={() => setProblem(data.split())}
            >
                Split it in two
            </button>
            {problem && <p className="i-detail">{problem}</p>}
        </div>
    );
}

/** What changed in the shared stylesheet, and rules that could go. */
function SkinDetails({ skin }: { skin: PostSkin }) {
    const [selected, setSelected] = useState<string[]>([]);
    const { diff, unusedStyles, protectedStyles } = skin;
    return (
        <>
            {diff && diff.removed > 0 && (
                <p className="i-detail is-warn">
                    {diff.removed === 1 ? '1 style was' : `${diff.removed} styles were`} removed
                    {diff.added > 0 && ` and ${diff.added} added`}. Check that no posted chapter
                    still needs them before you copy it.
                </p>
            )}
            {unusedStyles.length > 0 && (
                <details className="i-rules">
                    <summary>
                        {unusedStyles.length === 1
                            ? '1 recorded style no posted chapter uses'
                            : `${unusedStyles.length} recorded styles no posted chapter uses`}
                    </summary>
                    <ul>
                        {unusedStyles.map(({ className, css }) => (
                            <li key={className}>
                                <code>{className}</code>
                                <pre>{css}</pre>
                            </li>
                        ))}
                    </ul>
                    <button
                        type="button"
                        className="shell-button is-small"
                        onClick={skin.cleanupUnusedStyles}
                    >
                        Clean up unused styles
                    </button>
                </details>
            )}
            {protectedStyles.length > 0 && (
                <details className="i-rules">
                    <summary>
                        {protectedStyles.length === 1
                            ? '1 style kept for imported chapters'
                            : `${protectedStyles.length} styles kept for imported chapters`}
                    </summary>
                    <p>
                        Chapters you haven’t imported may use these. Select rules to remove them
                        from the imported skin.
                    </p>
                    <ul>
                        {protectedStyles.map(({ className, css }) => (
                            <li key={className}>
                                <label>
                                    <Checkbox
                                        checked={selected.includes(className)}
                                        onChange={(checked) =>
                                            setSelected((names) =>
                                                checked
                                                    ? [...names, className]
                                                    : names.filter((name) => name !== className)
                                            )
                                        }
                                    />{' '}
                                    <code>{className}</code>
                                </label>
                                <pre>{css}</pre>
                            </li>
                        ))}
                    </ul>
                    <button
                        type="button"
                        className="shell-button is-small"
                        disabled={!selected.length}
                        onClick={() => {
                            skin.pruneProtectedStyles(selected);
                            setSelected([]);
                        }}
                    >
                        Remove selected styles
                    </button>
                </details>
            )}
        </>
    );
}

/** The status bar's part: the open chapter, how long it is, and whether the site accepts it. */
export function StatusDetails({ data }: { data: PostData }) {
    const { plugin, part, issues, failed } = data;
    const [button, setButton] = useState<HTMLButtonElement | null>(null);
    const [open, setOpen] = useState(false);
    const site = plugin.shortTitle ?? plugin.title;
    return (
        <>
            <span>
                {plugin.partLabel} {part.index + 1}
            </span>
            <span title="Counted here; the site’s own count can differ slightly">
                {data.words.toLocaleString()} {data.words === 1 ? 'word' : 'words'}
            </span>
            <span
                className={
                    data.maxSize && isNearLimit(data.size, data.maxSize) ? 'is-warn' : undefined
                }
            >
                {formatSize(data.size, data.maxSize)}
            </span>
            {failed ? null : issues.length ? (
                <button
                    type="button"
                    className="is-warn"
                    ref={setButton}
                    aria-expanded={open}
                    onClick={() => setOpen(true)}
                >
                    <LineIcon name="warning" />
                    {issueCount(issues.length)}
                </button>
            ) : (
                <span className="is-ok">
                    <LineIcon name="check" />
                    {site} accepts everything
                </span>
            )}
            <DirPopover
                portal
                anchor={button}
                anchorBias="above"
                label={`What ${site} changes`}
                open={open && issues.length > 0}
                onClose={() => setOpen(false)}
            >
                <IssueList issues={issues} plugin={plugin} />
            </DirPopover>
        </>
    );
}
