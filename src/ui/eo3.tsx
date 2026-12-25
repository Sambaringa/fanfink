import { createRef, lazy, PureComponent, Suspense } from 'react';
import { SplitPanel } from './components/split-panel';
import { ModuleList, type ModuleListHandle } from './components/module-list';
import { partListing, revealSimpleItem, SimpleEditor } from './components/simple-editor';
import { setEditorView, type EditorView } from './editor-view';
import { listed, type ListScope } from './node-reach';
import { ChapterList } from './components/chapter-list';
import { PhoneChapterTitle } from './components/compact-chapter-picker';
import { LineIcon, type LineIconName } from './components/icons';
import type { MenuEntry } from './components/action-menu';
import type { ModuleGraph, EdgeId } from './components/module-graph';
import { Preview } from './components/preview';
import { COMPACT_QUERY, ShellSlot } from './shell';
import { Document, ModuleId, RenderOutput, RenderState } from '../document';
import { RenderContext } from './render-context';
import { EditorCanvasContext, type EditorCanvasContextValue } from './editor-canvas-context';
import { collectPartLiveCss, ensurePieceCssInDocument } from '../editor/work-styles';
import type { CssPiece } from '../editor/css-pieces';
import { renderInputs, sameRenderInputs } from './render-inputs';
import { SiteTargetProvider } from '../targets/context';
import './eo3.scss';
import { useI18n } from '../i18n/context';

interface Eo3State {
    render: RenderState;
    clickToRender: boolean;
    /** With Live Update off: the work changed since the render on screen. */
    stale: boolean;
    selected: ModuleId | EdgeId | null;
    /** The part shown in the post preview; null = the first part. */
    partId: string | null;
    /** Parts whose output was copied this session; unmarked ones get a reminder. */
    copiedParts: string[];
    /** Posted parts whose output differs from what was posted. */
    changedParts: string[];
    /** Phone-sized viewport: show one pane at a time instead of split panels. */
    compact: boolean;
    /** The phone's bottom bar, for the page's writing tools. */
    phoneTools: HTMLDivElement | null;
    /** The pane a phone shows in the nodes view; the other views have one each. */
    nodesPane: CompactPane;
    /** Which nodes the nodes view lists. */
    listScope: ListScope;
    /** Everything selected in the graph; `selected` is one of them. */
    graphSelection: ModuleId[];
}

type CompactPane = 'edit' | 'preview' | 'graph';

/** Only the nodes view has the graph. */
const LazyModuleGraph = lazy(() =>
    import('./components/module-graph').then((module) => ({ default: module.ModuleGraph }))
);

const compactQuery = window.matchMedia(COMPACT_QUERY);

class Eo3Inner extends PureComponent<Eo3Inner.Props, Eo3State> {
    state = {
        render: {
            id: '',
            target: null,
            live: true,
            rendering: false,
            output: null as RenderOutput | null,
            error: null,
        },
        clickToRender: false,
        stale: false,
        selected: null,
        partId: null,
        copiedParts: [] as string[],
        changedParts: [] as string[],
        compact: compactQuery.matches,
        phoneTools: null as HTMLDivElement | null,
        nodesPane: 'edit' as CompactPane,
        listScope: 'full' as ListScope,
        graphSelection: [] as ModuleId[],
    };

    onCompactChange = () => this.setState({ compact: compactQuery.matches });

    componentDidMount() {
        compactQuery.addEventListener('change', this.onCompactChange);
        this.props.document.addEventListener('change', this.onDocumentChange);
        if (this.props.initWithoutRender) {
            const renderId = ++this.renderId;
            this.setState({ render: { ...this.state.render, rendering: true } });
            this.props.document
                .resolveUnloaded()
                .then(() => {
                    if (renderId !== this.renderId) return;
                    (this.state.render as RenderState).output?.drop();

                    this.setState({
                        render: {
                            ...this.state.render,
                            rendering: false,
                            id: this.renderId.toString(),
                        },
                        clickToRender: true,
                    });
                })
                .catch((err) => {
                    if (renderId !== this.renderId) return;
                    console.error(err);
                    (this.state.render as RenderState).output?.drop();

                    this.setState({
                        render: {
                            ...this.state.render,
                            rendering: false,
                            output: null,
                            error: {
                                type: 'error',
                                source: null,
                                error: err,
                            },
                        },
                    });
                });
        } else {
            this.renderPreview();
        }
    }
    componentDidUpdate(prevProps: Eo3.Props) {
        this.revealPending();
        if (this.props.document !== prevProps.document) {
            prevProps.document.removeEventListener('change', this.onDocumentChange);
            this.props.document.addEventListener('change', this.onDocumentChange);
            this.scheduleRender();
        }
    }
    componentWillUnmount() {
        clearTimeout(this.renderTimeout);
        compactQuery.removeEventListener('change', this.onCompactChange);
        this.props.document.removeEventListener('change', this.onDocumentChange);
    }

    onDocumentChange = () => {
        const examined = this.state.render.target;
        if (examined && !this.props.document.findModule(examined)) this.examine(null);
        if (this.state.render.live) {
            this.scheduleRender();
        } else {
            this.setState({ stale: this.isStale() });
        }
        this.forceUpdate();
    };

    /** What the render on screen (or its error) was made from; null before the first one. */
    renderedInputs: readonly unknown[] | null = null;
    isStale() {
        return (
            !!this.renderedInputs &&
            !sameRenderInputs(this.renderedInputs, renderInputs(this.props.document))
        );
    }

    renderTimeout: any = null;
    scheduleRender() {
        if (this.state.clickToRender) return;

        const debounceTime = this.props.document.wantsDebounce() ? 300 : 180;
        clearTimeout(this.renderTimeout);
        this.renderTimeout = setTimeout(() => {
            this.renderTimeout = null;
            this.renderPreview();
        }, debounceTime);
    }

    renderNow() {
        if (this.state.clickToRender || !this.state.render.live) return;
        clearTimeout(this.renderTimeout);
        this.renderTimeout = null;
        this.renderPreview();
    }

    renderId = 0;
    async renderPreview() {
        const renderId = ++this.renderId;
        this.setState({
            render: {
                ...this.state.render,
                rendering: true,
            },
        });

        let inputs: readonly unknown[] | null = null;
        try {
            await this.props.document.resolveUnloaded();
            // eval() reads the state as it is right now; later edits don't reach this render
            inputs = renderInputs(this.props.document);
            const result = await this.props.document.eval(this.state.render.target);
            let output = null;
            let error = null;
            if (result.type === 'output') {
                output = result;
            } else if (result.type === 'error') {
                error = result;
            }

            if (renderId !== this.renderId) return;
            (this.state.render as RenderState).output?.drop();

            this.renderedInputs = inputs;
            this.setState({
                stale: !this.state.render.live && this.isStale(),
                render: {
                    ...this.state.render,
                    rendering: false,
                    output,
                    error,
                    id: this.renderId.toString(),
                },
            });
        } catch (err) {
            if (renderId !== this.renderId) return;
            console.error(err);

            (this.state.render as RenderState).output?.drop();

            this.renderedInputs = inputs;
            this.setState({
                stale: !this.state.render.live && this.isStale(),
                render: {
                    ...this.state.render,
                    rendering: false,
                    output: null,
                    error: {
                        type: 'error',
                        source: null,
                        error: err,
                    },
                },
            });
        }
    }

    /** Shows one module's output in the preview, or the finished page again (null). */
    examine = (target: ModuleId | null) => {
        // on a phone the preview is a pane of its own
        const nodesPane = target && this.state.compact ? 'preview' : this.state.nodesPane;
        this.setState({ nodesPane, render: { ...this.state.render, target } }, () =>
            this.renderPreview()
        );
    };

    renderContext = {
        scheduleRender: () => this.scheduleRender(),
        renderNow: () => this.renderNow(),
    };

    moduleList = createRef<ModuleListHandle>();
    moduleGraph = createRef<ModuleGraph>();
    leftPanelNode = createRef<HTMLDivElement>();

    selectPart = (partId: string) => {
        this.setState({ partId });
        // a chapter is something to read: back from one node's output to the finished page
        if (this.state.render.target) this.examine(null);
    };

    /** An item to reveal once the sections are on screen. */
    pendingReveal: ModuleId | null = null;
    revealPending = () => {
        const list = this.leftPanelNode.current;
        if (!this.pendingReveal || this.props.view !== 'split' || !list) return;
        revealSimpleItem(list, this.pendingReveal);
        this.pendingReveal = null;
    };

    /** Brings a module's editor on screen, e.g. from a render error. */
    openModule = (id: ModuleId) => {
        if (this.props.view !== 'nodes') {
            // the sections are one chapter's at a time: show the one holding the module
            const partId = partListing(this.props.document, id, this.state.partId);
            this.pendingReveal = id;
            this.setState({ partId: partId ?? this.state.partId }, this.revealPending);
            if (this.props.view !== 'split') setEditorView('split');
            return;
        }
        const { document } = this.props;
        const { listScope } = this.state;
        const isListed =
            listScope !== 'scoped' ||
            listed(document, listScope, this.openPart(), []).some((module) => module.id === id);
        this.setState(
            { selected: id, nodesPane: 'edit', listScope: isListed ? listScope : 'full' },
            () => this.moduleList.current?.reveal(id)
        );
    };

    /** The part on screen; the first one until another is chosen. */
    openPart() {
        const { document } = this.props;
        return document.findPart(this.state.partId ?? '') ?? document.parts[0];
    }

    /** A list row's menu: what the graph offers for the node, and a way to find it there. */
    moduleRowActions = (id: ModuleId): MenuEntry[] => {
        const [examine, ...rest] = this.moduleGraph.current?.moduleActions(id) ?? [];
        return [
            examine,
            {
                label: this.props.t('eo3.showInGraph'),
                run: () =>
                    this.setState({ nodesPane: 'graph' }, () =>
                        this.moduleGraph.current?.showModule(id)
                    ),
            },
            ...rest,
        ];
    };

    leftPanel() {
        const doc = this.props.document;
        return (
            <div className="eo3-left-panel" ref={this.leftPanelNode}>
                {this.props.view !== 'nodes' ? (
                    <SimpleEditor
                        document={doc}
                        partId={this.state.partId}
                        onSelectPart={this.selectPart}
                        userData={this.state.render.output?.userData}
                    />
                ) : (
                    <ModuleList
                        ref={this.moduleList}
                        document={doc}
                        selected={this.state.selected}
                        onSelect={(selected) => this.setState({ selected })}
                        graphSelection={this.state.graphSelection}
                        part={this.openPart()}
                        onSelectPart={this.selectPart}
                        scope={this.state.listScope}
                        onScopeChange={(listScope) => this.setState({ listScope })}
                        examined={this.state.render.target}
                        onExamine={this.examine}
                        rowActions={this.moduleRowActions}
                        userData={this.state.render.output?.userData}
                    />
                )}
            </div>
        );
    }

    previewPane() {
        return (
            <Preview
                document={this.props.document}
                compact={this.state.compact}
                view={this.props.view}
                toolsNode={this.state.phoneTools}
                render={this.state.render}
                partId={this.state.partId}
                onPartChange={this.selectPart}
                copiedParts={this.state.copiedParts}
                onPartCopied={(id) =>
                    this.setState({
                        copiedParts: [...this.state.copiedParts.filter((p) => p !== id), id],
                    })
                }
                onChangedPartsChange={this.onChangedParts}
                clickToRender={
                    this.state.clickToRender
                        ? () => {
                              this.setState({ clickToRender: false }, () => {
                                  this.renderPreview();
                              });
                          }
                        : null
                }
                stale={this.state.stale}
                onLiveChange={(live) => {
                    this.setState(
                        { render: { ...this.state.render, live }, stale: !live && this.isStale() },
                        () => {
                            if (live) this.renderPreview();
                        }
                    );
                }}
                onRender={() => this.renderPreview()}
                onOpenModule={this.openModule}
                onTargetChange={this.examine}
            />
        );
    }

    graphPane() {
        return (
            <Suspense fallback={null}>
                <LazyModuleGraph
                    ref={this.moduleGraph}
                    document={this.props.document}
                    selected={this.state.selected}
                    render={this.state.render}
                    onSelect={(selected) => this.setState({ selected })}
                    examined={this.state.render.target}
                    onExamine={this.examine}
                    onOpenModule={this.openModule}
                    part={this.openPart()}
                    onSelectionChange={(graphSelection) => this.setState({ graphSelection })}
                />
            </Suspense>
        );
    }

    onChangedParts = (changedParts: string[]) => this.setState({ changedParts });
    setPhoneTools = (phoneTools: HTMLDivElement | null) => this.setState({ phoneTools });

    /** What the work puts in the app's frame: its chapters, and on phones their picker. */
    frameParts() {
        const { document, view } = this.props;
        const part = this.openPart();
        return (
            <>
                <ShellSlot name="chapters">
                    <ChapterList
                        document={document}
                        selected={part}
                        copiedParts={this.state.copiedParts}
                        changedParts={this.state.changedParts}
                        onSelectPart={this.selectPart}
                        onOpenModule={this.openModule}
                        removesContent={view !== 'nodes'}
                    />
                </ShellSlot>
                <ShellSlot name="chapterTitle">
                    <PhoneChapterTitle
                        document={document}
                        selected={part}
                        onSelect={this.selectPart}
                        onPartChange={(partId) => this.setState({ partId })}
                        onOpenModule={this.openModule}
                        removesContent={view !== 'nodes'}
                    />
                </ShellSlot>
            </>
        );
    }

    /** One pane at a time, with a bar at the bottom to work in it or go to another. */
    compactLayout() {
        const { view, t } = this.props;
        const current: CompactPane =
            view === 'page' ? 'preview' : view === 'split' ? 'edit' : this.state.nodesPane;
        const pane = (id: CompactPane, contents: React.ReactNode) => (
            <div
                className={'i-pane' + (current === id ? ' is-active' : '')}
                role="tabpanel"
                id={`eo3-pane-${id}`}
            >
                {contents}
            </div>
        );
        const go = (label: string, icon: LineIconName, isCurrent: boolean, run: () => void) => (
            <button
                type="button"
                className={'page-tool' + (isCurrent ? ' is-active' : '')}
                aria-current={isCurrent || undefined}
                title={label}
                onClick={run}
            >
                <LineIcon name={icon} />
                <span>{label}</span>
            </button>
        );
        const goToPane = (label: string, icon: LineIconName, nodesPane: CompactPane) =>
            go(label, icon, current === nodesPane, () => this.setState({ nodesPane }));

        return (
            <div className="eo3-compact">
                {pane('preview', this.previewPane())}
                {view !== 'page' && pane('edit', this.leftPanel())}
                {view === 'nodes' && pane('graph', this.graphPane())}
                <nav className="phone-bar" aria-label={t('eo3.panes')}>
                    {view === 'nodes' ? (
                        <>
                            {goToPane(t('editor.view.page'), 'page', 'preview')}
                            {goToPane(t('editor.view.nodes'), 'split', 'edit')}
                            {goToPane(t('eo3.pane.graph'), 'nodes', 'graph')}
                        </>
                    ) : (
                        <>
                            {view === 'page' ? (
                                <div className="i-tools" ref={this.setPhoneTools} />
                            ) : (
                                go(t('editor.view.page'), 'page', false, () =>
                                    setEditorView('page')
                                )
                            )}
                            {go(t('simpleEditor.sections'), 'split', view === 'split', () =>
                                setEditorView('split')
                            )}
                        </>
                    )}
                </nav>
            </div>
        );
    }

    ensurePieceCss = (piece: CssPiece) =>
        ensurePieceCssInDocument(this.props.document, this.state.partId, piece);

    lastCanvasContext: EditorCanvasContextValue | null = null;
    getCanvasContext(): EditorCanvasContextValue {
        const canvasCss = collectPartLiveCss(
            this.props.document,
            this.state.partId,
            this.state.render.output?.work
        );
        const isSimpleView = this.props.view !== 'nodes';
        const prev = this.lastCanvasContext;
        if (prev && prev.canvasCss === canvasCss && prev.isSimpleView === isSimpleView) {
            return prev;
        }
        const next: EditorCanvasContextValue = {
            canvasCss,
            ensurePieceCss: this.ensurePieceCss,
            isSimpleView,
        };
        this.lastCanvasContext = next;
        return next;
    }

    render() {
        return (
            <RenderContext.Provider value={this.renderContext}>
                <EditorCanvasContext.Provider value={this.getCanvasContext()}>
                    <SiteTargetProvider>
                        <div className="eo3">
                            {this.state.compact ? (
                                this.compactLayout()
                            ) : (
                                <SplitPanel
                                    initialPos={Math.min(
                                        0.56,
                                        Math.max(500 / innerWidth, 1 - 700 / innerWidth)
                                    )}
                                >
                                    {this.props.view === 'page' ? null : this.leftPanel()}
                                    <SplitPanel
                                        vertical
                                        initialPos={Math.max(0.6, 1 - 300 / innerHeight)}
                                    >
                                        {this.previewPane()}
                                        {this.props.view === 'nodes' ? this.graphPane() : null}
                                    </SplitPanel>
                                </SplitPanel>
                            )}
                            {this.frameParts()}
                        </div>
                    </SiteTargetProvider>
                </EditorCanvasContext.Provider>
            </RenderContext.Provider>
        );
    }
}

namespace Eo3Inner {
    export interface Props extends Eo3.Props {
        t: ReturnType<typeof useI18n>['t'];
    }
}

export function Eo3(props: Eo3.Props) {
    const { t } = useI18n();
    return <Eo3Inner {...props} t={t} />;
}

export namespace Eo3 {
    export interface Props {
        document: Document;
        initWithoutRender: boolean;
        view: EditorView;
    }
}
