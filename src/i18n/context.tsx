import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
    readLanguagePreference,
    resolveLocale,
    writeLanguagePreference,
    type LanguagePreference,
    type Locale,
} from './language';
import { getMessages, hasLoadedMessages, loadMessages, translate, type Messages } from './messages';

export interface I18nContextValue {
    locale: Locale;
    preference: LanguagePreference;
    setPreference: (preference: LanguagePreference) => void;
    t: (key: string, values?: Record<string, string | number>) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

function getLocalStorage(): Storage | undefined {
    try {
        return typeof localStorage === 'undefined' ? undefined : localStorage;
    } catch {
        return undefined;
    }
}

function getBrowserLanguages(): string[] {
    if (typeof navigator === 'undefined') return [];
    return navigator.languages?.length ? [...navigator.languages] : [navigator.language];
}

/** Preloads the active locale dictionary before initial mount so non-English UIs avoid an English flash. */
export async function preloadInitialLocale(): Promise<void> {
    const locale = resolveLocale(readLanguagePreference(getLocalStorage()), getBrowserLanguages());
    try {
        await loadMessages(locale);
    } catch {
        // Fall back to English if the locale chunk fails to load.
    }
}

export function I18nProvider({ children }: { children: ReactNode }) {
    const [preference, setPreferenceState] = useState<LanguagePreference>(() =>
        readLanguagePreference(getLocalStorage())
    );
    const locale = resolveLocale(preference, getBrowserLanguages());
    const [messages, setMessages] = useState<Messages>(() => getMessages(locale));

    useEffect(() => {
        writeLanguagePreference(preference, getLocalStorage());
    }, [preference]);

    useEffect(() => {
        if (typeof document !== 'undefined') {
            document.documentElement.lang = locale;
        }
    }, [locale]);

    useEffect(() => {
        if (hasLoadedMessages(locale)) {
            setMessages(getMessages(locale));
            return;
        }
        let cancelled = false;
        loadMessages(locale)
            .then((loadedMessages) => {
                if (!cancelled) setMessages(loadedMessages);
            })
            .catch((err) => {
                console.error(`Failed to load locale ${locale}:`, err);
            });
        return () => {
            cancelled = true;
        };
    }, [locale]);

    const value = useMemo<I18nContextValue>(
        () => ({
            locale,
            preference,
            setPreference: setPreferenceState,
            t: (key, values) => translate(messages, key, values),
        }),
        [locale, preference, messages]
    );

    return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

// Without a provider (tests, isolated components) fall back to English and never write settings.
let fallbackValue: I18nContextValue | undefined;

function getFallbackValue(): I18nContextValue {
    if (!fallbackValue) {
        const messages = getMessages('en');
        fallbackValue = {
            locale: 'en',
            preference: readLanguagePreference(undefined),
            setPreference: () => {},
            t: (key, values) => translate(messages, key, values),
        };
    }
    return fallbackValue;
}

export function useI18n(): I18nContextValue {
    return useContext(I18nContext) ?? getFallbackValue();
}
