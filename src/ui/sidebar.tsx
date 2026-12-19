import './sidebar.css';
import {
    MouseEvent,
    ReactNode,
    useContext,
    useEffect,
    useLayoutEffect,
    useRef,
    useState,
} from 'react';
import { DocumentInfo, nextDocumentId, serialize } from '../storage';
import { Document } from '../document';
import { StorageContext } from '../storage-context';
import { ExamplesMenu } from './examples';
// @ts-ignore
import { homepage as sourceLink } from '../../package.json';
import { gitCommitHash } from 'eo3:config';
import { useOptHeld } from './opt-held';
import { Button } from '../uikit/button';
import { DirPopover } from '../uikit/dir-popover';
import { TextField } from '../uikit/text-field';
import { LibraryBackupControls } from './components/library-backup';
import { openHelp } from './help-content';
import { OfflineDownload } from './components/offline-download';
import { DriveSyncControls } from './components/drive-sync';
import { downloadFile, safeFileName } from '../util/download';

export function ApplicationSidebar({
    currentFile,
    onOpen,
    onLoad,
    isMemoryStorage,
    liveWorks,
    onImported,
    fileActions,
}: {
    currentFile: string | null;
    onOpen: (id: string) => void;
    onLoad: (doc: Document) => void;
    isMemoryStorage?: boolean;
    liveWorks: () => Map<string, Document>;
    onImported: (ids: string[]) => void;
    fileActions: ReactNode;
}) {
    return (
        <div className="application-sidebar">
            <div className="i-header">
                <div className="i-title-line">
                    <h1 className="i-title">fanf.ink</h1>
                    <a
                        className="i-source"
                        href={sourceLink}
                        target="_blank"
                        rel="nofollow noreferrer"
                    >
                        source
                    </a>
                </div>
                <p className="i-subtitle">
                    <span className="i-tagline">
                        <PostName /> <span className="i-end">preprocessor</span>
                    </span>
                    <span className="i-version" title={'fanf.ink revision ' + gitCommitHash}>
                        rev. {gitCommitHash}
                    </span>
                </p>
            </div>
            <SidebarSection title="Work Library" icon="library" initiallyOpen>
                <Files
                    currentFile={currentFile}
                    onOpen={onOpen}
                    isMemoryStorage={isMemoryStorage}
                />
                {!isMemoryStorage && <DriveSyncControls onImported={onImported} />}
            </SidebarSection>
            <SidebarSection title="Example Templates" icon="templates" className="i-examples">
                <ExamplesMenu onLoad={onLoad} />
            </SidebarSection>
            <SidebarSection title="Import & Export" icon="transfer">
                <div className="i-sidebar-file-actions">
                    {fileActions}
                    <CreateShareUrl />
                </div>
                <LibraryBackupControls liveWorks={liveWorks} onImported={onImported} />
            </SidebarSection>
            <SidebarSection title="Info" icon="info">
                <ul className="i-items" aria-label="Editor information">
                    <OfflineDownload />
                    <li>
                        <Button run={() => openHelp()}>help &amp; guides</Button>
                    </li>
                </ul>
                <nav className="i-sidebar-legal" aria-label="Legal">
                    <a
                        href="/terms/"
                        rel="noopener noreferrer"
                        target="_blank"
                        aria-describedby="sidebar-legal-hint"
                    >
                        Terms of Service
                    </a>
                    <a
                        href="/privacy/"
                        rel="noopener noreferrer"
                        target="_blank"
                        aria-describedby="sidebar-legal-hint"
                    >
                        Privacy Policy
                    </a>
                    <p id="sidebar-legal-hint">Opens in a new tab.</p>
                </nav>
            </SidebarSection>
        </div>
    );
}

const SIDEBAR_ICONS = {
    library: 'M3 4h5v16H3zM8 4h5v16H8zM14 5l4-1 4 15-4 1z',
    templates: 'M8 3h9l3 3v12H8zM17 3v4h3M4 7v15h12M11 11h6m-6 3h6',
    transfer: 'M4 7h15m-4-4 4 4-4 4m5 6H5m4-4-4 4 4 4',
    info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5m0-8h.01',
};

function SidebarSection({
    title,
    icon,
    initiallyOpen = false,
    className = '',
    children,
}: {
    title: string;
    icon: keyof typeof SIDEBAR_ICONS;
    initiallyOpen?: boolean;
    className?: string;
    children: ReactNode;
}) {
    return (
        <details open={initiallyOpen} className={`i-sidebar-section ${className}`}>
            <summary className="i-sidebar-summary">
                <svg
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.7"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                    focusable="false"
                >
                    <path d={SIDEBAR_ICONS[icon]} />
                </svg>
                <span>{title}</span>
            </summary>
            {children}
        </details>
    );
}

const NAMES_FOR_POSTS = [
    'ao3 fanfic',
    'ao3 fanfiction',
    'ao3 fic',
    'archive o3 fanfic',
    'archive of our own fan fiction',
    'archive of our own fic',
];

function PostName() {
    const [nameIndex, setNameIndex] = useState(Math.floor(Math.random() * NAMES_FOR_POSTS.length));
    const node = useRef<HTMLSpanElement>(null);
    const [width, setWidth] = useState(0);

    useEffect(() => {
        // get initial width
        if (node.current) setWidth(node.current.offsetWidth);
    }, []);

    useLayoutEffect(() => {
        const domNode = node.current;
        if (!domNode) return;
        const nodeWidth = domNode.offsetWidth;
        const prevWidth = width;
        setWidth(nodeWidth);

        if (prevWidth) {
            for (const anim of domNode.getAnimations()) anim.cancel();
            domNode.animate([{ width: prevWidth + 'px' }, { width: nodeWidth + 'px' }], {
                duration: 200,
                easing: 'cubic-bezier(.2, .3, 0, 1)',
            });
        }
    }, [nameIndex]);

    const cycle = () => {
        setNameIndex((nameIndex + 1) % NAMES_FOR_POSTS.length);
    };

    return (
        <span className="i-post" onClick={cycle} ref={node}>
            {NAMES_FOR_POSTS[nameIndex]}
        </span>
    );
}

function Files({
    currentFile,
    onOpen,
    isMemoryStorage,
}: {
    currentFile: string | null;
    onOpen: (id: string) => void;
    isMemoryStorage?: boolean;
}) {
    const storage = useContext(StorageContext);
    const [fileIds, setFileIds] = useState<string[]>([]);
    const [version, setVersion] = useState(0);
    const [cache, setCache] = useState(new Map<string, [number, DocumentInfo]>());

    const [isEditing, setEditing] = useState(false);

    const loadFiles = () => {
        storage.listAllDocumentIds().then((ids) => {
            setFileIds(ids);
            setVersion(version + 1);
        });
    };

    const loadState = useRef({
        scheduledBatch: false,
        nextBatch: new Set<string>(),
    });

    const requestLoad = (id: string) => {
        const state = loadState.current;
        state.nextBatch.add(id);
        if (state.scheduledBatch) return;
        setTimeout(() => {
            const state = loadState.current;

            const batch = [...state.nextBatch];
            state.nextBatch.clear();

            let maxItem = batch[0];
            for (const item of batch) {
                if (item.localeCompare(maxItem) > 0) maxItem = item;
            }

            storage.listDocumentsByIdInclusive(maxItem, 100).then((items) => {
                const newCache = new Map(cache);
                for (const item of items) {
                    newCache.set(item.id, [version, item]);
                }
                setCache(newCache);
            });

            state.scheduledBatch = false;
        }, 100);
        state.scheduledBatch = true;
    };

    useEffect(() => {
        loadFiles();
    }, []);

    useEffect(() => {
        storage.addEventListener('update-documents', loadFiles);
        return () => storage.removeEventListener('update-documents', loadFiles);
    }, [loadFiles]);

    return (
        <div className="application-files" role="group" aria-labelledby="local-works-title">
            <div className="i-header" role="group" aria-label="Header">
                <div className="i-title-line">
                    <h2 className="i-title" id="local-works-title">
                        {!isMemoryStorage ? 'Local works' : 'Works in memory'}
                    </h2>
                    <Button run={() => setEditing(!isEditing)} primary={isEditing}>
                        {isEditing ? 'done' : 'edit'}
                    </Button>
                </div>
                {!isMemoryStorage ? (
                    <p className="i-description">Works saved in this browser.</p>
                ) : null}
            </div>
            <ul className="i-file-list">
                {fileIds.map((id) => {
                    const isCurrent = currentFile === id;
                    return (
                        <FileItem
                            key={id}
                            id={id}
                            onOpen={(id) => {
                                setEditing(false);
                                onOpen(id);
                            }}
                            isCurrent={isCurrent}
                            cache={cache}
                            version={version}
                            requestLoad={requestLoad}
                            isEditing={isEditing}
                        />
                    );
                })}
            </ul>
            {!fileIds.length ? <div className="i-empty">No works yet.</div> : null}
        </div>
    );
}

function FileItem({
    id,
    onOpen,
    isCurrent,
    cache,
    version,
    requestLoad,
    isEditing,
}: {
    id: string;
    onOpen: (id: string) => void;
    isCurrent: boolean;
    cache: Map<string, [number, DocumentInfo]>;
    version: number;
    requestLoad: (id: string) => void;
    isEditing: boolean;
}) {
    const storage = useContext(StorageContext);

    const optHeld = useOptHeld();
    const [actionsOpen, setActionsOpen] = useState(false);

    const [isDeleting, setDeleting] = useState(false);
    const [deleteProgress, setDeleteProgress] = useState(0);

    const lastTime = useRef(Date.now());
    useEffect(() => {
        if (!isDeleting) return;
        requestAnimationFrame(() => {
            const dt = (Date.now() - lastTime.current) / 1000;
            lastTime.current = Date.now();

            const next = Math.min(deleteProgress + dt / 7, 1);
            if (next >= 1) {
                // delete
                void storage.deleteDocument(id);
            } else {
                setDeleteProgress(next);
            }
        });
    }, [isDeleting, deleteProgress]);

    const onClick = () => {
        if (optHeld) {
            setActionsOpen(true);
        } else {
            onOpen(id);
        }
    };

    const download = () => {
        storage.getDocument(id).then((document) => {
            if (!document) return;
            downloadFile(serialize(document, 'toml'), safeFileName(document.title, 'toml'));
        });
    };

    const duplicate = () => {
        storage.getDocument(id).then((document) => {
            if (!document) return;

            storage.saveDocument(nextDocumentId(), document);
        });

        setActionsOpen(false);
    };

    const actionsButton = useRef<HTMLButtonElement>(null);
    const onActionsClick = (e: MouseEvent) => {
        e.stopPropagation();
        setActionsOpen(true);
    };

    const beginDelete = () => {
        lastTime.current = Date.now();
        setDeleting(!isDeleting);
        setDeleteProgress(0);

        setActionsOpen(false);
    };

    return (
        <li
            className={
                'i-item' + (isCurrent ? ' is-selected' : '') + (isDeleting ? ' is-deleting' : '')
            }
        >
            <div className={'i-file' + (actionsOpen ? ' has-actions-open' : '')} onClick={onClick}>
                <button className="i-button">
                    <FileDetails
                        id={id}
                        cache={cache}
                        version={version}
                        requestLoad={requestLoad}
                    />
                </button>
                {!isEditing ? (
                    <button
                        className={'i-actions-button' + (actionsOpen ? ' is-open' : '')}
                        ref={actionsButton}
                        onClick={onActionsClick}
                        aria-label="file options"
                    >
                        <svg
                            aria-hidden="true"
                            xmlns="http://www.w3.org/2000/svg"
                            width="24"
                            height="24"
                            viewBox="0 0 24 24"
                        >
                            <g fill="currentColor">
                                <circle cx="12" cy="7" r="1" />
                                <circle cx="12" cy="12" r="1" />
                                <circle cx="12" cy="17" r="1" />
                            </g>
                        </svg>
                    </button>
                ) : null}
            </div>

            <DirPopover
                anchor={actionsButton.current}
                open={actionsOpen && !isEditing}
                onClose={() => setActionsOpen(false)}
                anchorBias="left"
                shade={false}
            >
                <ul className="i-actions">
                    <li>
                        <button onClick={download}>save</button>
                    </li>
                    <li>
                        <button onClick={duplicate}>duplicate</button>
                    </li>
                    <li>
                        <button onClick={beginDelete}>delete</button>
                    </li>
                </ul>
            </DirPopover>

            {isEditing ? (
                <Button danger className="i-delete" run={beginDelete} loading={isDeleting}>
                    delete
                </Button>
            ) : null}

            {isDeleting ? (
                <div className="i-deleting">
                    <div className="i-progress" style={{ '--progress': deleteProgress } as any} />
                    <div
                        className="i-progress is-over-layer"
                        style={{ '--progress': deleteProgress } as any}
                    />
                    <div className="i-label">
                        <div className="i-back-layer" aria-hidden={true}>
                            deleting
                        </div>
                        <div className="i-front-layer">deleting</div>
                    </div>
                    <button className="i-cancel" onClick={() => setDeleting(false)}>
                        <div className="i-label">cancel</div>
                    </button>
                </div>
            ) : null}
        </li>
    );
}

function FileDetails({
    id,
    cache,
    version,
    requestLoad,
}: {
    id: string;
    cache: Map<string, [number, DocumentInfo]>;
    version: number;
    requestLoad: (id: string) => void;
}) {
    const cached = cache.get(id);
    const detailsNode = useRef<HTMLDivElement>(null);
    const [visible, setVisible] = useState(false);

    useEffect(() => {
        if (!visible) return;
        if (!cached || cached[0] !== version) requestLoad(id);
    }, [cache, cached, version, visible]);

    useEffect(() => {
        const node = detailsNode.current;
        if (!node) return;

        const iob = new IntersectionObserver((entries) => {
            const entry = entries[0];
            setVisible(entry.isIntersecting);
        });

        iob.observe(node);
        return () => iob.disconnect();
    }, [detailsNode.current]);

    if (!cached || !visible) {
        return (
            <div className="i-details" ref={detailsNode}>
                <div className="i-title">&nbsp;</div>
                <div className="i-date">&nbsp;</div>
            </div>
        );
    }
    const info = cached[1];

    return (
        <div className="i-details" ref={detailsNode}>
            <div className="i-title">{info.title || 'Untitled'}</div>
            <div className="i-date">{formatRelativeDate(new Date(info.dateModified))}</div>
        </div>
    );
}

function formatRelativeDate(date: Date): string {
    const today = new Date();
    const deltaMs = +today - +date;
    const deltaHours = deltaMs / 3600000;

    if (deltaHours < 0) return 'in the future';
    if (deltaHours < 24) {
        if (today.getDate() === date.getDate()) return 'today';
        return 'yesterday';
    }

    const deltaDays = deltaHours / 24;
    if (deltaDays < 7) {
        const v = Math.floor(deltaDays);
        return `${v} day${v === 1 ? '' : 's'} ago`;
    }

    const deltaWeeks = deltaDays / 7;
    if (deltaWeeks < 5) {
        const v = Math.floor(deltaWeeks);
        return `${v} week${v === 1 ? '' : 's'} ago`;
    }

    const todayMonthIndex = today.getFullYear() * 12 + today.getMonth();
    const dateMonthIndex = date.getFullYear() * 12 + date.getMonth();
    const deltaMonths = todayMonthIndex - dateMonthIndex;

    return `${deltaMonths} month${deltaMonths === 1 ? '' : 's'} ago`;
}

function CreateShareUrl() {
    const button = useRef<Button>(null);
    const [open, setOpen] = useState(false);
    const [url, setUrl] = useState('');

    const shareUrl = new URL(location.href);
    const shareUrlParams = new URLSearchParams();
    shareUrlParams.append('open-url', url);
    shareUrl.search = shareUrlParams.toString();
    shareUrl.hash = '';

    return (
        <div className="i-create-share-url">
            <Button run={() => setOpen(true)} ref={button}>
                create shareable URL
            </Button>
            <DirPopover
                label="Create shareable URL"
                open={open}
                onClose={() => {
                    setOpen(false);
                    setUrl('');
                }}
                anchor={button.current?.node}
                anchorBias="left"
            >
                <div className="i-dialog-contents">
                    <h1>Create Shareable URL</h1>
                    <p>
                        Save your document and upload it somewhere that allows cross-origin access
                        and paste it below!
                    </p>
                    <TextField
                        aria-label="Uploaded work URL"
                        value={url}
                        onChange={setUrl}
                        placeholder="e.g. https://gist.githubusercontent.com/..."
                    />
                    <p>Result:</p>
                    <TextField
                        aria-label="Shareable URL"
                        value={shareUrl.toString()}
                        onChange={() => {}}
                        readOnly
                        onFocus={(e) => {
                            e.target.select();
                        }}
                        onPointerUp={(e) => {
                            const field = e.currentTarget;
                            requestAnimationFrame(() => {
                                field.select();
                            });
                        }}
                    />
                </div>
            </DirPopover>
        </div>
    );
}
