import type { CssDiagnostic } from './render';
import type { I18nContextValue } from '../../i18n/context';

type Translate = I18nContextValue['t'];

export interface ErrProps {
    isFirstOfType: boolean;
}

function tagNameOf(node: Element): string {
    if (node instanceof HTMLElement || node instanceof SVGElement)
        return node.tagName.toLowerCase();
    return '???';
}

const Sel = ({
    selectors,
    t,
}: {
    selectors?: string;
    t: Translate;
}) =>
    selectors ? (
        <>
            {' '}
            {t('ao3.diagnostics.in')} <code>{selectors}</code>
        </>
    ) : null;

/**
 * Everything AO3 will change about the post on submission, as surfaced by the faithful pipeline
 * in ./render: the HTML sanitizer's removals (`strip-*`), and the Work Skin validator's
 * rejections (`css-*`, one entry per {@link CssDiagnostic} kind — AO3 refuses to save a skin
 * with any of those, except the ones marked as silent changes).
 */
export const ERRORS = {
    'strip-element'({
        node,
        removedContents,
        isFirstOfType,
        t,
    }: { node: Element; removedContents: boolean; t: Translate } & ErrProps) {
        return (
            <div>
                {removedContents ? (
                    <>
                        {t('ao3.diagnostics.stripElement.removed')}
                    </>
                ) : (
                    <>
                        {t('ao3.diagnostics.stripElement.unwrapped')}
                    </>
                )}{' '}
                <code>{`<${tagNameOf(node)}>`}</code>
                {isFirstOfType && (
                    <div className="quick-help">
                        {t('ao3.diagnostics.stripElement.help')}
                    </div>
                )}
            </div>
        );
    },
    'strip-attribute'({
        node,
        attr,
        isFirstOfType,
        t,
    }: { node: Element; attr: string; t: Translate } & ErrProps) {
        return (
            <div>
                {t('ao3.diagnostics.stripAttribute.removed')}{' '}
                <code>{attr}</code> {t('ao3.diagnostics.stripAttribute.on')}{' '}
                <code>{`<${tagNameOf(node)}>`}</code>
                {isFirstOfType && (
                    <div className="quick-help">
                        {t('ao3.diagnostics.stripAttribute.help')}
                        {' '}
                        <code>style</code>
                        {' '}
                        {t('ao3.diagnostics.stripAttribute.styleHelp')}
                    </div>
                )}
            </div>
        );
    },
    'class-collision'({
        className,
        styles,
        t,
    }: { className: string; styles: [string, string]; t: Translate }) {
        return (
            <div>
                {t('ao3.diagnostics.classCollision.start')}{' '}
                <code>{className}</code>.{' '}
                {t('ao3.diagnostics.classCollision.renamed')}
                {' '}
                {t('ao3.diagnostics.classCollision.avoid')}
                <ul>
                    <li><code>{styles[0]}</code></li>
                    <li><code>{styles[1]}</code></li>
                </ul>
            </div>
        );
    },
    'cross-part-css-conflict'({
        selector,
        parts,
        t,
    }: { selector: string; parts: number[]; t: Translate }) {
        return (
            <div>
                {t('ao3.diagnostics.crossPartCssConflict.start')}{' '}
                <code>{selector}</code>{' '}
                {t('ao3.diagnostics.crossPartCssConflict.chapters')}{' '}
                {parts.join(', ')}.{' '}
                {t('ao3.diagnostics.crossPartCssConflict.end')}
            </div>
        );
    },
    'img-load-failed'({
        url,
        isFirstOfType,
        t,
    }: { url: string; t: Translate } & ErrProps) {
        return (
            <div>
                {t('ao3.diagnostics.imgLoadFailed.start')}{' '}
                <code>
                    {url.substring(0, 100)}
                    {url.length > 100 ? '…' : ''}
                </code>
                {isFirstOfType && (
                    <div className="quick-help">
                        {t('ao3.diagnostics.imgLoadFailed.checkUrl')}
                        <br />
                        {t('ao3.diagnostics.imgLoadFailed.help')}
                    </div>
                )}
            </div>
        );
    },

    // --- Work Skin validator ------------------------------------------------------------------

        'css-no-valid-css'({ t }: { t: Translate }) {
        return <div>{t('ao3.css.noValidCss')}</div>;
    },
    'css-font-face'({ t }: { t: Translate }) {
        return (
            <div>
                {t('ao3.css.fontFace.start')} <code>@font-face</code>{' '}
                {t('ao3.css.fontFace.end')}
            </div>
        );
    },
    'css-unsupported-at-rule'({
        name,
        prelude,
        isFirstOfType,
        t,
    }: { name: string; prelude: string; t: Translate } & ErrProps) {
        return (
            <div>
                {t('ao3.css.unsupportedAtRule.start')}{' '}
                <code>@{name} {prelude}</code>{' '}
                {t('ao3.css.unsupportedAtRule.end')}
                {isFirstOfType && (
                    <div className="quick-help">
                        {t('ao3.css.unsupportedAtRule.help.start')}{' '}
                        <code>@media</code>{' '}
                        {t('ao3.css.unsupportedAtRule.help.middle')}{' '}
                        <code>@keyframes</code>, <code>@supports</code>, …
                        {t('ao3.css.unsupportedAtRule.help.end')}
                    </div>
                )}
            </div>
        );
    },
    'css-dropped-at-rule'({
        name,
        prelude,
        t,
    }: { name: string; prelude: string; t: Translate }) {
        return (
            <div>
                {t('ao3.css.droppedAtRule.start')}{' '}
                <code>@{name} {prelude}</code>{' '}
                {t('ao3.css.droppedAtRule.end')}
            </div>
        );
    },
    'css-media-flattened'({
        query,
        isFirstOfType,
        t,
    }: { query: string; t: Translate } & ErrProps) {
        return (
            <div>
                {t('ao3.css.mediaFlattened.start')} <code>@media {query}</code>{' '}
                {t('ao3.css.mediaFlattened.end')}
                {isFirstOfType && (
                    <div className="quick-help">
                        {t('ao3.css.mediaFlattened.help')}
                    </div>
                )}
            </div>
        );
    },
    'css-duplicate-property'({
        property,
        selectors,
        t,
    }: { property: string; selectors: string; t: Translate }) {
        return (
            <div>
                {t('ao3.css.duplicateProperty.start')} <code>{property}</code>{' '}
                {t('ao3.css.duplicateProperty.middle')}
                <Sel selectors={selectors} t={t} />
                {t('ao3.css.duplicateProperty.end')}
            </div>
        );
    },
    'css-banned-property'({
        property,
        selectors,
        isFirstOfType,
        t,
    }: { property: string; selectors: string; t: Translate } & ErrProps) {
        return (
            <div>
                {t('ao3.css.bannedProperty.start')} <code>{property}</code>{' '}
                {t('ao3.css.bannedProperty.middle')}
                <Sel selectors={selectors} t={t} />.
                {isFirstOfType && (
                    <div className="quick-help">
                        {t('ao3.css.bannedProperty.help.start')}{' '}
                        <code>gap</code>, <code>inset</code>, <code>animation</code>,{' '}
                        <code>object-fit</code>, <code>pointer-events</code>{' '}
                        {t('ao3.css.bannedProperty.help.end')}
                    </div>
                )}
            </div>
        );
    },
    'css-invalid-custom-property-name'({
        property,
        selectors,
        t,
    }: { property: string; selectors: string; t: Translate }) {
        return (
            <div>
                <code>{property}</code>{' '}
                {t('ao3.css.invalidCustomPropertyName')}
                <Sel selectors={selectors} t={t} />.
            </div>
        );
    },
    'css-banned-value'({
        property,
        value,
        selectors,
        isFirstOfType,
        t,
    }: {
        property: string;
        value: string;
        selectors: string;
        t: Translate;
    } & ErrProps) {
        return (
            <div>
                {t('ao3.css.bannedValue.start')} <code>{value}</code>{' '}
                {t('ao3.css.bannedValue.middle')} <code>{property}</code>
                <Sel selectors={selectors} t={t} />.
                {isFirstOfType && (
                    <div className="quick-help">
                        {t('ao3.css.bannedValue.help.start')}{' '}
                        <code>url()</code>{' '}
                        {t('ao3.css.bannedValue.help.middle')}{' '}
                        <code>calc()</code>, <code>oklch()</code>, <code>data:</code>{' '}
                        {t('ao3.css.bannedValue.help.end')}
                    </div>
                )}
            </div>
        );
    },
    'css-no-rules-for-selectors'({
        selectors,
        t,
    }: { selectors: string; t: Translate }) {
        return (
            <div>
                {t('ao3.css.noRulesForSelectors.start')}
                <Sel selectors={selectors} t={t} />,{' '}
                {t('ao3.css.noRulesForSelectors.end')}
            </div>
        );
    },
    'css-work-skin-custom-property'({
        property,
        selectors,
        isFirstOfType,
        t,
    }: { property: string; selectors: string; t: Translate } & ErrProps) {
        return (
            <div>
                {t('ao3.css.workSkinCustomProperty.start')}{' '}
                <code>{property}</code>{' '}
                {t('ao3.css.workSkinCustomProperty.middle')}
                <Sel selectors={selectors} t={t} />.
                {isFirstOfType && (
                    <div className="quick-help">
                        {t('ao3.css.workSkinCustomProperty.help')}
                    </div>
                )}
            </div>
        );
    },
    'css-work-skin-var'({
        property,
        selectors,
        t,
    }: { property: string; selectors: string; t: Translate }) {
        return (
            <div>
                {t('ao3.css.workSkinVar.start')} <code>var()</code>{' '}
                {t('ao3.css.workSkinVar.middle')} <code>{property}</code>{' '}
                {t('ao3.css.workSkinVar.end')}
                <Sel selectors={selectors} t={t} />.{' '}
                {t('ao3.css.workSkinVar.help')}
            </div>
        );
    },
    'css-work-skin-position-fixed'({
        selectors,
        t,
    }: { selectors: string; t: Translate }) {
        return (
            <div>
                {t('ao3.css.workSkinPositionFixed.start')}{' '}
                <code>position: fixed</code>{' '}
                {t('ao3.css.workSkinPositionFixed.end')}
                <Sel selectors={selectors} t={t} />.
            </div>
        );
    },
};

// Every CssDiagnostic kind must have a `css-<kind>` renderer above (export.ts maps them 1:1).
const _cssDiagnosticsCovered: Record<`css-${CssDiagnostic['kind']}`, unknown> = ERRORS;
void _cssDiagnosticsCovered;

export const AO3_APPROX_MAX_PAYLOAD_SIZE = 500000;
export function getExportWarnings(
    input: string,
    t: I18nContextValue['t']
): string[] {
    const doc = new DOMParser().parseFromString(
        ['<!doctype html><html><head></head><body>', input, '</body></html>'].join(''),
        'text/html'
    );

    const exportWarnings: string[] = [];

    if (input.length >= AO3_APPROX_MAX_PAYLOAD_SIZE) {
        exportWarnings.push(t('ao3.exportWarning.tooLarge'));
    }

    // Only http(s) src survives the sanitizer, so a loopback host is the one broken URL left to catch.
    for (const node of doc.querySelectorAll('[src]')) {
        try {
            const { hostname } = new URL(node.getAttribute('src')!);
            if (/^localhost(\b|$)/i.test(hostname) || /^127\.0\.0/.test(hostname)) {
                exportWarnings.push(
                    t('ao3.exportWarning.localhost', {
                        tag: node.tagName.toLowerCase(),
                    })
                );
            }
        } catch {}
    }

    return exportWarnings;
}

function findUrlsInBackgroundImage(value: string): string[] {
    const urls: string[] = [];
    let rest = value;
    for (;;) {
        const m = rest.match(
            /url\((?:(?:'((?:[^\\']|\\')+?)')|(?:"((?:[^\\"]|\\")+?)")|([^)]+?))\)/i
        );
        if (!m) break;
        urls.push(m[1] || m[2] || m[3]);
        rest = rest.slice(m.index! + m[0].length);
    }
    return urls;
}

export function handleAsyncErrors(
    prose: HTMLElement,
    pushAsyncError: (id: keyof typeof ERRORS, props: { [k: string]: any }) => void
) {
    for (const img of prose.querySelectorAll('img')) {
        img.onerror = () => {
            pushAsyncError('img-load-failed', { url: img.getAttribute('src') || '???' });
        };
    }

    // Inline styles are lifted into workskin classes, so read computed background images.
    for (const el of [prose, ...prose.querySelectorAll('*')]) {
        const backgroundImage = getComputedStyle(el).backgroundImage;
        if (!backgroundImage || backgroundImage === 'none') continue;
        for (const url of findUrlsInBackgroundImage(backgroundImage)) {
            const image = new Image();
            image.src = url;
            image.onerror = () => {
                pushAsyncError('img-load-failed', { url });
            };
        }
    }
}
