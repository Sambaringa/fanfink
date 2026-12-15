import { compile as compileLegacy, preprocess as preprocessLegacy } from 'svelte-legacy/compiler';
import { compile as compileV4, preprocess as preprocessV4 } from 'svelte-v4/compiler';
import { compile as compileV5, preprocess as preprocessV5 } from 'svelte-v5/compiler';
import { rollup } from 'rollup/dist/es/rollup.browser.js';
import { URL } from 'whatwg-url'; // chrome’s built-in URL seems to not be spec-compliant
import { preprocessComponent } from './svelte-preprocess';

import sSvelteLegacy from 'string-node-modules:svelte-legacy/index.mjs';
import sSvelteLegacyInternal from 'string-node-modules:svelte-legacy/internal/index.mjs';
import sSvelteV4 from 'bundled-node-module:svelte-v4';
import sSvelteV4Internal from 'bundled-node-module:svelte-v4/internal';
import sSvelteV4DiscloseVersion from 'bundled-node-module:svelte-v4/internal/disclose-version';
import svelteV5Runtime from 'svelte-v5-runtime-tree:group';

// synthetic entry module rollup bundles instead of the user's main file directly,
// so a v5 bundle can also export `mount` alongside the component (see ENTRY_URL below)
const ENTRY_URL = 'file:///__eo3_entry__.js';

// svelte-v5's runtime files are registered under this private namespace so their
// own relative cross-references (computed by Rollup's preserveModules) resolve
// consistently; see svelteV5RuntimeTree() in vite.config.js for why they can't be
// bundled independently like svelte-v4's are below.
const V5_TREE_NS = 'lib:///_tree/';

const RUNE_PATTERN = /\$(state|derived|effect|props|bindable|inspect|host)\b/;
const SNIPPET_PATTERN = /\{#snippet\b|\{@render\b/;

function detectSvelte5Syntax(code) {
    return code.match(RUNE_PATTERN)?.[0] ?? code.match(SNIPPET_PATTERN)?.[0] ?? null;
}

function buildBaseIndex(libraryModules, libraryTree) {
    const base = Object.create(null);
    if (libraryModules) {
        for (const [key, code] of Object.entries(libraryModules)) {
            base[key] = code;
        }
    }
    if (libraryTree) {
        for (const [fileName, code] of Object.entries(libraryTree.files)) {
            base[V5_TREE_NS + fileName] = code;
        }
    }
    return base;
}

const VERSIONS = {
    legacy: {
        key: 'legacy',
        label: 'Svelte 3.55.1 (legacy)',
        compile: (code, opts) => compileLegacy(code, opts),
        preprocess: preprocessLegacy,
        stripTypes: true,
        checkForRunes: true,
        exportsMount: false,
        baseIndex: buildBaseIndex({
            'lib:///svelte/index.mjs': sSvelteLegacy,
            'lib:///svelte/internal/index.mjs': sSvelteLegacyInternal,
        }),
    },
    v4: {
        key: 'v4',
        label: 'Svelte 4',
        compile: (code, opts) => compileV4(code, opts),
        preprocess: preprocessV4,
        stripTypes: true,
        checkForRunes: true,
        exportsMount: false,
        baseIndex: buildBaseIndex({
            'lib:///svelte/index.mjs': sSvelteV4,
            'lib:///svelte/internal/index.mjs': sSvelteV4Internal,
            'lib:///svelte/internal/disclose-version/index.mjs': sSvelteV4DiscloseVersion,
        }),
    },
    v5: {
        key: 'v5',
        label: 'Svelte 5',
        // Svelte 5 returns component CSS separately unless told to inject it; fanf.ink collects the
        // injected <style> elements after rendering, as with Svelte 3 and 4.
        compile: (code, opts) => compileV5(code, { ...opts, generate: 'client', css: 'injected' }),
        preprocess: preprocessV5,
        stripTypes: false,
        checkForRunes: false,
        exportsMount: true,
        baseIndex: buildBaseIndex(null, svelteV5Runtime),
        bareImportAliases: {
            svelte: V5_TREE_NS + svelteV5Runtime.entries.main,
            'svelte/internal/client': V5_TREE_NS + svelteV5Runtime.entries.client,
            'svelte/internal/disclose-version': V5_TREE_NS + svelteV5Runtime.entries.disclose,
            'svelte/internal/flags/legacy': V5_TREE_NS + svelteV5Runtime.entries.legacyFlag,
        },
    },
};

const MAX_COMPILE_CACHE = 256;
const MAX_USER_AST_CACHE = 128;

/** LRU cache for compiled .svelte modules across chapters and edits. */
const compileCache = new Map();

/**
 * Per-version Rollup module AST caches. Library modules (`lib:///`) keep their resolvedIds
 * because the runtime tree is immutable; user modules (`file:///`) clear resolvedIds on each
 * run so added/removed sibling imports are always resolved against the current module map.
 */
const rollupCaches = new Map();

function getRollupCache(versionKey) {
    let entry = rollupCaches.get(versionKey);
    if (!entry) {
        entry = { libModules: new Map(), userModules: new Map() };
        rollupCaches.set(versionKey, entry);
    }
    return entry;
}

function lruSet(map, key, value, maxSize) {
    map.delete(key);
    if (map.size >= maxSize) {
        map.delete(map.keys().next().value);
    }
    map.set(key, value);
}

async function compileSvelteCached(versionConfig, filename, code) {
    const cacheKey = `${versionConfig.key}\0${filename}\0${code}`;
    const cached = compileCache.get(cacheKey);
    if (cached !== undefined) {
        compileCache.delete(cacheKey);
        compileCache.set(cacheKey, cached);
        return cached;
    }

    if (versionConfig.checkForRunes) {
        const found = detectSvelte5Syntax(code);
        if (found) {
            throw new Error(
                `${filename}: uses Svelte 5 syntax (${found}), which isn't ` +
                    `supported when compiling against ${versionConfig.label}. ` +
                    `Switch this module to Svelte 5 to use it.`
            );
        }
    }

    const preprocessed = await preprocessComponent(versionConfig.preprocess, code, filename, {
        stripTypes: versionConfig.stripTypes,
    });
    const compiled = versionConfig.compile(preprocessed, { dev: true, filename });
    const jsCode = compiled.js.code;
    lruSet(compileCache, cacheKey, jsCode, MAX_COMPILE_CACHE);
    return jsCode;
}

async function bundleModules(modules, main, mainId, version) {
    const versionConfig = VERSIONS[version] || VERSIONS.legacy;

    const index = Object.create(versionConfig.baseIndex);
    for (const [k, module] of modules) {
        index[`file:///${k}`] = module.contents;
    }
    index[ENTRY_URL] = versionConfig.exportsMount
        ? `export { default } from './${main}';\nexport { mount } from 'svelte';\n`
        : `export { default } from './${main}';\n`;

    const versionCache = getRollupCache(versionConfig.key);
    const cachedModules =
        versionCache.libModules.size || versionCache.userModules.size
            ? [
                  ...versionCache.libModules.values(),
                  ...[...versionCache.userModules.values()].map((mod) => ({
                      ...mod,
                      resolvedIds: Object.create(null),
                  })),
              ]
            : null;

    const bundle = await rollup({
        input: ENTRY_URL,
        ...(cachedModules ? { cache: { modules: cachedModules } } : {}),
        plugins: [
            {
                resolveId(id, importer) {
                    let url;

                    if (!id.startsWith('.')) {
                        // id doesn't start with ./ or ../ - library path
                        const alias = versionConfig.bareImportAliases?.[id];
                        if (alias) {
                            return alias;
                        }
                        url = new URL(id, 'lib:///');
                    } else {
                        url = new URL(id, importer);
                    }

                    const candidates = [url.href, url.href + '/index.js', url.href + '/index.mjs'];

                    for (const candidate of candidates) {
                        if (candidate in index) {
                            return candidate;
                        }
                    }

                    throw new Error(`Could not resolve ${id} (in ${importer})`);
                },
                load(id) {
                    if (id in index) {
                        return index[id];
                    } else {
                        throw new Error(`cannot load module ${id}`);
                    }
                },
                async transform(code, id) {
                    if (id.endsWith('.svelte')) {
                        const filename = id.split('/').pop();
                        return compileSvelteCached(versionConfig, filename, code);
                    }
                    return null;
                },
            },
        ],
    });

    try {
        const generated = await bundle.generate({
            format: 'iife',
            name: mainId,
            exports: 'named',
        });

        if (bundle.cache?.modules) {
            for (const mod of bundle.cache.modules) {
                if (mod.id === ENTRY_URL) continue;
                if (mod.id.startsWith('lib:///')) {
                    versionCache.libModules.set(mod.id, mod);
                } else if (mod.id.startsWith('file:///')) {
                    lruSet(
                        versionCache.userModules,
                        mod.id,
                        { ...mod, resolvedIds: Object.create(null) },
                        MAX_USER_AST_CACHE
                    );
                }
            }
        }

        return generated.output[0].code;
    } finally {
        await bundle.close();
    }
}

// Serialize bundles inside this single-threaded worker so concurrent chapter compiles reuse the
// Rollup AST cache warmed by the first bundle instead of re-parsing Svelte's runtime N times.
let bundleQueue = Promise.resolve();

addEventListener('message', (e) => {
    if (e.data.type === 'bundle') {
        const { id, modules, main, mainId, version } = e.data;
        bundleQueue = bundleQueue.then(() =>
            bundleModules(modules, main, mainId, version)
                .then((result) => {
                    postMessage({ id, success: true, result });
                })
                .catch((error) => {
                    console.error(error);
                    postMessage({ id, success: false, error: error.toString() });
                })
        );
    }
});

// All compiler imports are loaded and the message handler is now installed.
postMessage({ type: 'ready' });
