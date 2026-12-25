import { ModulePlugin } from '../document';
import { lazy } from '../util/lazy';

export type ModuleTranslate = (key: string) => string;

/** How the "add node" picker groups module types (titles and order: `module-picker.tsx`). */
export type ModuleCategory = 'writing' | 'styles' | 'media' | 'advanced';

export type ModuleDef = {
    title: string;
    description: string;
    /** Where the picker lists it; unset means "advanced". */
    category?: ModuleCategory;
    load: () => Promise<ModulePlugin<any>>;
    /** Created by fanf.ink itself, so not offered in the "add node" picker. */
    managed?: boolean;
};

export const MODULES: { [k: string]: ModuleDef } = {
    'source.text': {
        title: 'Text',
        description: 'Something you type: chapter text, HTML, CSS or a script.',
        category: 'writing',
        load: lazy(() => import('./source/text')),
    },
    'source.shared-styles': {
        title: 'All chapters',
        description: 'CSS for every chapter it’s connected to.',
        load: lazy(() => import('./source/shared-styles')),
        managed: true,
    },
    'source.settings': {
        title: 'Settings',
        description:
            'A form of named values (text, colors, choices, lists writers can add to), for Svelte or a Script to read.',
        load: lazy(() => import('./source/settings')),
    },
    'source.script': {
        title: 'Script',
        description:
            'TypeScript or JavaScript that generates CSS, HTML, JavaScript, a Svelte component or any other type of text, for example from a Settings form sent to it. Runs in a sandbox.',
        category: 'advanced',
        load: lazy(() => import('./source/script')),
    },
    'source.lesscss': {
        title: 'LessCSS',
        description: 'LessCSS source. Outputs compiled CSS.',
        category: 'styles',
        load: lazy(() => import('./source/lesscss')),
    },
    'source.sass': {
        title: 'Sass',
        description:
            'Sass source and module context. Outputs compiled CSS. Accepts Sass modules and text data. To use text data: @use "./<name>"; and <name>.$value',
        category: 'styles',
        load: lazy(() => import('./source/sass')),
    },
    'source.sass-module': {
        title: 'Sass Module',
        description:
            'A Sass module. Provide this to a Sass context and do @use "./<name>.scss" or @use "./<name>.sass", depending on mode.',
        category: 'styles',
        load: lazy(() => import('./source/sass').then((r) => ({ default: r.sassModule }))),
    },
    'source.svelte': {
        title: 'Svelte',
        description:
            'Svelte source and module context. Outputs compiled HTML. Data provided to this module will be available to import as "./<name>" from any other module.',
        category: 'advanced',
        load: lazy(() => import('./source/svelte')),
    },
    'source.svelte-component': {
        title: 'Svelte Component',
        description:
            'Svelte component source. Outputs a Svelte component you can send to a Svelte context, and then import as "./<name>.svelte".',
        category: 'advanced',
        load: lazy(() => import('./source/svelte-component')),
    },
    'source.file-data': {
        title: 'File Data',
        description: 'Outputs a file as a raw data blob or UTF-8 text data.',
        category: 'media',
        load: lazy(() => import('./source/file-data')),
    },
    'source.file-data-url': {
        title: 'File as Data URL',
        description: 'Outputs a file as a `data:` URL (plain text data).',
        category: 'media',
        load: lazy(() => import('./source/file-data-url')),
    },
    'source.external-url-data': {
        title: 'Load from URL',
        description:
            'Load a script or stylesheet from an external URL. You can then send e.g. scripts to Svelte and stylesheets to Sass.',
        category: 'advanced',
        load: lazy(() => import('./source/external-url')),
    },
    'transform.style-inliner': {
        title: 'Style Inliner',
        description: 'Given HTML and CSS input, inlines the CSS into the HTML.',
        category: 'styles',
        load: lazy(() => import('./transform/style-inliner')),
    },
    'transform.svg-to-background': {
        title: 'SVG to backgrounds',
        description:
            'Given HTML input, converts SVG elements tagged with `data-background` to background images on their parent element.',
        category: 'media',
        load: lazy(() => import('./transform/svg-to-background')),
    },
    'transform.svgo': {
        title: 'SVG Optimizer',
        description: 'Given text input, applies SVGO optimizations and outputs the result.',
        category: 'media',
        load: lazy(() => import('./transform/svgo')),
    },
    'transform.to-data-url': {
        title: 'To data URL',
        description: 'Converts input to a `data:` URL with a MIME type.',
        category: 'advanced',
        load: lazy(() => import('./transform/to-data-url')),
    },
    'transform.to-blob': {
        title: 'To blob',
        description:
            'Converts input to a `blob:` URL with a MIME type. Use this if you intend to upload the contents as an external resource.',
        category: 'advanced',
        load: lazy(() => import('./transform/to-blob')),
    },
};

export function moduleTitle(id: string, t: ModuleTranslate): string {
    const module = MODULES[id];
    if (!module) return id;

    const key = `modules.${id}.title`;
    const translated = t(key);

    return translated === key ? module.title : translated;
}

export function moduleDescription(id: string, t: ModuleTranslate): string {
    const module = MODULES[id];
    if (!module) return '';

    const key = `modules.${id}.description`;
    const translated = t(key);

    return translated === key ? module.description : translated;
}

export function moduleInstanceDescription(
    id: string,
    data: unknown,
    t: ModuleTranslate
): string | null {
    if (id === 'source.svelte-component') {
        const kind = t('modules.source.svelte-component.title');
        const { name } = data as { name?: string };
        return name ? `${name} (${kind})` : kind;
    }
    if (id !== 'source.text') return null;

    const language = (data as { language?: string }).language;

    if (language === 'html-contenteditable') {
        return t('modules.source.text.instance.richText');
    }

    if (language === 'text' || !language) {
        return t('modules.source.text.instance.plainText');
    }

    return null;
}
