import { useSyncExternalStore } from 'react';
import {
    downloadOfflineNow,
    getOfflineState,
    offlineSupported,
    subscribeOffline,
} from '../../offline/client';
import { useI18n } from '../../i18n';
import { Button } from '../../uikit/button';

export function OfflineDownload() {
    const { t } = useI18n();
    const { phase, ready, done, total } = useSyncExternalStore(subscribeOffline, getOfflineState);
    if (!offlineSupported()) return null;

    const status =
        phase === 'waiting'
            ? t('offline.status.waiting')
            : phase === 'preparing'
            ? ready
                ? t('offline.status.updating')
                : t('offline.status.preparing')
            : phase === 'error'
            ? ready
                ? t('offline.status.updateError')
                : t('offline.status.error')
            : ready
            ? t('offline.status.ready')
            : t('offline.status.background');
    return (
        <li className="i-offline-download">
            <strong>{t('offline.title')}</strong>
            <p role="status">{status}</p>
            {phase === 'preparing' && total ? (
                <progress max={total} value={done ?? 0} aria-label={t('offline.progressLabel')} />
            ) : null}
            {phase !== 'complete' && phase !== 'waiting' ? (
                <Button run={downloadOfflineNow}>
                    {phase === 'error' ? t('offline.retry') : t('offline.downloadNow')}
                </Button>
            ) : null}
        </li>
    );
}
