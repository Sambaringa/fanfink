import { parse, generate, walk, CssNode } from 'css-tree';

const MAX_SCOPED_CSS_CACHE = 128;
const scopedCssCache = new Map<string, string>();

/**
 * Prefixes every style rule's selectors with `scope`. `@keyframes` and
 * `@font-face` blocks are skipped; `@media`/`@supports` are descended into.
 *
 * When `outerScope` (such as `#workskin`) is given and differs from `scope`, selectors that
 * already begin with `outerScope` receive `scope` *inside* `outerScope` (`#workskin .x` →
 * `#workskin .eo3-part-a .x`) instead of before it, so descendant scoping never produces an
 * impossible `.eo3-part-a #workskin .x` selector.
 */
export function scopeCss(css: string, scope: string, outerScope?: string): string {
    if (!scope || !css) return css;

    const key = `${scope}\0${outerScope ?? ''}\0${css}`;
    const cached = scopedCssCache.get(key);
    if (cached !== undefined) {
        scopedCssCache.delete(key);
        scopedCssCache.set(key, cached);
        return cached;
    }

    let ast;
    try {
        ast = parse(css);
    } catch {
        return css; // leave unparseable CSS untouched rather than dropping it
    }

    const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    // Skip selectors already under the scope (`#workskin .x`), but not `#workskin-note`.
    const alreadyScoped = new RegExp('^' + escapeRe(scope) + '(?![\\w-])');
    const outerPrefix =
        outerScope && outerScope !== scope
            ? new RegExp('^(' + escapeRe(outerScope) + '(?![\\w-])[^\\s>+~]*)(.*)$')
            : null;

    const rewrite = (sel: string): string => {
        if (alreadyScoped.test(sel)) return sel;
        const match = outerPrefix?.exec(sel);
        if (match) {
            const [, outer, rest] = match;
            if (!rest) return `${outer} ${scope}`;
            if (alreadyScoped.test(rest.replace(/^[\s>+~]+/, ''))) return sel;
            return `${outer} ${scope}${rest}`;
        }
        return `${scope} ${sel}`;
    };

    walk(ast, {
        visit: 'Rule',
        enter: function (node: CssNode) {
            if (node.type !== 'Rule' || node.prelude.type !== 'SelectorList') return;

            const ctx = this as unknown as { atrule?: { name?: string } | null };
            const atName = (ctx.atrule?.name ?? '').toLowerCase();
            if (atName.endsWith('keyframes') || atName === 'font-face') return;

            const scoped = node.prelude.children
                .toArray()
                .map((sel) => rewrite(generate(sel)))
                .join(', ');
            node.prelude = { type: 'Raw', value: scoped };
        },
    });

    const result = generate(ast);
    if (scopedCssCache.size >= MAX_SCOPED_CSS_CACHE) {
        scopedCssCache.delete(scopedCssCache.keys().next().value!);
    }
    scopedCssCache.set(key, result);
    return result;
}
