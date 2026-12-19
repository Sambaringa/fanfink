import { Eo3 } from './eo3';
import { Document } from '../document';
import { StorageContext } from '../storage-context';
import React, {
    createRef,
    forwardRef,
    PureComponent,
    useContext,
    useEffect,
    useMemo,
    useRef,
    useState,
} from 'react';
import { deserialize, getExampleDocument, IStorage, nextDocumentId, serialize } from '../storage';
import { ApplicationSidebar } from './sidebar';
import '../uikit/controls.css';
import './index.css';
import { RedoIcon, SidebarActiveIcon, SidebarIcon, UndoIcon } from './components/icons';
import { useOptHeld } from './opt-held';
import { shouldReduceMotion } from '../uikit/animation';
import { DirPopover } from '../uikit/dir-popover';
import { Button } from '../uikit/button';
import { showAlert, showConfirm } from './dialogs';
import { exampleFromSearch } from '../storage/example-link';
import { listenForOriginMigration } from '../storage/origin-migration';
import { SaveController, SaveState } from '../storage/save-controller';
import { downloadFile, safeFileName } from '../util/download';
import {
    SaveCaption,
    SaveErrorBanner,
    SaveStatus,
    VersionHistory,
} from './components/save-recovery';
import { EditorView, EditorViewSwitch, EditorViewWelcome, useEditorView } from './editor-view';
import { CompactChoice, CompactPopover } from './compact-popover';
import { StartupError } from './startup-error';
import { openHelp } from './help-content';
import { fetchRemoteText } from '../offline/network';

let lastEo3Init = 0;
try {
    lastEo3Init = +window.sessionStorage.lastEo3Init || 0;
    window.sessionStorage.lastEo3Init = Date.now();
} catch {}

interface TabState {
    canUndo: boolean;
    canRedo: boolean;
    undo: () => void;
    redo: () => void;
    save: () => Document;
    flush: () => Promise<void>;
    workId: () => string;
    title: string;
    /** Autosave state; null until the work has loaded. */
    saveState: SaveState | null;
    openHistory: () => void;
}

// we assign IDs to virtual documents ahead of time so that we can turn them into real documents later
const virtualIds = new WeakMap<Document, string>();
const WORKS_SIDEBAR_ID = 'works-and-settings';
const worksSidebarLabel = (open: boolean) =>
    open ? 'Close Works and settings' : 'Open Works and settings';
const isCompactSidebar = () => window.matchMedia('(max-width: 700px)').matches;

export default function ApplicationFrame({
    storage,
    isMemoryStorage,
    storageError,
}: {
    storage: IStorage;
    isMemoryStorage?: boolean;
    storageError?: Error;
}) {
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<any>(null);
    const [openDocs, setOpenDocs] = useState<string[]>([]);
    const [virtualOpenDoc, setVirtualOpenDoc] = useState<Document | null>(null);
    const [currentTab, setCurrentTab] = useState<string | null>(null);

    const [openFromUrl, setOpenFromUrl] = useState<string | null>(null);

    const [sidebarOpen, setSidebarOpen] = useState(window.innerWidth > 1400);
    const view = useEditorView();
    // On phones the sidebar and editor take turns in the content pane.
    const closeSidebarIfCompact = () => {
        if (isCompactSidebar()) setSidebarOpen(false);
    };

    // don't render if the page was loaded twice in quick succession; possibly due to a bad render
    const shouldStartWithoutRender = useMemo(() => {
        return Date.now() - lastEo3Init < 5000;
    }, [openDocs, virtualOpenDoc, currentTab]);

    // --------------------------
    // MARK - document management

    const openDocument = (id: string) => {
        if (openDocs.includes(id)) return;
        setOpenDocs((current) => (current.includes(id) ? current : [...current, id]));

        // result doesn't matter that much
        void storage.addOpenDocument(id).catch(() => {});
    };

    const closeDocument = (id: string, originalId = id) => {
        // A pending save can fork this tab just before close. Remove the replacement too.
        const closes = (doc: string | null) => doc === id || doc === originalId;
        const newOpenDocs = openDocs.filter((doc) => !closes(doc));
        setOpenDocs((current) => current.filter((doc) => !closes(doc)));
        setCurrentTab((current) =>
            closes(current)
                ? newOpenDocs[Math.max(0, openDocs.indexOf(originalId) - 1)] ??
                  newOpenDocs[0] ??
                  null
                : current
        );
        void storage.removeOpenDocument(id).catch(() => {});
        if (!newOpenDocs.length && !virtualOpenDoc) setSidebarOpen(!isCompactSidebar());
    };

    const realizeVirtual = (doc: Document) => {
        const id = virtualIds.get(doc);
        if (!id) throw new Error('could not realize virtual document because it has no id');
        // SaveController has committed the draft before calling this.
        tabMountKeys.set(id, virtualMountKey.current ?? id);
        if (virtualOpenDoc === doc) setVirtualOpenDoc(null);
        openDocument(id);
        setCurrentTab(id);
    };

    const openInitialExample = (id: string) => {
        getExampleDocument(id)
            .then(async (doc) => {
                setVirtualOpenDoc(doc);
            })
            .catch((err) => {
                console.error('error loading example ' + id, err);
                setError(err);
            })
            .finally(() => {
                setLoading(false);
            });
    };

    const loadOpenFromUrl = () => {
        const search = new URLSearchParams(location.search);
        setOpenFromUrl(search.get('open-url'));
    };
    const onCompleteOpenFromUrl = () => {
        // clear URL
        window.history.pushState(null, '', location.pathname);
        setOpenFromUrl(null);
    };
    const onOpenFromUrl = (doc: Document) => {
        setVirtualOpenDoc(doc);
        setCurrentTab(null);
    };

    useEffect(() => {
        // initial setup

        setLoading(true);
        storage
            .getOpenDocuments()
            .then(async (docs) => {
                const example = exampleFromSearch(location.search);
                if (example && !new URLSearchParams(location.search).has('open-url')) {
                    // A gallery link opens a virtual copy; existing work stays in its tabs.
                    setOpenDocs(docs);
                    setCurrentTab(null);
                    openInitialExample(example);
                } else if (!docs.length) {
                    if (await storage.hasAnySavedDocuments()) {
                        // user has documents already
                        setSidebarOpen(!isCompactSidebar());
                        setLoading(false);
                    } else {
                        // open default example
                        openInitialExample('default.toml');
                    }
                } else {
                    setLoading(false);
                    setOpenDocs(docs);
                    setCurrentTab(docs[docs.length - 1]);
                }

                loadOpenFromUrl();
            })
            .catch((err) => {
                setLoading(false);
                setError(err);
            });
    }, [storage]);

    useEffect(() => {
        const onPopState = () => {
            loadOpenFromUrl();
        };
        window.addEventListener('popstate', onPopState);
        return () => window.removeEventListener('popstate', onPopState);
    }, []);

    useEffect(() => {
        return listenForOriginMigration({
            storage,
            onImported: (ids) => {
                setOpenDocs((current) => [...new Set([...current, ...ids])]);
                if (ids.length) {
                    setVirtualOpenDoc(null);
                    setCurrentTab(ids[ids.length - 1]);
                }
                closeSidebarIfCompact();
            },
            confirm: (message, title, confirmLabel) =>
                showConfirm(message, { title, confirmLabel }),
            alert: (message, title) => showAlert(message, { title }),
        });
    }, [storage]);

    // close a document if it was deleted
    const onDeleteDocument = (event: CustomEvent) => {
        const doc = event.detail;
        if (openDocs.includes(doc)) {
            closeDocument(doc);
        }
    };
    useEffect(() => {
        storage.addEventListener('delete-document', onDeleteDocument as any);
        return () => storage.removeEventListener('delete-document', onDeleteDocument as any);
    }, [storage, onDeleteDocument]);

    // -----------------
    // MARK - tab states

    const tabStates = useMemo(() => new Map<string, TabState>(), []);
    const tabMountKeys = useMemo(() => new Map<string, string>(), []);
    const virtualMountKey = useRef<string | null>(null);

    const onFork = (oldId: string, newId: string) => {
        if (!tabMountKeys.has(oldId)) {
            // A virtual ID can collide too. Keep its mount key until it is realized.
            if (virtualOpenDoc && virtualIds.get(virtualOpenDoc) === oldId) {
                virtualIds.set(virtualOpenDoc, newId);
            }
            return;
        }
        tabMountKeys.set(newId, tabMountKeys.get(oldId)!);
        tabMountKeys.delete(oldId);
        setOpenDocs((current) => current.map((id) => (id === oldId ? newId : id)));
        setCurrentTab((current) => (current === oldId ? newId : current));
    };
    const [, setRenderTrigger] = useState(0);

    const tabRenderOrder = useMemo<string[]>(() => [], []);
    for (const doc of openDocs) {
        if (!tabRenderOrder.includes(doc)) tabRenderOrder.push(doc);
        if (!tabMountKeys.has(doc)) tabMountKeys.set(doc, nextDocumentId());
    }
    for (const item of [...tabRenderOrder]) {
        if (!openDocs.includes(item)) {
            tabRenderOrder.splice(tabRenderOrder.indexOf(item), 1);
            tabStates.delete(item);
            tabMountKeys.delete(item);
        }
    }

    const tabState =
        currentTab === null && virtualOpenDoc && virtualIds.has(virtualOpenDoc)
            ? tabStates.get(virtualIds.get(virtualOpenDoc)!)
            : tabStates.get(currentTab!);

    const requestClose = async (id: string) => {
        try {
            const state = tabStates.get(id);
            await state?.flush();
            closeDocument(state?.workId() ?? id, id);
        } catch (error) {
            await showAlert(
                `The tab stays open because its latest edits could not be saved. Retry saving or download the work.\n${String(
                    error
                )}`,
                { title: 'Couldn’t close this work safely' }
            );
        }
    };

    if (virtualOpenDoc && !virtualIds.has(virtualOpenDoc)) {
        const id = nextDocumentId();
        virtualIds.set(virtualOpenDoc, id);
        virtualMountKey.current = id;
    }

    // ------------------
    // MARK - tab actions

    const undo = () => tabState?.undo();
    const redo = () => tabState?.redo();
    const load = (doc: Document) => {
        setVirtualOpenDoc(doc);
        setCurrentTab(null);
        closeSidebarIfCompact();
    };
    const save = (format?: string) => {
        if (!tabState) return;
        const doc = tabState.save();
        downloadFile(serialize(doc, format), safeFileName(doc.title, format || 'toml'));
    };

    const requestCloseVirtual = async () => {
        const closing = virtualOpenDoc!;
        const id = virtualIds.get(closing)!;
        try {
            const state = tabStates.get(id);
            await state?.flush();
            await storage.removeOpenDocument(state?.workId() ?? id);
        } catch (error) {
            await showAlert(
                `The tab stays open because its latest edits could not be saved. Download the work or retry saving.\n${String(
                    error
                )}`,
                { title: 'Couldn’t close this work safely' }
            );
            return;
        }
        setVirtualOpenDoc((current) => (current === closing ? null : current));
        // A successful flush can realize a virtual work while this close awaits it.
        const savedId = virtualIds.get(closing) ?? id;
        setOpenDocs((current) => current.filter((doc) => doc !== savedId));
        setCurrentTab((current) =>
            current === null || current === savedId
                ? openDocs.filter((doc) => doc !== savedId).at(-1) ?? null
                : current
        );
        if (!openDocs.length) setSidebarOpen(!isCompactSidebar());
    };

    const newFile = () => {
        load(new Document());
    };
    const mobileTabs = [...openDocs, ...(virtualOpenDoc ? [null] : [])].map((id) => ({
        id,
        title:
            (id ? tabStates.get(id) : tabStates.get(virtualIds.get(virtualOpenDoc!)!))?.title ||
            'Untitled',
        active: currentTab === id,
        open: () => {
            setCurrentTab(id);
            closeSidebarIfCompact();
        },
        close: () => (id ? requestClose(id) : requestCloseVirtual()),
    }));

    if (loading) {
        return (
            <div role="application" className="application-frame is-loading">
                Loading
            </div>
        );
    }
    if (error) {
        return <StartupError error={error} storage={storage} />;
    }

    return (
        <StorageContext.Provider value={storage}>
            <div role="application" className="application-frame">
                <EditorViewWelcome />
                <header className="i-toolbar" role="toolbar">
                    <div className="i-buttons">
                        <ToolbarButton
                            aria-label={worksSidebarLabel(sidebarOpen)}
                            aria-expanded={sidebarOpen}
                            aria-controls={WORKS_SIDEBAR_ID}
                            title={worksSidebarLabel(sidebarOpen)}
                            className="is-icon i-drafts-button"
                            onClick={() => setSidebarOpen(!sidebarOpen)}
                        >
                            {sidebarOpen ? <SidebarActiveIcon /> : <SidebarIcon />}
                        </ToolbarButton>
                        <span className="i-desktop-tools">
                            <EditorViewSwitch view={view} />
                        </span>

                        <span className="i-section">File</span>

                        <ToolbarButton className="i-new-button" onClick={newFile}>
                            New work
                        </ToolbarButton>
                        <LoadButton onLoad={load} />
                        <SaveButton disabled={!tabState} onSave={save} />
                        <ToolbarButton
                            className="i-desktop-tools"
                            disabled={!tabState?.saveState}
                            onClick={() => tabState?.openHistory()}
                            title="See and restore earlier versions of this work"
                        >
                            history
                        </ToolbarButton>
                        <span className="i-spacer"></span>

                        <ToolbarButton
                            className="i-desktop-tools"
                            onClick={() => openHelp()}
                            title="Guides: styles and style packs, block settings, edit blocks in the chapter"
                        >
                            help
                        </ToolbarButton>
                        <ToolbarButton
                            aria-label="undo"
                            title="undo"
                            className="is-icon i-desktop-tools"
                            disabled={!tabState?.canUndo}
                            onClick={undo}
                        >
                            <UndoIcon />
                        </ToolbarButton>
                        <ToolbarButton
                            aria-label="redo"
                            title="redo"
                            className="is-icon i-desktop-tools"
                            disabled={!tabState?.canRedo}
                            onClick={redo}
                        >
                            <RedoIcon />
                        </ToolbarButton>
                    </div>
                    <div className="i-draft-strip">
                        <div className="application-tabs" role="tablist" aria-label="Open works">
                            {openDocs.map((doc) => (
                                <ToolbarTab
                                    active={currentTab === doc}
                                    state={tabStates.get(doc)}
                                    key={doc}
                                    id={doc}
                                    onOpen={() => {
                                        setCurrentTab(doc);
                                    }}
                                    onClose={() => void requestClose(doc)}
                                />
                            ))}
                            {virtualOpenDoc ? (
                                <ToolbarTab
                                    active={currentTab === null}
                                    state={tabStates.get(virtualIds.get(virtualOpenDoc)!)}
                                    id={null}
                                    virtual={virtualOpenDoc}
                                    onOpen={() => {
                                        setCurrentTab(null);
                                    }}
                                    onClose={requestCloseVirtual}
                                />
                            ) : null}
                        </div>
                        {tabState?.saveState ? (
                            <div className="i-draft-save">
                                <SaveStatus
                                    state={tabState.saveState}
                                    memoryOnly={!!isMemoryStorage}
                                    onOpenHistory={tabState.openHistory}
                                />
                            </div>
                        ) : null}
                    </div>

                    <MobileWorkTools
                        tabs={mobileTabs}
                        onNew={newFile}
                        onLoad={load}
                        onToggleSidebar={() => setSidebarOpen(!sidebarOpen)}
                        sidebarOpen={sidebarOpen}
                        view={view}
                        tab={tabState}
                        onDownload={save}
                        memoryOnly={!!isMemoryStorage}
                    />
                    {isMemoryStorage ? <MemoryStorageWarning error={storageError} /> : null}
                </header>
                <ContentSplit
                    sidebar={
                        <ApplicationSidebar
                            currentFile={currentTab}
                            onOpen={(id) => {
                                openDocument(id);
                                setCurrentTab(id);
                                closeSidebarIfCompact();
                            }}
                            onLoad={load}
                            fileActions={
                                <>
                                    <LoadButton
                                        variant="sidebar"
                                        onLoad={load}
                                        label="Import a file"
                                    />
                                    <button
                                        type="button"
                                        className="uikit-action"
                                        disabled={!tabState}
                                        onClick={() => save()}
                                    >
                                        Download work file
                                    </button>
                                </>
                            }
                            isMemoryStorage={isMemoryStorage}
                            liveWorks={() =>
                                new Map([...tabStates].map(([id, state]) => [id, state.save()]))
                            }
                            onImported={(ids) => {
                                setOpenDocs((current) => [...new Set([...current, ...ids])]);
                                if (ids.length) setCurrentTab(ids[ids.length - 1]);
                                closeSidebarIfCompact();
                            }}
                        />
                    }
                    sidebarOpen={sidebarOpen}
                    contents={
                        <>
                            {(tabRenderOrder as (string | null)[])
                                .concat(virtualOpenDoc ? [null] : [])
                                .map((tab) => (
                                    <ApplicationTab
                                        key={
                                            tab
                                                ? tabMountKeys.get(tab)
                                                : virtualMountKey.current ?? undefined
                                        }
                                        documentId={tab || undefined}
                                        virtual={tab ? undefined : virtualOpenDoc || undefined}
                                        realizeVirtual={tab ? undefined : realizeVirtual}
                                        onFork={onFork}
                                        initWithoutRender={shouldStartWithoutRender}
                                        isForeground={currentTab === tab}
                                        view={view}
                                        isMemoryStorage={!!isMemoryStorage}
                                        onUpdate={(state) => {
                                            tabStates.set(state.workId(), state);
                                            setRenderTrigger(Math.random());
                                        }}
                                    />
                                ))}
                            {!tabRenderOrder.length && !virtualOpenDoc ? (
                                <NoOpenDocument
                                    onNew={newFile}
                                    onLoad={load}
                                    onOpenWorks={() => setSidebarOpen(true)}
                                />
                            ) : null}
                        </>
                    }
                />
                {openFromUrl ? (
                    <OpenFromUrl
                        url={openFromUrl}
                        onOpen={onOpenFromUrl}
                        onComplete={onCompleteOpenFromUrl}
                    />
                ) : null}
            </div>
        </StorageContext.Provider>
    );
}

function OpenFromUrl({
    url,
    onOpen,
    onComplete,
}: {
    url: string;
    onOpen: (doc: Document) => void;
    onComplete: () => void;
}) {
    const parsedUrl = useMemo(() => {
        try {
            return new URL(url);
        } catch {
            return null;
        }
    }, [url]);

    const open = () => {
        return fetchRemoteText(url, 'Opening this document').then((source) => {
            onOpen(deserialize(source));
            onComplete();
        });
    };

    let contents;
    if (parsedUrl) {
        contents = (
            <div className="i-dialog-contents i-valid-url">
                <h1 className="i-title">
                    Do you want to open this document from {parsedUrl.hostname}?
                </h1>
                <div className="i-url">{parsedUrl.href}</div>
                <div className="i-actions">
                    <Button run={onComplete}>cancel</Button>
                    <Button primary run={open}>
                        open
                    </Button>
                </div>
            </div>
        );
    } else {
        contents = (
            <div className="i-dialog-contents i-invalid-url">
                <h1 className="i-title">Open URL</h1>
                <div className="i-description">The provided URL is invalid.</div>
                <div className="i-url">{url}</div>
                <div className="i-actions">
                    <Button run={onComplete}>ok</Button>
                </div>
            </div>
        );
    }

    return (
        <div className="application-open-from-url">
            <DirPopover
                anchor={[window.innerWidth / 2, 0]}
                anchorBias="above"
                open
                onClose={() => {}}
            >
                {contents}
            </DirPopover>
        </div>
    );
}

class ContentSplit extends PureComponent<ContentSplit.Props> {
    node = createRef<HTMLDivElement>();
    sidebarWasEverOpen = this.props.sidebarOpen;

    getSnapshotBeforeUpdate(prevProps: ContentSplit.Props) {
        if (!isCompactSidebar() && prevProps.sidebarOpen !== this.props.sidebarOpen) {
            const node = this.node.current;
            if (!node) return;
            const contents = node.children[1];
            return contents.getBoundingClientRect();
        }
        return null;
    }

    componentDidUpdate(_prevProps: ContentSplit.Props, _prevState: {}, snapshot?: DOMRect) {
        if (snapshot) {
            const node = this.node.current;
            if (!node) return;
            if (shouldReduceMotion()) return;

            const contents = node.children[1];
            const newRect = contents.getBoundingClientRect();

            for (const anim of node.getAnimations()) anim.cancel();
            node.animate(
                [
                    { transform: `translateX(${(snapshot.left - newRect.left) / 3}px)` },
                    { transform: 'translateX(0)' },
                ],
                {
                    duration: 300,
                    easing: 'cubic-bezier(0, 0, 0, 1)',
                }
            );
        }
    }

    render() {
        if (this.props.sidebarOpen) this.sidebarWasEverOpen = true;

        return (
            <div
                className={'i-content-split' + (this.props.sidebarOpen ? ' has-open-sidebar' : '')}
                ref={this.node}
            >
                <aside
                    id={WORKS_SIDEBAR_ID}
                    aria-label="Works and settings"
                    className={'i-sidebar' + (this.props.sidebarOpen ? ' is-open' : '')}
                >
                    {this.sidebarWasEverOpen ? this.props.sidebar : null}
                </aside>
                <div className="i-contents">{this.props.contents}</div>
            </div>
        );
    }
}

namespace ContentSplit {
    export interface Props {
        sidebar: React.ReactNode;
        sidebarOpen: boolean;
        contents: React.ReactNode;
    }
}

const ToolbarButton = forwardRef<HTMLButtonElement, React.ButtonHTMLAttributes<HTMLButtonElement>>(
    ({ children, className, ...extra }: React.ButtonHTMLAttributes<HTMLButtonElement>, ref) => {
        return (
            <button ref={ref} className={'i-toolbar-button ' + (className || '')} {...extra}>
                {children}
            </button>
        );
    }
);

function MobileWorkTools({
    tabs,
    onNew,
    onLoad,
    onToggleSidebar,
    sidebarOpen,
    view,
    tab,
    onDownload,
    memoryOnly,
}: {
    tabs: { id: string | null; title: string; active: boolean; open(): void; close(): void }[];
    onNew(): void;
    onLoad(doc: Document): void;
    onToggleSidebar(): void;
    sidebarOpen: boolean;
    view: EditorView;
    tab?: TabState;
    onDownload(format?: string): void;
    memoryOnly: boolean;
}) {
    return (
        <div className="compact-draft-tools">
            <button
                type="button"
                className="compact-trigger i-works-sidebar-toggle"
                aria-label={worksSidebarLabel(sidebarOpen)}
                aria-expanded={sidebarOpen}
                aria-controls={WORKS_SIDEBAR_ID}
                title={worksSidebarLabel(sidebarOpen)}
                onClick={onToggleSidebar}
            >
                <span aria-hidden="true">
                    {sidebarOpen ? <SidebarActiveIcon /> : <SidebarIcon />}
                </span>
            </button>
            <CompactPopover
                label="Works"
                create={{ name: 'work', run: onNew }}
                value={tabs.find((entry) => entry.active)?.title ?? 'No work open'}
                caption={
                    tab?.saveState && <SaveCaption state={tab.saveState} memoryOnly={memoryOnly} />
                }
            >
                {(close) => (
                    <>
                        {tabs.map((entry) => (
                            <div className="i-action-row" key={entry.id ?? 'virtual'}>
                                <CompactChoice
                                    current={entry.active}
                                    onClick={() => close(entry.open)}
                                >
                                    {entry.title}
                                </CompactChoice>
                                <CompactChoice
                                    aria-label={'Close work tab: ' + entry.title}
                                    onClick={() => close(entry.close)}
                                >
                                    Close
                                </CompactChoice>
                            </div>
                        ))}
                    </>
                )}
            </CompactPopover>
            <CompactPopover label="More work actions" buttonText="More">
                {(close) => (
                    <>
                        <LoadButton
                            onLoad={onLoad}
                            label="Import a file"
                            onChoose={() => close()}
                        />
                        <CompactChoice disabled={!tab} onClick={() => close(() => onDownload())}>
                            Download work file
                        </CompactChoice>
                        <CompactChoice
                            disabled={!tab?.saveState}
                            onClick={() => close(tab?.openHistory)}
                        >
                            Version history
                        </CompactChoice>
                        <CompactChoice disabled={!tab?.canUndo} onClick={() => close(tab?.undo)}>
                            Undo
                        </CompactChoice>
                        <CompactChoice disabled={!tab?.canRedo} onClick={() => close(tab?.redo)}>
                            Redo
                        </CompactChoice>
                        <CompactChoice onClick={() => close(openHelp)}>Help</CompactChoice>
                        <EditorViewSwitch view={view} />
                        {memoryOnly && (
                            <p>Browser storage is unavailable. Download your work to keep it.</p>
                        )}
                    </>
                )}
            </CompactPopover>
        </div>
    );
}

function LoadButton({
    onLoad,
    label,
    onChoose,
    variant = 'toolbar',
}: {
    onLoad: (doc: Document) => void;
    label?: string;
    onChoose?(): void;
    variant?: 'toolbar' | 'sidebar';
}) {
    const [hoveringWithFile, setHoveringWithFile] = useState(false);

    const loadFile = (file: File) => {
        return new Promise<void>((resolve, reject) => {
            const reader = new FileReader();
            reader.addEventListener('load', () => {
                try {
                    onLoad(deserialize(reader.result as string));
                    resolve();
                } catch (err) {
                    reject(new Error(`could not load file\n\n${err}`));
                }
            });
            reader.addEventListener('error', () => {
                reject(new Error(`could not read file\n\n${reader.error}`));
            });
            reader.readAsText(file);
        });
    };

    const onLoadDragEnter = () => {
        setHoveringWithFile(true);
    };
    const onLoadDragLeave = () => {
        setHoveringWithFile(false);
    };
    const onLoadDragOver = (e: React.DragEvent) => {
        e.preventDefault();
    };
    const load = () => {
        const input = window.document.createElement('input');
        input.type = 'file';
        input.accept = 'application/json,.pchost,.toml';
        input.click();
        onChoose?.();
        input.addEventListener('change', () => {
            const file = input.files![0];
            if (!file) {
                return;
            }

            loadFile(file).catch((err) => {
                showAlert(String(err), { title: 'Couldn’t load the file' });
            });
        });
    };

    const onLoadDrop = async (e: React.DragEvent) => {
        setHoveringWithFile(false);
        e.preventDefault();

        let didRead = false;
        let errors: unknown[] = [];
        for (let i = 0; i < e.dataTransfer!.items.length; i++) {
            const item = e.dataTransfer!.items[i];

            if (item.kind === 'file') {
                try {
                    await loadFile(item.getAsFile()!);
                    didRead = true;
                    break;
                } catch (err) {
                    errors.push(err);
                }
            } else if (item.kind === 'string') {
                try {
                    const asString = await new Promise<string>((resolve) => {
                        item.getAsString(resolve);
                    });

                    onLoad(deserialize(asString));
                    didRead = true;
                    break;
                } catch (err) {
                    errors.push(new Error(`could not load data\n\n${err}`));
                }
            }
        }

        if (!didRead) {
            showAlert(errors.join('\n\n'), { title: 'Couldn’t load that' });
        }
    };

    const ImportButton = variant === 'sidebar' ? 'button' : ToolbarButton;
    const className =
        (variant === 'sidebar' ? 'uikit-action' : '') +
        (hoveringWithFile ? ' is-drop-highlighted' : '');
    return (
        <ImportButton
            type="button"
            className={className}
            onDragEnter={onLoadDragEnter}
            onDragLeave={onLoadDragLeave}
            onDragOver={onLoadDragOver}
            onDrop={onLoadDrop}
            onClick={load}
        >
            {label ?? 'load'}
        </ImportButton>
    );
}

function SaveButton({
    disabled,
    onSave,
}: {
    disabled: boolean;
    onSave: (format?: string) => void;
}) {
    const optHeld = useOptHeld();
    const [isMouseOver, setMouseOver] = useState(false);
    const [formatPickerOpen, setFormatPickerOpen] = useState(false);

    const save = (e: React.MouseEvent) => {
        if (e.altKey) {
            setFormatPickerOpen(true);
        } else {
            onSave();
        }
    };
    const saveAs = (format: string) => {
        onSave(format);
        setFormatPickerOpen(false);
    };

    const onMouseOver = () => setMouseOver(true);
    const onMouseOut = () => setMouseOver(false);
    const button = useRef<HTMLButtonElement>(null);

    return (
        <>
            <ToolbarButton
                ref={button}
                className="i-desktop-tools"
                disabled={disabled}
                onClick={save}
                onMouseOver={onMouseOver}
                onMouseOut={onMouseOut}
                title="Download this work as a file (Alt-click to choose the format)"
            >
                {isMouseOver && optHeld ? 'download…' : 'download'}
            </ToolbarButton>
            <DirPopover
                anchor={button.current}
                open={formatPickerOpen}
                onClose={() => setFormatPickerOpen(false)}
            >
                <h1 className="i-save-formats-title">Pick Format</h1>
                <ul className="i-save-formats">
                    <li>
                        <button onClick={() => saveAs('json')}>JSON</button>
                    </li>
                    <li>
                        <button onClick={() => saveAs('pchost')}>PChost</button>
                    </li>
                    <li>
                        <button onClick={() => saveAs('toml')}>TOML</button>
                    </li>
                </ul>
            </DirPopover>
        </>
    );
}

function ToolbarTab({
    active,
    state,
    id,
    virtual,
    onOpen,
    onClose,
}: {
    active: boolean;
    state?: TabState;
    id: string | null;
    virtual?: Document;
    onOpen: () => void;
    onClose: () => void;
}) {
    const controlsId = virtual ? 'application-tab-virtual' : `application-tab-doc-${id}`;

    let tabTitle = 'Work';
    if (state) {
        tabTitle = state.title || 'Untitled';
    }

    return (
        <div
            onClick={onOpen}
            onPointerDown={onOpen}
            className={'i-tab' + (active ? ' is-active' : '')}
        >
            <div
                className="i-tab-interactable"
                tabIndex={0}
                role="tab"
                aria-selected={active}
                aria-controls={controlsId}
            >
                <span className="i-title">
                    {virtual ? <span className="i-virtual-title">{tabTitle}</span> : tabTitle}
                </span>
            </div>
            <button
                className="i-close"
                onClick={(e) => {
                    e.stopPropagation();
                    onClose();
                }}
                onPointerDown={(e) => {
                    e.stopPropagation();
                }}
                aria-label={`close tab “${tabTitle}”`}
                title={`close tab “${tabTitle}”`}
            ></button>
        </div>
    );
}

function useDocument(documentId?: string, virtual?: Document): [boolean, any, Document | null] {
    const storage = useContext(StorageContext);

    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<any>(null);
    const [document, setDocument] = useState<Document | null>(null);
    useEffect(() => {
        // A tab's mount key changes when a different work opens, but not when its
        // live work is first saved or forked to a conflict copy. Keep its editor.
        if (document) return;
        let cancelled = false;
        setLoading(true);
        void (async () => {
            const doc = virtual ?? (documentId ? await storage.getDocument(documentId) : null);
            if (!doc) throw new Error('This work was not found in browser storage.');
            await doc.ensureSharedStyles();
            if (!cancelled) setDocument(doc);
        })()
            .catch((err) => {
                if (!cancelled) setError(err);
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, [documentId, virtual, storage]);

    return [loading, error, document];
}

function ApplicationTab({
    documentId,
    realizeVirtual,
    onFork,
    virtual,
    isForeground,
    initWithoutRender,
    view,
    onUpdate,
    isMemoryStorage,
}: {
    documentId?: string;
    realizeVirtual?: (doc: Document) => void;
    onFork(previousId: string, copyId: string): void;
    virtual?: Document;
    isForeground: boolean;
    initWithoutRender: boolean;
    view: EditorView;
    onUpdate: (state: TabState) => void;
    isMemoryStorage: boolean;
}) {
    const storage = useContext(StorageContext);
    const [loading, error, document] = useDocument(documentId, virtual);

    const tabNode = useRef<HTMLDivElement>(null);
    useEffect(() => {
        // inert appears to not be supported by react
        if (tabNode.current) (tabNode.current as any).inert = !isForeground;
    }, [isForeground]);

    const activeRef = useRef(isForeground);
    activeRef.current = isForeground;
    const realizeRef = useRef(realizeVirtual);
    realizeRef.current = realizeVirtual;
    const onForkRef = useRef(onFork);
    onForkRef.current = onFork;
    const [controller, setController] = useState<SaveController | null>(null);
    const controllerRef = useRef<SaveController | null>(null);
    const [saveState, setSaveState] = useState<SaveState | null>(null);
    const [historyOpen, setHistoryOpen] = useState(false);
    useEffect(() => {
        if (!document) return;
        const id = documentId ?? virtualIds.get(document);
        if (!id) return;
        const writer = new SaveController(storage, id, document, {
            persisted: !!documentId,
            isActive: () =>
                activeRef.current &&
                window.document.visibilityState === 'visible' &&
                window.document.hasFocus(),
            onState: setSaveState,
            onSaved: () => realizeRef.current?.(document),
            onCopy: (previousId, copyId) => onForkRef.current(previousId, copyId),
        });
        setController(writer);
        controllerRef.current = writer;
        setSaveState(writer.state);
        const boundary = () => {
            writer.tick();
            void writer.flush().catch(() => {});
            void writer.checkpoint(true).catch(() => {});
        };
        const beforeUnload = (event: BeforeUnloadEvent) => {
            boundary();
            if (
                writer.state.status !== 'unsaved' &&
                (isMemoryStorage || writer.state.status !== 'saved')
            ) {
                event.preventDefault();
                event.returnValue = '';
            }
        };
        window.document.addEventListener('visibilitychange', boundary);
        window.addEventListener('blur', boundary);
        window.addEventListener('pagehide', boundary);
        window.addEventListener('beforeunload', beforeUnload);
        return () => {
            window.document.removeEventListener('visibilitychange', boundary);
            window.removeEventListener('blur', boundary);
            window.removeEventListener('pagehide', boundary);
            window.removeEventListener('beforeunload', beforeUnload);
            writer.dispose();
        };
    }, [document, storage, isMemoryStorage]);
    useEffect(() => {
        if (!isForeground && controller) {
            controller.tick();
            void controller.flush().catch(() => {});
            void controller.checkpoint(true).catch(() => {});
        }
    }, [isForeground, controller]);

    const update = () => {
        if (!document) return;
        onUpdate({
            canUndo: document.canUndo,
            canRedo: document.canRedo,
            undo: () => document.undo(),
            redo: () => document.redo(),
            save: () => document,
            flush: () => controllerRef.current?.flush() ?? Promise.resolve(),
            workId: () => controllerRef.current?.workId ?? documentId ?? virtualIds.get(document)!,
            title: document.title,
            saveState,
            openHistory: () => setHistoryOpen(true),
        });
    };

    useEffect(() => {
        if (document) {
            update();
            document.addEventListener('change', update);
            return () => document.removeEventListener('change', update);
        }
    }, [document, saveState]);

    let contents = null;
    if (!loading && error) {
        contents = (
            <div className="i-contents is-error">
                <p>{error.toString()}</p>
                {error.source ? (
                    <>
                        <p>The source file is shown below</p>
                        <pre>
                            {error.source.split('\n').map((line: string, i: number) => (
                                <div className="i-line" key={i}>
                                    <div className="i-gutter">{i + 1}</div>
                                    <div className="i-contents">{line}</div>
                                </div>
                            ))}
                        </pre>
                    </>
                ) : null}
            </div>
        );
    } else if (loading || document) {
        contents = (
            <div
                className={
                    'i-contents' +
                    (saveState?.error || saveState?.recoveryError || saveState?.conflict
                        ? ' has-save-banner'
                        : '')
                }
            >
                {document && controller && saveState && (
                    <>
                        <SaveErrorBanner
                            state={saveState}
                            controller={controller}
                            work={document}
                        />
                        <VersionHistory
                            open={historyOpen}
                            onClose={() => setHistoryOpen(false)}
                            state={saveState}
                            controller={controller}
                            memoryOnly={isMemoryStorage}
                        />
                    </>
                )}
                {document ? (
                    <div className="saved-work-editor">
                        <Eo3
                            document={document}
                            initWithoutRender={initWithoutRender}
                            view={view}
                        />
                    </div>
                ) : null}
                {loading ? (
                    <div className="i-loading">
                        <div className="i-loading-contents">
                            <div className="i-loading-icon" />
                            <div className="i-loading-label">Loading</div>
                        </div>
                    </div>
                ) : null}
            </div>
        );
    }

    return (
        <div
            id={virtual ? 'application-tab-virtual' : `application-tab-doc-${documentId}`}
            aria-expanded={isForeground}
            aria-hidden={!isForeground}
            className={'application-tab' + (isForeground ? ' is-foreground' : ' is-background')}
            ref={tabNode}
            onKeyDownCapture={() => controller?.activity()}
            onPointerDownCapture={() => controller?.activity()}
        >
            {contents}
        </div>
    );
}

function NoOpenDocument({
    onNew,
    onLoad,
    onOpenWorks,
}: {
    onNew(): void;
    onLoad(doc: Document): void;
    onOpenWorks(): void;
}) {
    return (
        <div className="application-no-open-document">
            <div className="i-contents">
                <img
                    src={new URL('../../assets/no-data.svg', import.meta.url).toString()}
                    alt=""
                    draggable={false}
                />
                <h2>No work open</h2>
                <p>Start writing, import a work file, or return to your saved work.</p>
                <div className="i-start-actions">
                    <button type="button" className="is-primary" onClick={onNew}>
                        New work
                    </button>
                    <LoadButton onLoad={onLoad} label="Import a file" />
                    <button type="button" onClick={onOpenWorks}>
                        Open saved works
                    </button>
                </div>
            </div>
        </div>
    );
}

function MemoryStorageWarning({ error }: { error?: Error }) {
    const button = useRef<HTMLButtonElement>(null);
    const [popoverOpen, setPopoverOpen] = useState(false);

    return (
        <>
            <button
                className="i-memory-storage-warning"
                ref={button}
                onClick={() => setPopoverOpen(true)}
            >
                browser storage unavailable
            </button>
            <DirPopover
                open={popoverOpen}
                onClose={() => setPopoverOpen(false)}
                anchor={button.current}
            >
                <div className="i-memory-storage-warning-details">
                    <div className="i-title">IndexedDB Storage could not be initialized</div>
                    <div className="i-subtitle">
                        Your open works will disappear when you close this tab.
                    </div>
                    <div className="i-error-title">
                        Storage initialization failed because of the following error:
                    </div>
                    <pre className="i-error">
                        {error ? error.toString() : '???'}
                        {'\n'}
                        {error?.stack}
                    </pre>
                </div>
            </DirPopover>
        </>
    );
}
