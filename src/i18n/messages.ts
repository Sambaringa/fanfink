import en from './locales/en.json';
import type { Locale } from './language';

export type Messages = Record<string, string>;

const loaders: Record<Exclude<Locale, 'en'>, () => Promise<{ default: Messages }>> = {
    ru: () => import('./locales/ru.json'),
    de: () => import('./locales/de.json'),
    fr: () => import('./locales/fr.json'),
    es: () => import('./locales/es.json'),
    'zh-CN': () => import('./locales/zh-CN.json'),
};

const loaded = new Map<Locale, Messages>([['en', en]]);
const inflight = new Map<Locale, Promise<Messages>>();

export function hasLoadedMessages(locale: Locale): boolean {
    return loaded.has(locale);
}

/** Returns already-loaded messages for `locale`, falling back to English while loading. */
export function getMessages(locale: Locale): Messages {
    return loaded.get(locale) ?? en;
}

/** Loads a locale dictionary on demand and merges it over English fallbacks. */
export async function loadMessages(locale: Locale): Promise<Messages> {
    const cached = loaded.get(locale);
    if (cached) return cached;

    let pending = inflight.get(locale);
    if (!pending) {
        pending = loaders[locale as Exclude<Locale, 'en'>]()
            .then((mod) => {
                const merged: Messages = { ...en, ...mod.default };
                loaded.set(locale, merged);
                inflight.delete(locale);
                return merged;
            })
            .catch((err) => {
                inflight.delete(locale);
                throw err;
            });
        inflight.set(locale, pending);
    }
    return pending;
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
