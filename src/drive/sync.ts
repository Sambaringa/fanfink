import { deserialize, IStorage, revisionOfWork, StoredWork } from '../storage';
import { emptyRecovery } from '../storage/checkpoints';
import { safeFileName } from '../util/download';
import { DriveAccount, DriveApi, DriveFile, MAX_SNAPSHOT_BYTES } from './api';
import { Clock, clockProperties, deviceId, dominates, nextClock, readClock } from './clock';
import type { Translate } from '../i18n/messages';

const HEX = /^[0-9a-f]{64}$/;
const WORK_ID = /^[a-z0-9][a-z0-9:_-]{0,89}$/i;
const APP_FORMAT = 'fanf.ink-drive-work';

export interface DriveVersion {
    revision: string;
    workId: string;
    digest: string;
    parent: string | null;
    file: DriveFile;
    clock?: Clock;
    legacy?: string;
}

interface DriveSnapshot {
    format: typeof APP_FORMAT;
    version: 1;
    workId: string;
    parent: string | null;
    data: string;
    dateModified: string;
}

export async function sha256(text: string) {
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return [...new Uint8Array(hash)].map((n) => n.toString(16).padStart(2, '0')).join('');
}

const revisionFor = (workId: string, parent: string | null, digest: string) =>
    sha256(JSON.stringify([workId, parent, digest]));

function versions(files: DriveFile[], t: Translate): DriveVersion[] {
    const byRevision = new Map<string, DriveVersion>();
    // Independent browsers may create the same immutable revision concurrently.
    for (const file of [...files].sort((a, b) => a.id.localeCompare(b.id))) {
        const { revision, work, digest, parent = '' } = file.appProperties ?? {};
        if (
            !revision ||
            !HEX.test(revision) ||
            !digest ||
            !HEX.test(digest) ||
            !work ||
            !WORK_ID.test(work) ||
            (parent && !HEX.test(parent)) ||
            byRevision.has(revision + ':' + file.id)
        )
            continue;
        const clock = readClock(file);
        if (file.appProperties?.device && !clock)
            throw new Error(t('driveSync.invalidWorkDeviceRevision'));
        const legacy = file.appProperties?.legacy;
        byRevision.set(revision + ':' + file.id, {
            revision,
            workId: work,
            digest,
            parent: parent || null,
            file,
            clock,
            legacy: legacy && HEX.test(legacy) ? legacy : undefined,
        });
    }
    return [...byRevision.values()];
}

export function currentVersions(all: DriveVersion[]) {
    const superseded = new Set(
        all.flatMap(({ workId, parent, legacy }) => [workId + ':' + parent, workId + ':' + legacy])
    );
    const byWork = new Map<string, DriveVersion[]>();
    for (const version of all) {
        const list = byWork.get(version.workId) ?? [];
        list.push(version);
        byWork.set(version.workId, list);
    }
    const seen = new Set<string>();
    return all
        .filter(
            ({ workId, revision, clock }) =>
                !superseded.has(workId + ':' + revision) &&
                !byWork.get(workId)?.some((other) => dominates(other.clock, clock))
        )
        .sort((a, b) =>
            (b.file.modifiedTime ?? b.file.createdTime ?? '').localeCompare(
                a.file.modifiedTime ?? a.file.createdTime ?? ''
            )
        )
        .filter(({ revision }) => !seen.has(revision) && !!seen.add(revision));
}

interface Base {
    revision: string;
    digest: string;
    clock?: Clock;
    legacy?: string;
}

function baseKey(account: DriveAccount, id: string) {
    return 'fanfink.drive.base.' + encodeURIComponent(account.permissionId) + '.' + id;
}

export function readBase(account: DriveAccount, id: string): Base | undefined {
    try {
        const result = JSON.parse(localStorage.getItem(baseKey(account, id)) ?? 'null');
        if (HEX.test(result?.revision) && HEX.test(result?.digest)) return result;
    } catch {}
}

export function rememberBase(account: DriveAccount, id: string, base: Base) {
    try {
        localStorage.setItem(
            baseKey(account, id),
            JSON.stringify({
                revision: base.revision,
                digest: base.digest,
                clock: base.clock,
                legacy: base.legacy,
            })
        );
    } catch {
        // A missing baseline is handled conservatively: never replace existing content.
    }
}

export interface DriveLibrary {
    folders: DriveFile[];
    versions: DriveVersion[];
}

export async function refreshLibrary(api: DriveApi, t: Translate): Promise<DriveLibrary> {
    const { folders, files } = await api.listSnapshots();
    return { folders, versions: versions(files, t) };
}

export interface UploadWorkResult {
    message: string;
    retry: boolean;
}

export async function uploadWork(
    api: DriveApi,
    account: DriveAccount,
    work: Omit<StoredWork, 'recovery'>,
    existingLibrary: DriveLibrary | undefined,
    stillCurrent: () => Promise<boolean>,
    t: Translate
): Promise<UploadWorkResult> {
    if (!WORK_ID.test(work.id)) throw new Error(t('driveSync.workIdCannotSync'));
    const library = existingLibrary ?? (await refreshLibrary(api, t));
    const active = currentVersions(library.versions).filter(
        (version) => version.workId === work.id
    );
    const digest = await sha256(work.data);
    const identical = active.find((head) => head.digest === digest);
    if (identical) {
        rememberBase(account, work.id, identical);
        return { message: t('driveSync.alreadyOnDrive'), retry: false };
    }
    const base = readBase(account, work.id);
    if (base?.digest === digest) {
        return {
            message: t('driveSync.noLocalChangesToUpload'),
            retry: false,
        };
    }
    const parent = base?.revision ?? null;
    const snapshot: DriveSnapshot = {
        format: APP_FORMAT,
        version: 1,
        workId: work.id,
        parent,
        data: work.data,
        dateModified: work.dateModified,
    };
    const source = JSON.stringify(snapshot);
    if (new TextEncoder().encode(source).byteLength > MAX_SNAPSHOT_BYTES)
        throw new Error(t('driveSync.workExceedsSyncLimit'));
    const revision = await revisionFor(work.id, parent, digest);
    const exact = library.versions.find((version) => version.revision === revision);
    if (exact) {
        rememberBase(account, work.id, exact);
        return {
            message: t('driveSync.versionAlreadyOnDrive'),
            retry: false,
        };
    }
    const fork = active.length > 1 || active.some((head) => head.revision !== parent);
    if (!(await stillCurrent())) return {
        message: t('driveSync.workChangedRetry'),
        retry: true,
    };
    const folder = await api.folder(account.permissionId, library.folders);
    if (!library.folders.length) library.folders.push({ id: folder, name: 'fanf.ink' });
    if (!(await stillCurrent())) return {
        message: t('driveSync.workChangedRetry'),
        retry: true,
    };
    const name = safeFileName((work.title || 'Untitled').slice(0, 150), 'fanfink.json');
    const device = deviceId();
    const own = library.versions.find(
        (version) => version.workId === work.id && version.file.appProperties?.device === device
    )?.file;
    const prior = library.versions.find((version) => version.revision === base?.revision);
    const clock = nextClock(device, own, [base?.clock ?? prior?.clock]);
    const legacy =
        base?.legacy ??
        prior?.legacy ??
        (base && !base.clock && !prior?.clock ? base.revision : undefined);
    await api.writeSlot(
        folder,
        account.permissionId,
        name,
        revision,
        {
            work: work.id,
            digest,
            ...(parent ? { parent } : {}),
            ...(legacy ? { legacy } : {}),
            ...clockProperties(clock),
        },
        source,
        'works',
        { device, logical: work.id, own }
    );
    rememberBase(account, work.id, { revision, digest, clock, legacy });
    return fork
    ? {
          message: t('driveSync.uploadedSeparateVersion'),
          retry: false,
      }
    : {
          message: t('driveSync.savedWorkUploaded'),
          retry: false,
      };
}

export async function readSnapshot(api: DriveApi, chosen: DriveVersion, t: Translate) {
    const source = await api.read(chosen.file);
    const value = JSON.parse(source) as Partial<DriveSnapshot> | null;
    if (
        !value ||
        value.format !== APP_FORMAT ||
        value.version !== 1 ||
        value.workId !== chosen.workId ||
        value.parent !== chosen.parent ||
        typeof value.data !== 'string' ||
        typeof value.dateModified !== 'string' ||
        !Number.isFinite(Date.parse(value.dateModified))
    )
        throw new Error(t('driveSync.invalidDriveVersion'));
    const digest = await sha256(value.data);
    if (
        digest !== chosen.digest ||
        (await revisionFor(chosen.workId, chosen.parent, digest)) !== chosen.revision
    )
        throw new Error(
            t('driveSync.driveRevisionMismatch')
        );
    // Existing file parser checks the editor's actual document format before writing.
    const doc = deserialize(value.data);
    return { data: value.data, dateModified: value.dateModified, title: doc.title };
}

export function descendsFrom(
    chosen: DriveVersion,
    base: string,
    all: DriveVersion[],
    baseClock?: Clock
) {
    if (chosen.legacy === base || dominates(chosen.clock, baseClock)) return true;
    const byId = new Map(all.filter((v) => v.workId === chosen.workId).map((v) => [v.revision, v]));
    let current: DriveVersion | undefined = chosen;
    const seen = new Set<string>();
    while (current && !seen.has(current.revision)) {
        if (current.revision === base) return true;
        seen.add(current.revision);
        current = current.parent ? byId.get(current.parent) : undefined;
    }
    return false;
}

export async function downloadWork(
    api: DriveApi,
    account: DriveAccount,
    storage: IStorage,
    chosen: DriveVersion,
    asCopy: boolean,
    t: Translate
): Promise<{ message: string; id?: string }> {
    const snapshot = await readSnapshot(api, chosen, t);
    const id = chosen.workId;
    const base = readBase(account, id);
    const existing = await storage.getDocument(id);
    const currentRow = existing ? await storage.getStoredWork(id) : null;
    if (asCopy) {
        const copyId =
            'drive-copy-' +
            (await sha256(JSON.stringify([account.permissionId, id, chosen.revision]))).slice(
                0,
                40
            );
        if (await storage.getDocument(copyId))
            return {
                message: t('driveSync.alreadySavedAsCopy'),
                id: copyId,
            };
        await storage.importStoredWorks([
            {
                ...snapshot,
                title: (snapshot.title || t('driveSync.untitled')) + t('driveSync.driveCopySuffix'),
                id: copyId,
                recovery: emptyRecovery(),
            },
        ]);
        return { message: t('driveSync.savedSeparateCopy'), id: copyId };
    }
    if (!existing) {
        await storage.importStoredWorks([{ ...snapshot, id, recovery: emptyRecovery() }]);
        rememberBase(account, id, chosen);
        return { message: t('driveSync.driveWorkSavedLocally'), id };
    }
    const expected = revisionOfWork(existing, id);
    if (!expected || currentRow?.revision !== expected)
        throw new Error(t('driveSync.localDraftChangedDuringDownload'));
    const digest = await sha256(currentRow.work.data);
    if (digest === chosen.digest) {
        rememberBase(account, id, chosen);
        return { message: t('driveSync.alreadySavedLocally') };
    }
    const library = await refreshLibrary(api, t);
    const heads = currentVersions(library.versions).filter((v) => v.workId === id);
    if (
        !base ||
        digest !== base.digest ||
        heads.length !== 1 ||
        heads[0].revision !== chosen.revision ||
        !descendsFrom(chosen, base.revision, library.versions, base.clock)
    ) {
        throw new Error(
            t('driveSync.localDriveVersionsDiffer')
        );
    }
    await storage.replaceClosedWorkFromDrive({ ...snapshot, id }, expected);
    rememberBase(account, id, chosen);
    return { message: t('driveSync.updatedClosedDraft') };
}
