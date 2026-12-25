import en from './locales/en.json';
import ru from './locales/ru.json';
import de from './locales/de.json';
import fr from './locales/fr.json';
import es from './locales/es.json';
import zhCN from './locales/zh-CN.json';
import type { Locale } from './language';

export type Messages = Record<string, string>;

const dictionaries: Record<Locale, Messages> = {
    en,
    ru,
    de,
    fr,
    es,
    'zh-CN': zhCN,
};

const exampleTranslations = {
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
    es: import.meta.glob('../../assets/examples/es/ao3-*.json', {
        eager: true,
        import: 'default',
    }),
    'zh-CN': import.meta.glob('../../assets/examples/zh-CN/ao3-*.json', {
        eager: true,
        import: 'default',
    }),
};

function getExampleMessages(locale: Locale): Messages {
    const files = exampleTranslations[locale];
    const result: Messages = {};

    for (const dictionary of Object.values(files)) {
        Object.assign(result, dictionary as Messages);
    }

    return result;
}
export function getMessages(locale: Locale): Messages {
    return {
        ...en,
        ...getExampleMessages('en'),
        ...dictionaries[locale],
        ...getExampleMessages(locale),
    };
}

export function translate(
    messages: Messages,
    key: string,
    values?: Record<string, string | number>
): string {
    let message = messages[key] ?? key;
    if (values) {
        for (const [name, value] of Object.entries(values)) {
            message = message.replaceAll(`{${name}}`, String(value));
        }
    }
    return message;
}

export type Translate = (key: string, values?: Record<string, string | number>) => string;

const pluralRulesCache = new Map<string, Intl.PluralRules>();

function getPluralRules(locale: string): Intl.PluralRules {
    let rules = pluralRulesCache.get(locale);
    if (!rules) {
        rules = new Intl.PluralRules(locale);
        pluralRulesCache.set(locale, rules);
    }
    return rules;
}

export function translatePlural(
    t: Translate,
    base: string,
    count: number,
    locale: string,
    values?: Record<string, string | number>
): string {
    const category = getPluralRules(locale).select(count);
    const candidates = [category, 'other', 'many', 'few', 'one'];
    const replacements = { count, ...values };

    for (const form of [...new Set(candidates)]) {
        const key = `${base}.${form}`;
        const message = t(key, replacements);

        if (message !== key) {
            return message;
        }
    }

    return t(`${base}.other`, replacements);
}
