import { Eo3 } from './eo3';
import { Document } from '../document';
import { StorageContext } from '../storage-context';
import React, {
    createRef,
    PureComponent,
    useCallback,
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
import { shouldReduceMotion } from '../uikit/animation';
import { DirPopover } from '../uikit/dir-popover';
import { Button } from '../uikit/button';
import { showAlert, showConfirm } from './dialogs';
import { exampleFromSearch } from '../storage/example-link';
import { listenForOriginMigration } from '../storage/origin-migration';
import { SaveController, SaveState } from '../storage/save-controller';
import { downloadFile, safeFileName } from '../util/download';
import { SaveCaption, SaveErrorBanner, VersionHistory } from './components/save-recovery';
import { EditorView, EditorViewWelcome, useEditorView } from './editor-view';
import { LoadButton, pickWorkFile } from './load-file';
import { isCompact, Shell, ShellContext, ShellSlotName, useCompact } from './shell';
import { StartupError } from './startup-error';
import { StatusBar } from './status-bar';
import { TitleBar, TitleBarTab } from './title-bar';
import { WorksList } from './works-list';
import { useI18n } from '../i18n';
import { localizeVersionError } from '../storage/versions/localize-error';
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

    const currentExampleRef = useRef<{
        id: string;
        doc: Document | null;
        locale: string;
        request: number;
    } | null>(null);

    const [openFromUrl, setOpenFromUrl] = useState<string | null>(null);

    const [sidebarOpen, setSidebarOpen] = useState(window.innerWidth > 1400);
    const view = useEditorView();
    const { t, locale } = useI18n();
    const compact = useCompact();
    // On phones the sidebar and editor take turns in the content pane, so a window that shrinks
    // to that size goes back to the editor.
    useEffect(() => {
        if (compact) setSidebarOpen(false);
    }, [compact]);
    const closeSidebarIfCompact = () => {
        if (isCompact()) setSidebarOpen(false);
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
        if (!newOpenDocs.length && !virtualOpenDoc) setSidebarOpen(!isCompact());
    };

    const realizeVirtual = (doc: Document) => {
        const id = virtualIds.get(doc);
        if (!id) throw new Error('could not realize virtual document because it has no id');
        // SaveController has committed the draft before calling this.
        tabMountKeys.set(id, virtualMountKey.current ?? id);
        if (virtualOpenDoc === doc) {
            currentExampleRef.current = null;
            setVirtualOpenDoc(null);
        }
        openDocument(id);
        setCurrentTab(id);
    };

    const openInitialExample = (id: string) => {
        const example = {
            id,
            doc: null as Document | null,
            locale,
            request: 0,
        };

        currentExampleRef.current = example;

        getExampleDocument(id, locale)
            .then((doc) => {
                if (currentExampleRef.current !== example) return;

                example.doc = doc;
                setVirtualOpenDoc(doc);
            })
            .catch((err) => {
                if (currentExampleRef.current !== example) return;

                console.error('error loading example ' + id, err);
                setError(err);
            })
            .finally(() => {
                if (currentExampleRef.current === example) {
                    setLoading(false);
                }
            });
    };

    useEffect(() => {
        const example = currentExampleRef.current;

        if (!example || !virtualOpenDoc || example.doc !== virtualOpenDoc) {
            return;
        }

        // Stop automatic language switching after the user edits the example.
        if (virtualOpenDoc.history.length > 1) {
            currentExampleRef.current = null;
            return;
        }

        if (example.locale === locale) return;

        example.locale = locale;
        const request = ++example.request;

        getExampleDocument(example.id, locale)
            .then((doc) => {
                if (
                    currentExampleRef.current !== example ||
                    example.request !== request ||
                    example.doc !== virtualOpenDoc
                ) {
                    return;
                }

                // The user may have edited the document while it was loading.
                if (virtualOpenDoc.history.length > 1) {
                    currentExampleRef.current = null;
                    return;
                }

                // Preserve the virtual document ID.
                const virtualId = virtualIds.get(virtualOpenDoc);
                if (virtualId) virtualIds.set(doc, virtualId);

                example.doc = doc;
                setVirtualOpenDoc(doc);
            })
            .catch((err) => {
                if (currentExampleRef.current === example && example.request === request) {
                    console.error('error switching example language', err);
                }
            });
    }, [virtualOpenDoc, locale]);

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
        currentExampleRef.current = null;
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
                        setSidebarOpen(!isCompact());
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
            await showAlert(t('tabs.close.error.retryOrDownload', { error: String(error) }), {
                title: t('tabs.close.error.title'),
            });
        }
    };

    if (virtualOpenDoc && !virtualIds.has(virtualOpenDoc)) {
        const id = nextDocumentId();
        virtualIds.set(virtualOpenDoc, id);
        virtualMountKey.current = id;
    }

    // ------------------
    // MARK - tab actions

    const load = (doc: Document) => {
        currentExampleRef.current = null;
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
            await showAlert(t('tabs.close.error.virtual', { error: String(error) }), {
                title: t('tabs.close.error.title'),
            });
            return;
        }
        if (currentExampleRef.current?.doc === closing) {
            currentExampleRef.current = null;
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
        if (!openDocs.length) setSidebarOpen(!isCompact());
    };

    const newFile = () => {
        load(new Document());
    };
    const tabs: TitleBarTab[] = [...openDocs, ...(virtualOpenDoc ? [null] : [])].map((id) => ({
        id,
        title:
            (id ? tabStates.get(id) : tabStates.get(virtualIds.get(virtualOpenDoc!)!))?.title ||
            t('tabs.untitled'),
        active: currentTab === id,
        open: () => {
            setCurrentTab(id);
            closeSidebarIfCompact();
        },
        close: () => void (id ? requestClose(id) : requestCloseVirtual()),
    }));

    /** Renames a work, open or not; null is the open work that isn't saved yet. */
    const rename = async (id: string | null, title: string) => {
        const state = id === null ? tabState : tabStates.get(id);
        if (state) {
            state.save().setTitle(title);
            return;
        }
        const doc = await storage.getDocument(id!);
        if (!doc) return;
        doc.setTitle(title);
        await storage.saveDocument(id!, doc);
    };

    // -----------
    // MARK - shell

    const [slots, setSlots] = useState<Shell['slots']>({});
    const slotRefs = useRef<Partial<Record<ShellSlotName, (node: HTMLElement | null) => void>>>({});
    const slotRef = (name: ShellSlotName) =>
        (slotRefs.current[name] ??= (node) =>
            setSlots((current) =>
                (current[name] ?? null) === node ? current : { ...current, [name]: node }
            ));

    const saveRef = useRef(save);
    saveRef.current = save;
    const downloadWork = useCallback((format?: string) => saveRef.current(format), []);
    const closeSidebarOnPhone = useCallback(() => {
        if (isCompact()) setSidebarOpen(false);
    }, []);
    const saveState = tabState?.saveState ?? null;
    const shell = useMemo<Shell>(
        () => ({
            slots,
            saveCaption: saveState && (
                <SaveCaption state={saveState} memoryOnly={!!isMemoryStorage} />
            ),
            downloadWork,
            closeSidebarIfCompact: closeSidebarOnPhone,
        }),
        [slots, saveState, isMemoryStorage]
    );

    if (loading) {
        return (
            <div role="application" className="application-frame is-loading">
                {t('app.loading')}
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
                <TitleBar
                    compact={compact}
                    sidebarId={WORKS_SIDEBAR_ID}
                    sidebarOpen={sidebarOpen}
                    onToggleSidebar={() => setSidebarOpen(!sidebarOpen)}
                    tabs={tabs}
                    onNew={newFile}
                    onImportFile={() => pickWorkFile(load, t)}
                    onDownload={() => save()}
                    view={view}
                    work={tabState}
                    memoryOnly={!!isMemoryStorage}
                    storageError={storageError}
                    slotRef={slotRef}
                />
                <ContentSplit
                    sidebar={
                        <ApplicationSidebar
                            works={
                                <WorksList
                                    current={
                                        tabState ? { id: currentTab, title: tabState.title } : null
                                    }
                                    openTitles={
                                        new Map(
                                            [...tabStates].map(([id, state]) => [id, state.title])
                                        )
                                    }
                                    onOpen={(id) => {
                                        openDocument(id);
                                        setCurrentTab(id);
                                        closeSidebarIfCompact();
                                    }}
                                    onRename={rename}
                                    onDownload={() => save()}
                                    chapters={<div ref={slotRef('chapters')} />}
                                />
                            }
                            onNew={newFile}
                            onImportFile={() => pickWorkFile(load, t)}
                            onLoad={(doc, id) => {
                                currentExampleRef.current = {
                                    id,
                                    doc,
                                    locale,
                                    request: 0,
                                };
                                setVirtualOpenDoc(doc);
                                setCurrentTab(null);
                                closeSidebarIfCompact();
                            }}
                            fileActions={
                                <>
                                    <LoadButton
                                        className="uikit-action"
                                        onLoad={load}
                                        label={t('sidebar.importFileButton')}
                                    />
                                    <button
                                        type="button"
                                        className="uikit-action"
                                        disabled={!tabState}
                                        onClick={() => save()}
                                    >
                                        {t('sidebar.downloadWorkFile')}
                                    </button>
                                </>
                            }
                            isMemoryStorage={isMemoryStorage}
                            liveWorks={() =>
                                new Map([...tabStates].map(([id, state]) => [id, state.save()]))
                            }
                            onImported={(ids) => {
                                setOpenDocs((current) => [...new Set([...current, ...ids])]);
                                if (ids.length) currentExampleRef.current = null;
                                if (ids.length) setCurrentTab(ids[ids.length - 1]);
                                closeSidebarIfCompact();
                            }}
                        />
                    }
                    sidebarOpen={sidebarOpen}
                    sidebarLabel={t('sidebar.landmark')}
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
                                        shell={shell}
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
                {!compact && <StatusBar slotRef={slotRef} />}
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

    const { t } = useI18n();

    const open = () => {
        return fetchRemoteText(url, 'Opening this document').then((source) => {
            try {
                onOpen(deserialize(source));
                onComplete();
            } catch (err) {
                const localizedError = localizeVersionError(err, t);
                throw new Error(localizedError ?? String(err));
            }
        });
    };

    let contents;
    if (parsedUrl) {
        contents = (
            <div className="i-dialog-contents i-valid-url">
                <h1 className="i-title">
                    {t('openUrl.confirm', { hostname: parsedUrl.hostname })}
                </h1>
                <div className="i-url">{parsedUrl.href}</div>
                <div className="i-actions">
                    <Button run={onComplete}>{t('common.cancel')}</Button>
                    <Button primary run={open}>
                        {t('common.open')}
                    </Button>
                </div>
            </div>
        );
    } else {
        contents = (
            <div className="i-dialog-contents i-invalid-url">
                <h1 className="i-title">{t('openUrl.title')}</h1>
                <div className="i-description">{t('openUrl.invalid')}</div>
                <div className="i-url">{url}</div>
                <div className="i-actions">
                    <Button run={onComplete}>{t('common.ok')}</Button>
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
        if (!isCompact() && prevProps.sidebarOpen !== this.props.sidebarOpen) {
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
                    aria-label={this.props.sidebarLabel}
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
        sidebarLabel: string;
        contents: React.ReactNode;
    }
}

function useDocument(documentId?: string, virtual?: Document): [boolean, any, Document | null] {
    const storage = useContext(StorageContext);

    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<any>(null);
    const [document, setDocument] = useState<Document | null>(null);

    useEffect(() => {
        // A tab's mount key changes when a different work opens, but not when its
        // live work is first saved or forked to a conflict copy. Keep its editor.
        if (document && (!virtual || document === virtual)) return;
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
    shell,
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
    shell: Shell;
    onUpdate: (state: TabState) => void;
    isMemoryStorage: boolean;
}) {
    const storage = useContext(StorageContext);
    const { t } = useI18n();
    const tRef = useRef(t);
    tRef.current = t;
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
            t: (key, values) => tRef.current(key, values),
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
                        <p>{t('app.sourceFileBelow')}</p>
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
                        <ShellContext.Provider value={isForeground ? shell : null}>
                            <Eo3
                                document={document}
                                initWithoutRender={initWithoutRender}
                                view={view}
                            />
                        </ShellContext.Provider>
                    </div>
                ) : null}
                {loading ? (
                    <div className="i-loading">
                        <div className="i-loading-contents">
                            <div className="i-loading-icon" />
                            <div className="i-loading-label">{t('app.loading')}</div>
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
    const { t } = useI18n();

    return (
        <div className="application-no-open-document">
            <div className="i-contents">
                <img
                    src={new URL('../../assets/no-data.svg', import.meta.url).toString()}
                    alt=""
                    draggable={false}
                />
                <h2>{t('titleBar.noWorkOpen')}</h2>
                <p>{t('empty.description')}</p>
                <div className="i-start-actions">
                    <button type="button" className="is-primary" onClick={onNew}>
                        {t('sidebar.newWork')}
                    </button>
                    <LoadButton onLoad={onLoad} label={t('sidebar.importFileButton')} />
                    <button type="button" onClick={onOpenWorks}>
                        {t('empty.openWorks')}
                    </button>
                </div>
            </div>
        </div>
    );
}
