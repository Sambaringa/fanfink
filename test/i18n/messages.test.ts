
import { describe, expect, it } from 'vitest';
import { translate, translatePlural } from '../../src/i18n/messages';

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

    it.each(cases)(
        '$locale: $count -> $category',
        ({ locale, count, category }) => {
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
        }
    );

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
});
