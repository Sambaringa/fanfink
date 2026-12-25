import { ReactNode, useContext, useEffect, useRef, useState } from 'react';
import { DocumentInfo, nextDocumentId, serialize } from '../storage';
import { StorageContext } from '../storage-context';
import { downloadFile, safeFileName } from '../util/download';
import { ActionMenu, MenuEntry } from './components/action-menu';
import { LineIcon } from './components/icons';
import { NamePopover } from './components/name-popover';
import './works-list.css';

/** Time to change your mind after deleting a work. */
const DELETE_DELAY_MS = 7000;

/** Every work saved in this browser, newest first; read again whenever one is saved. */
function useSavedWorks(): DocumentInfo[] {
    const storage = useContext(StorageContext);
    const [works, setWorks] = useState<DocumentInfo[]>([]);
    useEffect(() => {
        let active = true;
        let timer: ReturnType<typeof setTimeout> | undefined;
        const load = () =>
            void storage.listDocumentsByDate(null, Infinity).then(
                (list) => active && setWorks(list),
                (error) => console.error('could not list saved works', error)
            );
        const update = () => {
            clearTimeout(timer);
            timer = setTimeout(load, 100);
        };
        load();
        storage.addEventListener('update-documents', update);
        return () => {
            active = false;
            clearTimeout(timer);
            storage.removeEventListener('update-documents', update);
        };
    }, [storage]);
    return works;
}

/**
 * The works in this browser. The one on screen lists its chapters underneath; the editor puts
 * them there (`chapters`, see `shell.tsx`).
 */
export function WorksList({
    current,
    openTitles,
    onOpen,
    onRename,
    onDownload,
    chapters,
}: {
    /** The work on screen; its id is null until it is first saved. */
    current: { id: string | null; title: string } | null;
    /** Titles of works open in tabs, which can be newer than the saved ones. */
    openTitles: ReadonlyMap<string, string>;
    onOpen: (id: string) => void;
    onRename: (id: string | null, title: string) => Promise<void> | void;
    /** Downloads the work on screen, unsaved edits included. */
    onDownload: () => void;
    chapters: ReactNode;
}) {
    const storage = useContext(StorageContext);
    const works = useSavedWorks();
    // Not in the list yet: never saved, or saved a moment ago.
    const unlisted = current && !works.some((work) => work.id === current.id);

    const download = async (id: string) => {
        const work = await storage.getDocument(id);
        if (work) downloadFile(serialize(work, 'toml'), safeFileName(work.title, 'toml'));
    };
    const duplicate = async (id: string) => {
        const work = await storage.getDocument(id);
        if (work) await storage.saveDocument(nextDocumentId(), work);
    };

    if (!works.length && !unlisted) return <p className="works-empty">No works yet.</p>;
    return (
        <ul className="works-list" aria-label="Works in this browser">
            {unlisted && (
                <WorkRow
                    key={current.id ?? 'unsaved'}
                    title={current.title}
                    chapters={chapters}
                    onRename={(title) => onRename(current.id, title)}
                    actions={[{ label: 'Download work file', run: onDownload }]}
                />
            )}
            {works.map((work) => {
                const isCurrent = current?.id === work.id;
                return (
                    <WorkRow
                        key={work.id}
                        title={openTitles.get(work.id) ?? work.title}
                        dateModified={work.dateModified}
                        chapters={isCurrent ? chapters : undefined}
                        onOpen={isCurrent ? undefined : () => onOpen(work.id)}
                        onRename={(title) => onRename(work.id, title)}
                        onDelete={() => storage.deleteDocument(work.id)}
                        actions={[
                            {
                                label: 'Download work file',
                                run: () => (isCurrent ? onDownload() : download(work.id)),
                            },
                            { label: 'Duplicate', run: () => duplicate(work.id) },
                        ]}
                    />
                );
            })}
        </ul>
    );
}

function WorkRow({
    title,
    dateModified,
    chapters,
    onOpen,
    onRename,
    onDelete,
    actions,
}: {
    title: string;
    dateModified?: string;
    /** Set for the work on screen. */
    chapters?: ReactNode;
    onOpen?: () => void;
    onRename: (title: string) => Promise<void> | void;
    onDelete?: () => Promise<void>;
    actions: MenuEntry[];
}) {
    const row = useRef<HTMLDivElement>(null);
    const [expanded, setExpanded] = useState(true);
    const [renaming, setRenaming] = useState(false);
    const [deleting, setDeleting] = useState(false);
    const isCurrent = chapters !== undefined;
    const name = title || 'Untitled';

    const remove = useRef(onDelete);
    remove.current = onDelete;
    useEffect(() => {
        if (!deleting) return;
        const timer = setTimeout(() => void remove.current?.(), DELETE_DELAY_MS);
        return () => clearTimeout(timer);
    }, [deleting]);

    if (deleting) {
        return (
            <li className="work-row is-deleting">
                <div className="i-row">
                    <span className="i-title" role="status">
                        Deleting “{name}”
                    </span>
                    <button
                        className="shell-button is-small"
                        autoFocus
                        onClick={() => setDeleting(false)}
                    >
                        Keep it
                    </button>
                    <span
                        className="i-progress"
                        style={{ animationDuration: DELETE_DELAY_MS + 'ms' }}
                    />
                </div>
            </li>
        );
    }

    return (
        <li className={'work-row' + (isCurrent ? ' is-current' : '')}>
            <div className="i-row" ref={row}>
                <button
                    type="button"
                    className="i-open"
                    aria-expanded={isCurrent ? expanded : undefined}
                    aria-current={isCurrent || undefined}
                    title={dateModified && `Edited ${formatRelativeDate(new Date(dateModified))}`}
                    onClick={() => (onOpen ? onOpen() : setExpanded(!expanded))}
                >
                    <LineIcon name={isCurrent && expanded ? 'down' : 'right'} />
                    <span className="i-title">{name}</span>
                </button>
                <ActionMenu
                    portal
                    className="is-quiet"
                    label={`${name} actions`}
                    actions={[
                        { label: 'Rename…', run: () => setRenaming(true) },
                        ...actions,
                        '-',
                        onDelete && {
                            label: 'Delete',
                            danger: true,
                            run: () => setDeleting(true),
                        },
                    ]}
                />
            </div>
            <NamePopover
                open={renaming}
                anchor={row.current}
                label="Work title"
                initial={title}
                submitLabel="Rename"
                onSubmit={(next) => void onRename(next)}
                onClose={() => setRenaming(false)}
            />
            {isCurrent && expanded && chapters}
        </li>
    );
}

export function formatRelativeDate(date: Date, today = new Date()): string {
    const deltaHours = (+today - +date) / 3600000;
    const ago = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'} ago`;

    if (deltaHours < 0) return 'in the future';
    if (deltaHours < 24) return today.getDate() === date.getDate() ? 'today' : 'yesterday';
    const deltaDays = deltaHours / 24;
    if (deltaDays < 7) return ago(Math.floor(deltaDays), 'day');
    const deltaWeeks = deltaDays / 7;
    if (deltaWeeks < 5) return ago(Math.floor(deltaWeeks), 'week');
    const months = (day: Date) => day.getFullYear() * 12 + day.getMonth();
    return ago(months(today) - months(date), 'month');
}
