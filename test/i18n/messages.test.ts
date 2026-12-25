import { describe, expect, it } from 'vitest';
import { matchLocale, resolveLocale } from '../../src/i18n/language';
import { getMessages, loadMessages, translate, translatePlural } from '../../src/i18n/messages';

describe('matchLocale', () => {
    it.each([
        ['en', 'en'],
        ['en-US', 'en'],
        ['ru-RU', 'ru'],
        ['de_AT', 'de'],
        ['fr-CA', 'fr'],
        ['es-419', 'es'],
        ['zh', 'zh-CN'],
        ['zh-CN', 'zh-CN'],
        ['zh-SG', 'zh-CN'],
        ['zh-Hans', 'zh-CN'],
        ['zh-Hans-CN', 'zh-CN'],
        ['zh-Hans-SG', 'zh-CN'],
        ['zh-Hant', null],
        ['zh-Hant-TW', null],
        ['zh-TW', null],
        ['zh-HK', null],
        ['ja', null],
        ['', null],
    ] as const)('maps %j to %j', (input, expected) => {
        expect(matchLocale(input)).toBe(expected);
    });

    it('falls back to English when no browser language matches', () => {
        expect(resolveLocale('system', ['zh-Hant-TW', 'ja-JP'])).toBe('en');
        expect(resolveLocale('system', ['zh-Hans-CN', 'en-US'])).toBe('zh-CN');
    });
});

describe('translatePlural', () => {
    const cases = [
        { locale: 'ru', count: 0, category: 'many' },
        { locale: 'ru', count: 1, category: 'one' },
        { locale: 'ru', count: 2, category: 'few' },
        { locale: 'ru', count: 4, category: 'few' },
        { locale: 'ru', count: 5, category: 'many' },
        { locale: 'ru', count: 11, category: 'many' },
        { locale: 'ru', count: 21, category: 'one' },
        { locale: 'ru', count: 22, category: 'few' },
        { locale: 'ru', count: 25, category: 'many' },
        { locale: 'ru', count: 101, category: 'one' },

        { locale: 'de', count: 0, category: 'other' },
        { locale: 'de', count: 1, category: 'one' },
        { locale: 'de', count: 2, category: 'other' },

        { locale: 'fr', count: 0, category: 'one' },
        { locale: 'fr', count: 1, category: 'one' },
        { locale: 'fr', count: 2, category: 'other' },

        { locale: 'es', count: 0, category: 'other' },
        { locale: 'es', count: 1, category: 'one' },
        { locale: 'es', count: 2, category: 'other' },

        { locale: 'zh-CN', count: 0, category: 'other' },
        { locale: 'zh-CN', count: 1, category: 'other' },
        { locale: 'zh-CN', count: 2, category: 'other' },
    ];

    it.each(cases)('$locale: $count -> $category', ({ locale, count, category }) => {
        const messages = {
            [`test.${category}`]: `${category}: {count}`,
        };

        const result = translatePlural(
            (key, values) => translate(messages, key, values),
            'test',
            count,
            locale
        );

        expect(result).toBe(`${category}: ${count}`);
    });

    it('falls back to other when the selected category is missing', () => {
        const messages = {
            'test.other': 'Other: {count}',
        };

        const result = translatePlural(
            (key, values) => translate(messages, key, values),
            'test',
            2,
            'ru'
        );

        expect(result).toBe('Other: 2');
    });

    it('preserves explicitly formatted count values', () => {
        const messages = {
            'test.one': 'Words: {count}',
        };

        const result = translatePlural(
            (key, values) => translate(messages, key, values),
            'test',
            1,
            'en',
            { count: '1,234' }
        );

        expect(result).toBe('Words: 1,234');
    });

    it('supports additional replacement values', () => {
        const messages = {
            'test.one': '{count} ({formattedWords})',
        };

        const result = translatePlural(
            (key, values) => translate(messages, key, values),
            'test',
            1,
            'en',
            { formattedWords: '1,234 words' }
        );

        expect(result).toBe('1 (1,234 words)');
    });

    it('uses {count} in .one forms so Russian 21 and French 0 format the real number', async () => {
        const ruMessages = await loadMessages('ru');
        const ruT = (key: string, values?: Record<string, string | number>) =>
            translate(ruMessages, key, values);
        expect(translatePlural(ruT, 'postPanel.issues', 21, 'ru')).toContain('21');
        expect(translatePlural(ruT, 'postPanel.skin.removedOnly', 21, 'ru')).toContain('21');
        expect(translatePlural(ruT, 'cohost.errors', 21, 'ru')).toContain('21');
        expect(
            translatePlural(ruT, 'chapterList.unsentStyles', 2, 'ru', { label: 'главы' })
        ).toContain('2');

        const frMessages = await loadMessages('fr');
        const frT = (key: string, values?: Record<string, string | number>) =>
            translate(frMessages, key, values);
        expect(translatePlural(frT, 'cohost.errors', 0, 'fr')).toContain('0');
        expect(translatePlural(frT, 'postPanel.issues', 0, 'fr')).toContain('0');

        // Loaded locales are cached for synchronous getMessages() reads.
        expect(getMessages('ru')).toBe(ruMessages);
        expect(getMessages('fr')).toBe(frMessages);
    });
});
