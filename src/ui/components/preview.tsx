import { createRef, useState, useEffect, PureComponent, useRef, useInsertionEffect } from 'react';
import { createPortal } from 'react-dom';
import { Data, Document, HtmlData, ModuleId, RenderState, RenderTarget } from '../../document';
import { CodeEditor } from './code-editor';
import { PostPreview, PreviewConfig, makeDefaultPreviewConfig } from './post-preview';
import { DataPreview } from './data-preview';
import { SITE_TARGETS } from '../../targets';
import type { SiteTargetId } from '../../targets/types';
import { copiedKey, useSiteTarget } from '../../targets/context';
import { removeLiftedSkinRules } from '../../targets/delivery/skin-record';
import { splitHtml, splitHtmlAtMarker, SPLIT_MARKER } from '../../util/split-html';
import {
    listProfiles,
    PROFILE_TARGET_PREFIX,
    subscribeProfiles,
} from '../../targets/profile/store';
import { ProfileEditor } from './profile-editor';
import { InlineChapterEditor } from './inline-chapter-editor';
import { PostPanel, StatusDetails } from './post-preview/post-panel';
import type { PostData } from './post-preview/post-data';
import { EyeIcon, LineIcon } from './icons';
import './preview.scss';
import { DirPopover } from '../../uikit/dir-popover';
import { Modal } from '../../uikit/modal';
import { Select } from '../../uikit/select';
import { CompactChoice } from '../compact-popover';
import { EditorView, setEditorView } from '../editor-view';
import { ShellSlot, useShell } from '../shell';
import { ActionMenu, MenuEntry } from './action-menu';
import { PartMenu, PartPicker } from './part-picker';

/** Site-selector entry that opens the custom site editor instead of switching targets. */
const EDIT_PROFILES = '__edit-profiles';

export function Preview({
    document,
    compact = false,
    view,
    toolsNode,
    render,
    partId,
    onPartChange,
    copiedParts,
    onPartCopied,
    onChangedPartsChange,
    clickToRender,
    stale,
    onTargetChange,
    onLiveChange,
    onRender,
    onOpenModule,
}: Preview.Props) {
    let contents = null;
    const shownPart = document.findPart(partId ?? '') ?? document.parts[0];
    const { id: siteTargetId, plugin: siteTargetPlugin, setId: setSiteTargetId } = useSiteTarget();
    const [previewConfig, onPreviewConfigChange] = useState<PreviewConfig | null>(null);
    const [readMore, setReadMore] = useState(false);
    const [editingProfiles, setEditingProfiles] = useState(false);
    const [profiles, setProfiles] = useState(listProfiles);
    useEffect(() => subscribeProfiles(() => setProfiles(listProfiles())), []);
    const lastPostPreviewHeight = useRef(0);
    const previewContainer = useRef<HTMLDivElement>(null);
    /** The floating tools of the page view, on desktop; phones have them in the bottom bar. */
    const [pill, setPill] = useState<HTMLDivElement | null>(null);
    /** Off: the page as a reader who turned the work's styles off sees it. */
    const [showSkin, setShowSkin] = useState(true);
    /** The chapter's heading on the page, while its menu is open. */
    const [partMenuAt, setPartMenuAt] = useState<HTMLElement | null>(null);
    const [postOpen, setPostOpen] = useState(false);
    const [postPanel, setPostPanel] = useState<HTMLDivElement | null>(null);
    const downloadWork = useShell()?.downloadWork;
    /** The finished page is on screen, so there's something to post. */
    let postable = false;
    /** While examining a node that renders as HTML: show its source instead. */
    const [showSource, setShowSource] = useState(false);
    const examinedData =
        (render.target &&
            render.output?.target === render.target &&
            render.output.outputs.get(render.target)) ||
        null;

    useEffect(() => {
        if (siteTargetPlugin && (!previewConfig || previewConfig.target !== siteTargetPlugin.id)) {
            onPreviewConfigChange(makeDefaultPreviewConfig(siteTargetPlugin));
        }
    }, [siteTargetPlugin]);

    // Only AO3's page can be written on; other sites are edited in the sections beside it.
    const isPage = view === 'page' && !render.target;
    const canWriteOnPage = siteTargetId === 'ao3' && showSkin;
    // The other views choose the chapter in the pane beside this one.
    const needsPartPicker =
        view === 'page' &&
        (!!render.target ||
            !!render.error ||
            !!clickToRender ||
            (!!siteTargetPlugin && !siteTargetPlugin.pageHasPartMenu));
    const tools = compact ? toolsNode ?? null : pill;

    useInsertionEffect(() => {
        const preview = previewContainer.current;
        if (!preview) return;
        lastPostPreviewHeight.current = preview.offsetHeight;
    });

    const postErrorPortal = useRef<HTMLDivElement>(null);
    let errorContents = null;

    if (clickToRender) {
        contents = (
            <div className="i-preview-click-to-render">
                <p className="i-title">Preview paused</p>
                <p className="i-description">
                    fanf.ink was reloaded twice in a row, so the preview is waiting in case it was
                    the cause. Your work is unchanged.
                </p>
                <button onClick={clickToRender}>Show preview</button>
            </div>
        );
    } else if (render.output) {
        const work = render.output.work;
        if (render.output.target) {
            const data = render.output.outputs.get(render.output.target)!;

            contents = (
                <div className="i-data-preview" ref={previewContainer}>
                    <DataPreview data={data} source={showSource} />
                </div>
            );
        } else if (work && !work.parts.some((part) => part.id === shownPart.id)) {
            // An older render may not include the chapter just created from the toolbar.
            // Do not expose the fallback chapter's editable title or export under the new selection.
            contents = (
                <div className="i-preview-click-to-render">
                    <p className="i-description">
                        {render.live
                            ? 'Loading the selected chapter…'
                            : 'Update the preview to see the selected chapter.'}
                    </p>
                    {compact && !render.live && <button onClick={onRender}>Update preview</button>}
                </div>
            );
        } else if (
            work &&
            siteTargetPlugin &&
            previewConfig &&
            previewConfig.target === siteTargetPlugin.id
        ) {
            postable = true;
            contents = (
                <div className="i-post-preview" ref={previewContainer}>
                    <PostPreview
                        renderId={render.id}
                        workTitle={document.title}
                        author={document.author}
                        onWorkTitleChange={(title) => document.setTitle(title)}
                        onAuthorChange={(author) => document.setAuthor(author)}
                        partTitleFor={(id) => document.findPart(id)?.title ?? null}
                        onPartTitleChange={(id, title) => {
                            if (document.findPart(id)) document.updatePart(id, { title });
                        }}
                        partMenu={{ open: !!partMenuAt, show: setPartMenuAt }}
                        stale={render.rendering}
                        work={work}
                        partId={shownPart.id}
                        postedFor={(id) => document.findPart(id)?.postedTo[siteTargetId] ?? null}
                        isCopied={(id) => copiedParts.includes(copiedKey(siteTargetId, id))}
                        onPartCopied={(id) => onPartCopied(copiedKey(siteTargetId, id))}
                        onChangedPartsChange={onChangedPartsChange}
                        onPostedChange={(id, posted, rules) =>
                            document.setPartPosted(siteTargetId, id, posted, rules)
                        }
                        onCleanupUnusedStyles={() => document.cleanupUnusedSkinRules(siteTargetId)}
                        onSplitPart={(id, fits) => splitPart(document, id, fits)}
                        onPruneProtectedStyles={(names) => {
                            const module = document.findModule(document.importedSkinModuleId ?? '');
                            const css =
                                (module?.data as { contents?: string } | undefined)?.contents ?? '';
                            document.pruneImportedSkinRules(
                                siteTargetId,
                                names,
                                removeLiftedSkinRules(css, names)
                            );
                        }}
                        plugin={siteTargetPlugin}
                        config={previewConfig}
                        onConfigChange={onPreviewConfigChange}
                        readMore={readMore}
                        onReadMoreChange={setReadMore}
                        errorPortal={postErrorPortal.current}
                        hideStyles={!showSkin}
                        chapterBody={
                            view !== 'nodes' && canWriteOnPage ? (
                                <InlineChapterEditor
                                    document={document}
                                    partId={shownPart.id}
                                    renderOutput={render.output}
                                    fallbackHtml={
                                        work.parts.find((p) => p.id === shownPart.id)?.content ?? ''
                                    }
                                    toolsNode={isPage ? tools : null}
                                    onOpenSections={
                                        isPage ? () => setEditorView('split') : undefined
                                    }
                                />
                            ) : undefined
                        }
                    >
                        {(data) => (
                            <>
                                <ShellSlot name="status">
                                    <StatusDetails data={data} />
                                </ShellSlot>
                                {postPanel && createPortal(renderPostPanel(data), postPanel)}
                            </>
                        )}
                    </PostPreview>
                </div>
            );
        }
    } else if (render.error) {
        const module = render.error.source ? document.findModule(render.error.source) : null;
        const moduleName = module
            ? `${document.modules.indexOf(module) + 1}. ${
                  module.title || module.plugin.description(module.data)
              }`
            : null;

        const errorString: string = (render.error.error as any).toString();
        // The first line says what went wrong; compilers follow it with code frames and traces.
        const summary =
            errorString
                .split('\n')
                .find((line) => line.trim())
                ?.replace(/^\w*Error: /, '') ?? 'Something went wrong.';
        const hasMore = errorString.trim().includes('\n');
        let sourceJavascript = (render.error.error as any).sourceJavascript;
        let sourceJavascriptLine = (render.error.error as any).sourceJavascriptLine;

        contents = (
            <div
                className="preview-error-placeholder"
                style={{
                    minHeight: lastPostPreviewHeight.current,
                }}
            ></div>
        );

        errorContents = (
            <div className="preview-error" role="status">
                <div className="error-title">
                    {moduleName
                        ? `The preview stopped at “${moduleName}”`
                        : 'The preview couldn’t be updated'}
                </div>
                <p className="error-summary">{summary}</p>
                <p className="error-help">
                    Your work is safe.{' '}
                    {module
                        ? 'Fix the problem in that module and the preview comes back.'
                        : 'Undo your last change, or check how the modules are connected.'}
                </p>
                {module ? (
                    <button className="error-open" onClick={() => onOpenModule(module.id)}>
                        Open this module
                    </button>
                ) : null}
                {hasMore || sourceJavascript ? (
                    <details className="error-details">
                        <summary>Technical details</summary>
                        <div className="error-contents">{errorString}</div>
                        {sourceJavascript ? (
                            <div className="error-source">
                                <div className="inner-title">Source Script</div>
                                <SourceJavascript
                                    source={sourceJavascript}
                                    line={sourceJavascriptLine}
                                />
                            </div>
                        ) : null}
                    </details>
                ) : null}
            </div>
        );
    }

    const outputOptions = document.modules.map((module, index) => ({
        id: module.id,
        label: index + 1 + '. ' + (module.title || module.plugin.description(module.data)),
    }));
    const sites: { id: SiteTargetId; title: string }[] = [
        ...Object.entries(SITE_TARGETS).map(([id, { title }]) => ({ id, title })),
        ...profiles.map(({ id, title }) => ({ id: PROFILE_TARGET_PREFIX + id, title })),
    ];
    const siteLabel = sites.find(({ id }) => id === siteTargetId)?.title;
    const siteActions: MenuEntry[] = sites.map(({ id, title }) => ({
        label: title,
        checked: siteTargetId === id,
        run: () => setSiteTargetId(id),
    }));
    const staleMessage = stale && !render.live ? 'Out of date' : '';
    const siteName = siteTargetPlugin?.shortTitle ?? siteLabel ?? '';
    const skinOutput = siteTargetPlugin?.outputs.find((output) => output.scope === 'work');
    const editCustomSites = { label: 'Custom sites…', run: () => setEditingProfiles(true) };
    const updateButton = !render.live && (
        <button
            type="button"
            className="shell-button is-small"
            disabled={!!clickToRender}
            title={clickToRender ? 'Show preview first' : undefined}
            onClick={onRender}
        >
            Update
        </button>
    );
    const renderOutputSelect = (labelled = false) => (
        <Select
            className="output-select"
            wrapperClassName="output-select-wrap"
            aria-label={labelled ? undefined : 'What to preview'}
            title="What to preview: the finished page, or what one node puts out"
            value={render.target || 'output'}
            onChange={(e) => {
                const target = e.currentTarget.value;
                onTargetChange(target === 'output' ? null : target);
            }}
        >
            <option value="output">Finished page</option>
            <optgroup label="One node's output">
                {outputOptions.map((option) => (
                    <option value={option.id} key={option.id}>
                        {option.label}
                    </option>
                ))}
            </optgroup>
        </Select>
    );

    const renderPostPanel = (data: PostData) => (
        <PostPanel
            data={data}
            outOfDate={!!staleMessage}
            onSelectPart={onPartChange}
            onDownload={downloadWork}
            compact={compact}
        />
    );
    const postContents = (
        <>
            <div ref={setPostPanel} />
            {!postable && (
                <p className="i-empty">
                    {render.error
                        ? 'There’s nothing to post until the problem in the preview is fixed.'
                        : clickToRender
                        ? 'Show the preview first.'
                        : 'Getting it ready…'}
                </p>
            )}
        </>
    );

    return (
        <div className="data-preview" aria-label="Preview">
            <ProfileEditor
                open={editingProfiles}
                document={document}
                onClose={() => setEditingProfiles(false)}
                onUse={(id) => {
                    setSiteTargetId(PROFILE_TARGET_PREFIX + id);
                    setEditingProfiles(false);
                }}
            />
            <ShellSlot name="post">
                <PostButton
                    open={postOpen}
                    onOpen={() => {
                        // the panel is about the finished page
                        if (render.target) onTargetChange(null);
                        setPostOpen(true);
                    }}
                    onClose={() => setPostOpen(false)}
                    siteName={siteName}
                    compact={compact}
                    siteMenu={
                        <ActionMenu
                            portal
                            label={`Site to post to: ${siteLabel ?? ''}`}
                            text={
                                <>
                                    {siteLabel}
                                    <LineIcon name="down" />
                                </>
                            }
                            actions={[...siteActions, '-', editCustomSites]}
                        />
                    }
                >
                    {postContents}
                </PostButton>
            </ShellSlot>
            <ShellSlot name="status">
                <button
                    type="button"
                    className="i-live"
                    title={render.live ? 'Turn live update off' : 'Turn live update on'}
                    onClick={() => onLiveChange(!render.live)}
                >
                    Live update {render.live ? 'on' : 'off'}
                </button>
            </ShellSlot>
            <ShellSlot name="phoneMenu">
                {!render.target && (
                    <label className="i-field">
                        <span className="i-field-label">Target website</span>
                        <Select
                            value={siteTargetId}
                            onChange={(event) => {
                                const value = event.currentTarget.value;
                                if (value === EDIT_PROFILES) setEditingProfiles(true);
                                else setSiteTargetId(value);
                            }}
                        >
                            {sites.map(({ id, title }) => (
                                <option value={id} key={id}>
                                    {title}
                                </option>
                            ))}
                            <option value={EDIT_PROFILES}>Custom sites…</option>
                        </Select>
                    </label>
                )}
                <label className="i-field">
                    <span className="i-field-label">Preview output</span>
                    {renderOutputSelect(true)}
                </label>
                <CompactChoice
                    aria-pressed={render.live}
                    onClick={() => onLiveChange(!render.live)}
                >
                    Live update: {render.live ? 'on' : 'off'}
                </CompactChoice>
                {skinOutput && !render.target && (
                    <CompactChoice aria-pressed={showSkin} onClick={() => setShowSkin(!showSkin)}>
                        {skinOutput.label}: {showSkin ? 'on' : 'off'}
                    </CompactChoice>
                )}
            </ShellSlot>
            {compact ? (
                <>
                    {!render.live && (
                        <div className="pane-header">
                            <span className="i-stale" role="status">
                                {staleMessage || 'Live update is off'}
                            </span>
                            <span className="i-spacer" />
                            {updateButton}
                        </div>
                    )}
                </>
            ) : (
                <div className="pane-header" role="group" aria-label="Preview controls">
                    <h2 className="i-heading">Preview</h2>
                    {needsPartPicker && (
                        <PartPicker
                            document={document}
                            selected={shownPart}
                            onSelectPart={onPartChange}
                        />
                    )}
                    {renderOutputSelect()}
                    {updateButton}
                    {/* Always mounted so screen readers announce it when it fills in. */}
                    <span
                        className="i-stale"
                        role="status"
                        title={
                            staleMessage &&
                            'The preview and the Post panel still have your work before your latest changes'
                        }
                    >
                        {staleMessage}
                    </span>
                    <span className="i-spacer" />
                    <span
                        className={'render-indicator' + (render.rendering ? ' is-rendering' : '')}
                    />
                    {!render.target && siteName && (
                        <span className="shell-tag" title={'Shown as on ' + siteLabel}>
                            {siteName}
                            {!showSkin && skinOutput && ', no ' + skinOutput.label}
                        </span>
                    )}
                    <ActionMenu
                        portal
                        className="icon-button"
                        label="Preview options"
                        note="Show as it looks on"
                        actions={[
                            ...siteActions,
                            editCustomSites,
                            '-',
                            {
                                label: 'Live update',
                                checked: render.live,
                                run: () => onLiveChange(!render.live),
                            },
                            skinOutput && {
                                label: skinOutput.label,
                                checked: showSkin,
                                run: () => setShowSkin(!showSkin),
                            },
                        ]}
                    />
                </div>
            )}
            <PartMenu
                document={document}
                selected={shownPart}
                onSelectPart={onPartChange}
                anchor={partMenuAt}
                onClose={() => setPartMenuAt(null)}
            />
            {render.target && (
                <ExamineBar
                    label={outputOptions.find((option) => option.id === render.target)?.label ?? ''}
                    data={examinedData}
                    source={showSource}
                    onSourceChange={setShowSource}
                    onClose={() => onTargetChange(null)}
                />
            )}
            <div className="i-contents">
                <div className="i-preview-area">{contents}</div>

                <div className="i-error-area" ref={postErrorPortal}>
                    {errorContents}
                </div>
                {!compact && isPage && <div className="i-tools" ref={setPill} />}
            </div>
            {isPage &&
                postable &&
                !canWriteOnPage &&
                tools &&
                createPortal(
                    <div className="page-tools">
                        <button
                            type="button"
                            className="page-tool"
                            onClick={() => (showSkin ? setEditorView('split') : setShowSkin(true))}
                        >
                            {showSkin
                                ? `Edit in ${compact ? 'Sections' : 'Split'}`
                                : `Show the ${skinOutput?.label ?? 'styles'} to edit`}
                        </button>
                    </div>,
                    tools
                )}
        </div>
    );
}

namespace Preview {
    export interface Props {
        document: Document;
        /** On a phone, where the title bar's menu and the bottom bar hold the controls. */
        compact?: boolean;
        view: EditorView;
        /** The phone's bottom bar, for the page's tools. */
        toolsNode?: HTMLElement | null;
        render: RenderState;
        /** The part shown in the post preview; null = the first part. */
        partId: string | null;
        onPartChange: (partId: string) => void;
        /** Parts whose output was copied this session. */
        copiedParts: string[];
        onPartCopied: (partId: string) => void;
        /** Told which posted parts differ from what was posted. */
        onChangedPartsChange?: (partIds: string[]) => void;
        clickToRender: (() => void) | null;
        /** With Live Update off: the work changed since the render on screen. */
        stale: boolean;
        onTargetChange: (target: RenderTarget) => void;
        onLiveChange: (live: boolean) => void;
        onRender: () => void;
        /** Shows a module's editor, e.g. the one a render error came from. */
        onOpenModule: (moduleId: ModuleId) => void;
    }
}

/** "Post" in the title bar, and the panel it opens: a popover, or a sheet on a phone. */
function PostButton({
    open,
    onOpen,
    onClose,
    siteName,
    compact,
    siteMenu,
    children,
}: {
    open: boolean;
    onOpen: () => void;
    onClose: () => void;
    siteName: string;
    compact: boolean;
    siteMenu: React.ReactNode;
    children: React.ReactNode;
}) {
    const button = useRef<HTMLButtonElement>(null);
    return (
        <>
            <button
                type="button"
                ref={button}
                className="shell-button is-primary"
                aria-haspopup="dialog"
                aria-expanded={open}
                onClick={onOpen}
            >
                Post
                {!compact && <LineIcon name="down" />}
            </button>
            {compact ? (
                <Modal sheet open={open} title={`Post to ${siteName}`} onClose={onClose}>
                    {children}
                </Modal>
            ) : (
                <DirPopover
                    portal
                    shade={false}
                    anchor={button.current}
                    anchorBias="corner"
                    label="Post"
                    open={open}
                    onClose={onClose}
                >
                    <div className="post-popover">
                        <header className="i-head">
                            <h2>Post to</h2>
                            {siteMenu}
                        </header>
                        {children}
                    </div>
                </DirPopover>
            )}
        </>
    );
}

/** Says which node's output is shown, and leads back to the finished page. */
function ExamineBar({
    label,
    data,
    source,
    onSourceChange,
    onClose,
}: {
    label: string;
    /** Null until the output is rendered. */
    data: Data | null;
    source: boolean;
    onSourceChange: (source: boolean) => void;
    onClose: () => void;
}) {
    const mode = (value: boolean, name: string) => (
        <button type="button" aria-pressed={source === value} onClick={() => onSourceChange(value)}>
            {name}
        </button>
    );
    return (
        <div className="examine-bar" role="group" aria-label="Examining one node">
            <EyeIcon />
            <span className="i-label" role="status">
                <strong>{label}</strong>
                {data && (
                    <span className="i-type"> {data.typeDescription()}, as it leaves the node</span>
                )}
            </span>
            {data instanceof HtmlData && (
                <span className="i-modes">
                    {mode(false, 'Rendered')}
                    {mode(true, 'Source')}
                </span>
            )}
            <button
                type="button"
                className="i-close"
                aria-label="Back to the finished page"
                title="Back to the finished page"
                onClick={onClose}
            >
                ✕
            </button>
        </div>
    );
}

class SourceJavascript extends PureComponent<{ source: string; line?: number }> {
    editor = createRef<CodeEditor>();
    wasUnmounted = false;

    onChange = () => {};

    highlightErrorLine() {
        if (this.wasUnmounted) return;
        const cm = this.editor.current?.editor?.current?.view;
        if (!cm) {
            // umm...try again later i guess
            setTimeout(() => {
                this.highlightErrorLine();
            }, 100);
        }

        if (cm && this.props.line) {
            const lineData = cm.state.doc.line(this.props.line);
            cm.dispatch({
                selection: { anchor: lineData.from, head: lineData.to },
                scrollIntoView: true,
            });
        }
    }

    componentDidMount() {
        this.highlightErrorLine();
    }

    componentDidUpdate(prevProps: { line?: number }) {
        if (prevProps.line !== this.props.line) this.highlightErrorLine();
    }

    componentWillUnmount() {
        this.wasUnmounted = true;
    }

    render() {
        return (
            <CodeEditor
                ref={this.editor}
                readOnly
                value={this.props.source}
                onChange={this.onChange}
                language="javascript"
            />
        );
    }
}

/** Splits a part at the last block boundary where its first piece passes `fits`. */
function splitPart(document: Document, partId: string, fits: (html: string) => boolean) {
    const found = document.splittableContent(partId);
    if ('reason' in found) return found.reason;
    const contents = (found.module.data as { contents?: string }).contents ?? '';
    if (contents.includes(SPLIT_MARKER)) {
        const marked = splitHtmlAtMarker(contents);
        if (!marked) return 'Place the chapter break between content on both sides.';
        if (!fits(marked.first)) return 'The content before the chapter break is still too long.';
        document.splitPart(partId, marked.first, marked.second);
        return null;
    }
    const result = splitHtml(contents, fits);
    if (!result) {
        return 'There’s no place to split it: its first paragraph or block is already too long.';
    }
    document.splitPart(partId, result.first, result.second);
    return null;
}
