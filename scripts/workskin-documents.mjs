import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { examples } from '../assets/workskins/examples.mjs';
import { appearanceFields, writingHelp, headerHelp } from '../assets/workskins/writing-help.mjs';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (name) => fs.readFileSync(path.join(root, 'assets/workskins', name), 'utf8');

/** A sample's header fields (`Key: value` between `---` lines) and the text after them. */
export function splitHeader(writing) {
    const header = writing.match(/^---\n([\s\S]*?)\n---\n/);
    if (!header) return { fields: [], body: writing };
    const fields = header[1].split('\n').map((line) => {
        const [, key, value] = line.match(/^([\w -]+):\s*(.*)$/);
        return { key, value };
    });
    return { fields, body: writing.slice(header[0].length) };
}

/** A sample's writing as one text, details header included. */
export function sampleWriting(item) {
    return examples[item.id].writing;
}

export function workskinDocument(item) {
    const sample = examples[item.id];
    const { fields, body } = splitHeader(sample.writing);
    for (const key of Object.keys(sample.settings)) {
        if (!fields.some((field) => field.key === key)) fields.push({ key, value: '' });
    }
    const main = `<script>\n    import draft from './draft';\n    import settings from './settings';\n    import { withSettings } from './writing';\n    import ${
        sample.component
    } from './${
        sample.component
    }.svelte';\n    const { _size, _width, _font, ...details } = settings;\n    const sizes = { Larger: 'fx-size-larger', Largest: 'fx-size-largest' };\n    const widths = { Narrow: 'fx-width-narrow', Wide: 'fx-width-wide' };\n    const fonts = { Serif: 'fx-font-serif', 'Sans serif': 'fx-font-sans', Monospace: 'fx-font-mono' };\n</script>\n\n<!-- The details fill in the text's header; a header written in the text itself wins. -->\n<div class={['fx-appearance', sizes[_size], widths[_width], fonts[_font]].filter(Boolean).join(' ')}>\n<${
        sample.component
    } text={withSettings(draft, details)} ${sample.props || ''}/>\n</div>\n`;
    const doc = {
        version: 1,
        title: item.title,
        sharedStyles: 1,
        groups: [
            {
                id: 'fic-' + item.id + '-renderer',
                title: item.title + ' · reusable renderer',
                modules: [0, 2, 3, 4, 5, 6],
                inputs: [
                    { module: 6, label: 'Details' },
                    { module: 0, label: 'Your text' },
                ],
            },
        ],
        modules: [
            {
                plugin: 'source.text',
                title: 'Write here · ' + sample.syntax,
                data: {
                    language: 'text',
                    contents: body,
                    help: {
                        summary:
                            'Edit Details above, then write here. Clear optional fields to omit them.',
                        examples: [...writingHelp[item.id], headerHelp].map(
                            ([syntax, description]) => ({ syntax, description })
                        ),
                    },
                },
                namedSends: { 2: ['draft'] },
            },
            {
                plugin: 'source.text',
                title: 'Workskin · colors and spacing',
                data: {
                    language: 'css',
                    contents:
                        (sample.component === 'ChatLog'
                            ? read('styles/text-messages.css') +
                              '\n' +
                              read('styles/group-chat.css')
                            : read('styles/' + item.id + '.css')) +
                        '\n' +
                        read('styles/appearance.css'),
                },
                sends: ['output'],
            },
            {
                plugin: 'source.svelte',
                title: 'Compose · reuse the component here',
                data: { svelteVersion: 'v4', contents: main },
                sends: ['output'],
            },
            {
                plugin: 'source.svelte-component',
                title: sample.component + ' · layout',
                data: { name: sample.component, contents: read(sample.component + '.svelte') },
                sends: [2],
            },
            {
                plugin: 'source.svelte-component',
                title: 'FicText · shared emphasis and paragraphs',
                data: { name: 'FicText', contents: read('FicText.svelte') },
                sends: [2],
            },
            {
                plugin: 'source.text',
                title: 'Writing helpers · shared parser',
                data: { language: 'javascript', contents: read('writing.js') },
                namedSends: { 2: ['writing'] },
            },
            {
                plugin: 'source.settings',
                title: 'Details · ' + item.title.toLowerCase(),
                data: {
                    fields: [
                        ...fields.map(({ key, value }) => ({
                            key,
                            default: value,
                            section: sample.settings[key]?.advanced ? 'Extras' : '',
                            ...sample.settings[key],
                        })),
                        ...appearanceFields.map((field) => ({ ...field })),
                    ],
                    values: Object.fromEntries([
                        ...fields.map(({ key, value }) => [key, value]),
                        ...appearanceFields.map((field) => [field.key, field.default]),
                    ]),
                },
                namedSends: { 2: ['settings'] },
            },

        ],
    };


// Translation markers for the chapter-opening template.
if (item.id === 'chapter-opening') {
    const tr = (key) => `{{t:example.chapterOpening.${key}}}`;

    doc.title = tr('title');

    doc.groups[0].title = tr('group.title');
    doc.groups[0].inputs[0].label = tr('group.details');
    doc.groups[0].inputs[1].label = tr('group.yourText');

    const moduleTitleKeys = [
        'editor.title',
        'workskin.title',
        'compose.title',
        'component.title',
        'ficText.title',
        'helpers.title',
        'settings.title',
    ];

    doc.modules.forEach((module, index) => {
        module.title = tr(moduleTitleKeys[index]);
    });

    doc.modules[0].data.help.summary = tr('help.summary');

    const helpKeys = [
        'help.example.paragraphs',
        'help.example.formatting',
        'help.example.sceneBreak',
        'help.example.headers',
    ];

    doc.modules[0].data.help.examples.forEach((example, index) => {
    example.description = tr(helpKeys[index]);
});

// Localized sample chapter text.
doc.modules[0].data.contents = tr('editor.default');

// Localized settings labels and defaults.
const settingLabelKeys = {
    Chapter: 'settings.chapter.label',
    Title: 'settings.title.label',
    Subtitle: 'settings.subtitle.label',
    Epigraph: 'settings.epigraph.label',
    Attribution: 'settings.attribution.label',
    _size: 'settings.textSize.label',
    _width: 'settings.width.label',
    _font: 'settings.typeface.label',
    };

    const settingDefaultKeys = {
        Chapter: 'settings.chapter.default',
        Title: 'settings.one.title',
        Subtitle: 'settings.subtitle.default',
        Epigraph: 'settings.subtitle.example',
        Attribution: 'settings.attribution.default',
    };

    const settingsModule = doc.modules[6];

    for (const field of settingsModule.data.fields) {
        const labelKey = settingLabelKeys[field.key];

        if (labelKey) {
            field.label = tr(labelKey);
            field.labelKey = `example.chapterOpening.${labelKey}`;
        }

        if (field.section === 'Extras') {
            field.section = tr('settings.extras');
            field.sectionKey = 'example.chapterOpening.settings.extras';
        } else if (field.section === 'Appearance') {
            field.section = tr('settings.appearance');
            field.sectionKey = 'example.chapterOpening.settings.appearance';
        }

        const defaultKey = settingDefaultKeys[field.key];

        if (defaultKey) {
            field.default = tr(defaultKey);

            if (settingsModule.data.values?.[field.key] !== undefined) {
                settingsModule.data.values[field.key] = tr(defaultKey);
            }
        }
    }

    return doc;

}

// Translation markers for the case-file template.
if (item.id === 'case-file') {
    const tr = (key) => `{{t:example.caseFile.${key}}}`;

    // Document and group titles.
    doc.title = tr('title');
    doc.groups[0].title = tr('group.title');
    doc.groups[0].inputs[0].label = 'Details';
    doc.groups[0].inputs[1].label = 'Your text';

    // Module titles.
    doc.modules[0].title = tr('editor.title');
    doc.modules[1].title = tr('workskin.title');
    doc.modules[2].title = tr('compose.title');
    doc.modules[3].title = tr('component.caseFile.title');
    doc.modules[4].title = tr('component.ficText.title');
    doc.modules[5].title = tr('helpers.title');
    doc.modules[6].title = tr('settings.title');

    // Help summary and example descriptions.
    doc.modules[0].data.help.summary = tr('help.summary');

    const helpKeys = [
        'help.example.statement',
        'help.example.quote',
        'help.example.redacted',
        'help.example.paragraphs',
        'help.example.formatting',
        'help.example.headers',
    ];

    doc.modules[0].data.help.examples.forEach((example, index) => {
        example.description = tr(`${helpKeys[index]}.description`);
    });

    // Localized sample text.
    doc.modules[0].data.contents = [
        tr('sample.summary.heading'),
        tr('sample.summary.body'),
        '',
        tr('sample.statement.heading'),
        tr('sample.statement.body'),
        '',
        tr('sample.redacted.heading'),
        tr('sample.redacted.body'),
    ].join('\n');

    // Localized settings labels.
    const settingLabelKeys = {
        Classification: 'settings.classification.label',
        Title: 'settings.title.label',
        Number: 'settings.number.fileNumber',
        Subject: 'settings.subject.label',
        'Compiled by': 'settings.compiledBy.label',
        Date: 'settings.date.label',
        Status: 'settings.status.label',
        Footer: 'settings.footer.label',
        _size: 'settings.appearance.textSize',
        _width: 'settings.appearance.width',
        _font: 'settings.appearance.typeface',
    };

    const settingDefaultKeys = {
        Classification: 'settings.classification.default',
        Title: 'settings.title.default',
        Number: 'settings.number.default',
        Subject: 'settings.subject.default',
        'Compiled by': 'settings.compiledBy.default',
        Date: 'settings.date.default',
        Status: 'settings.status.default',
        Footer: 'settings.footer.default',
    };

    const settingsModule = doc.modules[6];

    for (const field of settingsModule.data.fields) {
        const labelKey = settingLabelKeys[field.key];
        if (labelKey) field.label = tr(labelKey);

        if (field.section === 'Extras') {
            field.section = tr('settings.section.extras');
        } else if (field.section === 'Appearance') {
            field.section = tr('settings.section.appearance');
        }

        const defaultKey = settingDefaultKeys[field.key];
        if (defaultKey) {
            field.default = tr(defaultKey);
            settingsModule.data.values[field.key] = tr(defaultKey);
        }
    }

    // Localized labels inside the CaseFile preview.
    const caseFile = doc.modules[3].data.contents;

    doc.modules[3].data.contents = caseFile
        .replace(
            "export let text = '';",
            `export let text = '';
    const labels = {
        Subject: '${tr('settings.subject.label')}',
        'Compiled by': '${tr('settings.compiledBy.label')}',
        Date: '${tr('settings.date.label')}',
        Status: '${tr('settings.status.label')}',
    };`
        )
        .replace(
            "<dt>{key}</dt>",
            "<dt>{labels[key] || key}</dt>"
        )
        .replace(
            "'Case file'",
            `'${tr('preview.defaultTitle')}'`
        )
        .replaceAll(
            'No. ',
            `${tr('preview.numberPrefix')} `
        );

    // Localized footnote tooltip.
    doc.modules[4].data.contents = doc.modules[4].data.contents.replace(
        "'Read footnote ' + token.number",
        `'${tr('notes.readFootnote')} ' + token.number`
    );

    return doc;
}


// Translation markers for the email template.
if (item.id === 'email') {
    const tr = (key) => `{{t:example.emailCorrespondence.${key}}}`;

    // Document and group titles.
    doc.title = tr('title');
    doc.groups[0].title = tr('group.title');
    doc.groups[0].inputs[0].label = tr('group.details');
    doc.groups[0].inputs[1].label = tr('group.yourText');

    // Module titles.
    const moduleTitleKeys = [
        'editor.title',
        'workskin.title',
        'compose.title',
        'component.emailThread.title',
        'component.ficText.title',
        'helpers.title',
        'settings.title',
    ];

    doc.modules.forEach((module, index) => {
        module.title = tr(moduleTitleKeys[index]);
    });

    // Help summary and example descriptions.
    doc.modules[0].data.help.summary = tr('help.summary');

    const helpKeys = [
        'help.example.newMessage',
        'help.example.headers',
        'help.example.quote',
        'help.example.paragraphs',
        'help.example.formatting',
        'help.example.override',
    ];

    doc.modules[0].data.help.examples.forEach((example, index) => {
        example.description = tr(helpKeys[index]);
    });

    // Localized settings labels and defaults.
    const settingLabelKeys = {
        From: 'settings.from.label',
        To: 'settings.to.label',
        Date: 'settings.date.label',
        Subject: 'settings.subject.label',
        Signature: 'settings.signature.label',
        Attachment: 'settings.attachment.label',
        Folder: 'settings.folder.label',
        _size: 'settings.size.label',
        _width: 'settings.width.label',
        _font: 'settings.font.label',
    };

    const settingDefaultKeys = {
        From: 'settings.from.default',
        To: 'settings.to.default',
        Date: 'settings.date.default',
        Subject: 'settings.subject.default',
        Signature: 'settings.signature.default',
        Attachment: 'settings.attachment.default',
    };

    const settingsModule = doc.modules[6];

    for (const field of settingsModule.data.fields) {
        const labelKey = settingLabelKeys[field.key];
        if (labelKey) field.label = tr(labelKey);

        if (field.section === 'Message') {
            field.section = tr('settings.section.message');
        } else if (field.section === 'Extras') {
            field.section = tr('settings.section.extras');
        } else if (field.section === 'Appearance') {
            field.section = tr('settings.section.appearance');
        }

        if (field.key === 'Folder') {
            field.hint = tr('settings.folder.hint');
        }

        const defaultKey = settingDefaultKeys[field.key];
        if (defaultKey) {
            field.default = tr(defaultKey);
            settingsModule.data.values[field.key] = tr(defaultKey);
        }
    }

    // Localized default text.
    doc.modules[0].data.contents = tr('editor.default');

    // Localized labels inside the email component.
    doc.modules[3].data.contents = doc.modules[3].data.contents
        .replace(
            "'Inbox / Correspondence'",
            `'${tr('fallback.folder')}'`
        )
        .replace(
            '<p class="fic-email-attachment">Attachment:',
            `<p class="fic-email-attachment">${tr('attachment.label')}`
        );

    // Localized footnote tooltip.
    doc.modules[4].data.contents = doc.modules[4].data.contents.replace(
        "'Read footnote ' + token.number",
        `'${tr('footnote.read')} ' + token.number`
    );

    return doc;
}


// Translation markers for the text-messages template.
if (item.id === 'text-messages') {
    const tr = (key) => `{{t:example.textMessages.${key}}}`;

    // Document and group titles.
    doc.title = tr('title');
    doc.groups[0].title = tr('group.title');
    doc.groups[0].inputs[0].label = tr('group.details');
    doc.groups[0].inputs[1].label = tr('group.yourText');

    // Module titles.
    const moduleTitleKeys = [
        'module.write.title',
        'module.workskin.title',
        'module.compose.title',
        'module.chatLog.title',
        'module.ficText.title',
        'module.writing.title',
        'module.settings.title',
    ];

    doc.modules.forEach((module, index) => {
        module.title = tr(moduleTitleKeys[index]);
    });

    // Help summary and example descriptions.
    doc.modules[0].data.help.summary = tr('help.summary');

    const helpKeys = [
        'help.example.message',
        'help.example.continuation',
        'help.example.event',
        'help.example.quoteReaction',
        'help.example.formatting',
        'help.example.headers',
    ];

    doc.modules[0].data.help.examples.forEach((example, index) => {
        example.description = tr(helpKeys[index]);
    });

    // Localized sample conversation.
    const sampleReplacements = [
        [
            'Person A [09:41]: Lorem ipsum dolor sit amet, consectetur adipiscing elit.',
            `${tr('content.nameA')} [09:41]: ${tr('content.message1')}`,
        ],
        [
            'Person B [09:42]: Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.',
            `${tr('content.nameB')} [09:42]: ${tr('content.message2')}`,
        ],
        [
            'Person A [09:43]: *Ut enim ad minim veniam.*',
            `${tr('content.nameA')} [09:43]: *${tr('content.message3')}*`,
        ],
        [
            'Quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat.',
            tr('content.continuation'),
        ],
        [
            'Person B [09:44]: Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur.',
            `${tr('content.nameB')} [09:44]: ${tr('content.message4')}`,
        ],
    ];

    for (const [original, replacement] of sampleReplacements) {
        doc.modules[0].data.contents = doc.modules[0].data.contents.replace(
            original,
            replacement
        );
    }

        // Localized settings labels, hints and sections.
    const settingLabelKeys = {
        Title: 'settings.title.label',
        Self: 'settings.self.label',
        Date: 'settings.date.label',
        Status: 'settings.status.label',
        Participants: 'settings.participants.label',
        _size: 'settings.size.label',
        _width: 'settings.width.label',
        _font: 'settings.font.label',
    };

    const settingDefaultKeys = {
        Title: 'settings.title.default',
        Self: 'settings.self.default',
        Date: 'settings.date.default',
        Status: 'settings.status.default',
    };

    const settingsModule = doc.modules[6];

    for (const field of settingsModule.data.fields) {
        const labelKey = settingLabelKeys[field.key];

        if (labelKey) {
            field.label = tr(labelKey);
            field.labelKey = `example.textMessages.${labelKey}`;
        }

        if (field.key === 'Self') {
            field.hint = tr('settings.self.hint');
            field.hintKey = 'example.textMessages.settings.self.hint';
        } else if (field.key === 'Participants') {
            field.hint = tr('settings.participants.hint');
            field.hintKey = 'example.textMessages.settings.participants.hint';
        }

        if (field.section === 'Extras') {
            field.section = tr('settings.extras');
            field.sectionKey = 'example.textMessages.settings.extras';
        } else if (field.section === 'Appearance') {
            field.section = tr('settings.appearance');
            field.sectionKey = 'example.textMessages.settings.appearance';
        }

        const defaultKey = settingDefaultKeys[field.key];

        if (defaultKey) {
            field.default = tr(defaultKey);
            settingsModule.data.values[field.key] = tr(defaultKey);
        }
    }

        return doc;
    }


    if (item.id === 'transcript') {
        const tr = (key) => `{{t:example.transcript.${key}}}`;

        // Document and group titles.
        doc.title = tr('title');
        doc.groups[0].title = tr('group.title');

        // Module titles.
        const moduleTitleKeys = [
            'module.write.title',
            'module.workskin.title',
            'module.compose.title',
            'module.transcript.title',
            'module.ficText.title',
            'module.writing.title',
            'module.settings.title',
        ];

        doc.modules.forEach((module, index) => {
            module.title = tr(moduleTitleKeys[index]);
        });

        // Help text.
        doc.modules[0].data.help.summary = tr('help.summary');

        const helpKeys = [
            'help.example.speaker',
            'help.example.continuation',
            'help.example.direction',
            'help.example.formatting',
            'help.example.headers',
        ];

        doc.modules[0].data.help.examples.forEach((example, index) => {
            if (helpKeys[index]) {
                example.description = tr(helpKeys[index]);
            }
        });

        // Localized sample recording.
        const sampleReplacements = [
            ['[Recording begins]', tr('content.start')],
            ['Person A', tr('content.nameA')],
            ['Person B', tr('content.nameB')],
            [
                'Thank you for coming. I wanted to talk about the plans for tomorrow.',
                tr('content.line1'),
            ],
            [
                'Of course. I have the notes with me, so we can go through everything.',
                tr('content.line2'),
            ],
            ['[Pause · 00:34–00:42]', tr('content.pause')],
            [
                "Then let's begin with the first item on the list.",
                tr('content.line3'),
            ],
            ['[Recording ends · 01:12]', tr('content.end')],
        ];

        for (const [original, replacement] of sampleReplacements) {
            doc.modules[0].data.contents =
                doc.modules[0].data.contents.replaceAll(original, replacement);
        }

        // Localized settings.
        const settingLabelKeys = {
            Recording: 'settings.recording.label',
            Title: 'settings.option.title',
            Date: 'settings.option.date',
            _size: 'settings.size.label',
            _width: 'settings.width.label',
            _font: 'settings.font.label',
        };

        const settingDefaultKeys = {
            Recording: 'settings.recording.default',
            Title: 'settings.title.default',
            Date: 'settings.date.default',
        };

        const settingsModule = doc.modules[6];

        for (const field of settingsModule.data.fields) {
            const labelKey = settingLabelKeys[field.key];
            if (labelKey) field.label = tr(labelKey);

            const defaultKey = settingDefaultKeys[field.key];
            if (defaultKey) field.default = tr(defaultKey);

            if (field.section === 'Extras') {
                field.section = tr('settings.extras');
            } else if (field.section === 'Appearance') {
                field.section = tr('settings.appearance');
            }
        }

        // Localized initial settings values.
        for (const [key, translationKey] of Object.entries(settingDefaultKeys)) {
            if (settingsModule.data.values?.[key] !== undefined) {
                settingsModule.data.values[key] = tr(translationKey);
            }
        }

        // Localized component labels.
        doc.modules[3].data.contents = doc.modules[3].data.contents
            .replaceAll("'Transcript'", `'${tr('component.defaultRecording')}'`)
            .replaceAll('Speakers:', `${tr('component.speakers')}:`)
            .replaceAll('Reactions:', tr('component.reactions'));

        // Localized footnote tooltip.
        doc.modules[4].data.contents = doc.modules[4].data.contents.replace(
            "'Read footnote ' + token.number",
            `'${tr('component.readFootnote')} ' + token.number`
        );

        return doc;
    }

    if (item.id === 'collapsible-notes') {
    const tr = (key) => `{{t:example.collapsibleExtras.${key}}}`;

    // Document and group titles.
    doc.title = tr('title');
    doc.groups[0].title = tr('group.title');
    doc.groups[0].inputs[0].label = tr('group.details');
    doc.groups[0].inputs[1].label = tr('group.yourText');

    // Module titles.
    const moduleTitleKeys = [
        'editor.title',
        'workskin.title',
        'compose.title',
        'component.extras.title',
        'component.ficText.title',
        'helpers.title',
        'settings.title',
    ];

    doc.modules.forEach((module, index) => {
        module.title = tr(moduleTitleKeys[index]);
    });

    // Help text.
    doc.modules[0].data.help.summary = tr('help.summary');

    const helpKeys = [
        'help.example.panel',
        'help.example.nesting',
        'help.example.paragraphs',
        'help.example.formatting',
        'help.example.headers',
    ];

    doc.modules[0].data.help.examples.forEach((example, index) => {
        const key = helpKeys[index];
        if (key) example.description = tr(key);
    });

    // Localized sample writing.
    doc.modules[0].data.contents = tr('editor.default');

    // Settings labels and defaults. Functional option values remain unchanged.
    const settingLabelKeys = {
        Title: 'settings.title.label',
        _size: 'settings.appearance.textSize',
        _width: 'settings.appearance.width',
        _font: 'settings.appearance.typeface',
    };

    const settingDefaultKeys = {
        Title: 'settings.title.default',
    };

    const settingsModule = doc.modules[6];

    for (const field of settingsModule.data.fields) {
        const labelKey = settingLabelKeys[field.key];

        if (labelKey) {
            field.label = tr(labelKey);
            field.labelKey = `example.collapsibleExtras.${labelKey}`;
        }

        if (field.section === 'Appearance') {
            field.section = tr('settings.section.appearance');
            field.sectionKey = 'example.collapsibleExtras.settings.section.appearance';
        }

        const defaultKey = settingDefaultKeys[field.key];

        if (defaultKey) {
            field.default = tr(defaultKey);

            if (settingsModule.data.values?.[field.key] !== undefined) {
                settingsModule.data.values[field.key] = tr(defaultKey);
            }
        }
    }

    return doc;
}

    if (item.id === 'footnotes') {
        const tr = (key) => `{{t:example.linkedFootnotes.${key}}}`;

        // Document and group titles.
        doc.title = tr('title');
        doc.groups[0].title = tr('group.title');
        doc.groups[0].inputs[0].label = tr('group.details');
        doc.groups[0].inputs[1].label = tr('group.yourText');

        // Module titles.
        const moduleTitleKeys = [
            'editor.title',
            'workskin.title',
            'compose.title',
            'component.footnotes.title',
            'component.ficText.title',
            'helpers.title',
            'settings.title',
        ];

        doc.modules.forEach((module, index) => {
            module.title = tr(moduleTitleKeys[index]);
        });

        // Help text.
        doc.modules[0].data.help.summary = tr('help.summary');

        const helpKeys = [
            'help.example.reference',
            'help.example.definition',
            'help.example.paragraphs',
            'help.example.formatting',
            'help.example.headers',
        ];

        doc.modules[0].data.help.examples.forEach((example, index) => {
            const key = helpKeys[index];
            if (key) example.description = tr(key);
        });

        // Localized sample writing.
        const sampleReplacements = [
            [
                'Lorem ipsum dolor sit amet, consectetur adipiscing elit.[^lorem]',
                `${tr('sample.body1')}[^lorem]`,
            ],
            [
                'Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.',
                tr('sample.body2'),
            ],
            [
                'Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat.[^ipsum]',
                `${tr('sample.body3')}[^ipsum]`,
            ],
            [
                'Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur.',
                tr('sample.body4'),
            ],
            [
                '[^lorem]: Lorem ipsum dolor sit amet, consectetur adipiscing elit.',
                `[^lorem]: ${tr('sample.note1')}`,
            ],
            [
                '[^ipsum]: Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.',
                `[^ipsum]: ${tr('sample.note2')}`,
            ],
        ];

        for (const [original, replacement] of sampleReplacements) {
            doc.modules[0].data.contents =
                doc.modules[0].data.contents.replace(original, replacement);
        }

        // Localized labels inside the Footnotes component.
        doc.modules[3].data.contents = doc.modules[3].data.contents
            .replace(
                '<h4>Notes</h4>',
                `<h4>${tr('notes.heading')}</h4>`
            )
            .replace(
                "title={'Return to reference ' + (i + 1)}",
                `title={'${tr('notes.returnToReference')}'.replace('{number}', String(i + 1))}`
            )
            .replace(
                '>Return to text [{i + 1}]</a>',
                `>{'${tr('notes.returnToText')} [' + (i + 1) + ']'}</a>`
            );

        // Localized footnote tooltip inside the shared FicText component.
        doc.modules[4].data.contents = doc.modules[4].data.contents.replace(
            "title={'Read footnote ' + token.number}",
            `title={'${tr('footnote.read')}'.replace('{number}', String(token.number))}`
        );

             // Settings labels, hints and sections.
        // Functional option values remain unchanged.
        const settingLabelKeys = {
            Title: 'settings.title.label',
            Id: 'settings.id.label',
            _size: 'settings.textSize',
            _width: 'settings.width',
            _font: 'settings.typeface',
        };

        const settingDefaultKeys = {
            Title: 'settings.title.default',
        };

        const settingsModule = doc.modules[6];

        for (const field of settingsModule.data.fields) {
            const labelKey = settingLabelKeys[field.key];

            if (labelKey) {
                field.label = tr(labelKey);
                field.labelKey = `example.linkedFootnotes.${labelKey}`;
            }

            if (field.key === 'Id') {
                field.hint = tr('settings.id.hint');
                field.hintKey = 'example.linkedFootnotes.settings.id.hint';
            }

            if (field.section === 'Extras') {
                field.section = tr('settings.section.extras');
                field.sectionKey = 'example.linkedFootnotes.settings.section.extras';
            } else if (field.section === 'Appearance') {
                field.section = tr('settings.section.appearance');
                field.sectionKey = 'example.linkedFootnotes.settings.section.appearance';
            }

            const defaultKey = settingDefaultKeys[field.key];

            if (defaultKey) {
                field.default = tr(defaultKey);

                if (settingsModule.data.values?.[field.key] !== undefined) {
                    settingsModule.data.values[field.key] = tr(defaultKey);
                }
            }
        }

        return doc;
    }

        if (item.id === 'journal') {
        const tr = (key) => `{{t:example.journal.${key}}}`;

        // Document and group titles.
        doc.title = tr('title');
        doc.groups[0].title = tr('group.title');
        doc.groups[0].inputs[0].label = tr('group.details');
        doc.groups[0].inputs[1].label = tr('group.yourText');

        // Module titles.
        const moduleTitleKeys = [
            'editor.title',
            'workskin.title',
            'compose.title',
            'component.journal.title',
            'component.ficText.title',
            'helpers.title',
            'settings.title',
        ];

        doc.modules.forEach((module, index) => {
            module.title = tr(moduleTitleKeys[index]);
        });

        // Help text.
        doc.modules[0].data.help.summary = tr('help.summary');

        const helpKeys = [
            'help.example.date',
            'help.example.note',
            'help.example.paragraphs',
            'help.example.formatting',
            'help.example.headers',
        ];

        doc.modules[0].data.help.examples.forEach((example, index) => {
            const key = helpKeys[index];
            if (key) example.description = tr(key);
        });

        // Localized sample journal entries.
        const sampleReplacements = [
            [
                '## 01 January · 09:41 · Entry 01',
                `## ${tr('sample.entry1.title')}`,
            ],
            [
                'Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.',
                tr('sample.entry1.paragraph1'),
            ],
            [
                'Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat.',
                tr('sample.entry1.paragraph2'),
            ],
            [
                '~~Duis aute irure dolor.~~ In reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur.',
                tr('sample.entry1.paragraph3'),
            ],
            [
                '## 02 January · 22:14 · Entry 02',
                `## ${tr('sample.entry2.title')}`,
            ],
            [
                'Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.',
                tr('sample.entry2.paragraph'),
            ],
            [
                '> Lorem ipsum dolor sit amet.',
                `> ${tr('sample.note')}`,
            ],
        ];

        for (const [original, replacement] of sampleReplacements) {
            doc.modules[0].data.contents =
                doc.modules[0].data.contents.replace(original, replacement);
        }

        // Localized component fallback.
        doc.modules[3].data.contents = doc.modules[3].data.contents.replace(
            "'Private journal'",
            `'${tr('component.privateJournal')}'`
        );

        // Localized footnote tooltip in the shared FicText component.
        doc.modules[4].data.contents = doc.modules[4].data.contents.replace(
            "title={'Read footnote ' + token.number}",
            `title={'${tr('component.readFootnote')} ' + token.number}`
        );

        // Settings labels, defaults and appearance section.
        // Functional option values remain unchanged.
        const settingLabelKeys = {
            Title: 'settings.title.label',
            _size: 'settings.textSize',
            _width: 'settings.width',
            _font: 'settings.typeface',
        };

        const settingDefaultKeys = {
            Title: 'settings.title.default',
        };

        const settingsModule = doc.modules[6];

        for (const field of settingsModule.data.fields) {
            const labelKey = settingLabelKeys[field.key];

            if (labelKey) {
                field.label = tr(labelKey);
                field.labelKey = `example.journal.${labelKey}`;
            }

            if (field.section === 'Appearance') {
                field.section = tr('settings.section.appearance');
                field.sectionKey = 'example.journal.settings.section.appearance';
            }

            const defaultKey = settingDefaultKeys[field.key];

            if (defaultKey) {
                field.default = tr(defaultKey);

                if (settingsModule.data.values?.[field.key] !== undefined) {
                    settingsModule.data.values[field.key] = tr(defaultKey);
                }
            }
        }

        return doc;
    }

        if (item.id === 'letter') {
        const tr = (key) => `{{t:example.letter.${key}}}`;

        // Document and group titles.
        doc.title = tr('title');
        doc.groups[0].title = tr('group.title');
        doc.groups[0].inputs[0].label = tr('group.details');
        doc.groups[0].inputs[1].label = tr('group.yourText');

        // Module titles.
        const moduleTitleKeys = [
            'editor.title',
            'workskin.title',
            'compose.title',
            'component.letter.title',
            'component.ficText.title',
            'helpers.title',
            'settings.title',
        ];

        doc.modules.forEach((module, index) => {
            module.title = tr(moduleTitleKeys[index]);
        });

        // Help text.
        doc.modules[0].data.help.summary = tr('help.summary');

        const helpKeys = [
            'help.example.paragraphs',
            'help.example.formatting',
            'help.example.quote',
            'help.example.headers',
        ];

        doc.modules[0].data.help.examples.forEach((example, index) => {
            const key = helpKeys[index];
            if (key) example.description = tr(key);
        });

        // Localized sample letter.
        const sampleReplacements = [
            [
                'Lorem ipsum dolor sit amet, consectetur adipiscing elit.',
                tr('sample.paragraph1'),
            ],
            [
                'Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.',
                tr('sample.paragraph2'),
            ],
            [
                'Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat.',
                tr('sample.paragraph3'),
            ],
            [
                'Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur.',
                tr('sample.paragraph4'),
            ],
        ];

        for (const [original, replacement] of sampleReplacements) {
            doc.modules[0].data.contents =
                doc.modules[0].data.contents.replace(original, replacement);
        }

        // Localized postscript label in the Letter component.
        doc.modules[3].data.contents = doc.modules[3].data.contents.replace(
            '<p class="fic-letter-postscript">P.S. <span data-edit-field="PS">',
            `<p class="fic-letter-postscript">${tr('component.postscript')} <span data-edit-field="PS">`
        );

        // Settings labels and defaults.
        // Functional option values remain unchanged.
        const settingLabelKeys = {
            Label: 'settings.label',
            Date: 'settings.date',
            Place: 'settings.place',
            To: 'settings.greeting',
            Closing: 'settings.closing',
            From: 'settings.signature',
            PS: 'settings.postscript',
            _size: 'settings.textSize',
            _width: 'settings.width',
            _font: 'settings.typeface',
        };

        const settingDefaultKeys = {
            Label: 'settings.label.default',
            Date: 'settings.date.default',
            Place: 'settings.place.default',
            To: 'settings.to.default',
            Closing: 'settings.closing.default',
            From: 'settings.from.default',
            PS: 'settings.ps.default',
        };

        const settingsModule = doc.modules[6];

        for (const field of settingsModule.data.fields) {
            const labelKey = settingLabelKeys[field.key];

            if (labelKey) {
                field.label = tr(labelKey);
                field.labelKey = `example.letter.${labelKey}`;
            }

            if (field.section === 'Extras') {
                field.section = tr('settings.section.extras');
                field.sectionKey = 'example.letter.settings.section.extras';
            } else if (field.section === 'Letter') {
                field.section = tr('settings.section.letter');
                field.sectionKey = 'example.letter.settings.section.letter';
            } else if (field.section === 'Appearance') {
                field.section = tr('settings.section.appearance');
                field.sectionKey = 'example.letter.settings.section.appearance';
            }

            const defaultKey = settingDefaultKeys[field.key];

            if (defaultKey) {
                field.default = tr(defaultKey);

                if (settingsModule.data.values?.[field.key] !== undefined) {
                    settingsModule.data.values[field.key] = tr(defaultKey);
                }
            }
        }

        return doc;
    }

        if (item.id === 'newspaper') {
        const tr = (key) => `{{t:example.newspaper.${key}}}`;

        // Document and group titles.
        doc.title = tr('title');
        doc.groups[0].title = tr('group.title');
        doc.groups[0].inputs[0].label = tr('group.details');
        doc.groups[0].inputs[1].label = tr('group.yourText');

        // Module titles.
        const moduleTitleKeys = [
            'module.write.title',
            'module.workskin.title',
            'module.compose.title',
            'module.newspaper.title',
            'module.ficText.title',
            'module.writing.title',
            'module.settings.title',
        ];

        doc.modules.forEach((module, index) => {
            module.title = tr(moduleTitleKeys[index]);
        });

        // Help text.
        doc.modules[0].data.help.summary = tr('module.write.help.summary');

        const helpKeys = [
            'module.write.help.paragraphs',
            'module.write.help.formatting',
            'module.write.help.quote',
            'module.write.help.headers',
        ];

        doc.modules[0].data.help.examples.forEach((example, index) => {
            const key = helpKeys[index];
            if (key) example.description = tr(key);
        });

        // Localized sample newspaper article.
        const sampleReplacements = [
            [
                'Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.',
                tr('content.paragraph1'),
            ],
            [
                'Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat.',
                tr('content.paragraph2'),
            ],
            [
                'Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur.',
                tr('content.paragraph3'),
            ],
            [
                'Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.',
                tr('content.paragraph4'),
            ],
        ];

        for (const [original, replacement] of sampleReplacements) {
            doc.modules[0].data.contents =
                doc.modules[0].data.contents.replace(original, replacement);
        }

        // Localized newspaper byline.
        doc.modules[3].data.contents = doc.modules[3].data.contents.replace(
            '<p class="fic-news-byline">By <span data-edit-field="By">',
            `<p class="fic-news-byline">${tr('component.by')} <span data-edit-field="By">`
        );

        // Localized footnote tooltip in the shared FicText component.
        doc.modules[4].data.contents = doc.modules[4].data.contents.replace(
            "title={'Read footnote ' + token.number}",
            `title={'${tr('component.readFootnote')} ' + token.number}`
        );

        // Settings labels and defaults.
        // Functional option values remain unchanged.
        const settingLabelKeys = {
            Paper: 'settings.paper.label',
            Edition: 'settings.edition.label',
            Date: 'settings.date.label',
            Section: 'settings.section.label',
            Title: 'settings.title.label',
            Deck: 'settings.deck.label',
            By: 'settings.by.label',
            Footer: 'settings.footer.label',
            _size: 'settings.size.label',
            _width: 'settings.width.label',
            _font: 'settings.font.label',
        };

        const settingDefaultKeys = {
            Paper: 'settings.paper.default',
            Edition: 'settings.edition.default',
            Date: 'settings.date.default',
            Section: 'settings.section.default',
            Title: 'settings.title.default',
            Deck: 'settings.deck.default',
            By: 'settings.by.default',
            Footer: 'settings.footer.default',
        };

        const settingsModule = doc.modules[6];

        for (const field of settingsModule.data.fields) {
            const labelKey = settingLabelKeys[field.key];

            if (labelKey) {
                field.label = tr(labelKey);
                field.labelKey = `example.newspaper.${labelKey}`;
            }

            if (field.section === 'Extras') {
                field.section = tr('settings.extras');
                field.sectionKey = 'example.newspaper.settings.extras';
            } else if (field.section === 'Appearance') {
                field.section = tr('settings.appearance');
                field.sectionKey = 'example.newspaper.settings.appearance';
            }

            const defaultKey = settingDefaultKeys[field.key];

            if (defaultKey) {
                field.default = tr(defaultKey);

                if (settingsModule.data.values?.[field.key] !== undefined) {
                    settingsModule.data.values[field.key] = tr(defaultKey);
                }
            }
        }

        return doc;
    }

        if (item.id === 'poetry') {
        const tr = (key) => `{{t:example.poetry.${key}}}`;

        // Document and group titles.
        doc.title = tr('title');
        doc.groups[0].title = tr('group.title');
        doc.groups[0].inputs[0].label = tr('group.details');
        doc.groups[0].inputs[1].label = tr('group.yourText');

        // Module titles.
        const moduleTitleKeys = [
            'module.write.title',
            'module.workskin.title',
            'module.compose.title',
            'module.poem.title',
            'module.ficText.title',
            'module.writing.title',
            'module.settings.title',
        ];

        doc.modules.forEach((module, index) => {
            module.title = tr(moduleTitleKeys[index]);
        });

        // Help text.
        doc.modules[0].data.help.summary = tr('module.write.help.summary');

        const helpKeys = [
            'module.write.help.verses',
            'module.write.help.formatting',
            'module.write.help.headers',
        ];

        doc.modules[0].data.help.examples.forEach((example, index) => {
            const key = helpKeys[index];
            if (key) example.description = tr(key);
        });

        // Localized sample poem.
        doc.modules[0].data.contents = tr('content.poem');

        // Localized footnote tooltip in the shared FicText component.
        doc.modules[4].data.contents = doc.modules[4].data.contents.replace(
            "title={'Read footnote ' + token.number}",
            `title={'${tr('component.readFootnote')} ' + token.number}`
        );

        // Settings labels and defaults.
        // Functional option values remain unchanged.
        const settingLabelKeys = {
            Label: 'settings.label.label',
            Title: 'settings.title.label',
            By: 'settings.by.label',
            Note: 'settings.note.label',
            _size: 'settings.size.label',
            _width: 'settings.width.label',
            _font: 'settings.font.label',
        };

        const settingDefaultKeys = {
            Label: 'settings.label.default',
            Title: 'settings.title.default',
            By: 'settings.by.default',
        };

        const settingsModule = doc.modules[6];

        for (const field of settingsModule.data.fields) {
            const labelKey = settingLabelKeys[field.key];

            if (labelKey) {
                field.label = tr(labelKey);
                field.labelKey = `example.poetry.${labelKey}`;
            }

            if (field.section === 'Extras') {
                field.section = tr('settings.extras');
                field.sectionKey = 'example.poetry.settings.extras';
            } else if (field.section === 'Appearance') {
                field.section = tr('settings.appearance');
                field.sectionKey = 'example.poetry.settings.appearance';
            }

            const defaultKey = settingDefaultKeys[field.key];

            if (defaultKey) {
                field.default = tr(defaultKey);

                if (settingsModule.data.values?.[field.key] !== undefined) {
                    settingsModule.data.values[field.key] = tr(defaultKey);
                }
            }
        }

        return doc;
    }

        if (item.id === 'social-thread') {
        const tr = (key) => `{{t:example.socialFeed.${key}}}`;

        // Document and group titles.
        doc.title = tr('title');
        doc.groups[0].title = tr('group.title');
        doc.groups[0].inputs[0].label = tr('group.details');
        doc.groups[0].inputs[1].label = tr('group.yourText');

        // Module titles.
        const moduleTitleKeys = [
            'module.write.title',
            'module.workskin.title',
            'module.compose.title',
            'module.feed.title',
            'module.ficText.title',
            'module.writing.title',
            'module.settings.title',
        ];

        doc.modules.forEach((module, index) => {
            module.title = tr(moduleTitleKeys[index]);
        });

        // Help text.
        doc.modules[0].data.help.summary = tr('module.write.help.summary');

        const helpKeys = [
            'module.write.help.newPost',
            'module.write.help.headers',
            'module.write.help.quote',
            'module.write.help.paragraphs',
            'module.write.help.formatting',
            'module.write.help.override',
        ];

        doc.modules[0].data.help.examples.forEach((example, index) => {
            const key = helpKeys[index];
            if (key) example.description = tr(key);
        });

        // Localized sample posts.
        const sampleReplacements = [
            [
                'Lorem ipsum dolor sit amet, consectetur adipiscing elit.',
                tr('content.post1'),
            ],
            [
                'Name: Person B',
                `Name: ${tr('content.name2')}`,
            ],
            [
                'Handle: @person_b',
                `Handle: ${tr('content.handle2')}`,
            ],
            [
                'Time: 09:42',
                `Time: ${tr('content.time2')}`,
            ],
            [
                'Reply: @person_a',
                `Reply: ${tr('content.reply')}`,
            ],
            [
                'Metrics: 2 replies · 8 likes',
                `Metrics: ${tr('content.metrics1')}`,
            ],
            [
                'Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.',
                tr('content.post2'),
            ],
            [
                'Name: Person C',
                `Name: ${tr('content.name3')}`,
            ],
            [
                'Handle: @person_c',
                `Handle: ${tr('content.handle3')}`,
            ],
            [
                'Time: 09:44',
                `Time: ${tr('content.time3')}`,
            ],
            [
                'Metrics: 3 reposts · 16 likes',
                `Metrics: ${tr('content.metrics2')}`,
            ],
            [
                'Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris.',
                tr('content.post3'),
            ],
            [
                '> **Quoted post · @person_a**\n> Lorem ipsum dolor sit amet, consectetur adipiscing elit.',
                `> ${tr('content.quote')}`,
            ],
        ];

        for (const [original, replacement] of sampleReplacements) {
            doc.modules[0].data.contents =
                doc.modules[0].data.contents.replace(original, replacement);
        }

        // Localized SocialFeed component labels.
        doc.modules[3].data.contents = doc.modules[3].data.contents
            .replace(
                '<p class="fic-feed-heading">Following / Posts</p>',
                `<p class="fic-feed-heading">${tr('component.heading')}</p>`
            )
            .replaceAll(
                'data-edit-prefix="Replying to "',
                `data-edit-prefix="${tr('component.replyingTo')} "`
            )
            .replace(
                '>Replying to {post.meta.reply}</p>',
                `>${tr('component.replyingTo')} {post.meta.reply}</p>`
            );

        // Localized footnote tooltip in the shared FicText component.
        doc.modules[4].data.contents = doc.modules[4].data.contents.replace(
            "title={'Read footnote ' + token.number}",
            `title={'${tr('component.readFootnote')} ' + token.number}`
        );

        // Settings labels, hints and sections.
        // Functional option values remain unchanged.
        const settingLabelKeys = {
            Name: 'settings.name.label',
            Handle: 'settings.handle.label',
            Time: 'settings.time.label',
            Metrics: 'settings.metrics.label',
            Reply: 'settings.reply.label',
            _size: 'settings.size.label',
            _width: 'settings.width.label',
            _font: 'settings.font.label',
        };

        const settingDefaultKeys = {
            Name: 'settings.name.default',
            Handle: 'settings.handle.default',
            Time: 'settings.time.default',
            Metrics: 'settings.metrics.default',
        };

        const settingsModule = doc.modules[6];

        for (const field of settingsModule.data.fields) {
            const labelKey = settingLabelKeys[field.key];

            if (labelKey) {
                field.label = tr(labelKey);
                field.labelKey = `example.socialFeed.${labelKey}`;
            }

            if (field.key === 'Reply') {
                field.hint = tr('settings.reply.hint');
                field.hintKey = 'example.socialFeed.settings.reply.hint';
            }

            if (field.section === 'First post') {
                field.section = tr('settings.firstPost');
                field.sectionKey = 'example.socialFeed.settings.firstPost';
            } else if (field.section === 'Extras') {
                field.section = tr('settings.extras');
                field.sectionKey = 'example.socialFeed.settings.extras';
            } else if (field.section === 'Appearance') {
                field.section = tr('settings.appearance');
                field.sectionKey = 'example.socialFeed.settings.appearance';
            }

            const defaultKey = settingDefaultKeys[field.key];

            if (defaultKey) {
                field.default = tr(defaultKey);

                if (settingsModule.data.values?.[field.key] !== undefined) {
                    settingsModule.data.values[field.key] = tr(defaultKey);
                }
            }
        }

        return doc;
    }

        if (item.id === 'terminal') {
        const tr = (key) => `{{t:example.terminalLog.${key}}}`;

        // Document and group titles.
        doc.title = tr('title');
        doc.groups[0].title = tr('group.title');
        doc.groups[0].inputs[0].label = tr('group.details');
        doc.groups[0].inputs[1].label = tr('group.yourText');

        // Module titles.
        const moduleTitleKeys = [
            'module.write.title',
            'module.workskin.title',
            'module.compose.title',
            'module.terminal.title',
            'module.ficText.title',
            'module.writing.title',
            'module.settings.title',
        ];

        doc.modules.forEach((module, index) => {
            module.title = tr(moduleTitleKeys[index]);
        });

        // Help text.
        doc.modules[0].data.help.summary = tr('help.summary');

        const helpKeys = [
            'help.example.command',
            'help.example.warning',
            'help.example.lines',
            'help.example.headers',
        ];

        doc.modules[0].data.help.examples.forEach((example, index) => {
            const key = helpKeys[index];
            if (key) example.description = tr(key);
        });

        // Localized sample terminal output.
        const sampleReplacements = [
            [
                '$ cat lorem.txt',
                `$ cat ${tr('content.filename')}`,
            ],
            [
                'Lorem ipsum dolor sit amet, consectetur adipiscing elit.\nSed do eiusmod tempor incididunt ut labore et dolore magna aliqua.',
                tr('content.intro'),
            ],
            [
                '$ tail system.log',
                `$ tail ${tr('content.logfile')}`,
            ],
            [
                'Ut enim ad minim veniam.',
                tr('content.line1'),
            ],
            [
                'Quis nostrud exercitation ullamco laboris.',
                tr('content.line2'),
            ],
            [
                'Duis aute irure dolor in reprehenderit.',
                tr('content.warning'),
            ],
        ];

        for (const [original, replacement] of sampleReplacements) {
            doc.modules[0].data.contents =
                doc.modules[0].data.contents.replace(original, replacement);
        }

        // Localized default terminal title.
        doc.modules[3].data.contents =
            doc.modules[3].data.contents.replace(
                "log.meta.title || 'Terminal / Session 001'",
                `log.meta.title || '${tr('component.defaultTitle')}'`
            );

        // Localized footnote tooltip in the shared FicText component.
        doc.modules[4].data.contents =
            doc.modules[4].data.contents.replace(
                "title={'Read footnote ' + token.number}",
                `title={'${tr('component.readFootnote')} ' + token.number}`
            );

        // Settings labels, defaults and sections.
        const settingLabelKeys = {
            Title: 'settings.title.label',
            _size: 'settings.size.label',
            _width: 'settings.width.label',
            _font: 'settings.font.label',
        };

        const settingDefaultKeys = {
            Title: 'settings.title.default',
        };

        const settingsModule = doc.modules[6];

        for (const field of settingsModule.data.fields) {
            const labelKey = settingLabelKeys[field.key];

            if (labelKey) {
                field.label = tr(labelKey);
                field.labelKey = `example.terminalLog.${labelKey}`;
            }

            if (field.section === 'Appearance') {
                field.section = tr('settings.appearance');
                field.sectionKey = 'example.terminalLog.settings.appearance';
            }

            const defaultKey = settingDefaultKeys[field.key];

            if (defaultKey) {
                field.default = tr(defaultKey);

                if (settingsModule.data.values?.[field.key] !== undefined) {
                    settingsModule.data.values[field.key] = tr(defaultKey);
                }
            }
        }

        return doc;
    }

    if (item.id !== 'group-chat') return doc;

    const tr = (key) => `{{t:example.groupChat.${key}}}`;

    // Group and input labels.
    doc.title = tr('title');
    doc.groups[0].title = tr('group.title');
    doc.groups[0].inputs[0].label = tr('group.details');
    doc.groups[0].inputs[1].label = tr('group.yourText');

    // Module titles.
    const moduleTitleKeys = [
        'editor.title',
        'workskin.title',
        'compose.title',
        'component.chatLog.title',
        'component.ficText.title',
        'helpers.title',
        'settings.title',
    ];

    doc.modules.forEach((module, index) => {
        module.title = tr(moduleTitleKeys[index]);
    });

    // Help text.
    doc.modules[0].data.help.summary = tr('help.summary');

    const helpKeys = [
        'help.example.message',
        'help.example.continuation',
        'help.example.event',
        'help.example.quoteReaction',
        'help.example.formatting',
        'help.example.headers',
    ];

    doc.modules[0].data.help.examples.forEach((example, index) => {
        const key = helpKeys[index];
        if (key) example.description = tr(key);
    });

    // Replace only the sample lines belonging to this template.
    const sampleReplacements = [
        [
            '! 09:41 · Person C joined the conversation.',
            `! ${tr('sample.event')}`,
        ],
        [
            'Person A [09:42]: Lorem ipsum dolor sit amet, consectetur adipiscing elit.',
            `Person A [09:42]: ${tr('sample.message1')}`,
        ],
        [
            'Person B [09:43]: Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.',
            `Person B [09:43]: ${tr('sample.message2')}`,
        ],
        [
            '> Person A: Lorem ipsum dolor sit amet.',
            `> ${tr('sample.quote')}`,
        ],
        [
            'Ut enim ad minim veniam.',
            tr('sample.continuation'),
        ],
        [
            'Person C [09:44]: Quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat.',
            `Person C [09:44]: ${tr('sample.message3')}`,
        ],
        [
            '+ +1 (2)',
            `+ ${tr('sample.reaction')}`,
        ],
    ];

    for (const [original, replacement] of sampleReplacements) {
        doc.modules[0].data.contents = doc.modules[0].data.contents.replace(
            original,
            replacement
        );
    }

        // Settings labels, hints and sections.
    // Functional option values remain unchanged.
    const settingLabelKeys = {
        Title: 'settings.channel.label',
        Date: 'settings.date',
        Status: 'settings.status',
        Participants: 'settings.participants',
        _size: 'settings.textSize',
        _width: 'settings.width',
        _font: 'settings.typeface',
    };

    const settingDefaultKeys = {
        Title: 'settings.channel.default',
        Date: 'settings.date.default',
        Status: 'settings.status.default',
    };

    const settingsModule = doc.modules[6];

    for (const field of settingsModule.data.fields) {
        const labelKey = settingLabelKeys[field.key];

        if (labelKey) {
            field.label = tr(labelKey);
            field.labelKey = `example.groupChat.${labelKey}`;
        }

        if (field.key === 'Participants') {
            field.hint = tr('settings.participants.hint');
            field.hintKey = 'example.groupChat.settings.participants.hint';
        }

        if (field.section === 'Extras') {
            field.section = tr('settings.section.extras');
            field.sectionKey = 'example.groupChat.settings.section.extras';
        } else if (field.section === 'Appearance') {
            field.section = tr('settings.section.appearance');
            field.sectionKey = 'example.groupChat.settings.section.appearance';
        }

        const defaultKey = settingDefaultKeys[field.key];

        if (defaultKey) {
            field.default = tr(defaultKey);

            if (settingsModule.data.values?.[field.key] !== undefined) {
                settingsModule.data.values[field.key] = tr(defaultKey);
            }
        }
    }
        return doc;
}

export function workskinGroup(item, doc = workskinDocument(item)) {

    return {
        eo3: 'group',
        version: 1,
        title: item.title,
        inputs: doc.groups[0].inputs,
        modules: doc.modules.map(({ graphPos, sends, ...module }) => ({
            ...module,
            ...(sends ? { sends: sends.filter((s) => typeof s === 'number') } : {}),
            ...(graphPos ? { position: graphPos } : {}),
        })),
    };
}

export function documentToml(doc) {
    const quote = (v) => JSON.stringify(v);
    const inline = (value) =>
        Array.isArray(value)
            ? `[${value.map(inline).join(', ')}]`
            : value !== null && typeof value === 'object'
            ? `{ ${Object.entries(value)
                  .map(([key, entry]) => `${quote(key)} = ${inline(entry)}`)
                  .join(', ')} }`
            : quote(value);
    const literal = (v) => {
        if (v.includes("'''")) throw new Error('TOML literal delimiter in source');
        return "'''\n" + v + (v.endsWith('\n') ? '' : '\n') + "'''";
    };
    return (
        '# Generated by scripts/build-workskin-documents.mjs from assets/workskins.\n' +
        `version = 1\ntitle = ${quote(doc.title)}\nsharedStyles = ${doc.sharedStyles}\n` +
        doc.groups
            .map(
                (g) =>
                    `groups = [{ id = ${quote(g.id)}, title = ${quote(g.title)}, ` +
                    `modules = [${g.modules.join(', ')}], inputs = [${g.inputs
                        .map((i) => `{ module = ${i.module}, label = ${quote(i.label)} }`)
                        .join(', ')}] }]\n`
            )
            .join('') +
        doc.modules
            .map(
                (m) =>
                    '\n[[modules]]\n' +
                    `plugin = ${quote(m.plugin)}\ntitle = ${quote(m.title)}\n` +
                    (m.graphPos ? `graphPos = [${m.graphPos.join(', ')}]\n` : '') +
                    (m.data.language ? `data.language = ${quote(m.data.language)}\n` : '') +
                    (m.data.svelteVersion
                        ? `data.svelteVersion = ${quote(m.data.svelteVersion)}\n`
                        : '') +
                    (m.data.help ? `data.help = ${inline(m.data.help)}\n` : '') +
                    (m.data.name ? `data.name = ${quote(m.data.name)}\n` : '') +
                    (m.data.contents !== undefined
                        ? `data.contents = ${literal(m.data.contents)}\n`
                        : '') +
                    (m.data.fields
                        ? `data.fields = [${m.data.fields
                              .map(
                                  (f) =>
                                      `{ ${Object.entries(f)
                                          .map(([key, value]) => `${key} = ${inline(value)}`)
                                          .join(', ')} }`
                              )
                              .join(', ')}]\n` +
                          `data.values = { ${Object.entries(m.data.values)
                              .map(([k, v]) => `${quote(k)} = ${quote(v)}`)
                              .join(', ')} }\n`
                        : '') +
                    (m.sends ? `sends = [${m.sends.map(quote).join(', ')}]\n` : '') +
                    (m.namedSends
                        ? `namedSends = { ${Object.entries(m.namedSends)
                              .map(
                                  ([key, values]) =>
                                      `${quote(key)} = [${values.map(quote).join(', ')}]`
                              )
                              .join(', ')} }\n`
                        : '')
            )
            .join('')
    );
}
