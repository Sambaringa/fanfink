import {
    createRef,
    useState,
    useEffect,
    useId,
    PureComponent,
    useRef,
    useInsertionEffect,
} from 'react';
import { Document, ModuleId, RenderState, RenderTarget } from '../../document';
import { moduleInstanceDescription } from '../../plugins';
import { CodeEditor } from './code-editor';
import { javascript } from '@codemirror/lang-javascript';
import { PostPreview, PreviewConfig, makeDefaultPreviewConfig } from './post-preview';
import { DataPreview } from './data-preview';
import { SITE_TARGETS } from '../../targets';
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
import { PlusIcon, SidebarActiveIcon, SidebarIcon } from './icons';

/** Site-selector entry that opens the custom site editor instead of switching targets. */
const EDIT_PROFILES = '__edit-profiles';
import './preview.scss';
import { useI18n } from '../../i18n/context';
import { Select } from '../../uikit/select';
import Checkbox from '../../uikit/checkbox';
import { createPortal } from 'react-dom';

export function Preview({
    document,
    desktopToolbar,
    render,
    partId,
    onPartChange,
    copiedParts,
    onPartCopied,
    clickToRender,
    stale,
    onTargetChange,
    onLiveChange,
    onRender,
    onOpenModule,
    isSimpleView = false,
    panelOpen = true,
    onTogglePanel,
    onOpenPanel,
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
    const jumpToExport = () => {
        const actions =
            previewContainer.current?.querySelector<HTMLElement>('[data-export-actions]');
        if (!actions) return;
        actions.focus({ preventScroll: true });
        actions.scrollIntoView({ block: 'center', inline: 'nearest' });
    };
    let exportAvailable = false;
    const outputSelectRef = useRef<HTMLSelectElement>(null);
    const outputSelectMeasureRef = useRef<HTMLSpanElement>(null);
    const outputSiteLabel = t('preview.output.site');

    useEffect(() => {
        const select = outputSelectRef.current;
        const measure = outputSelectMeasureRef.current;

        if (!select || !measure) return;

        const styles = window.getComputedStyle(select);
        const fontSize = parseFloat(styles.fontSize) || 16;

        const padding =
            parseFloat(styles.paddingLeft) +
            parseFloat(styles.paddingRight) +
            parseFloat(styles.borderLeftWidth) +
            parseFloat(styles.borderRightWidth);

        // Дополнительное место для стрелки нативного списка.
        select.style.width = `${measure.getBoundingClientRect().width + padding + fontSize * 2}px`;
    }, [outputSiteLabel]);

    useEffect(() => {
        if (siteTargetPlugin && (!previewConfig || previewConfig.target !== siteTargetPlugin.id)) {
            onPreviewConfigChange(makeDefaultPreviewConfig(siteTargetPlugin));
        }
    }, [siteTargetPlugin]);

    // Only AO3 supports in-preview inline editing; open the left panel when switching targets.
    useEffect(() => {
        if (isSimpleView && onOpenPanel && !panelOpen && siteTargetId !== 'ao3') {
            onOpenPanel();
        }
    }, [isSimpleView, onOpenPanel, panelOpen, siteTargetId]);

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
                    <DataPreview data={data} />
                </div>
            );
        } else if (
            work &&
            !work.parts.some((part) => part.id === shownPart.id)
        ) {
            contents = (
                <div className="i-preview-click-to-render">
                    <p className="i-description">
                        {render.live
                            ? t('preview.selectedChapter.loading')
                            : t('preview.selectedChapter.update')}
                    </p>
                </div>
            );
        } else if (
            work &&
            siteTargetPlugin &&
            previewConfig &&
            previewConfig.target === siteTargetPlugin.id
        ) {
            exportAvailable = true;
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
                        stale={render.rendering}
                        work={work}
                        partId={shownPart.id}
                        posted={shownPart.postedTo[siteTargetId] ?? null}
                        copied={copiedParts.includes(copiedKey(siteTargetId, shownPart.id))}
                        onPartCopied={(id) => onPartCopied(copiedKey(siteTargetId, id))}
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
                        chapterBody={
                            isSimpleView && siteTargetId === 'ao3' && !render.target ? (
                                <InlineChapterEditor
                                    document={document}
                                    partId={shownPart.id}
                                    renderOutput={render.output}
                                    fallbackHtml={
                                        work.parts.find((p) => p.id === shownPart.id)?.content ?? ''
                                    }
                                    panelOpen={panelOpen}
                                    onTogglePanel={() => onTogglePanel?.()}
                                    onOpenModule={onOpenModule}
                                />
                            ) : undefined
                        }
                        editPanel={
                            onTogglePanel
                                ? {
                                      open: panelOpen,
                                      onOpen: () => (onOpenPanel ?? onTogglePanel)(),
                                  }
                                : undefined
                        }
                    />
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
                    {module
                        ? t('preview.error.fixModule')
                        : t('preview.error.undoOrCheck')}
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

    const partLabel = siteTargetPlugin?.partLabel ?? 'Part';
    const displayPartLabel =
        partLabel === 'Chapter'
            ? t('preview.part.chapter')
            : partLabel === 'Part'
              ? t('preview.part.part')
              : siteTargetPlugin?.partLabelKey
                ? t(siteTargetPlugin.partLabelKey)
                : partLabel;

    const addPartTitle =
        partLabel === 'Chapter'
            ? t('preview.part.addChapter')
            : partLabel === 'Part'
              ? t('preview.part.addPart')
              : t('preview.part.add', {
                  part: siteTargetPlugin?.partLabelAccusativeKey
                      ? t(siteTargetPlugin.partLabelAccusativeKey)
                      : partLabel.toLowerCase(),
              });
    const modules = document.modules;
    const outputTargets = [];
    for (let i = 0; i < modules.length; i++) {
        const module = modules[i];
        outputTargets.push(
            <option value={module.id} key={module.id}>
                {i + 1}. {module.title ||
                    moduleInstanceDescription(module.plugin.id, module.data, t) ||
                    module.plugin.description(module.data)}
            </option>
        );
    }

    const liveCheckbox = useId();


    const canToggleSections = !!onTogglePanel && siteTargetId === 'ao3';

    const selectPart = (id: string) => {
        onPartChange(id);
        if (render.target) onTargetChange(null);
    };

    const panelButton =
        isSimpleView && onTogglePanel ? (
            <button
                type="button"
                className={'panel-toggle-button' + (panelOpen ? ' is-open' : '')}
                aria-pressed={canToggleSections ? panelOpen : undefined}
                disabled={!canToggleSections}
                title={panelOpen ? t('preview.panel.hide') : t('preview.panel.show')}
                onClick={onTogglePanel}
            >
                {panelOpen ? <SidebarActiveIcon /> : <SidebarIcon />}
                <span>{t('preview.panel')}</span>
            </button>
        ) : null;

    const partSelect = (
        <Select
            className="part-select"
            wrapperClassName="part-select-wrap"
            aria-label={
                partLabel === 'Chapter'
                    ? t('preview.part.ariaLabel')
                    : t('preview.part.toPreview', {
                          part: displayPartLabel.toLowerCase(),
                      })
            }
            title={
                shownPart.title ||
                `${displayPartLabel} ${document.parts.indexOf(shownPart) + 1}`
            }
            value={shownPart.id}
            disabled={document.parts.length <= 1}
            onChange={(e) => selectPart((e.target as HTMLSelectElement).value)}
        >
            {document.parts.map((part, i) => (
                <option value={part.id} key={part.id}>
                    {displayPartLabel} {i + 1}
                    {part.title ? `: ${part.title}` : ''}
                </option>
            ))}
        </Select>
    );

    const addPartButton = (
        <button
            type="button"
            className="add-part-button"
            aria-label={`+ ${displayPartLabel}`}
            title={addPartTitle}
            onClick={() => {
                void document
                    .addPartWithText(
                        t('partsList.defaultTextTitle', {
                            label: displayPartLabel,
                        })
                    )
                    .then((added) => selectPart(added.id));
            }}
        >
            <PlusIcon />
            <span>{displayPartLabel}</span>
        </button>
    );

    const postButton = (
        <button
            type="button"
            className="preview-export"
            disabled={!exportAvailable || !!render.target}
            onClick={jumpToExport}
        >
            {t('preview.post')}
        </button>
    );

    const outputSelect = (
        <Select
            className="output-select"
            wrapperClassName="output-select-wrap"
            aria-label={t('preview.output.ariaLabel')}
            title={t('preview.output.title')}
            value={render.target || 'output'}
            onChange={(e) => {
                const target = (e.target as HTMLSelectElement).value;
                onTargetChange(target === 'output' ? null : target);
            }}
        >
            <option value="output">{outputSiteLabel}</option>
            <optgroup label={t('preview.output.module')}>
                {outputTargets}
            </optgroup>
        </Select>
    );

    const siteSelect = (
        <Select
            className="site-target-select"
            wrapperClassName="site-target-select-wrap"
            aria-label={t('preview.site.ariaLabel')}
            title={t('preview.site.title')}
            value={siteTargetId}
            disabled={!!render.target}
            onChange={(e) => {
                const value = (e.target as HTMLSelectElement).value;
                if (value === EDIT_PROFILES) setEditingProfiles(true);
                else setSiteTargetId(value);
            }}
        >
            {Object.entries(SITE_TARGETS).map(([id, def]) => (
                <option value={id} key={id}>
                    {def.title}
                </option>
            ))}
            {profiles.map((profile) => (
                <option
                    value={PROFILE_TARGET_PREFIX + profile.id}
                    key={profile.id}
                >
                    {profile.title}
                </option>
            ))}
            <option value={EDIT_PROFILES}>{t('preview.site.custom')}</option>
        </Select>
    );

    const liveUpdate = (
        <span className="live-update">
            <Checkbox
                id={liveCheckbox}
                checked={render.live}
                onChange={onLiveChange}
            />{' '}
            <label htmlFor={liveCheckbox}>{t('preview.liveUpdate')}</label>
        </span>
    );

    const updateButton = (
        <button
            type="button"
            className={'render-button' + (stale ? ' is-stale' : '')}
            aria-hidden={render.live || undefined}
            disabled={render.live || !!clickToRender}
            data-reserved={render.live || undefined}
            title={t('preview.update')}
            onClick={onRender}
        >
            {t('preview.update')}
        </button>
    );

    const previewStatus = (
        <span className="preview-stale" role="status">
            {stale && !render.live ? t('preview.stale') : ''}
        </span>
    );

    const renderIndicator = (
        <span
            className={'render-indicator' + (render.rendering ? ' is-rendering' : '')}
        />
    );

    const desktopPreviewHeader = (
        <div
            className="preview-header"
            role="group"
            aria-label={t('preview.ariaLabel')}
        >
            <div className="preview-config">
                <div className="preview-actions">
                    {panelButton}
                    {partSelect}
                    {addPartButton}
                    {postButton}
                </div>

                <div className="preview-controls">
                    {outputSelect}
                    {siteSelect}
                    {liveUpdate}
                    {updateButton}
                </div>

                {previewStatus}
            </div>

            {renderIndicator}
        </div>
    );

    const compactPreviewHeader = (
        <div className="preview-header">
            <div className="preview-config">
                {panelButton}
                {outputSelect}
                {partSelect}
                {addPartButton}
                {siteSelect}
                {postButton}
                {liveUpdate}
                {updateButton}
                {previewStatus}
            </div>

            {renderIndicator}
        </div>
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
            {desktopToolbar?.isConnected
                ? createPortal(desktopPreviewHeader, desktopToolbar)
                : compactPreviewHeader}
            <div className="i-contents">
                <div className="i-preview-area">{contents}</div>

                <div className="i-error-area" ref={postErrorPortal}>
                    {errorContents}
                </div>
            </div>
        </div>
    );
}

namespace Preview {
    export interface Props {
        document: Document;
        desktopToolbar?: HTMLDivElement;
        render: RenderState;
        /** The part shown in the post preview; null = the first part. */
        partId: string | null;
        onPartChange: (partId: string) => void;
        /** Parts whose output was copied this session. */
        copiedParts: string[];
        onPartCopied: (partId: string) => void;
        clickToRender: (() => void) | null;
        /** With Live Update off: the work changed since the render on screen. */
        stale: boolean;
        onTargetChange: (target: RenderTarget) => void;
        onLiveChange: (live: boolean) => void;
        onRender: () => void;
        /** Shows a module's editor, e.g. the one a render error came from. */
        onOpenModule: (moduleId: ModuleId) => void;
        /** Enables direct in-preview WYSIWYG chapter editing in Simple view. */
        isSimpleView?: boolean;
        /** Whether the left technical panel is currently expanded (desktop Simple view). */
        panelOpen?: boolean;
        onTogglePanel?: () => void;
        onOpenPanel?: () => void;
    }
}

class SourceJavascript extends PureComponent<{ source: string; line?: number }> {
    extensions = [javascript()];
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
                extensions={this.extensions}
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
