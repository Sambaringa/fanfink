
import { useI18n, LOCALES, type LanguagePreference } from '../i18n';

export function LanguagePicker() {
    const { preference, setPreference, t } = useI18n();

    return (
        <div className="editor-language-picker" role="group" aria-label={t('settings.language')}>
            <label htmlFor="eo3-language">{t('settings.language')}:</label>
            <select
                id="eo3-language"
                value={preference}
                onChange={(event) => setPreference(event.target.value as LanguagePreference)}
            >
                <option value="system">{t('settings.language.system')}</option>
                {LOCALES.map((locale) => (
                    <option value={locale} key={locale}>
                        {t(`settings.language.${locale}`)}
                    </option>
                ))}
            </select>
        </div>
    );
}
