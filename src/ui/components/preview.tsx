import { createRef, useState, useEffect, PureComponent, useRef, useInsertionEffect } from 'react';
import { createPortal } from 'react-dom';
import {
    Data,
    dataTypeName,
    Document,
    HtmlData,
    ModuleId,
    RenderState,
    RenderTarget,
} from '../../document';
import { moduleInstanceDescription } from '../../plugins';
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
import { useI18n } from '../../i18n/context';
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
    const { t } = useI18n();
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
                <p className="i-title">{t('preview.paused.title')}</p>
                <p className="i-description">{t('preview.paused.description')}</p>
                <button onClick={clickToRender}>{t('preview.paused.show')}</button>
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
                            ? t('preview.selectedChapter.loading')
                            : t('preview.selectedChapter.update')}
                    </p>
                    {compact && !render.live && (
                        <button onClick={onRender}>{t('preview.update')}</button>
                    )}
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
                        onSplitPart={(id, fits) => splitPart(document, id, fits, t)}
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
                  module.title ||
                  moduleInstanceDescription(module.plugin.id, module.data, t) ||
                  module.plugin.description(module.data)
              }`
            : null;

        const errorString: string = (render.error.error as any).toString();
        // The first line says what went wrong; compilers follow it with code frames and traces.
        const summary =
            errorString
                .split('\n')
                .find((line) => line.trim())
                ?.replace(/^\w*Error: /, '') ?? t('preview.error.fallback');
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
                        ? t('preview.error.stoppedAt', { module: moduleName })
                        : t('preview.error.couldntUpdate')}
                </div>
                <p className="error-summary">{summary}</p>
                <p className="error-help">
                    {t('preview.error.workSafe')}{' '}
                    {module ? t('preview.error.fixModule') : t('preview.error.undoOrCheck')}
                </p>
                {module ? (
                    <button className="error-open" onClick={() => onOpenModule(module.id)}>
                        {t('preview.error.openModule')}
                    </button>
                ) : null}
                {hasMore || sourceJavascript ? (
                    <details className="error-details">
                        <summary>{t('preview.error.technicalDetails')}</summary>
                        <div className="error-contents">{errorString}</div>
                        {sourceJavascript ? (
                            <div className="error-source">
                                <div className="inner-title">{t('preview.error.sourceScript')}</div>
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
        label:
            index +
            1 +
            '. ' +
            (module.title ||
                moduleInstanceDescription(module.plugin.id, module.data, t) ||
                module.plugin.description(module.data)),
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
    const staleMessage = stale && !render.live ? t('preview.stale') : '';
    const siteName = siteTargetPlugin?.shortTitle ?? siteLabel ?? '';
    const skinOutput = siteTargetPlugin?.outputs.find((output) => output.scope === 'work');
    const skinLabel = skinOutput?.labelKey ? t(skinOutput.labelKey) : skinOutput?.label;
    const editCustomSites = {
        label: t('preview.site.custom'),
        run: () => setEditingProfiles(true),
    };
    const updateButton = !render.live && (
        <button
            type="button"
            className="shell-button is-small"
            disabled={!!clickToRender}
            title={clickToRender ? t('preview.showPreviewFirst') : undefined}
            onClick={onRender}
        >
            {t('preview.updateShort')}
        </button>
    );
    const renderOutputSelect = (labelled = false) => (
        <Select
            className="output-select"
            wrapperClassName="output-select-wrap"
            aria-label={labelled ? undefined : t('preview.output.ariaLabel')}
            title={t('preview.output.title')}
            value={render.target || 'output'}
            onChange={(e) => {
                const target = e.currentTarget.value;
                onTargetChange(target === 'output' ? null : target);
            }}
        >
            <option value="output">{t('preview.output.finishedPage')}</option>
            <optgroup label={t('preview.output.module')}>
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
                        ? t('preview.postEmpty.error')
                        : clickToRender
                        ? t('preview.postEmpty.paused')
                        : t('preview.postEmpty.loading')}
                </p>
            )}
        </>
    );

    return (
        <div className="data-preview" aria-label={t('preview.ariaLabel')}>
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
                            label={t('preview.siteToPostTo', { site: siteLabel ?? '' })}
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
                    title={
                        render.live
                            ? t('preview.liveUpdate.turnOff')
                            : t('preview.liveUpdate.turnOn')
                    }
                    onClick={() => onLiveChange(!render.live)}
                >
                    {render.live ? t('preview.liveUpdate.on') : t('preview.liveUpdate.off')}
                </button>
            </ShellSlot>
            <ShellSlot name="phoneMenu">
                {!render.target && (
                    <label className="i-field">
                        <span className="i-field-label">{t('preview.targetWebsite')}</span>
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
                            <option value={EDIT_PROFILES}>{t('preview.site.custom')}</option>
                        </Select>
                    </label>
                )}
                <label className="i-field">
                    <span className="i-field-label">{t('preview.previewOutput')}</span>
                    {renderOutputSelect(true)}
                </label>
                <CompactChoice
                    aria-pressed={render.live}
                    onClick={() => onLiveChange(!render.live)}
                >
                    {render.live ? t('preview.liveUpdate.menuOn') : t('preview.liveUpdate.menuOff')}
                </CompactChoice>
                {skinOutput && !render.target && (
                    <CompactChoice aria-pressed={showSkin} onClick={() => setShowSkin(!showSkin)}>
                        {showSkin
                            ? t('preview.skinToggle.on', { label: skinLabel ?? '' })
                            : t('preview.skinToggle.off', { label: skinLabel ?? '' })}
                    </CompactChoice>
                )}
            </ShellSlot>
            {compact ? (
                <>
                    {!render.live && (
                        <div className="pane-header">
                            <span className="i-stale" role="status">
                                {staleMessage || t('preview.liveUpdate.isOff')}
                            </span>
                            <span className="i-spacer" />
                            {updateButton}
                        </div>
                    )}
                </>
            ) : (
                <div className="pane-header" role="group" aria-label={t('preview.controls')}>
                    <h2 className="i-heading">{t('preview.heading')}</h2>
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
                        title={staleMessage ? t('preview.staleTitle') : undefined}
                    >
                        {staleMessage}
                    </span>
                    <span className="i-spacer" />
                    <span
                        className={'render-indicator' + (render.rendering ? ' is-rendering' : '')}
                    />
                    {!render.target && siteName && (
                        <span
                            className="shell-tag"
                            title={t('preview.shownAsOn', { site: siteLabel ?? '' })}
                        >
                            {siteName}
                            {!showSkin &&
                                skinLabel &&
                                t('preview.noSkinSuffix', { label: skinLabel })}
                        </span>
                    )}
                    <ActionMenu
                        portal
                        className="icon-button"
                        label={t('preview.options')}
                        note={t('preview.showAsItLooksOn')}
                        actions={[
                            ...siteActions,
                            editCustomSites,
                            '-',
                            {
                                label: t('preview.liveUpdate'),
                                checked: render.live,
                                run: () => onLiveChange(!render.live),
                            },
                            skinOutput && {
                                label: skinLabel ?? skinOutput.label,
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
                                ? t('preview.editIn', {
                                      view: compact
                                          ? t('simpleEditor.sections')
                                          : t('editor.view.split'),
                                  })
                                : t('preview.showSkinToEdit', {
                                      label: skinLabel ?? t('preview.stylesFallback'),
                                  })}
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
    const { t } = useI18n();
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
                {t('preview.post')}
                {!compact && <LineIcon name="down" />}
            </button>
            {compact ? (
                <Modal
                    sheet
                    open={open}
                    title={t('preview.postToSite', { site: siteName })}
                    onClose={onClose}
                >
                    {children}
                </Modal>
            ) : (
                <DirPopover
                    portal
                    shade={false}
                    anchor={button.current}
                    anchorBias="corner"
                    label={t('preview.post')}
                    open={open}
                    onClose={onClose}
                >
                    <div className="post-popover">
                        <header className="i-head">
                            <h2>{t('preview.postTo')}</h2>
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
    const { t } = useI18n();
    const mode = (value: boolean, name: string) => (
        <button type="button" aria-pressed={source === value} onClick={() => onSourceChange(value)}>
            {name}
        </button>
    );
    return (
        <div className="examine-bar" role="group" aria-label={t('preview.examine.ariaLabel')}>
            <EyeIcon />
            <span className="i-label" role="status">
                <strong>{label}</strong>
                {data && (
                    <span className="i-type">
                        {' '}
                        {t('preview.examine.asItLeaves', { type: dataTypeName(data, t) })}
                    </span>
                )}
            </span>
            {data instanceof HtmlData && (
                <span className="i-modes">
                    {mode(false, t('preview.examine.rendered'))}
                    {mode(true, t('preview.examine.source'))}
                </span>
            )}
            <button
                type="button"
                className="i-close"
                aria-label={t('preview.examine.back')}
                title={t('preview.examine.back')}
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
function splitPart(
    document: Document,
    partId: string,
    fits: (html: string) => boolean,
    t: (key: string) => string
) {
    const found = document.splittableContent(partId);
    if ('reason' in found) return found.reason;
    const contents = (found.module.data as { contents?: string }).contents ?? '';
    if (contents.includes(SPLIT_MARKER)) {
        const marked = splitHtmlAtMarker(contents);
        if (!marked) return t('preview.split.markerPosition');
        if (!fits(marked.first)) return t('preview.split.contentTooLong');
        document.splitPart(partId, marked.first, marked.second);
        return null;
    }
    const result = splitHtml(contents, fits);
    if (!result) {
        return t('preview.split.noSuitablePlace');
    }
    document.splitPart(partId, result.first, result.second);
    return null;
}
