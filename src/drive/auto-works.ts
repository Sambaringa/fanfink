import { emptyRecovery } from '../storage/checkpoints';
import { DriveAccount, DriveApi, DriveSessionExpired, isDriveTransient } from './api';
import {
    currentVersions,
    descendsFrom,
    DriveVersion,
    readBase,
    readSnapshot,
    refreshLibrary,
    rememberBase,
    sha256,
    uploadWork,
} from './sync';
import type { IStorage } from '../storage';
import type { Translate } from '../i18n/messages';

const stateKey = (account: DriveAccount) =>
    'fanfink.drive.works.' + encodeURIComponent(account.permissionId);
const COPY_PREFIX = 'drive-copy-';
const copyId = async (account: DriveAccount, id: string, revision: string) =>
    COPY_PREFIX + (await sha256(JSON.stringify([account.permissionId, id, revision]))).slice(0, 40);

function previous(account: DriveAccount): Set<string> {
    try {
        const ids = JSON.parse(localStorage.getItem(stateKey(account)) ?? '[]');
        if (Array.isArray(ids)) return new Set(ids.filter((id) => typeof id === 'string'));
    } catch {}
    return new Set();
}

export async function syncSavedWorks(
    api: DriveApi,
    account: DriveAccount,
    storage: IStorage,
    active: () => boolean,
    allowWrites: boolean,
    t: Translate
) {
    const library = await refreshLibrary(api, t);
    const all = currentVersions(library.versions);
    const byWork = new Map<string, DriveVersion[]>();
    for (const version of all) {
        const values = byWork.get(version.workId) ?? [];
        values.push(version);
        byWork.set(version.workId, values);
    }
    const local = new Map((await storage.listDriveWorks()).map((work) => [work.id, work]));
    const known = previous(account);
    const failed: string[] = [];
    let count = 0,
        open = 0,
        conflicts = 0,
        operations = 0,
        pending = false;
    if (!active()) return { count, open, conflicts, failed, pending };
    for (const id of local.keys()) known.add(id);
    localStorage.setItem(stateKey(account), JSON.stringify([...known]));

    const retainCopy = async (remote: DriveVersion) => {
        const id = await copyId(account, remote.workId, remote.revision);
        if (known.has(id) || !active()) return;
        if (operations >= 20) {
            pending = true;
            return;
        }
        operations++;
        const snapshot = await readSnapshot(api, remote, t);
        if (!active()) return;
        try {
            await storage.importStoredWorks(
                [
                    {
                        ...snapshot,
                        id,
                        title: (snapshot.title || t('driveSync.untitled')) + t('driveSync.conflictCopySuffix'),
                        recovery: emptyRecovery(),
                    },
                ],
                false
            );
        } catch (error) {
            if (!(await storage.getStoredWork(id))) throw error;
        }
        known.add(id);
        localStorage.setItem(stateKey(account), JSON.stringify([...known]));
    };
    const protect = async (action: () => Promise<void>) => {
        try {
            await action();
        } catch (error) {
            if (error instanceof DriveSessionExpired || isDriveTransient(error)) throw error;
            if (active())
                failed.push(
                    error instanceof Error ? error.message : t('driveSync.savedWorksSyncFailed')
                );
        }
    };

    for (const id of new Set([...local.keys(), ...byWork.keys()])) {
        if (!active()) break;
        // Auto-created conflict copies never upload themselves. A manual upload is still possible.
        if (id.startsWith(COPY_PREFIX)) continue;
        await protect(async () => {
            const work = local.get(id);
            const heads = byWork.get(id) ?? [];
            const base = readBase(account, id);
            if (!work) {
                // A fresh profile restores once. A deliberate local deletion is not undone.
                if (known.has(id) || base || !heads.length) return;
                if (operations >= 20) {
                    pending = true;
                    return;
                }
                operations++;
                const [primary, ...branches] = heads;
                const snapshot = await readSnapshot(api, primary, t);
                if (!active() || (await storage.getStoredWork(id))) return;
                await storage.importStoredWorks(
                    [{ ...snapshot, id, recovery: emptyRecovery() }],
                    false
                );
                rememberBase(account, id, primary);
                known.add(id);
                localStorage.setItem(stateKey(account), JSON.stringify([...known]));
                if (branches.length) conflicts++;
                for (const branch of branches) await retainCopy(branch);
                count++;
                return;
            }
            const digest = await sha256(work.data);
            if (!active()) return;
            const matching = heads.find((head) => head.digest === digest);
            if (matching) {
                rememberBase(account, id, matching);
                const branches = heads.filter((head) => head.digest !== digest);
                if (branches.length) conflicts++;
                for (const branch of branches) await retainCopy(branch);
                return;
            }
            if (base?.digest === digest) {
                if (!heads.length) return;
                if (
                    heads.length !== 1 ||
                    !descendsFrom(heads[0], base.revision, library.versions, base.clock)
                ) {
                    conflicts++;
                    for (const head of heads) await retainCopy(head);
                    return;
                }
                const prior = await storage.getStoredWork(id);
                if (!prior || prior.work.data !== work.data) return;
                if ((await storage.getOpenDocuments()).includes(id)) {
                    open++;
                    return;
                }
                if (operations >= 20) {
                    pending = true;
                    return;
                }
                operations++;
                const snapshot = await readSnapshot(api, heads[0], t);
                if (!active()) return;
                try {
                    await storage.replaceClosedWorkFromDrive({ ...snapshot, id }, prior.revision);
                    rememberBase(account, id, heads[0]);
                    count++;
                } catch (error) {
                    if (error instanceof Error && error.message.startsWith('Close this draft'))
                        open++;
                    else throw error;
                }
                return;
            }

            const divergent = heads.filter((head) => head.revision !== base?.revision);
            if (!allowWrites || operations >= 20) {
                pending = true;
                return;
            }
            operations++;
            const outcome = await uploadWork(api, account, work, library, async () => {
                if (!active()) return false;
                const current = await storage.getStoredWork(id);
                return active() && !!current && current.work.data === work.data;
            }, t);
            if (outcome.retry) return;
            if (divergent.length) conflicts++;
            for (const remote of divergent) await retainCopy(remote);
            count++;
        });
    }
    return { count, open, conflicts, failed, pending };
}
