export const LOCALES = ['en', 'ru', 'de', 'fr', 'es', 'zh-CN'] as const;

export type Locale = typeof LOCALES[number];
export type LanguagePreference = 'system' | Locale;

export const LANGUAGE_STORAGE_KEY = 'eo3-language';

const localeSet = new Set<string>(LOCALES);

/** Map a browser language tag to one of the locales EO3 ships. */
export function matchLocale(language: string | undefined | null): Locale | null {
    if (!language) return null;

    const normalized = language.trim().replaceAll('_', '-').toLowerCase();
    if (!normalized) return null;

    // Chinese is intentionally simplified for the first release. Traditional Chinese
    // browser tags (zh-Hant, zh-TW, zh-HK, zh-MO) fall back to English instead.
    if (
        normalized === 'zh' ||
        normalized === 'zh-cn' ||
        normalized.startsWith('zh-cn-') ||
        normalized === 'zh-sg' ||
        normalized.startsWith('zh-sg-') ||
        normalized === 'zh-hans' ||
        normalized.startsWith('zh-hans-')
    ) {
        return 'zh-CN';
    }
    if (normalized.startsWith('zh-')) return null;

    const base = normalized.split('-')[0];
    return localeSet.has(base) ? (base as Locale) : null;
}

/** A part's name inside a sentence ("Add chapter"). German nouns keep their capital. */
export function lowerLabel(label: string, locale: Locale): string {
    return locale === 'de' ? label : label.toLocaleLowerCase(locale);
}

export function resolveLocale(
    preference: LanguagePreference,
    browserLanguages: readonly string[] = []
): Locale {
    if (preference !== 'system') return preference;

    for (const language of browserLanguages) {
        const locale = matchLocale(language);
        if (locale) return locale;
    }

    return 'en';
}

export function readLanguagePreference(storage?: Pick<Storage, 'getItem'>): LanguagePreference {
    try {
        const stored = storage?.getItem(LANGUAGE_STORAGE_KEY);
        if (stored === 'system' || (stored && localeSet.has(stored))) {
            return stored as LanguagePreference;
        }
    } catch {
        // Storage may be disabled (private browsing, sandboxed iframe, etc.).
    }
    return 'system';
}

export function writeLanguagePreference(
    preference: LanguagePreference,
    storage?: Pick<Storage, 'setItem'>
): void {
    try {
        storage?.setItem(LANGUAGE_STORAGE_KEY, preference);
    } catch {
        // The app remains usable when storage is unavailable.
    }
}
