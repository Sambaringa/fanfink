import type { GroupFile } from '../storage/group-file';
import { parse } from '@ltd/j-toml';
import catalog from '../../assets/examples/workskins.json';
import type { Locale } from '../i18n/language';
const translationFiles = {
    en: import.meta.glob('../../assets/examples/en/ao3-*.json', {
        eager: true,
        import: 'default',
    }),
    ru: import.meta.glob('../../assets/examples/ru/ao3-*.json', {
        eager: true,
        import: 'default',
    }),
    de: import.meta.glob('../../assets/examples/de/ao3-*.json', {
        eager: true,
        import: 'default',
    }),
    fr: import.meta.glob('../../assets/examples/fr/ao3-*.json', {
        eager: true,
        import: 'default',
    }),
    'zh-CN': import.meta.glob('../../assets/examples/zh-CN/ao3-*.json', {
        eager: true,
        import: 'default',
    }),
    es: import.meta.glob('../../assets/examples/es/ao3-*.json', {
        eager: true,
        import: 'default',
    }),
} as const;

type Translate = (
    key: string,
    values?: Record<string, string | number>
) => string;

const workskinSources = import.meta.glob('../../assets/examples/ao3-*.toml', {
    query: '?raw',
    import: 'default',
    eager: true,
}) as Record<string, string>;

/** What each example is for, shown under its title in the picker. */
const descriptions = new WeakMap<GroupFile, string>();

function described(file: GroupFile, description: string): GroupFile {
    descriptions.set(file, description);
    return file;
}

/** A sentence saying what a built-in example is for; undefined for any other group. */
export function exampleGroupDescription(file: GroupFile): string | undefined {
    return descriptions.get(file);
}

function workskinExample(
    file: string,
    title: string,
    description: string,
    translations?: Record<string, string>
): GroupFile {
    let source = workskinSources['../../assets/examples/' + file];

    if (translations) {
        source = source.replace(/\{\{t:([^}]+)\}\}/g, (match, key: string) => {
            return translations[key] ?? match;
        });
    }

    const doc = parse(source, {
        joiner: '\n',
        bigint: false,
    }) as any;

    const exampleId = file
        .replace(/^ao3-/, '')
        .replace(/\.toml$/, '')
        .replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase());

    const groupTitleKey = Object.keys(translations ?? {}).find((key) =>
        /^example\..+\.group\.title$/.test(key)
    );

    const namespace = groupTitleKey?.replace(/\.group\.title$/, '');

    const localizedTitle =
        translations?.[`example.${exampleId}.group.title`] ??
        (groupTitleKey ? translations?.[groupTitleKey] : undefined) ??
        title;

    const localizedDescription = namespace
        ? translations?.[`${namespace}.group.description`] ?? description
        : description;

    return described(
        {
            eo3: 'group',
            version: 1,
            title: localizedTitle,
            // Every module of the document is in the file, so its indices are the file's too.
            inputs: doc.groups?.[0]?.inputs,
            modules: doc.modules.map((module: any) => ({
                plugin: module.plugin,
                title: module.title,
                data: module.data,
                sends: (module.sends ?? []).filter((target: unknown) => typeof target === 'number'),
                namedSends: module.namedSends,
                position: module.graphPos,
            })),
        },
        localizedDescription,
    );
}

/**
 * Example groups offered in "add node" → Groups. They are ordinary group files, imported the
 * same way as any other, and arrive unwired. Their classes use the `fx-` prefix: `eo3-` is
 * reserved for classes fanf.ink generates (lifted styles, part wrappers).
 */
function example(
    title: string,
    description: string,
    html: string,
    css: string,
    t?: Translate
): GroupFile {
    return described(
        {
            eo3: 'group',
            version: 1,
            title,
            modules: [
                {
                    plugin: 'source.text',
                    title: t
                        ? t('modulePicker.exampleNode.htmlTitle', { title })
                        : `${title} HTML`,
                    data: { contents: html, language: 'html' },
                    position: [0, 0],
                },
                {
                    plugin: 'source.text',
                    title: t
                        ? t('modulePicker.exampleNode.stylesTitle', { title })
                        : `${title} styles`,
                    data: { contents: css, language: 'css' },
                    position: [0, 72],
                },
            ],
        },
        description
    );
}

function buildExampleGroups(locale: Locale, t?: Translate): GroupFile[] {
    const translationsFor = (file: string): Record<string, string> => {
        const translationLocale = locale;
        const path = `../../assets/examples/${translationLocale}/${file.replace(/\.toml$/, '.json')}`;

        return (
            (translationFiles[translationLocale][path] as Record<string, string> | undefined) ??
            (translationFiles.en[path] as Record<string, string> | undefined) ??
            {}
        );
    };
    return [
        ...catalog.map((item) =>
            workskinExample(
                item.file,
                item.title,
                item.description,
                translationsFor(item.file)
            )
        ),
    example(
        t?.('addMenu.blockTextMessageThread') ?? 'Text message thread',

        t?.('modulePicker.example.textMessageThread.description') ??
            'A minimal text exchange: two lines of HTML and a few styles to build on.',
        '<div class="fx-text-thread"><p><strong data-edit="text">Alex</strong> <span data-edit="rich">Are you there?</span></p><p><strong data-edit="text">Sam</strong> <span data-edit="rich">On my way.</span></p></div>',
        '.fx-text-thread { padding: 1em; border: 1px solid #888; }\n.fx-text-thread p { margin: 0.5em 0; }\n.fx-text-thread strong { margin-right: 0.5em; }',
        t
    ),
    example(
        t?.('addMenu.blockLetter') ?? 'Letter',

        t?.('modulePicker.example.letter.description') ??
            'A minimal framed letter in a serif typeface.',
        '<div class="fx-letter"><p data-edit="text">Dear friend,</p><div data-edit="rich"><p>Write your letter here.</p></div><p data-edit="rich">Yours,<br />A friend</p></div>',
        '.fx-letter { padding: 1.5em; border: 1px solid #888; font-family: serif; }\n.fx-letter p { margin: 0 0 1em; }',
        t
    ),
    example(
        t?.('addMenu.blockChatLog') ?? 'Chat log',

        t?.('modulePicker.example.chatLog.description') ??
            'A minimal monospace chat transcript with speaker names.',
        '<div class="fx-chat-log"><p><strong data-edit="text">Alex:</strong> <span data-edit="rich">Hello!</span></p><p><strong data-edit="text">Sam:</strong> <span data-edit="rich">Hi.</span></p></div>',
        '.fx-chat-log { padding: 1em; background: #f5f5f5; font-family: monospace; }\n.fx-chat-log p { margin: 0.25em 0; }',
        t
    ),
    ];
}

export const EXAMPLE_GROUPS: GroupFile[] = buildExampleGroups('en');

export function getExampleGroups(
    locale: Locale,
    t: Translate
): GroupFile[] {
    return buildExampleGroups(locale, t);
}
