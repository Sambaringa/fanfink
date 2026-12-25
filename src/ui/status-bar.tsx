import { DRIVE_LABELS, useDriveStatus } from '../drive/status';
import type { ShellSlotName } from './shell';

/** Along the bottom of the window: about the open chapter (from the editor), then Drive. */
export function StatusBar({
    slotRef,
}: {
    slotRef: (name: ShellSlotName) => (node: HTMLElement | null) => void;
}) {
    const drive = useDriveStatus();
    return (
        <footer className="status-bar" aria-label="Status">
            <div className="i-work" ref={slotRef('status')} />
            {drive && (
                <span
                    className={drive.state === 'problem' ? 'is-warn' : undefined}
                    title={drive.detail}
                >
                    {DRIVE_LABELS[drive.state]}
                </span>
            )}
        </footer>
    );
}
