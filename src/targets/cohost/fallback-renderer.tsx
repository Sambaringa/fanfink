import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkBreaks from 'remark-breaks';
import remarkGfm from 'remark-gfm';
import remarkRehype from 'remark-rehype';
import rehypeStringify from 'rehype-stringify';

const STRIP_ELEMENTS = [
    'address',
    'applet',
    'area',
    'article',
    'base',
    'bdi',
    'button',
    'canvas',
    'col',
    'colgroup',
    'data',
    'datalist',
    'dialog',
    'embed',
    'header',
    'fieldset',
    'footer',
    'form',
    'frame',
    'iframe',
    'label',
    'legend',
    'link',
    'main',
    'map',
    'menu',
    'meta',
    'meter',
    'nav',
    'nobr',
    'noscript',
    'object',
    'optgroup',
    'option',
    'output',
    'portal',
    'progress',
    'script',
    'section',
    'select',
    'slot',
    'style',
    'svg',
    'template',
    'textarea',
    'title',
];

export interface ErrProps {
    isFirstOfType: boolean;
}

export interface ErrorMessage {
    id: keyof typeof ERRORS;
    props: { [k: string]: any };
}

type Translate = import('../../i18n/context').I18nContextValue['t'];

export const ERRORS = {
    'strip-element'({ node, isFirstOfType, t }: { node: Element; t: Translate } & ErrProps) {
        let tagName = '???';
        if (node instanceof HTMLElement || node instanceof SVGElement) {
            tagName = node.tagName.toLowerCase();
        }

        return (
            <div>
                {t('cohost.errors.stripElement', { tagName })}
                {isFirstOfType && (
                    <div className="quick-help">
                        {t('cohost.errors.stripElementHelp')}
                    </div>
                )}
            </div>
        );
    },
    'input-to-checkbox'({ type, isFirstOfType, t }: { type: string; t: Translate } & ErrProps) {
        return (
            <div>
                {t('cohost.errors.inputToCheckbox', { type })}
                {isFirstOfType && (
                    <div className="quick-help">
                        {t('cohost.errors.inputToCheckboxHelp')}
                    </div>
                )}
            </div>
        );
    },
    'user-content-id'({ id, isFirstOfType, t }: { id: string; t: Translate } & ErrProps) {
        return (
            <div>
                {t('cohost.errors.userContentId', { id })}
                {isFirstOfType && (
                    <div className="quick-help">
                        {t('cohost.errors.userContentIdHelp')}
                    </div>
                )}
            </div>
        );
    },
    'strip-css-variable'({
        name,
        isFirstOfType,
        t,
    }: { name: string; node: HTMLElement | SVGElement; t: Translate } & ErrProps) {
        return (
            <div>
                {t('cohost.errors.stripCssVariable', { name })}
                {isFirstOfType && (
                    <div className="quick-help">
                        {t('cohost.errors.stripCssVariableHelp')}
                    </div>
                )}
            </div>
        );
    },
    'strip-img-src-protocol'({
        protocol,
        url,
        isFirstOfType,
        t,
    }: { protocol: string; url: string; t: Translate } & ErrProps) {
        return (
            <div>
                {t('cohost.errors.stripImgSrcProtocol', { protocol })}{' '}
                <code>
                    {url.substring(0, 100)}
                    {url.length > 100 ? '…' : ''}
                </code>
                {isFirstOfType && (
                    <div className="quick-help">
                        {t('cohost.errors.stripImgSrcProtocolHelp')}
                    </div>
                )}
            </div>
        );
    },
    'img-load-failed'({ url, isFirstOfType, t }: { url: string; t: Translate } & ErrProps) {
        return (
            <div>
                {t('cohost.errors.imgLoadFailed')}{' '}
                <code>
                    {url.substring(0, 100)}
                    {url.length > 100 ? '…' : ''}
                </code>
                {isFirstOfType && (
                    <div className="quick-help">
                        {t('cohost.errors.imgLoadFailedHelp')}
                    </div>
                )}
            </div>
        );
    },
    'invalid-css'({ message, isFirstOfType, t }: { message: string; t: Translate } & ErrProps) {
        return (
            <div>
                {t('cohost.errors.invalidCss')} <code>{message}</code>
                {isFirstOfType && (
                    <div className="quick-help">
                        {t('cohost.errors.invalidCssHelp')}
                    </div>
                )}
            </div>
        );
    },
    'position-fixed'({
        node,
        selector,
        t,
    }: { node?: HTMLElement; selector?: string; t: Translate }) {
        return (
            <div>
                <code>position: fixed</code> {t('cohost.errors.positionFixed')}
                {node ? (
                    <>
                        {' '}
                        {t('cohost.errors.positionFixedOnElement', {
                            tagName: node.tagName.toLowerCase(),
                        })}
                    </>
                ) : selector ? (
                    <>
                        {' '}
                        {t('cohost.errors.positionFixedInSelector')} <code>{selector}</code>
                    </>
                ) : null}
            </div>
        );
    },
};

export function renderMarkdown(
    markdown: string,
    pushError: (id: keyof typeof ERRORS, props: { [k: string]: any }) => void
): string {
    const renderedMarkdown = unified()
        .use(remarkParse)
        .use(remarkBreaks)
        .use(remarkGfm, {
            singleTilde: false,
        })
        .use(remarkRehype, {
            allowDangerousHtml: true,
        })
        .use(rehypeStringify, {
            allowDangerousHtml: true,
        })
        .processSync(markdown)
        .toString();

    const doc = new DOMParser().parseFromString(
        ['<!doctype html><html><head></head><body>', renderedMarkdown, '</body></html>'].join(''),
        'text/html'
    );

    const footnotes = doc.querySelector('section[data-footnotes]');
    const ignoreUserContentId = new Set();
    if (footnotes) {
        // cohost does something weird with the footnotes that i cant be bothered
        // to replicate accurately here
        footnotes.remove();
        const innerFootnotes = footnotes.querySelector('ol')!;
        const hr = document.createElement('hr');
        hr.setAttribute('aria-label', 'Footnotes');
        hr.style.marginBottom = '-0.5rem';
        doc.body.append(hr);
        doc.body.append(innerFootnotes);

        // stop warning about footnotes
        for (const node of innerFootnotes.querySelectorAll('[id]')) {
            ignoreUserContentId.add(node.id);
        }
        for (const fnref of innerFootnotes.querySelectorAll('[href^="#user-content-fnref"]')) {
            const refId = fnref.getAttribute('href')!.substring(1);
            ignoreUserContentId.add(refId);
        }
    }

    for (const node of doc.querySelectorAll(STRIP_ELEMENTS.join(', '))) {
        pushError('strip-element', { node });
        // unsanitized output
        // node.remove();
    }
    for (const node of doc.querySelectorAll('input')) {
        node.disabled = true;
        if (node.type !== 'checkbox') {
            pushError('input-to-checkbox', { type: node.type });
            node.type = 'checkbox';
        }
    }

    for (const node of doc.querySelectorAll('img')) {
        const src = node.getAttribute('src');
        const allowedProtocols = ['http', 'https'];
        const protocol = (src || '').match(/^(\w+):/);
        if (protocol && !allowedProtocols.includes(protocol[1])) {
            pushError('strip-img-src-protocol', { protocol: protocol[1], url: src });
            // unsanitized output
            // node.removeAttribute('src');
        }
    }

    const idReferencingAttrs = [
        'aria-activedescendant',
        'aria-controls',
        'aria-describedby',
        'aria-errormessage',
        'aria-flowto',
        'aria-labelledby',
        'aria-owns',
        'for',
        'headers',
        'list',
    ];
    const idReferences = new Set();
    for (const attr of idReferencingAttrs) {
        for (const node of doc.querySelectorAll(`[${attr}]`)) {
            idReferences.add(node.getAttribute(attr));
        }
    }
    for (const node of doc.querySelectorAll(`[href]`)) {
        const href = node.getAttribute('href') || '';
        if (href.startsWith('#')) {
            idReferences.add(href.substr(1));
        }
    }

    // cohost adds user-content- before ids in posts
    for (const node of doc.querySelectorAll('[id]')) {
        if (idReferences.has(node.id) && !ignoreUserContentId.has(node.id)) {
            pushError('user-content-id', { id: node.id });
        }
        node.id = 'user-content-' + node.id;
    }

    for (const _node of doc.querySelectorAll(`[style]`)) {
        const node = _node as HTMLElement | SVGElement;
        const styleKeys: string[] = [];
        for (let i = 0; i < node.style.length; i++) {
            const key = node.style[i];
            styleKeys.push(key);
        }
        for (const key of styleKeys) {
            if (key.startsWith('--')) {
                node.style.setProperty(key, '');
                pushError('strip-css-variable', {
                    node,
                    name: key,
                });
            }
            if (key === 'position' && node.style.position === 'fixed') {
                node.style.position = 'static';
                pushError('position-fixed', { node });
            }
        }
    }

    return doc.body.innerHTML;
}

export const COHOST_APPROX_MAX_PAYLOAD_SIZE = 200000;
export function getExportWarnings(input: string, t: Translate): string[] {
    const doc = new DOMParser().parseFromString(
        ['<!doctype html><html><head></head><body>', input, '</body></html>'].join(''),
        'text/html'
    );

    const exportWarnings: string[] = [];

    if (input.length >= COHOST_APPROX_MAX_PAYLOAD_SIZE) {
        exportWarnings.push(t('cohost.exportWarning.tooLarge'));
    }

    const isUrlLoopback = (url: URL) => {
        if (!['http:', 'https:'].includes(url.protocol)) return false;
        if (url.hostname.match(/^localhost(\b|$)/i)) return true;
        if (url.hostname.match(/^127\.0\.0/)) return true;
        return false;
    };

    for (const node of doc.querySelectorAll('[src]')) {
        const url = node.getAttribute('src');
        if (!url) continue;
        try {
            const parsedUrl = new URL(url);
            if (parsedUrl.protocol === 'blob:') {
                exportWarnings.push(
                    t('cohost.exportWarning.srcBlob', { tagName: node.tagName.toLowerCase() })
                );
            } else if (isUrlLoopback(parsedUrl)) {
                exportWarnings.push(
                    t('cohost.exportWarning.srcLocalhost', { tagName: node.tagName.toLowerCase() })
                );
            }
        } catch {}
    }
    for (const node of doc.querySelectorAll('[style]')) {
        if ((node as HTMLElement).style?.backgroundImage) {
            const urls = findUrlsInBackgroundImage((node as HTMLElement).style.backgroundImage);
            for (const url of urls) {
                try {
                    const parsedUrl = new URL(url);
                    if (parsedUrl.protocol === 'blob:') {
                        exportWarnings.push(
                            t('cohost.exportWarning.backgroundBlob', { tagName: node.tagName.toLowerCase() })
                        );
                    } else if (isUrlLoopback(parsedUrl)) {
                        exportWarnings.push(
                            t('cohost.exportWarning.backgroundLocalhost', { tagName: node.tagName.toLowerCase() })
                        );
                    }
                } catch {}
            }
        }
    }

    return exportWarnings;
}

function findUrlsInBackgroundImage(s: string) {
    const urls = [];
    while (s) {
        const m = s.match(/url\((?:(?:'((?:[^\\']|\\')+?)')|(?:"((?:[^\\"]|\\")+?)")|([^)]+?))\)/i);
        if (m) {
            const url = m[1] || m[2] || m[3];
            urls.push(url);
            s = s.substr(m.index! + m[0].length);
        } else {
            break;
        }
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
    for (const node of prose.querySelectorAll('[style]')) {
        if ((node as HTMLElement).style?.backgroundImage) {
            const urls = findUrlsInBackgroundImage((node as HTMLElement).style.backgroundImage);
            for (const url of urls) {
                const image = new Image();
                image.src = url;
                image.onerror = () => {
                    pushAsyncError('img-load-failed', { url });
                };
            }
        }
    }
}
