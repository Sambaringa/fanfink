import type { Locale } from '../i18n/language';

/**
 * The guides shown in eo3's Help dialog.
 * English originals remain in docs/.
 * Translations are available in docs/ru/, docs/de/, docs/fr/,
 * docs/es/, and docs/zh-CN/.
 */
export interface HelpTopic {
    id: string;
    titleKey: string;
    /** One line shown under the title in the topic list. */
    summaryKey: string;
    /** The file's name in docs/, which other guides link to. */
    file: string;
    load: (locale: Locale) => Promise<string>;
}

export const HELP_TOPICS: readonly HelpTopic[] = [
    {
        id: 'style-packs',
        titleKey: 'help.topic.stylePacks.title',
        summaryKey: 'help.topic.stylePacks.summary',
        file: 'style-packs.md',
        load: (locale) => {
            switch (locale) {
                case 'ru':
                    return import('../../docs/ru/style-packs.md?raw').then((m) => m.default);
                case 'de':
                    return import('../../docs/de/style-packs.md?raw').then((m) => m.default);
                case 'fr':
                    return import('../../docs/fr/style-packs.md?raw').then((m) => m.default);
                case 'es':
                    return import('../../docs/es/style-packs.md?raw').then((m) => m.default);
                case 'zh-CN':
                    return import('../../docs/zh-CN/style-packs.md?raw').then((m) => m.default);
                default:
                    return import('../../docs/style-packs.md?raw').then((m) => m.default);
            }
        },
    },
    {
        id: 'group-settings',
        titleKey: 'help.topic.groupSettings.title',
        summaryKey: 'help.topic.groupSettings.summary',
        file: 'group-settings.md',
        load: (locale) => {
            switch (locale) {
                case 'ru':
                    return import('../../docs/ru/group-settings.md?raw').then((m) => m.default);
                case 'de':
                    return import('../../docs/de/group-settings.md?raw').then((m) => m.default);
                case 'fr':
                    return import('../../docs/fr/group-settings.md?raw').then((m) => m.default);
                case 'es':
                    return import('../../docs/es/group-settings.md?raw').then((m) => m.default);
                case 'zh-CN':
                    return import('../../docs/zh-CN/group-settings.md?raw').then((m) => m.default);
                default:
                    return import('../../docs/group-settings.md?raw').then((m) => m.default);
            }
        },
    },
    {
        id: 'inline-editing',
        titleKey: 'help.topic.inlineEditing.title',
        summaryKey: 'help.topic.inlineEditing.summary',
        file: 'inline-editing.md',
        load: (locale) => {
            switch (locale) {
                case 'ru':
                    return import('../../docs/ru/inline-editing.md?raw').then((m) => m.default);
                case 'de':
                    return import('../../docs/de/inline-editing.md?raw').then((m) => m.default);
                case 'fr':
                    return import('../../docs/fr/inline-editing.md?raw').then((m) => m.default);
                case 'es':
                    return import('../../docs/es/inline-editing.md?raw').then((m) => m.default);
                case 'zh-CN':
                    return import('../../docs/zh-CN/inline-editing.md?raw').then((m) => m.default);
                default:
                    return import('../../docs/inline-editing.md?raw').then((m) => m.default);
            }
        },
    },
];

export function findHelpTopic(id: string): HelpTopic | undefined {
    return HELP_TOPICS.find((topic) => topic.id === id);
}

/** Markdown (with GitHub tables) to HTML. Raw HTML in the Markdown is dropped, not rendered. */
export async function renderHelpMarkdown(markdown: string): Promise<string> {
    const [{ unified }, remarkParse, remarkGfm, remarkRehype, rehypeStringify] = await Promise.all([
        import('unified'),
        import('remark-parse'),
        import('remark-gfm'),
        import('remark-rehype'),
        import('rehype-stringify'),
    ]);
    const file = await unified()
        .use(remarkParse.default)
        .use(remarkGfm.default)
        .use(remarkRehype.default)
        .use(rehypeStringify.default)
        .process(markdown);
    return String(file);
}

/**
 * Points a rendered guide's links somewhere useful: another guide opens in Help
 * (`data-help-topic`), other repository files open on GitHub, and web links open in a new tab.
 */
export function linkHelpHtml(html: string, repositoryUrl: string): string {
    const root = document.createElement('div');
    root.innerHTML = html;
    const docsBase = repositoryUrl.replace(/\/$/, '') + '/blob/main/docs/';
    for (const link of Array.from(root.querySelectorAll('a[href]'))) {
        const href = link.getAttribute('href') ?? '';
        if (href.startsWith('#')) continue;
        if (!/^[a-z][a-z0-9+.-]*:|^\/\//i.test(href)) {
            const file = href.replace(/^(\.\/|(\.\.\/)?docs\/)/, '').split('#')[0];
            const topic = HELP_TOPICS.find((t) => t.file === file);
            if (topic) {
                link.setAttribute('href', `#help-${topic.id}`);
                link.setAttribute('data-help-topic', topic.id);
                continue;
            }
            link.setAttribute('href', new URL(href, docsBase).toString());
        }
        link.setAttribute('target', '_blank');
        link.setAttribute('rel', 'noopener noreferrer');
    }
    return root.innerHTML;
}

/** Opens the Help dialog (mounted once by HelpHost), optionally at a topic. */
export function openHelp(topicId?: string): void {
    window.dispatchEvent(new CustomEvent(OPEN_HELP_EVENT, { detail: topicId ?? null }));
}

export const OPEN_HELP_EVENT = 'eo3:open-help';