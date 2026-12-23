import { FormEvent, useId, useState } from 'react';
import { Document } from '../../document';
import { liftedSkinRules } from '../../targets/delivery/skin-record';
import './ao3-import.css';
import { useI18n } from '../../i18n/context';
import '../../uikit/controls.css';

/** Paste an existing AO3 Work Skin first, then add chapters as editable HTML sources. */
export function Ao3Import({
    document,
    onSelectPart,
    onSelectModule,
}: {
    document: Document;
    onSelectPart: (id: string) => void;
    onSelectModule: (id: string) => void;
}) {
    const [skin, setSkin] = useState('');
    const [chapterTitle, setChapterTitle] = useState('');
    const [chapterHtml, setChapterHtml] = useState('');
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState('');
    const formId = useId();
    const { t } = useI18n();

    const importSkin = async (event: FormEvent) => {
        event.preventDefault();
        if (!skin.trim() || busy) return;
        setBusy(true);
        setMessage('');
        try {
            const { cleanWorkskinCss } = await import('../../targets/ao3/render');
            const canonical = cleanWorkskinCss(skin, { prefix: '#workskin' }).trimEnd();
            const id = await document.importWorkSkin(
                'ao3',
                skin,
                canonical,
                liftedSkinRules(canonical)
            );
            onSelectModule(id);
            setSkin('');
            setMessage(t('ao3Import.skinSuccess'));
        } catch (error) {
            setMessage(t('ao3Import.skinError', { error: String(error) }));
        } finally {
            setBusy(false);
        }
    };

    const importChapter = async (event: FormEvent) => {
        event.preventDefault();
        if (!chapterHtml.trim() || busy) return;
        setBusy(true);
        setMessage('');
        try {
            const part = await document.importChapter(chapterTitle.trim(), chapterHtml);
            onSelectPart(part.id);
            setChapterTitle('');
            setChapterHtml('');
            setMessage(t('ao3Import.chapterSuccess'));
        } catch (error) {
            setMessage(t('ao3Import.chapterError', { error: String(error) }));
        } finally {
            setBusy(false);
        }
    };

    return (
        <details className="ao3-import">
            <summary>{t('ao3Import.title')}</summary>
            <p>{t('ao3Import.description')}</p>
            <form onSubmit={importSkin}>
                <label htmlFor={`${formId}-skin`}>{t('ao3Import.skinLabel')}</label>
                <textarea
                    id={`${formId}-skin`}
                    value={skin}
                    onChange={(event) => setSkin(event.target.value)}
                    placeholder={t('ao3Import.skinPlaceholder')}
                    rows={5}
                />
                <button type="submit" className="uikit-action" disabled={!skin.trim() || busy}>
                    {document.importedSkinModuleId ? t('ao3Import.skinReplace') : t('ao3Import.skinImport')}
                </button>
            </form>
            <form onSubmit={importChapter}>
                <label htmlFor={`${formId}-title`}>{t('ao3Import.chapterTitle')}</label>
                <input
                    id={`${formId}-title`}
                    value={chapterTitle}
                    onChange={(event) => setChapterTitle(event.target.value)}
                    placeholder={t('ao3Import.optional')}
                />
                <label htmlFor={`${formId}-html`}>{t('ao3Import.chapterHtml')}</label>
                <textarea
                    id={`${formId}-html`}
                    value={chapterHtml}
                    onChange={(event) => setChapterHtml(event.target.value)}
                    placeholder={t('ao3Import.chapterPlaceholder')}
                    rows={7}
                />
                <button type="submit" className="uikit-action" disabled={!chapterHtml.trim() || busy}>
                    {t('ao3Import.chapterImport')}
                </button>
            </form>
            {message && <p role="status">{message}</p>}
        </details>
    );
}
