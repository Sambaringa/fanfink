import {
    createRef,
    useState,
    useEffect,
    useId,
    PureComponent,
    useRef,
    useInsertionEffect,
} from 'react';
import { createPortal } from 'react-dom';
import { Document, ModuleId, RenderState, RenderTarget } from '../../document';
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
import { EditIcon, PlusIcon } from './icons';

/** Site-selector entry that opens the custom site editor instead of switching targets. */
const EDIT_PROFILES = '__edit-profiles';
import './preview.scss';
import { Select } from '../../uikit/select';
import Checkbox from '../../uikit/checkbox';
import { CompactChoice, CompactPopover } from '../compact-popover';
import { showAlert } from '../dialogs';
import { CompactChapterPicker } from './compact-chapter-picker';

export type CompactPane = 'edit' | 'preview' | 'graph';

export interface CompactPreviewNavigation {
    toolbar: HTMLDivElement | null;
    pane: CompactPane;
    graphOpen: boolean;
    onPaneChange(pane: CompactPane): void;
}

export function Preview({
    document,
    compact,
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

    useEffect(() => {
        if (siteTargetPlugin && (!previewConfig || previewConfig.target !== siteTargetPlugin.id)) {
            onPreviewConfigChange(makeDefaultPreviewConfig(siteTargetPlugin));
        }
    }, [siteTargetPlugin]);

    // Only AO3 supports in-preview inline editing; open the left panel when switching targets.
    useEffect(() => {
        if (!compact && isSimpleView && onOpenPanel && !panelOpen && siteTargetId !== 'ao3') {
            onOpenPanel();
        }
    }, [compact, isSimpleView, onOpenPanel, panelOpen, siteTargetId]);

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
                    <DataPreview data={data} />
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

    const partLabel = siteTargetPlugin?.partLabel ?? 'Part';
    const outputOptions = document.modules.map((module, index) => ({
        id: module.id,
        label: index + 1 + '. ' + (module.title || module.plugin.description(module.data)),
    }));
    const addPart = () => {
        void document
            .addPartWithText(partLabel)
            .then((added) => selectPart(added.id))
            .catch((error) =>
                showAlert(String(error), { title: 'Could not add ' + partLabel.toLowerCase() })
            );
    };
    const selectPart = (id: string) => {
        onPartChange(id);
        if (render.target) onTargetChange(null);
    };
    const siteLabel =
        SITE_TARGETS[siteTargetId]?.title ??
        profiles.find((profile) => PROFILE_TARGET_PREFIX + profile.id === siteTargetId)?.title;
    const siteSelector = (
        <Select
            className="site-target-select"
            wrapperClassName="site-target-select-wrap"
            disabled={!!render.target}
            aria-label="Site to preview for"
            title={(!compact && siteLabel) || 'The site this is previewed and exported for'}
            value={siteTargetId}
            onChange={(event) => {
                const value = (event.target as HTMLSelectElement).value;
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
                <option value={PROFILE_TARGET_PREFIX + profile.id} key={profile.id}>
                    {profile.title}
                </option>
            ))}
            <option value={EDIT_PROFILES}>custom sites.</option>
        </Select>
    );
    const staleMessage =
        stale && !render.live
            ? 'Out of date: the preview and copy buttons still show your work before your latest changes.'
            : '';
    const paneLabels: Record<CompactPane, string> = {
        preview: 'Preview',
        edit: compact?.graphOpen ? 'Modules' : 'Sections',
        graph: 'Graph',
    };
    const phoneToolbar = compact?.toolbar?.isConnected
        ? createPortal(
              <>
                  <CompactPopover label="View" value={paneLabels[compact.pane]}>
                      {(close) => (
                          <>
                              {(compact.graphOpen
                                  ? (['preview', 'edit', 'graph'] as const)
                                  : (['preview', 'edit'] as const)
                              ).map((pane) => (
                                  <CompactChoice
                                      key={pane}
                                      current={compact.pane === pane}
                                      onClick={() => close(() => compact.onPaneChange(pane))}
                                  >
                                      {paneLabels[pane]}
                                  </CompactChoice>
                              ))}
                              {compact.pane === 'preview' && outputOptions.length > 0 && (
                                  <>
                                      <p className="i-heading">Preview output</p>
                                      <CompactChoice
                                          current={!render.target}
                                          onClick={() => close(() => onTargetChange(null))}
                                      >
                                          Site preview
                                      </CompactChoice>
                                      {outputOptions.map((option) => (
                                          <CompactChoice
                                              key={option.id}
                                              current={render.target === option.id}
                                              onClick={() => close(() => onTargetChange(option.id))}
                                          >
                                              {option.label}
                                          </CompactChoice>
                                      ))}
                                  </>
                              )}
                          </>
                      )}
                  </CompactPopover>
                  {compact.pane !== 'graph' && (
                      <CompactChapterPicker
                          document={document}
                          label={partLabel}
                          selected={shownPart}
                          onNew={addPart}
                          onSelect={selectPart}
                          onPartChange={onPartChange}
                          onOpenModule={onOpenModule}
                          removesContent={isSimpleView}
                      />
                  )}
                  {compact.pane === 'preview' && (
                      <CompactPopover
                          label="Preview options"
                          ellipsis
                          actionList
                          notice={staleMessage ? 'out of date' : undefined}
                      >
                          {(close) => (
                              <>
                                  {exportAvailable && (
                                      <CompactChoice
                                          className="compact-choice is-primary"
                                          onClick={() => close(jumpToExport)}
                                      >
                                          Export
                                      </CompactChoice>
                                  )}
                                  {!render.target && siteSelector}
                                  <CompactChoice
                                      aria-pressed={render.live}
                                      onClick={() => onLiveChange(!render.live)}
                                  >
                                      {'Live update: ' + (render.live ? 'on' : 'off')}
                                  </CompactChoice>
                                  {staleMessage && <p>{staleMessage}</p>}
                                  {!render.live && (
                                      <CompactChoice onClick={() => close(onRender)}>
                                          Update preview
                                      </CompactChoice>
                                  )}
                              </>
                          )}
                      </CompactPopover>
                  )}
                  <span className="compact-preview-status" role="status">
                      {staleMessage}
                  </span>
              </>,
              compact.toolbar
          )
        : null;

    const liveCheckbox = useId();

    const canToggleSections = !!onTogglePanel && siteTargetId === 'ao3';
    const desktopControls =
        !compact && desktopToolbar?.isConnected
            ? createPortal(
                  <div className="preview-header" role="group" aria-label="Preview controls">
                      <div className="preview-config">
                          <div className="preview-actions">
                              {isSimpleView && (
                                  <button
                                      type="button"
                                      className={
                                          'panel-toggle-button' +
                                          (panelOpen && onTogglePanel ? ' is-open' : '')
                                      }
                                      aria-pressed={onTogglePanel ? panelOpen : undefined}
                                      disabled={!canToggleSections}
                                      title={
                                          !canToggleSections
                                              ? 'This site uses the Sections panel for editing'
                                              : panelOpen
                                              ? 'Hide editing sections'
                                              : 'Show editing sections'
                                      }
                                      onClick={onTogglePanel}
                                  >
                                      <EditIcon />
                                      <span>Edit sections</span>
                                  </button>
                              )}
                              <Select
                                  className="part-select"
                                  wrapperClassName="part-select-wrap"
                                  aria-label={`${partLabel} to preview`}
                                  title={
                                      shownPart.title ||
                                      `${partLabel} ${document.parts.indexOf(shownPart) + 1}`
                                  }
                                  value={shownPart.id}
                                  disabled={document.parts.length <= 1}
                                  onChange={(e) => selectPart(e.currentTarget.value)}
                              >
                                  {document.parts.map((part, i) => (
                                      <option value={part.id} key={part.id}>
                                          {partLabel} {i + 1}
                                          {part.title ? `: ${part.title}` : ''}
                                      </option>
                                  ))}
                              </Select>
                              <button
                                  type="button"
                                  className="add-part-button"
                                  aria-label={`+ ${partLabel}`}
                                  title={`Add a new ${partLabel.toLowerCase()}`}
                                  onClick={addPart}
                              >
                                  <PlusIcon />
                                  <span>{partLabel}</span>
                              </button>
                              <button
                                  type="button"
                                  className="preview-export"
                                  disabled={!exportAvailable || !!render.target}
                                  onClick={jumpToExport}
                              >
                                  Export
                              </button>
                          </div>
                          <div className="preview-controls">
                              <Select
                                  className="output-select"
                                  wrapperClassName="output-select-wrap"
                                  aria-label="What to preview"
                                  title="What to preview: the finished page, or what one module produces"
                                  value={render.target || 'output'}
                                  onChange={(e) => {
                                      const target = e.currentTarget.value;
                                      onTargetChange(target === 'output' ? null : target);
                                  }}
                              >
                                  <option value="output">
                                      {isSimpleView ? 'Preview' : 'Site preview'}
                                  </option>
                                  <optgroup label="One module's output">
                                      {outputOptions.map((option) => (
                                          <option value={option.id} key={option.id}>
                                              {option.label}
                                          </option>
                                      ))}
                                  </optgroup>
                              </Select>
                              {siteSelector}
                              <span className="live-update">
                                  <Checkbox
                                      id={liveCheckbox}
                                      checked={render.live}
                                      onChange={onLiveChange}
                                  />
                                  <label htmlFor={liveCheckbox}>Live update</label>
                              </span>
                              <button
                                  type="button"
                                  className={'render-button' + (stale ? ' is-stale' : '')}
                                  aria-hidden={render.live || undefined}
                                  disabled={render.live || !!clickToRender}
                                  data-reserved={render.live || undefined}
                                  title={clickToRender ? 'Show preview first' : 'Update preview'}
                                  onClick={onRender}
                              >
                                  Update
                              </button>
                          </div>
                          {/* Always mounted so screen readers announce it when it fills in. */}
                          <span className="preview-stale" role="status">
                              {staleMessage}
                          </span>
                      </div>
                      <span
                          className={'render-indicator' + (render.rendering ? ' is-rendering' : '')}
                      />
                  </div>,
                  desktopToolbar
              )
            : null;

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
            {phoneToolbar}
            {desktopControls}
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
        compact?: CompactPreviewNavigation;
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
