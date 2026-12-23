import { useState } from 'react';
import { IStorage } from '../storage';
import { createBackup } from '../storage/backup';
import { downloadFile } from '../util/download';
import { showAlert, showConfirm } from './dialogs';
import { useI18n } from '../i18n';

/**
 * fanf.ink couldn't start. The works are usually still in the browser, so the way out is ordered by
 * how much it risks: reload, save a backup, and only then delete everything.
 */
export function StartupError({ error, storage }: { error: unknown; storage: IStorage }) {
    const { t } = useI18n();
    const [backup, setBackup] = useState<{ text: string; failed?: boolean } | null>(null);
    const [busy, setBusy] = useState(false);

    const downloadBackup = async () => {
        setBusy(true);
        setBackup(null);
        try {
            const data = await createBackup(storage);
            downloadFile(
                JSON.stringify(data),
                `eo3-backup-${new Date().toISOString().slice(0, 10)}.json`
            );
            const works = data.works.length;
            setBackup({
                text: works
                    ? t('startupError.backup.downloaded', { count: works })
                    : t('startupError.backup.empty'),
                failed: !works,
            });
        } catch (reason) {
            setBackup({
                text: t('startupError.backup.failed', { reason: String(reason) }),
                failed: true,
            });
        } finally {
            setBusy(false);
        }
    };

    const reset = async () => {
        const yes = await showConfirm(
            t('startupError.confirmDelete'),
            { confirmLabel: t('startupError.confirmDelete.button'), danger: true }
        );
        if (!yes) return;
        storage.close();
        const req = window.indexedDB.deleteDatabase('eo3_data');
        req.addEventListener('blocked', () => {
            showAlert(
                t('startupError.waitingForTab')
            );
        });
        req.addEventListener('error', () => {
            showAlert(String(req.error), { title: t('startupError.deleteFailed') });
        });
        req.addEventListener('success', () => {
            window.location.reload();
        });
    };

    return (
        <div role="application" className="application-frame is-error">
            <div className="i-error">
                <h1>{t('startupError.title')}</h1>
                <p>{t('startupError.intro')}</p>
                <ol className="i-steps">
                    <li>
                        <strong>{t('startupError.reload.step')}</strong> {t('startupError.reload.hint')}
                        <div>
                            <button onClick={() => window.location.reload()}>{t('startupError.reload.button')}</button>
                        </div>
                    </li>
                    <li>
                        <strong>{t('startupError.backup.step')}</strong> {t('startupError.backup.explanation')}
                        <div>
                            <button disabled={busy} onClick={() => void downloadBackup()}>{t('startupError.backup.button')}</button>
                        </div>
                        {backup && (
                            <p
                                className={'i-backup' + (backup.failed ? ' is-failed' : '')}
                                role="status"
                            >
                                {backup.text}
                            </p>
                        )}
                    </li>
                    <li>
                        <strong>{t('startupError.lastResort.step')}</strong> {t('startupError.lastResort.description')}
                        <div>
                            <button className="is-danger" onClick={() => void reset()}>{t('startupError.lastResort.button')}</button>
                        </div>
                    </li>
                </ol>
                <details>
                    <summary>{t('startupError.technicalDetails')}</summary>
                    <pre>{String(error)}</pre>
                </details>
            </div>
        </div>
    );
}
