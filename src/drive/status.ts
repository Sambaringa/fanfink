import { useSyncExternalStore } from 'react';

/** What the sidebar and status bar say about Drive sync. */
export interface DriveStatus {
    state: 'synced' | 'syncing' | 'offline' | 'problem';
    /** The same message the Drive panel shows. */
    detail: string;
}

export const DRIVE_LABELS: Record<DriveStatus['state'], string> = {
    synced: 'drive.status.synced',
    syncing: 'drive.status.syncing',
    offline: 'drive.status.offline',
    problem: 'drive.status.problem',
};

let status: DriveStatus | null = null;
const listeners = new Set<() => void>();

/** Null while Drive isn't connected in this browser. */
export function setDriveStatus(next: DriveStatus | null) {
    status = next;
    for (const listener of listeners) listener();
}

export function useDriveStatus(): DriveStatus | null {
    return useSyncExternalStore(
        (listener) => {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
        () => status
    );
}
