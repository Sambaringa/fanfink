import './sidebar.css';
import { MouseEvent, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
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
import { OfflineDownload } from './components/offline-download';
import { DriveSyncControls } from './components/drive-sync';
import { openHelp } from './help-content';
import { downloadFile, safeFileName } from '../util/download';
import { useI18n } from '../i18n';

export function ApplicationSidebar({
    currentFile,
    onOpen,
    onLoad,
    isMemoryStorage,
    liveWorks,
    onImported,
}: {
    currentFile: string | null;
    onOpen: (id: string) => void;
    onLoad: (doc: Document, id: string) => void;
    isMemoryStorage?: boolean;
    liveWorks: () => Map<string, Document>;
    onImported: (ids: string[]) => void;
}) {
    const { t } = useI18n();

    return (
        <div className="application-sidebar">
            <div className="i-header" role="group" aria-label={t('sidebar.header')}>
                <div className="i-title-line">
                    <h1 className="i-title">fanf.ink</h1>
                    <div className="i-version">{t('sidebar.revision')} {gitCommitHash}</div>
                    <a
                        className="i-source"
                        href={sourceLink}
                        target="_blank"
                        rel="nofollow noreferrer"
                    >
                        {t('sidebar.source')}
                    </a>
                </div>
                <p className="i-subtitle">
                    <PostName /> <span className="i-end">{t('sidebar.preprocessor')}</span>
                </p>
            </div>
            <div className="i-section i-files">
                <Files
                    currentFile={currentFile}
                    onOpen={onOpen}
                    isMemoryStorage={isMemoryStorage}
                />
            </div>
                <details className="i-section i-settings" open>
                <summary className="i-settings-toggle">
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
                        <path
                            d="M10.25 3h3.5l.55 2.45a7.1 7.1 0 0 1 1.46.85l2.4-.76 1.75 3.03-1.86 1.7a7.5 7.5 0 0 1 0 1.68l1.86 1.7-1.75 3.03-2.4-.76a7.1 7.1 0 0 1-1.46.85L13.75 19h-3.5L9.7 16.77a7.1 7.1 0 0 1-1.46-.85l-2.4.76-1.75-3.03 1.86-1.7a7.5 7.5 0 0 1 0-1.68L4.09 8.57l1.75-3.03 2.4.76a7.1 7.1 0 0 1 1.46-.85L10.25 3Z"
                            transform="translate(0 1)"
                        />
                        <circle cx="12" cy="12" r="2.6" />
                    </svg>
                    <span>{t('sidebar.settings')}</span>
                </summary>

                <SettingsTools />

                {!isMemoryStorage && <DriveSyncControls onImported={onImported} />}

                <LibraryBackupControls
                    liveWorks={liveWorks}
                    onImported={onImported}
                />

                <nav className="i-settings-legal" aria-label="Legal">
                    <a
                        href="/privacy/"
                        rel="noopener noreferrer"
                        target="_blank"
                        aria-describedby="settings-legal-hint"
                    >
                        Privacy Policy
                    </a>
                    <a
                        href="/terms/"
                        rel="noopener noreferrer"
                        target="_blank"
                        aria-describedby="settings-legal-hint"
                    >
                        Terms of Service
                    </a>
                    <p id="settings-legal-hint">Opens in a new tab.</p>
                </nav>
            </details>

            <div className="i-section i-examples">
                <ExamplesMenu onLoad={onLoad} />
            </div>
        </div>
    );
}

const NAMES_FOR_POSTS = [
    'sidebar.postname.1',
    'sidebar.postname.2',
    'sidebar.postname.3',
    'sidebar.postname.4',
    'sidebar.postname.5',
    'sidebar.postname.6',
];

function PostName() {
    const { t } = useI18n();
    const [nameIndex, setNameIndex] = useState(Math.floor(Math.random() * NAMES_FOR_POSTS.length));
    const node = useRef<HTMLSpanElement>(null);
    const [width, setWidth] = useState(0);

    useEffect(() => {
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
            {t(NAMES_FOR_POSTS[nameIndex])}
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
    const { t } = useI18n();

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
        <div className="application-files" role="group" aria-label={t('sidebar.documents')}>
            <div className="i-header" role="group" aria-label={t('sidebar.header')}>
                <div className="i-title-line">
                    <h2 className="i-title">
                        {!isMemoryStorage
                            ? t('sidebar.documents.local')
                            : t('sidebar.documents.memory')}
                    </h2>
                    <Button run={() => setEditing(!isEditing)} primary={isEditing}>
                        {isEditing ? t('sidebar.done') : t('sidebar.edit')}
                    </Button>
                </div>
                {!isMemoryStorage ? (
                    <p className="i-description">{t('sidebar.documents.description')}</p>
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
            {!fileIds.length ? (
                <div className="i-empty">{t('sidebar.documents.empty')}</div>
            ) : null}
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
    const { t } = useI18n();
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
        setActionsOpen(false);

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
                        aria-label={t('sidebar.file.options')}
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
                        <button onClick={download}>{t('sidebar.file.save')}</button>
                    </li>
                    <li>
                        <button onClick={duplicate}>{t('sidebar.file.duplicate')}</button>
                    </li>
                    <li>
                        <button onClick={beginDelete}>{t('sidebar.file.delete')}</button>
                    </li>
                </ul>
            </DirPopover>

            {isEditing ? (
                <Button danger className="i-delete" run={beginDelete} loading={isDeleting}>
                    {t('sidebar.file.delete')}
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
                            {t('sidebar.file.deleting')}
                        </div>
                        <div className="i-front-layer">{t('sidebar.file.deleting')}</div>
                    </div>
                    <button className="i-cancel" onClick={() => setDeleting(false)}>
                        <div className="i-label">{t('sidebar.file.cancel')}</div>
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
    const { locale, t } = useI18n();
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
            <div className="i-title">{info.title || t('sidebar.file.untitled')}</div>
            <div className="i-date">
                {formatRelativeDate(new Date(info.dateModified), locale, t('sidebar.date.future'))}
            </div>
        </div>
    );
}

function formatRelativeDate(date: Date, locale: string, futureText: string): string {
    const today = new Date();
    const deltaMs = +today - +date;
    const deltaHours = deltaMs / 3600000;

    if (deltaHours < 0) return futureText;

    const formatter = new Intl.RelativeTimeFormat(locale, {
        numeric: 'auto',
    });

    if (deltaHours < 24) {
        if (today.getDate() === date.getDate()) {
            return formatter.format(0, 'day');
        }
        return formatter.format(-1, 'day');
    }

    const deltaDays = deltaHours / 24;

    if (deltaDays < 7) {
        return formatter.format(-Math.floor(deltaDays), 'day');
    }

    const deltaWeeks = deltaDays / 7;

    if (deltaWeeks < 5) {
        return formatter.format(-Math.floor(deltaWeeks), 'week');
    }

    const todayMonthIndex = today.getFullYear() * 12 + today.getMonth();
    const dateMonthIndex = date.getFullYear() * 12 + date.getMonth();
    const deltaMonths = todayMonthIndex - dateMonthIndex;

    return formatter.format(-deltaMonths, 'month');
}

function SettingsTools() {
    const { t } = useI18n();

    return (
        <ul className="i-items" aria-label={t('sidebar.editorTools')}>
            <li>
                <Button run={() => openHelp()}>{t('sidebar.help.guides')}</Button>
            </li>
            <li>
                <CreateShareUrl />
            </li>
            <OfflineDownload />
        </ul>
    );
}

function CreateShareUrl() {
    const { t } = useI18n();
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
                {t('sidebar.share.create')}
            </Button>
            <DirPopover
                label={t('sidebar.share.title')}
                open={open}
                onClose={() => {
                    setOpen(false);
                    setUrl('');
                }}
                anchor={button.current?.node}
                anchorBias="left"
            >
                <div className="i-dialog-contents">
                    <h1>{t('sidebar.share.title')}</h1>
                    <p>{t('sidebar.share.instructions')}</p>
                    <TextField
                        value={url}
                        onChange={setUrl}
                        aria-label={t('sidebar.share.uploadedUrl')}
                        placeholder={t('sidebar.share.placeholder')}
                    />
                    <p>{t('sidebar.share.result')}</p>
                    <TextField
                        value={shareUrl.toString()}
                        aria-label={t('sidebar.share.shareableUrl')}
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
            <p>{t('sidebar.share.description')}</p>
        </div>
    );
}
