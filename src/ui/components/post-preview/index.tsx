import React, { Fragment, useContext, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useI18n } from '../../../i18n';
import { RenderContext } from '../../render-context';
import { scopeCss } from '../../../targets/delivery/scope-css';
import { partScopeClass } from '../../../targets/delivery/shared-stylesheet';
import { diffSkinRules, liftedSkinRules } from '../../../targets/delivery/skin-record';
import { PreviewRenderIcon } from '../icons';
import './index.scss';
import { createPortal } from 'react-dom';
import { DirPopover } from '../../../uikit/dir-popover';
import { JsonValue, PostedSnapshot, WorkOutput } from '../../../document';
import { fnv1a36 } from '../../../util/hash';
import { countWords } from '../../../util/word-count';
import type { PostData, PostPart, PostSkin } from './post-data';
import {
    ErrorMessage,
    LiveRenderFn,
    PreviewConfig,
    PushError,
    RenderResult,
    SharedPreviewSetting,
    SiteTargetConfigItem,
    SiteTargetExportOutput,
    SiteTargetPlugin,
    SiteTargetPreviewProps,
    WorkExportOutput,
} from '../../../targets/types';
import Checkbox from '../../../uikit/checkbox';

export type { PreviewConfig } from '../../../targets/types';
export { makeDefaultPreviewConfig } from '../../../targets/types';

const RESET_ON_RENDER = true;
const EMPTY_SKIN_RECORD: Record<string, string> = {};
const EMPTY_PROTECTED_CLASSES: string[] = [];

function FallbackRenderedProse({
    html,
    error,
    errorPortal,
}: {
    html: string;
    error: React.ReactNode | null;
    errorPortal: HTMLDivElement | null;
}) {
    return (
        <>
            <div
                className="inner-prose prose p-prose co-prose basic-renderer"
                role="article"
                dangerouslySetInnerHTML={{ __html: html }}
            />
            {error && errorPortal
                ? createPortal(<div className="inner-render-error">{error}</div>, errorPortal)
                : null}
        </>
    );
}

function LiveRenderedProse({
    renderId,
    rendered,
    readMore,
    onReadMoreChange,
}: {
    renderId: string;
    rendered: RenderResult;
    readMore: boolean;
    onReadMoreChange: (r: boolean) => void;
}) {
    const { t } = useI18n();
    return (
        <Fragment>
            <div
                className="inner-prose prose p-prose co-prose live-renderer"
                role="article"
                key={RESET_ON_RENDER && renderId}
            >
                {rendered.initial}
                {readMore ? rendered.expanded : null}
            </div>
            {rendered.expandedLength ? (
                <a className="prose-read-more" onClick={() => onReadMoreChange(!readMore)}>
                    {readMore ? t('postPreview.readLess') : t('postPreview.readMore')}
                </a>
            ) : null}
        </Fragment>
    );
}

function useLiveRenderer<Config extends JsonValue>(
    plugin: SiteTargetPlugin<Config>,
    enabled: boolean
): LiveRenderFn<Config> | null {
    const [renderer, setRenderer] = useState<{
        plugin: SiteTargetPlugin<Config>;
        render: LiveRenderFn<Config>;
    } | null>(null);

    useEffect(() => {
        if (!enabled || !plugin.loadLiveRenderer) return;

        let cancelled = false;

        const tryLoad = () => {
            void plugin.loadLiveRenderer?.().then(
                (render) => {
                    if (!cancelled) setRenderer({ plugin, render });
                },
                // Keep the bundled preview while the optional mirror is unreachable.
                () => {}
            );
        };

        if (navigator.onLine !== false) tryLoad();
        window.addEventListener('online', tryLoad);

        return () => {
            cancelled = true;
            window.removeEventListener('online', tryLoad);
        };
    }, [enabled, plugin]);

    return renderer?.plugin === plugin && enabled ? renderer.render : null;
}

function getLiveRendererErrorMessage(
    rendered: any,
    t: ReturnType<typeof useI18n>['t']
): React.ReactNode | null {
    const paragraph = rendered?.props?.children;
    if (rendered?.props?.className === 'not-prose' && paragraph?.type === 'p') {
        if (
            typeof paragraph.props?.children === 'string' &&
            paragraph.props.children.includes('support embeds')
        ) {
            return React.cloneElement(
                rendered,
                {},
                React.cloneElement(paragraph, {}, t('cohost.errors.embedsUnsupported'))
            );
        }
        return rendered;
    }
    return null;
}

function MarkdownRenderer<Config extends JsonValue>({
    renderId,
    pluginId,
    liveRenderer,
    config,
    markdown,
    fallbackHtml,
    readMore,
    onReadMoreChange,
    errorPortal,
    onRender,
    onExportSource,
}: {
    renderId: string;
    pluginId: string;
    liveRenderer: LiveRenderFn<Config> | null;
    config: Config;
    markdown: string;
    fallbackHtml: string;
    readMore: boolean;
    onReadMoreChange: (b: boolean) => void;
    errorPortal: HTMLDivElement | null;
    onRender: () => void;
    onExportSource: (html: string) => void;
}) {
    const { t } = useI18n();
    const [rendered, setRendered] = useState<RenderResult | null>(null);
    const [error, setError] = useState<React.ReactNode | null>(null);

    const [triggerOnRender, setTriggerOnRender] = useState(0);

    useEffect(() => {
        if (liveRenderer) {
            const thisRenderId = renderId;

            liveRenderer(markdown, config)
                .then((result) => {
                    if (renderId !== thisRenderId) return;

                    const error =
                        getLiveRendererErrorMessage(result.initial, t) ||
                        getLiveRendererErrorMessage(result.expanded, t);
                    setError(error);

                    if (error) {
                        setRendered(null);
                    } else {
                        setRendered(result);
                    }
                })
                .catch((error) => {
                    if (renderId !== thisRenderId) return;
                    // oh well
                    console.error('live renderer error', error);
                    setRendered(null);
                    setError(<div className={`${pluginId}-message-box`}>{error.toString()}</div>);
                })
                .finally(() => {
                    setTriggerOnRender((n) => n + 1);
                });
        } else {
            onRender();
        }
    }, [liveRenderer, config, markdown]);

    useEffect(() => {
        if (!triggerOnRender) return;

        // Serialize the accurate rendered HTML for export: the live renderer's full output
        // (initial + expanded, regardless of the read-more toggle) when it's active, else the
        // approximate fallback string.
        const finish = (source: string) => {
            onExportSource(source);
            onRender();
        };
        if (!liveRenderer || !rendered) {
            finish(fallbackHtml);
            return;
        }
        let outdated = false;
        // Only live renderers need React's HTML output, and it's large.
        import('react-dom/server')
            .then(({ renderToStaticMarkup }) =>
                renderToStaticMarkup(
                    <>
                        {rendered.initial}
                        {rendered.expanded}
                    </>
                )
            )
            .catch(() => fallbackHtml)
            .then((source) => !outdated && finish(source));
        return () => {
            outdated = true;
        };
    }, [triggerOnRender]);

    if (liveRenderer && rendered) {
        return (
            <LiveRenderedProse
                renderId={renderId}
                rendered={rendered}
                readMore={readMore}
                onReadMoreChange={onReadMoreChange}
            />
        );
    }

    return <FallbackRenderedProse html={fallbackHtml} error={error} errorPortal={errorPortal} />;
}

export function PostPreview({
    renderId,
    workTitle,
    author,
    onWorkTitleChange,
    onAuthorChange,
    partTitleFor,
    onPartTitleChange,
    partMenu,
    work,
    partId,
    error,
    stale,
    plugin,
    config,
    onConfigChange,
    readMore,
    onReadMoreChange,
    errorPortal,
    postedFor,
    isCopied,
    onPartCopied,
    onPostedChange,
    onChangedPartsChange,
    onCleanupUnusedStyles,
    onPruneProtectedStyles,
    onSplitPart,
    chapterBody,
    hideStyles = false,
    children,
}: PostPreview.Props) {
    const partIndex = Math.max(
        0,
        work.parts.findIndex((p) => p.id === partId)
    );
    const part = work.parts[partIndex];
    // Posting state is per site, so a crossposted work tracks each site separately.
    const skinRecord = work.skinRecords[plugin.id] ?? EMPTY_SKIN_RECORD;
    const protectedClasses = work.protectedSkinClasses[plugin.id] ?? EMPTY_PROTECTED_CLASSES;
    const skinBaseline = work.skinBaselines[plugin.id] ?? null;
    const markdown = part.content;
    const cssInput = [work.workCss, part.css].filter(Boolean).join('\n');

    // Memoized: the fallback can be a full DOM pipeline (AO3) and shouldn't rerun on unrelated renders.
    const fallbackResult = useMemo(() => {
        const errs: ErrorMessage[] = [];
        try {
            const html = plugin.renderFallback(markdown, config.targetConfig, (id, props) =>
                errs.push({ id, props })
            );
            return { html, error: null as Error | null, errs };
        } catch (err) {
            return { html: '', error: err as Error, errs };
        }
    }, [plugin, markdown, config.targetConfig]);
    const html = fallbackResult.html;
    if (fallbackResult.error) error = fallbackResult.error;
    const renderErrors: ErrorMessage[] = [...fallbackResult.errs];

    const liveRenderer = useLiveRenderer(plugin, config.useLiveRenderer);
    const activeLiveRenderer = config.useLiveRenderer ? liveRenderer : null;

    // Accurate rendered HTML of the part on screen (see MarkdownRenderer.onExportSource), kept
    // with the content it came from so a stale render of another part is never exported.
    const [renderedHtml, setRenderedHtml] = useState({ markdown: '', html: '' });
    const liveHtml =
        activeLiveRenderer && renderedHtml.markdown === markdown ? renderedHtml.html : null;
    const liveHtmlPartId = liveHtml !== null ? part.id : null;
    const exportResult = useMemo(() => {
        const errs: ErrorMessage[] = [];
        try {
            const output = plugin.export(
                {
                    parts: work.parts.map((p) => ({
                        id: p.id,
                        title: p.title,
                        source: p.content,
                        html: liveHtmlPartId === p.id ? liveHtml : null,
                        css: p.css,
                        posted: p.postedTo[plugin.id] ?? null,
                    })),
                    workCss: work.workCss,
                    cssSources: work.cssSources,
                    skinRecord,
                    protectedSkinClasses: protectedClasses,
                    config: config.targetConfig,
                },
                (id, props) => errs.push({ id, props })
            );
            return { output, error: null as Error | null, errs };
        } catch (err) {
            const output: WorkExportOutput = { parts: new Map(), work: new Map() };
            return { output, error: err as Error, errs };
        }
    }, [plugin, work, liveHtmlPartId, liveHtml, config.targetConfig, skinRecord, protectedClasses]);

    // The part on screen's own artifacts plus the work-wide ones, which is what the chrome shows.
    const exportOutput: SiteTargetExportOutput = useMemo(
        () =>
            new Map([
                ...(exportResult.output.parts.get(part.id) ?? []),
                ...exportResult.output.work,
            ]),
        [exportResult, part.id]
    );
    if (exportResult.error) error = exportResult.error;
    renderErrors.push(...exportResult.errs);

    // Inject the target's CSS outputs (AO3's workskin) or, if it has none (cohost inlines styles),
    // the authored CSS, scoped under previewCssScope.
    const styleOutputs = useMemo(() => {
        const cssTypedOutputs = plugin.outputs
            .filter((o) => o.typeId === 'text/css')
            .map((o) => exportOutput.get(o.id))
            .filter((s): s is string => !!s);
        const styleSources = cssTypedOutputs.length ? cssTypedOutputs : cssInput ? [cssInput] : [];
        return styleSources.map((css) =>
            plugin.previewCssScope ? scopeCss(css, plugin.previewCssScope) : css
        );
    }, [plugin, exportOutput, cssInput]);
    const needsPartScope =
        plugin.outputs.some((output) => output.scope === 'work' && output.typeId === 'text/css') &&
        work.cssSources.some(
            (source) =>
                source.partIds.length < work.parts.length &&
                source.partIds.includes(part.id) &&
                !!source.css.trim()
        );

    const proseContainer = useRef<HTMLDivElement>(null);
    const [asyncErrors, setAsyncErrors] = useState<ErrorMessage[]>([]);

    const newAsyncErrors = asyncErrors.slice();
    const pushAsyncError: PushError = (id, props) => {
        // we mutate to fix janky update coalescion issues
        newAsyncErrors.push({ id, props });
        setAsyncErrors(newAsyncErrors);
    };

    const pushAsyncErrorRef = useRef(pushAsyncError);
    pushAsyncErrorRef.current = pushAsyncError;
    const asyncErrorRenderId = useRef(0);

    const onRender = () => {
        newAsyncErrors.splice(0);
        setAsyncErrors(newAsyncErrors);
        const thisRenderId = ++asyncErrorRenderId.current;

        if (proseContainer.current && plugin.scanForAsyncErrors) {
            plugin.scanForAsyncErrors(proseContainer.current, (id, props) => {
                if (thisRenderId !== asyncErrorRenderId.current) return;
                pushAsyncErrorRef.current(id, props);
            });
        }
    };

    const supports = (s: SharedPreviewSetting) => !!plugin.previewSettings?.includes(s);
    const darkTheme = supports('darkTheme') && config.darkTheme;
    const siteDarkTheme = supports('siteDarkTheme') && config.siteDarkTheme;
    const reducedMotion = supports('prefersReducedMotion') && config.prefersReducedMotion;

    const htmlOutputId = plugin.outputs[0].id;
    const postedHtml = exportOutput.get(htmlOutputId) ?? '';
    const words = useMemo(() => countWords(postedHtml), [postedHtml]);
    // Kept per part: a render usually changes one part, and hashing the others again is waste.
    const hashes = useRef(new Map<string, { html: string; hash: string }>());
    const hashOf = (id: string, html: string) => {
        const known = hashes.current.get(id);
        if (known?.html === html) return known.hash;
        const hash = fnv1a36(html);
        hashes.current.set(id, { html, hash });
        return hash;
    };
    const skinOutput = plugin.outputs.find(
        (output) => output.scope === 'work' && output.typeId === 'text/css'
    );
    const skinCss = skinOutput ? exportOutput.get(skinOutput.id) ?? '' : null;
    const unusedStyles = useMemo(
        () =>
            skinOutput
                ? Object.entries(skinRecord)
                      .filter(
                          ([name]) =>
                              !protectedClasses.includes(name) &&
                              !work.parts.some((p) => p.postedTo[plugin.id]?.classes.includes(name))
                      )
                      .map(([className, css]) => ({ className, css }))
                : [],
        [skinOutput, skinRecord, protectedClasses, work.parts, plugin.id]
    );

    const currentClasses = useMemo(
        () =>
            skinOutput && protectedClasses.length
                ? new Set(
                      [...exportResult.output.parts.values()].flatMap((outputs) =>
                          liftedClasses(outputs.get('html') ?? '')
                      )
                  )
                : new Set<string>(),
        [skinOutput, protectedClasses.length, exportResult]
    );

    const protectedStyles = useMemo(
        () =>
            skinOutput
                ? protectedClasses
                      .filter(
                          (name) =>
                              skinRecord[name] &&
                              !currentClasses.has(name) &&
                              !work.parts.some((p) => p.postedTo[plugin.id]?.classes.includes(name))
                      )
                      .map((className) => ({ className, css: skinRecord[className] }))
                : [],
        [skinOutput, protectedClasses, skinRecord, currentClasses, work.parts, plugin.id]
    );
    // A site's real renderer only sees the part on screen; the others are approximations, so
    // they can't be said to differ from what was posted.
    const isExact = (id: string) => !activeLiveRenderer || id === part.id;
    const postParts: PostPart[] = work.parts.map((p, index) => {
        const output = exportResult.output.parts.get(p.id) ?? new Map();
        const posted = postedFor(p.id);
        return {
            id: p.id,
            index,
            title: partTitleFor(p.id) ?? p.title,
            output,
            posted,
            changed:
                !!posted &&
                !error &&
                isExact(p.id) &&
                hashOf(p.id, output.get(htmlOutputId) ?? '') !== posted.htmlHash,
            copiedUnmarked: !posted && isCopied(p.id),
        };
    });
    const changedParts = postParts.filter((p) => p.changed).map((p) => p.id);
    const changedKey = changedParts.join(' ');
    useEffect(() => onChangedPartsChange?.(changedParts), [changedKey]);

    // Any part posted on the last day may be the one posted last, and matching it is enough.
    const lastPosted = useMemo(() => {
        const snapshots = postParts.flatMap((p) =>
            p.posted?.skinCss !== undefined ? [p.posted] : []
        );
        const lastDay = snapshots.reduce((day, p) => (p.at > day ? p.at : day), '');
        return snapshots.filter((p) => p.at === lastDay).map((p) => p.skinCss!);
    }, [postParts.map((p) => (p.posted ? p.posted.at + p.posted.htmlHash : '')).join(' ')]);
    const skinBase = lastPosted.find((css) => css === skinCss) ?? lastPosted.at(-1) ?? skinBaseline;
    const skinDiff = useMemo(
        () =>
            skinBase !== null && skinCss !== null ? diffSkinRules(skinBase, skinCss) : undefined,
        [skinBase, skinCss]
    );
    const skin: PostSkin | null =
        skinCss === null
            ? null
            : {
                  css: skinCss,
                  state:
                      !skinCss.trim() && !skinBase?.trim()
                          ? 'none'
                          : !skinDiff
                          ? 'new'
                          : skinDiff.added || skinDiff.removed
                          ? 'changed'
                          : 'same',
                  diff: skinDiff,
                  unusedStyles,
                  protectedStyles,
                  cleanupUnusedStyles: onCleanupUnusedStyles,
                  pruneProtectedStyles: onPruneProtectedStyles,
              };

    const maxChars = plugin.partMaxChars ?? null;
    const postData: PostData = {
        plugin,
        part: postParts[partIndex],
        parts: postParts,
        skin,
        words,
        size: postedHtml.length,
        maxSize: maxChars,
        split: () =>
            maxChars
                ? onSplitPart(
                      part.id,
                      // leave room for what export adds (lifted classes, part wrappers)
                      (html) =>
                          plugin.renderFallback(html, config.targetConfig, () => {}).length <=
                          maxChars * 0.9
                  )
                : null,
        issues: renderErrors.concat(asyncErrors),
        failed: !!error,
        canCopyOthers: !activeLiveRenderer,
        onCopied: (partId, outputId) => {
            if (plugin.outputs.find((o) => o.id === outputId)?.scope === 'part') {
                onPartCopied(partId);
            }
        },
        markPosted: (partId) => {
            const html = exportResult.output.parts.get(partId)?.get(htmlOutputId) ?? '';
            const classes = liftedClasses(html);
            const rules = skinCss === null ? {} : liftedSkinRules(skinCss);
            onPostedChange(
                partId,
                {
                    at: new Date().toLocaleDateString('en-CA'), // YYYY-MM-DD, local
                    classes,
                    htmlHash: hashOf(partId, html),
                    ...(skinCss === null ? {} : { skinCss }),
                },
                Object.fromEntries(
                    classes.filter((name) => rules[name]).map((name) => [name, rules[name]])
                )
            );
        },
        unmarkPosted: (partId) => onPostedChange(partId, null, {}),
    };

    const previewProps: SiteTargetPreviewProps<any> = {
        plugin,
        workTitle,
        author,
        onWorkTitleChange,
        onAuthorChange,
        onPartTitleChange: (title) => onPartTitleChange(part.id, title),
        partMenu,
        markdown,
        exportOutput,
        part: {
            index: partIndex,
            count: work.parts.length,
            // the render can lag behind typing; a field showing it would drop keystrokes
            title: partTitleFor(part.id) ?? part.title,
        },
        config: config.targetConfig,
        previewConfig: config,
        onPreviewConfigChange: onConfigChange,
        hasLiveRenderer: !!liveRenderer,
        error,
        renderErrors,
        asyncErrors,
        chapterBody,
    };

    const proseRenderer = (
        <MarkdownRenderer
            renderId={renderId}
            pluginId={plugin.id}
            liveRenderer={activeLiveRenderer}
            config={config.targetConfig}
            markdown={markdown}
            fallbackHtml={html}
            readMore={readMore}
            onReadMoreChange={onReadMoreChange}
            errorPortal={errorPortal}
            onRender={onRender}
            onExportSource={(html) => setRenderedHtml({ markdown, html })}
        />
    );

    return (
        <div
            className={
                'post-preview' +
                ` target-${plugin.id}` +
                (stale ? ' is-stale' : '') +
                (darkTheme ? ' dark-theme' : '') +
                (siteDarkTheme ? ' is-site-dark-theme' : '')
            }
        >
            {!error && !hideStyles && styleOutputs.map((css, i) => <style key={i}>{css}</style>)}
            {plugin.PreviewHeader ? <plugin.PreviewHeader {...previewProps} /> : null}
            {error ? (
                <div className="prose-container p-prose-outer">
                    <div className="inner-prose prose p-prose co-prose is-error">
                        {error
                            .toString()
                            .split('\n')
                            .map((line, i) => (
                                <div key={i}>{line}</div>
                            ))}
                    </div>
                </div>
            ) : (
                <div
                    className="prose-container p-prose-outer co-themed-box"
                    hidden={plugin.id === 'ao3'}
                    ref={proseContainer}
                    data-theme={darkTheme ? 'dark' : 'light'}
                    data-media-color-scheme={siteDarkTheme ? 'dark' : 'light'}
                    style={plugin.disableProseInteraction ? { pointerEvents: 'none' } : undefined}
                >
                    <DynamicStyles reducedMotion={reducedMotion} />
                    {needsPartScope ? (
                        <div className={partScopeClass(part.id)}>{proseRenderer}</div>
                    ) : (
                        proseRenderer
                    )}
                </div>
            )}
            {children?.(postData)}
        </div>
    );
}

namespace PostPreview {
    export interface Props {
        renderId: string;
        workTitle: string;
        author: string;
        onWorkTitleChange: (title: string) => void;
        onAuthorChange: (author: string) => void;
        /** A part's title in the document right now; null if the part is gone. */
        partTitleFor: (partId: string) => string | null;
        onPartTitleChange: (partId: string, title: string) => void;
        partMenu: SiteTargetPreviewProps<any>['partMenu'];
        work: WorkOutput;
        /** The part to show; falls back to the first part if it no longer exists. */
        partId: string | null;
        error?: Error | null;
        stale?: boolean;
        plugin: SiteTargetPlugin<any>;
        config: PreviewConfig;
        onConfigChange: (c: PreviewConfig) => void;
        readMore: boolean;
        onReadMoreChange: (b: boolean) => void;
        errorPortal: HTMLDivElement | null;
        /** Whether and how a part was posted on this site, in the document right now. */
        postedFor: (partId: string) => PostedSnapshot | null;
        /** Whether a part was copied this session. */
        isCopied: (partId: string) => boolean;
        onPartCopied: (partId: string) => void;
        /** Told which posted parts differ from what was posted, when that changes. */
        onChangedPartsChange?: (partIds: string[]) => void;
        onPostedChange: (
            partId: string,
            posted: PostedSnapshot | null,
            skinRules: Record<string, string>
        ) => void;
        onCleanupUnusedStyles: () => void;
        onPruneProtectedStyles: (names: string[]) => void;
        /**
         * Splits a part so its first piece passes `fits`; returns why it couldn't, or null.
         * `fits` measures a candidate piece the way this target renders it.
         */
        onSplitPart: (partId: string, fits: (html: string) => boolean) => string | null;
        /** Optional inline editor rendered in place of static chapter HTML inside the target mockup. */
        chapterBody?: React.ReactNode;
        /** Shows the page without the work's styles, as a reader who turned them off sees it. */
        hideStyles?: boolean;
        /** Renders the Post panel and the status bar from what this render would post. */
        children?: (data: PostData) => React.ReactNode;
    }
}

/** The `eo3-*` classes an exported part's HTML references, sorted. */
function liftedClasses(html: string): string[] {
    const classes = new Set<string>();
    for (const [, value] of html.matchAll(/ class="([^"]*)"/g)) {
        for (const name of value.split(/\s+/)) {
            if (name.startsWith('eo3-') && !name.startsWith('eo3-part-')) classes.add(name);
        }
    }
    return [...classes].sort();
}

type UnifiedConfigItem = SiteTargetConfigItem<PreviewConfig>;

function buildConfigItems(plugin: SiteTargetPlugin<any>): { [k: string]: UnifiedConfigItem } {
    const items: { [k: string]: UnifiedConfigItem } = {
        useLiveRenderer: {
            short: null,
            label: `${plugin.title} Renderer`,
            description: `Uses ${plugin.title}’s real renderer where possible. Turn this off to test with an approximate renderer that is less strict.`,
            requiresLiveRenderer: true,
            get: (c) => c.useLiveRenderer,
            set: (c, v) => ({ ...c, useLiveRenderer: v }),
        },
        prefersReducedMotion: {
            short: ['motion ✓', 'reduced motion'],
            label: 'Reduced Motion',
            description:
                'Disables the `spin` animation and enables the `pulse` animation. This simulates the effect of @media (prefers-reduced-motion: reduce).',
            renderOnChange: true,
            get: (c) => c.prefersReducedMotion,
            set: (c, v) => ({ ...c, prefersReducedMotion: v }),
        },
        siteDarkTheme: {
            short: null,
            label: 'Dark Site Theme',
            description:
                'Sets the site theme to the dark theme. Controlled by the OS theme by default. Affects variables like `--color-text`.',
            get: (c) => c.siteDarkTheme,
            set: (c, v) => ({ ...c, siteDarkTheme: v }),
        },
    };
    for (const setting of ['prefersReducedMotion', 'siteDarkTheme'] as const) {
        if (!plugin.previewSettings?.includes(setting)) delete items[setting];
    }

    for (const [k, item] of Object.entries(plugin.configItems ?? {})) {
        items[k] = {
            ...item,
            get: (c) => item.get(c.targetConfig),
            set: (c, v) => ({ ...c, targetConfig: item.set(c.targetConfig, v) }),
        };
    }

    return items;
}

export function RenderConfigEditor({
    plugin,
    hasLiveRenderer,
    config,
    onConfigChange,
}: {
    plugin: SiteTargetPlugin<any>;
    hasLiveRenderer: boolean;
    config: PreviewConfig;
    onConfigChange: (c: PreviewConfig) => void;
}) {
    const configButton = useRef<HTMLButtonElement>(null);
    const [configOpen, setConfigOpen] = useState(false);
    const { t } = useI18n();

    const configItems = useMemo(() => buildConfigItems(plugin), [plugin]);

    const items = [];

    const liveRendererActive = hasLiveRenderer && config.useLiveRenderer;
    items.push(
        <Fragment key="icon">
            {liveRendererActive && plugin.configSummaryIcon ? (
                plugin.configSummaryIcon(config.targetConfig, true)
            ) : (
                <PreviewRenderIcon />
            )}
        </Fragment>
    );

    for (const k in configItems) {
        const v = configItems[k];

        if (!v.short) continue;
        if (v.requiresLiveRenderer && !liveRendererActive) continue;
        const enabled = v.get(config);
        const labelKey = enabled ? v.shortKeys?.[1] : v.shortKeys?.[0];
        const label = labelKey ? t(labelKey) : enabled ? v.short[1] : v.short[0];
        if (!label) continue;
        items.push(
            <div className="config-preview-item" key={k}>
                {label}
            </div>
        );
    }

    return (
        <div className="render-config">
            <button
                ref={configButton}
                className="i-config-button"
                onClick={() => setConfigOpen(true)}
            >
                <svg className="config-icon" viewBox="0 0 20 20">
                    <path
                        fill="currentcolor"
                        fillRule="evenodd"
                        d="M11 2a1 1 0 0 1 1 1v1.342A5.994 5.994 0 0 1 13.9 5.439l1.163-.671a1 1 0 0 1 1.366.366l1 1.732a1 1 0 0 1-.366 1.366l-1.162.672a6.034 6.034 0 0 1 0 2.192l1.162.672a1 1 0 0 1 .366 1.366l-1 1.732a1 1 0 0 1-1.366.366l-1.163-.671A5.994 5.994 0 0 1 12 15.658V17a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1v-1.342A5.994 5.994 0 0 1 6.1 14.561l-1.163.671a1 1 0 0 1-1.366-.366l-1-1.732a1 1 0 0 1 .366-1.366l1.162-.672a6.034 6.034 0 0 1 0-2.192l-1.162-.672a1 1 0 0 1-.366-1.366l1-1.732a1 1 0 0 1 1.366-.366l1.163.671A5.994 5.994 0 0 1 8 4.342V3a1 1 0 0 1 1-1h2Zm-1 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6Zm0 1a2 2 0 1 1 0 4 2 2 0 0 1 0-4Z"
                    />
                </svg>
                {items}
            </button>
            <DirPopover
                anchor={configButton.current}
                anchorBias="left"
                open={configOpen}
                onClose={() => setConfigOpen(false)}
            >
                <RenderConfigPopover
                    plugin={plugin}
                    configItems={configItems}
                    hasLiveRenderer={hasLiveRenderer}
                    config={config}
                    onConfigChange={onConfigChange}
                />
            </DirPopover>
        </div>
    );
}

function RenderConfigPopover({
    plugin,
    configItems,
    hasLiveRenderer,
    config,
    onConfigChange,
}: {
    plugin: SiteTargetPlugin<any>;
    configItems: { [k: string]: UnifiedConfigItem };
    hasLiveRenderer: boolean;
    config: PreviewConfig;
    onConfigChange: (c: PreviewConfig) => void;
}) {
    const renderContext = useContext(RenderContext);
    const baseId = useId();
    const { t } = useI18n();

    return (
        <div className="i-config-contents">
            <div className="i-config-title">{t('preview.settings.title')}</div>
            {!hasLiveRenderer && plugin.loadLiveRenderer && (
                <div className="i-renderer-unavailable">
                    <div className="i-icon">
                        <PreviewRenderIcon />
                    </div>
                    <div>{t('preview.settings.rendererUnavailable', { site: plugin.title })}</div>
                </div>
            )}
            {Object.entries(configItems).map(([k, v]) => {
                if (v.requiresLiveRenderer && !hasLiveRenderer) return null;
                if (k !== 'useLiveRenderer' && v.requiresLiveRenderer && !config.useLiveRenderer)
                    return null;
                const checkboxId = `${baseId}-${k}`;
                return (
                    <div className="config-item" key={k}>
                        <div className="item-header">
                            <Checkbox
                                id={checkboxId}
                                checked={v.get(config)}
                                onChange={(checked) => {
                                    const value = checked;
                                    onConfigChange(v.set(config, value));
                                    if (v.renderOnChange) {
                                        renderContext.scheduleRender();
                                    }
                                }}
                            />{' '}
                            <label htmlFor={checkboxId}>
                                {v.labelKey ? t(v.labelKey) : v.label}
                            </label>
                        </div>
                        <div className="item-description">
                            {v.descriptionKey ? t(v.descriptionKey) : v.description}
                        </div>
                    </div>
                );
            })}
        </div>
    );
}

const globalDynamicStyles = (() => {
    // we'll just create two global style tags and set their disabled property,
    // because doing it any other way causes glitches in e.g. Firefox

    const styleMotion = document.createElement('style');
    const styleReduced = document.createElement('style');

    styleMotion.className = styleReduced.className = 'post-dynamic-styles';

    styleMotion.innerHTML = `
@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
    `;
    styleReduced.innerHTML = `
@keyframes pulse {
  50% {
    opacity: 0.5;
  }
}
    `;
    document.head.append(styleMotion, styleReduced);

    const setReducedMotion = (reduced: boolean) => {
        styleMotion.disabled = reduced;
        styleReduced.disabled = !reduced;
    };
    setReducedMotion(false);

    return { setReducedMotion };
})();

function DynamicStyles({ reducedMotion }: { reducedMotion: boolean }) {
    useEffect(() => {
        globalDynamicStyles.setReducedMotion(reducedMotion);
    }, [reducedMotion]);

    return null;
}
