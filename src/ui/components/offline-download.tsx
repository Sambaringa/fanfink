import { useSyncExternalStore } from 'react';
import {
    downloadOfflineNow,
    getOfflineState,
    offlineSupported,
    subscribeOffline,
} from '../../offline/client';
import { Button } from '../../uikit/button';

export function OfflineDownload() {
    const { phase, ready, done, total } = useSyncExternalStore(subscribeOffline, getOfflineState);
    if (!offlineSupported()) return null;

    const status =
        phase === 'waiting'
            ? 'Update ready. Finish writing, then close all fanf.ink tabs and reopen to use it.'
            : phase === 'preparing'
            ? ready
                ? 'Ready offline. Preparing an update.'
                : 'Preparing the offline editor.'
            : phase === 'error'
            ? ready
                ? 'Ready offline. Could not download the update.'
                : 'Could not download the offline editor. Try again when connected.'
            : ready
            ? 'Ready offline. You can reopen the editor without internet.'
            : 'The editor downloads in the background. Drafts stay in this browser.';
    return (
        <li className="i-offline-download">
            <strong>Offline editor</strong>
            <p role="status">{status}</p>
            {phase === 'preparing' && total ? (
                <progress
                    max={total}
                    value={done ?? 0}
                    aria-label="Offline editor files downloaded"
                />
            ) : null}
            {phase !== 'complete' && phase !== 'waiting' ? (
                <Button run={downloadOfflineNow}>
                    {phase === 'error' ? 'Retry download' : 'Download now'}
                </Button>
            ) : null}
        </li>
    );
}
