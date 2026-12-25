import { DRIVE_LABELS, useDriveStatus } from '../drive/status';
import { useI18n } from '../i18n';
import type { ShellSlotName } from './shell';

/** Along the bottom of the window: about the open chapter (from the editor), then Drive. */
export function StatusBar({
    slotRef,
}: {
    slotRef: (name: ShellSlotName) => (node: HTMLElement | null) => void;
}) {
    const { t } = useI18n();
    const drive = useDriveStatus();
    return (
        <footer className="status-bar" aria-label={t('statusBar.ariaLabel')}>
            <div className="i-work" ref={slotRef('status')} />
            {drive && (
                <span
                    className={drive.state === 'problem' ? 'is-warn' : undefined}
                    title={drive.detail}
                >
                    {t(DRIVE_LABELS[drive.state])}
                </span>
            )}
        </footer>
    );
}
