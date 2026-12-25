import type { IStorage } from '../storage';
import { syncSavedWorks } from './auto-works';
import {
    DriveAccount,
    DriveApi,
    DriveHttpError,
    DriveSessionExpired,
    isDriveTransient,
} from './api';
import { WRITER_LOCK } from './clock';
import { syncSettings, watchSettings } from './settings-sync';

const OWNER_KEY = 'fanfink.drive.workspace-owner.v1';
const hintKey = (permissionId: string) =>
    'fanfink.drive.login-hint.' + encodeURIComponent(permissionId);
const LEGACY_BASE = 'fanfink.drive.base.';
const QUIET_MS = 1600;
const MIN_BATCH_MS = 30000;
const POLL_MS = 60000;

export interface DriveConnection {
    api: DriveApi;
    account: DriveAccount;
}

const foreignAccount = () =>
    new Error(
        'This browser’s fanf.ink drafts are linked to another Google account. Choose the original account here, or use a separate browser profile. Nothing was transferred.'
    );
const batchKey = (account: DriveAccount) =>
    'fanfink.drive.batch.' + encodeURIComponent(account.permissionId);
const retryKey = (account: DriveAccount) =>
    'fanfink.drive.retry.' + encodeURIComponent(account.permissionId);
const ownsWorkspace = (account: DriveAccount) =>
    localStorage.getItem(OWNER_KEY) === account.permissionId;
const validEmailHint = (value: unknown): value is string =>
    typeof value === 'string' && value.length <= 320 && /^[^\s@]+@[^\s@]+$/.test(value);

/** A local convenience hint, never a credential or proof of the account Google returns. */
export function rememberedDriveWorkspace(): { emailAddress?: string } | null {
    try {
        const owner = localStorage.getItem(OWNER_KEY);
        if (!owner) return null;
        const emailAddress = localStorage.getItem(hintKey(owner));
        return validEmailHint(emailAddress) ? { emailAddress } : {};
    } catch {
        return null;
    }
}
const whenAllowed = (account: DriveAccount, manual: boolean) =>
    Math.max(
        Number(localStorage.getItem(retryKey(account))) || 0,
        manual ? 0 : (Number(localStorage.getItem(batchKey(account))) || 0) + MIN_BATCH_MS
    );

/** Do not send one user's hydrated workspace to a different Google account. */
export async function bindWorkspace(account: DriveAccount) {
    const bind = () => {
        const current = localStorage.getItem(OWNER_KEY);
        if (current && current !== account.permissionId) throw foreignAccount();
        if (!current) {
            // An earlier manual-sync build may already have brought another account's drafts here.
            const previous = Array.from({ length: localStorage.length }, (_, i) =>
                localStorage.key(i)
            )
                .filter((key): key is string => !!key?.startsWith(LEGACY_BASE))
                .map((key) => key.slice(LEGACY_BASE.length, key.lastIndexOf('.')));
            if (previous.some((owner) => owner !== encodeURIComponent(account.permissionId)))
                throw foreignAccount();
            localStorage.setItem(OWNER_KEY, account.permissionId);
        }
        if (!ownsWorkspace(account)) throw foreignAccount();
        if (validEmailHint(account.emailAddress)) {
            try {
                localStorage.setItem(hintKey(account.permissionId), account.emailAddress);
            } catch {
                // The account is still bound if the browser refuses the optional hint.
            }
        }
    };
    if (navigator.locks) await navigator.locks.request(OWNER_KEY, bind);
    else bind();
}

export async function withManualDriveWrite<T>(account: DriveAccount, run: () => Promise<T>) {
    if (!navigator.locks)
        throw new Error('This browser can load Drive data, but cannot safely upload it.');
    return navigator.locks.request(WRITER_LOCK, async () => {
        if (!ownsWorkspace(account)) throw foreignAccount();
        if (whenAllowed(account, true) > Date.now())
            throw new Error('Google Drive asked fanf.ink to pause. Try again later.');
        localStorage.setItem(batchKey(account), String(Date.now()));
        try {
            return await run();
        } catch (error) {
            if (isDriveTransient(error)) {
                const requested = error instanceof DriveHttpError ? error.retryAt : undefined;
                localStorage.setItem(
                    retryKey(account),
                    String(Math.max(Date.now() + MIN_BATCH_MS, requested || 0))
                );
            }
            throw error;
        }
    });
}

type Trigger = 'auto' | 'login' | 'manual';
const priority: Record<Trigger, number> = { auto: 0, login: 1, manual: 2 };

export function startAutosync(
    session: DriveConnection,
    storage: IStorage,
    report: (message: string, error?: boolean, synced?: boolean) => void,
    expire: () => void,
    onSynced: () => void
) {
    const { account, api } = session;
    let stopped = false;
    let current = false;
    let queued: Trigger | null = null;
    let batchAttempts = 0;
    let debounce: number | undefined;
    const active = () => {
        if (stopped) return false;
        try {
            return ownsWorkspace(account);
        } catch {
            return false;
        }
    };
    function schedule(trigger: Trigger = 'auto') {
        if (!active()) return;
        if (!queued || priority[trigger] > priority[queued]) queued = trigger;
        if (current) return;
        if (!navigator.onLine) {
            report('Drive is offline. New changes are saved on this device.');
            return;
        }
        window.clearTimeout(debounce);
        const now = Date.now();
        const delay = Math.max(
            queued === 'auto' ? QUIET_MS : 0,
            whenAllowed(account, queued !== 'auto') - now
        );
        debounce = window.setTimeout(run, Math.min(delay, 2147483647));
    }
    async function run() {
        if (!active() || current || !queued) return;
        const trigger = queued;
        if (!navigator.onLine || whenAllowed(account, trigger !== 'auto') > Date.now()) {
            schedule(trigger);
            return;
        }
        queued = null;
        current = true;
        try {
            const sync = async (hasWriter: boolean) => {
                if (!active()) return;
                const allowed = whenAllowed(account, trigger === 'manual') <= Date.now();
                if (trigger === 'auto' && !allowed) {
                    schedule();
                    return;
                }
                if (whenAllowed(account, true) > Date.now()) {
                    schedule(trigger);
                    return;
                }
                const allowWrites = hasWriter && allowed;
                if (allowed) localStorage.setItem(batchKey(account), String(Date.now()));
                report('Syncing saved works and settings…');
                const problems: string[] = [];
                let settings;
                try {
                    settings = await syncSettings(api, account, active, allowWrites);
                    if (settings.retry && hasWriter) schedule();
                } catch (error) {
                    if (error instanceof DriveSessionExpired || isDriveTransient(error))
                        throw error;
                    problems.push(
                        error instanceof Error ? error.message : 'Settings could not sync.'
                    );
                }
                if (!active()) return;
                let works;
                try {
                    works = await syncSavedWorks(api, account, storage, active, allowWrites);
                    problems.push(...works.failed);
                    if (works.pending && hasWriter) schedule();
                } catch (error) {
                    if (error instanceof DriveSessionExpired || isDriveTransient(error))
                        throw error;
                    problems.push(
                        error instanceof Error ? error.message : 'Saved works could not sync.'
                    );
                }
                if (!active()) return;
                batchAttempts = 0;
                localStorage.removeItem(retryKey(account));
                if (problems.length)
                    report('Drive sync is incomplete. ' + [...new Set(problems)].join(' '), true);
                else {
                    const notes = [];
                    if (!hasWriter)
                        notes.push(
                            'This browser can load Drive data, but cannot safely upload it.'
                        );
                    if (works?.open) notes.push('Close open works to apply newer Drive versions.');
                    if (works?.conflicts || settings?.conflicts)
                        notes.push('Conflicting versions were kept separately.');
                    if (works?.pending || settings?.retry)
                        notes.push('Local changes are waiting for the next batch.');
                    report(
                        'Drive checked saved works and settings. ' + notes.join(' '),
                        false,
                        true
                    );
                }
                if (works?.count) onSynced();
            };
            if (navigator.locks) await navigator.locks.request(WRITER_LOCK, () => sync(true));
            else await sync(false);
        } catch (error) {
            if (!active()) return;
            if (error instanceof DriveSessionExpired) expire();
            else if (isDriveTransient(error)) {
                const delay = Math.min(300000, MIN_BATCH_MS * 2 ** Math.min(batchAttempts++, 4));
                const requested = error instanceof DriveHttpError ? error.retryAt : undefined;
                localStorage.setItem(
                    retryKey(account),
                    String(Math.max(Date.now() + delay, requested || 0))
                );
                report(
                    'Drive is temporarily unavailable. Local saves are safe; sync will retry.',
                    true
                );
                schedule();
            } else report('Could not sync Drive. Your local saves are unchanged.', true);
        } finally {
            current = false;
            if (queued && !stopped) schedule(queued);
        }
    }
    const changed = () => schedule();
    const reconnect = () => schedule();
    const disconnected = () => {
        if (active()) report('Drive is offline. New changes are saved on this device.');
    };
    const refocus = () => {
        if (!document.hidden) schedule();
    };
    const ownerChange = (event: StorageEvent) => {
        if ((event.key === OWNER_KEY || event.key === null) && !active() && !stopped) {
            api.close();
            expire();
        }
    };
    const unwatch = watchSettings(changed);
    storage.addEventListener('update-documents', changed);
    storage.addEventListener('update-open-documents', changed);
    window.addEventListener('online', reconnect);
    window.addEventListener('offline', disconnected);
    window.addEventListener('focus', refocus);
    window.addEventListener('storage', ownerChange);
    document.addEventListener('visibilitychange', refocus);
    const interval = window.setInterval(refocus, POLL_MS);
    schedule('login');
    return {
        syncNow: () => schedule('manual'),
        stop() {
            stopped = true;
            window.clearTimeout(debounce);
            window.clearInterval(interval);
            unwatch();
            storage.removeEventListener('update-documents', changed);
            storage.removeEventListener('update-open-documents', changed);
            window.removeEventListener('online', reconnect);
            window.removeEventListener('offline', disconnected);
            window.removeEventListener('focus', refocus);
            window.removeEventListener('storage', ownerChange);
            document.removeEventListener('visibilitychange', refocus);
        },
    };
}
