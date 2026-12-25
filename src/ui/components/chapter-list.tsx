import { useRef, useState } from 'react';
import { Document, ModuleId, Part } from '../../document';
import { copiedKey, targetTitle, useSiteTarget } from '../../targets/context';
import { Modal } from '../../uikit/modal';
import { Ao3Import } from './ao3-import';
import { ActionMenu } from './action-menu';
import { LineIcon } from './icons';
import { NamePopover } from './name-popover';
import { addPart, partActions } from './part-actions';
import { useShell } from '../shell';

interface Props {
    document: Document;
    /** The part on screen. */
    selected: Part;
    /** Parts copied this session; unposted ones get a reminder. */
    copiedParts: readonly string[];
    /** Posted parts whose output is different now. */
    changedParts: readonly string[];
    onSelectPart: (partId: string) => void;
    onOpenModule: (moduleId: ModuleId) => void;
    /**
     * Removing a part also removes the items only it lists: every view but the nodes one, where
     * unwired modules would have nowhere to show.
     */
    removesContent: boolean;
}

/** The open work's parts (chapters, posts) in the sidebar, in order, with where they stand. */
export function ChapterList({
    document,
    selected,
    copiedParts,
    changedParts,
    onSelectPart: selectPart,
    onOpenModule: openModule,
    removesContent,
}: Props) {
    const target = useSiteTarget();
    const shell = useShell();
    const onSelectPart = (partId: string) => {
        selectPart(partId);
        shell?.closeSidebarIfCompact();
    };
    const onOpenModule = (moduleId: ModuleId) => {
        openModule(moduleId);
        shell?.closeSidebarIfCompact();
    };
    const label = target.plugin?.partLabel ?? 'Part';
    const lower = label.toLowerCase();
    const [importing, setImporting] = useState(false);
    const sharedStyles = document.sharedStylesModuleId;
    // e.g. a detached part-styles module whose part was removed
    const unsentStyles = document.modules.filter(
        (mod) =>
            (mod.data as { language?: unknown } | null)?.language === 'css' &&
            !mod.sends.length &&
            !mod.namedSends.size
    );

    return (
        <>
            <ol className="chapter-list" aria-label={label + 's'}>
                {document.parts.map((part, index) => {
                    const posted = part.postedTo[target.id];
                    const elsewhere = Object.keys(part.postedTo)
                        .filter((id) => id !== target.id)
                        .map(targetTitle);
                    const status = posted
                        ? changedParts.includes(part.id)
                            ? { kind: 'warn', text: 'Edited since you posted it' }
                            : { kind: 'ok', text: `Posted ${posted.at}` }
                        : copiedParts.includes(copiedKey(target.id, part.id))
                        ? { kind: 'warn', text: 'Copied, but not marked as posted' }
                        : elsewhere.length
                        ? { kind: 'mute', text: `Posted on ${elsewhere.join(', ')}` }
                        : null;
                    return (
                        <ChapterRow
                            key={part.id}
                            document={document}
                            part={part}
                            index={index}
                            label={label}
                            isSelected={part.id === selected.id}
                            status={status}
                            removesContent={removesContent}
                            onSelectPart={onSelectPart}
                            onOpenModule={onOpenModule}
                        />
                    );
                })}
            </ol>
            {sharedStyles && (
                <div className="chapter-row is-extra">
                    <button
                        type="button"
                        className="i-open"
                        onClick={() => onOpenModule(sharedStyles)}
                    >
                        <LineIcon name="css" />
                        <span className="i-title">All {lower}s’ styles</span>
                    </button>
                </div>
            )}
            <div className="chapter-row is-extra">
                <button
                    type="button"
                    className="i-open"
                    onClick={() => addPart(document, label, onSelectPart)}
                >
                    <LineIcon name="plus" />
                    <span className="i-title">Add {lower}</span>
                </button>
                {target.id === 'ao3' && (
                    <ActionMenu
                        portal
                        label="More ways to add chapters"
                        actions={[
                            {
                                label: 'Import existing AO3 work…',
                                run: () => setImporting(true),
                            },
                        ]}
                    />
                )}
            </div>
            {unsentStyles.length > 0 && (
                <p className="chapter-notice">
                    {unsentStyles.length === 1
                        ? `Styles that aren’t connected to any ${lower} do nothing: `
                        : `${unsentStyles.length} styles aren’t connected to any ${lower}, so they do nothing: `}
                    {unsentStyles.map((mod, i) => (
                        <span key={mod.id}>
                            {i > 0 && ', '}
                            <button type="button" onClick={() => onOpenModule(mod.id)}>
                                {mod.title || 'CSS'}
                            </button>
                        </span>
                    ))}
                </p>
            )}
            <Modal
                open={importing}
                title="Import existing AO3 work"
                onClose={() => setImporting(false)}
            >
                <Ao3Import document={document} onSelectPart={onSelectPart} />
            </Modal>
        </>
    );
}

function ChapterRow({
    document,
    part,
    index,
    label,
    isSelected,
    status,
    removesContent,
    onSelectPart,
    onOpenModule,
}: Pick<Props, 'document' | 'removesContent' | 'onSelectPart' | 'onOpenModule'> & {
    part: Part;
    index: number;
    label: string;
    isSelected: boolean;
    status: { kind: string; text: string } | null;
}) {
    const row = useRef<HTMLLIElement>(null);
    const [renaming, setRenaming] = useState(false);
    const name = `${label} ${index + 1}`;
    return (
        <li className={'chapter-row' + (isSelected ? ' is-selected' : '')} ref={row}>
            <button
                type="button"
                className="i-open"
                aria-current={isSelected || undefined}
                aria-label={name + (part.title ? `: ${part.title}` : '')}
                aria-description={status?.text}
                title={status?.text}
                onClick={() => onSelectPart(part.id)}
            >
                <span className="i-number">{index + 1}</span>
                <span className="i-title">{part.title || name}</span>
            </button>
            {status && <span className={'status-dot is-' + status.kind} aria-hidden="true" />}
            <ActionMenu
                portal
                label={`${name} actions`}
                actions={() => [
                    { label: 'Rename…', run: () => setRenaming(true) },
                    ...partActions({
                        document,
                        part,
                        index,
                        label,
                        removesContent,
                        onSelectPart,
                        onOpenModule,
                    }),
                ]}
            />
            <NamePopover
                open={renaming}
                anchor={row.current}
                label={`${label} title`}
                initial={part.title}
                submitLabel="Rename"
                onSubmit={(title) => document.updatePart(part.id, { title })}
                onClose={() => setRenaming(false)}
            />
        </li>
    );
}
