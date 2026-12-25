import { ReactNode, useState } from 'react';
import { DirPopover } from '../../../uikit/dir-popover';
import Checkbox from '../../../uikit/checkbox';
import type { SiteTargetExportAction } from '../../../targets/types';
import { lowerLabel, useI18n } from '../../../i18n';
import { translatePlural, type Translate } from '../../../i18n/messages';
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

function partStanding(part: PostPart, t: Translate) {
    if (part.changed) return <Standing kind="warn">{t('postPanel.part.edited')}</Standing>;
    if (part.posted)
        return (
            <Standing kind="ok">
                {t('chapterList.status.postedAt', { date: part.posted.at })}
            </Standing>
        );
    if (part.copiedUnmarked)
        return <Standing kind="warn">{t('postPanel.part.copiedUnmarked')}</Standing>;
    return <Standing kind="mute">{t('postPanel.part.notPosted')}</Standing>;
}

function skinStanding(skin: PostSkin, t: Translate) {
    switch (skin.state) {
        case 'none':
            return <Standing kind="mute">{t('postPanel.skin.none')}</Standing>;
        case 'new':
            return <Standing kind="mute">{t('postPanel.part.notPosted')}</Standing>;
        case 'same':
            return <Standing kind="ok">{t('postPanel.skin.same')}</Standing>;
        case 'changed':
            return <Standing kind="warn">{t('postPanel.skin.changed')}</Standing>;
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
    const { t, locale } = useI18n();
    const { plugin, part, parts, skin, failed } = data;
    const site = plugin.shortTitle ?? plugin.title;
    const label = plugin.partLabelKey ? t(plugin.partLabelKey) : plugin.partLabel;
    const pluralLabel = plugin.partLabelPluralKey ? t(plugin.partLabelPluralKey) : label + 's';
    const lower = lowerLabel(label, locale);
    const partActions = plugin.exportActions.filter(
        (action) => plugin.outputs.find((o) => o.id === action.outputId)?.scope === 'part'
    );
    const skinOutput = plugin.outputs.find((o) => o.scope === 'work');
    const skinLabel = skinOutput?.labelKey ? t(skinOutput.labelKey) : skinOutput?.label;
    const skinAction = plugin.exportActions.find((a) => a.outputId === skinOutput?.id);
    const others = parts.filter((p) => p.id !== part.id);
    const note = plugin.postNote?.(part.output.get(plugin.outputs[0].id) ?? '');
    const partName = `${label} ${part.index + 1}`;
    const wordsLabel = translatePlural(t, 'history.wordsCount', data.words, locale, {
        count: data.words.toLocaleString(locale),
    });

    return (
        <div className="post-panel">
            {failed ? (
                <p className="i-lead is-warn">{t('postPanel.lead.failed', { label: lower })}</p>
            ) : outOfDate ? (
                <p className="i-lead is-warn">{t('postPanel.lead.outOfDate')}</p>
            ) : (
                <p className="i-lead">
                    {skin && skin.state !== 'none'
                        ? t('postPanel.lead.pasteInOrder', { site })
                        : t('postPanel.lead.paste', { site })}
                </p>
            )}

            {skin && skinOutput && skinAction && (
                <section aria-label={skinLabel}>
                    <div className="i-row">
                        <div className="i-what">
                            <h3>{skinLabel}</h3>
                            {skinStanding(skin, t)}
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
                        {partStanding(part, t)}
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
                        {wordsLabel}, {formatSize(data.size, data.maxSize)}
                    </p>
                )}
                <SplitPrompt data={data} partName={partName} siteName={site} />
                {part.posted && !part.changed ? (
                    <button
                        type="button"
                        className="i-link"
                        onClick={() => data.unmarkPosted(part.id)}
                    >
                        {t('postPanel.unmarkPosted')}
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
                                ? t('postPanel.markPartPosted', {
                                      label: lower,
                                      number: part.index + 1,
                                  })
                                : t('postPanel.markPosted')}
                        </button>
                        {part.copiedUnmarked && (
                            <p className="i-detail">{t('postPanel.copiedReminder')}</p>
                        )}
                        {part.posted && (
                            <button
                                type="button"
                                className="i-link"
                                onClick={() => data.unmarkPosted(part.id)}
                            >
                                {t('postPanel.notPostedLink')}
                            </button>
                        )}
                    </>
                )}
                {compact && data.issues.length > 0 && (
                    <details className="i-issues">
                        <summary>{issueCount(data.issues.length, t, locale)}</summary>
                        <IssueList issues={data.issues} plugin={plugin} />
                    </details>
                )}
                {note && <p className="i-detail">{note}</p>}
            </section>

            {others.length > 0 && (
                <section
                    aria-label={t('postPanel.otherParts', {
                        pluralLower: lowerLabel(pluralLabel, locale),
                    })}
                >
                    <h3>
                        {t('postPanel.otherParts', {
                            pluralLower: lowerLabel(pluralLabel, locale),
                        })}
                    </h3>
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
                        {t('sidebar.downloadWorkFile')}
                    </button>
                    <ActionMenu
                        portal
                        label={t('postPanel.downloadOtherFormat')}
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
    const { t } = useI18n();
    const actionLabel = action?.labelKey ? t(action.labelKey) : action?.label;
    return (
        <li>
            <button
                type="button"
                className="i-open"
                title={t('postPanel.openPart', { name })}
                onClick={onOpen}
            >
                <span className="i-number">{part.index + 1}</span>
                <span className="i-title">{part.title || name}</span>
            </button>
            {part.copiedUnmarked ? (
                <button type="button" className="i-link" onClick={() => data.markPosted(part.id)}>
                    {t('postPanel.markPosted')}
                </button>
            ) : (
                <Standing kind={part.changed ? 'warn' : part.posted ? 'ok' : 'mute'}>
                    {part.changed
                        ? t('postPanel.standing.edited')
                        : part.posted
                        ? t('postPanel.standing.posted')
                        : t('postPanel.part.notPosted')}
                </Standing>
            )}
            {action && data.canCopyOthers && (
                <CopyToClipboardButton
                    className="icon-button"
                    iconOnly
                    action={{
                        ...action,
                        labelKey: undefined,
                        label: t('postPanel.copyOfPart', {
                            action: actionLabel ?? '',
                            name: name.toLowerCase(),
                        }),
                    }}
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
    const { t } = useI18n();
    const [problem, setProblem] = useState<string | null>(null);
    if (!data.maxSize || !isNearLimit(data.size, data.maxSize)) return null;

    const percent = Math.round((data.size / data.maxSize) * 100);
    return (
        <div className="i-split">
            <p className="i-detail is-warn">
                {t('postPanel.split.nearLimit', { partName, percent, siteName })}
            </p>
            <button
                type="button"
                className="shell-button is-small"
                onClick={() => setProblem(data.split())}
            >
                {t('postPanel.split.button')}
            </button>
            {problem && <p className="i-detail">{problem}</p>}
        </div>
    );
}

/** What changed in the shared stylesheet, and rules that could go. */
function SkinDetails({ skin }: { skin: PostSkin }) {
    const { t, locale } = useI18n();
    const [selected, setSelected] = useState<string[]>([]);
    const { diff, unusedStyles, protectedStyles } = skin;
    return (
        <>
            {diff && diff.removed > 0 && (
                <p className="i-detail is-warn">
                    {diff.added > 0
                        ? translatePlural(
                              t,
                              'postPanel.skin.removedAndAdded',
                              diff.removed,
                              locale,
                              {
                                  added: diff.added,
                              }
                          )
                        : translatePlural(t, 'postPanel.skin.removedOnly', diff.removed, locale)}
                </p>
            )}
            {unusedStyles.length > 0 && (
                <details className="i-rules">
                    <summary>
                        {translatePlural(
                            t,
                            'postPanel.skin.unusedSummary',
                            unusedStyles.length,
                            locale
                        )}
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
                        {t('postPanel.skin.cleanupButton')}
                    </button>
                </details>
            )}
            {protectedStyles.length > 0 && (
                <details className="i-rules">
                    <summary>
                        {translatePlural(
                            t,
                            'postPanel.skin.protectedSummary',
                            protectedStyles.length,
                            locale
                        )}
                    </summary>
                    <p>{t('postPanel.skin.protectedNote')}</p>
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
                        {t('postPanel.skin.removeSelected')}
                    </button>
                </details>
            )}
        </>
    );
}

/** The status bar's part: the open chapter, how long it is, and whether the site accepts it. */
export function StatusDetails({ data }: { data: PostData }) {
    const { t, locale } = useI18n();
    const { plugin, part, issues, failed } = data;
    const [button, setButton] = useState<HTMLButtonElement | null>(null);
    const [open, setOpen] = useState(false);
    const site = plugin.shortTitle ?? plugin.title;
    const label = plugin.partLabelKey ? t(plugin.partLabelKey) : plugin.partLabel;
    const wordsLabel = translatePlural(t, 'history.wordsCount', data.words, locale, {
        count: data.words.toLocaleString(locale),
    });
    return (
        <>
            <span>
                {label} {part.index + 1}
            </span>
            <span title={t('statusBar.wordCountTitle')}>{wordsLabel}</span>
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
                    {issueCount(issues.length, t, locale)}
                </button>
            ) : (
                <span className="is-ok">
                    <LineIcon name="check" />
                    {t('statusBar.siteAcceptsEverything', { site })}
                </span>
            )}
            <DirPopover
                portal
                anchor={button}
                anchorBias="above"
                label={t('statusBar.whatSiteChanges', { site })}
                open={open && issues.length > 0}
                onClose={() => setOpen(false)}
            >
                <IssueList issues={issues} plugin={plugin} />
            </DirPopover>
        </>
    );
}
