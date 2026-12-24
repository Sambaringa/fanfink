import { parseBackup } from '../storage/backup';
import {
    listLibraryGroups,
    replaceLibraryGroups,
    subscribeLibraryGroups,
} from '../storage/group-library';
import {
    listLibraryStyles,
    replaceLibraryStyles,
    subscribeLibraryStyles,
} from '../storage/style-library';
import { listProfiles, replaceProfiles, subscribeProfiles } from '../targets/profile/store';
import { DriveApi, DriveAccount, DriveFile, MAX_SNAPSHOT_BYTES } from './api';
import { Clock, clockProperties, deviceId, dominates, nextClock, readClock } from './clock';
import { sha256 } from './sync';
import type { Translate } from '../i18n/messages';

const KINDS = ['groups', 'profiles', 'styles'] as const;
type Kind = typeof KINDS[number];
type Settings = {
    groups: ReturnType<typeof listLibraryGroups>;
    profiles: ReturnType<typeof listProfiles>;
    styles: ReturnType<typeof listLibraryStyles>;
};
type Row = Settings[Kind][number];
type Seen = Record<string, string>;
type Base = { seen: Seen; hidden: string[]; order: Record<Kind, string[]> };
type Remote = { file: DriveFile; revision: string; parents: string[]; clock?: Clock };
const HASH = /^[0-9a-f]{64}$/;
const FORMAT = 'fanf.ink-drive-settings';
const MAX_HEADS = 8;

const read = (): Settings => ({
    groups: listLibraryGroups(),
    profiles: listProfiles(),
    styles: listLibraryStyles(),
});
const empty = (): Settings => ({ groups: [], profiles: [], styles: [] });

export function watchSettings(listener: () => void) {
    const stops = [
        subscribeLibraryGroups(listener),
        subscribeProfiles(listener),
        subscribeLibraryStyles(listener),
    ];
    return () => stops.forEach((stop) => stop());
}

function orderedJson(value: unknown): string {
    return JSON.stringify(value, (_, entry) => {
        if (entry && typeof entry === 'object' && !Array.isArray(entry))
            return Object.fromEntries(
                Object.keys(entry)
                    .sort()
                    .map((key) => [key, entry[key]])
            );
        return entry;
    });
}

const ref = (kind: Kind, id: string) => kind + ':' + id;
const order = (settings: Settings) => ({
    groups: settings.groups.map(({ id }) => id),
    profiles: settings.profiles.map(({ id }) => id),
    styles: settings.styles.map(({ id }) => id),
});
async function fingerprints(settings: Settings): Promise<Seen> {
    return Object.fromEntries(
        await Promise.all(
            KINDS.flatMap((kind) =>
                settings[kind].map(async (row) => [
                    ref(kind, row.id),
                    await sha256(orderedJson(row)),
                ])
            )
        )
    );
}
const stateKey = (account: DriveAccount) =>
    'fanfink.drive.settings.' + encodeURIComponent(account.permissionId);
function loadBase(account: DriveAccount): Base {
    try {
        const value = JSON.parse(localStorage.getItem(stateKey(account)) ?? 'null');
        if (
            value &&
            value.seen &&
            Array.isArray(value.hidden) &&
            KINDS.every((kind) => Array.isArray(value.order?.[kind]))
        )
            return value;
    } catch {}
    return { seen: {}, hidden: [], order: order(empty()) };
}

function put(settings: Settings, kind: Kind, rows: Row[]) {
    if (kind === 'groups') settings.groups = rows as Settings['groups'];
    else if (kind === 'profiles') settings.profiles = rows as Settings['profiles'];
    else settings.styles = rows as Settings['styles'];
}

function conflictCopy(row: Row, id: string, t: Translate): Row {
    const suffix = t('driveSync.conflictCopySuffix');
    if ('file' in row)
        return { ...row, id, file: { ...row.file, title: row.file.title.slice(0, 100) + suffix } };
    if ('style' in row)
        return {
            ...row,
            id,
            style: { ...row.style, label: row.style.label.slice(0, 80 - suffix.length) + suffix },
        };
    return { ...row, id, title: row.title.slice(0, 100) + suffix };
}

async function merge(local: Settings, remote: Settings, base: Base, t: Translate) {
    const merged = empty();
    const [lHashes, rHashes] = await Promise.all([fingerprints(local), fingerprints(remote)]);
    const conflicts = new Set<string>();
    for (const kind of KINDS) {
        const localById = new Map<string, Row>(local[kind].map((row) => [row.id, row]));
        const remoteById = new Map<string, Row>(remote[kind].map((row) => [row.id, row]));
        const preferred =
            orderedJson(order(local)[kind]) === orderedJson(base.order[kind])
                ? [...remoteById.keys(), ...localById.keys()]
                : [...localById.keys(), ...remoteById.keys()];
        const rows = new Map<string, Row>();
        const copies = new Map<string, Row>();
        for (const id of new Set(preferred)) {
            const a = localById.get(id),
                b = remoteById.get(id);
            const key = ref(kind, id);
            const h = lHashes[key],
                j = rHashes[key],
                common = base.seen[key];
            if (!a) rows.set(id, b!);
            else if (!b || h === j || j === common) rows.set(id, a);
            else if (h === common) rows.set(id, b);
            else {
                // Deterministic primary and copy IDs. No random copies on every poll/reconnect.
                const [main, other, otherHash] = h.localeCompare(j) < 0 ? [a, b, j] : [b, a, h];
                const copyId =
                    'drive-conflict-' +
                    (await sha256(JSON.stringify([kind, id, otherHash]))).slice(0, 32);
                rows.set(id, main);
                copies.set(copyId, conflictCopy(other, copyId, t));
                conflicts.add(key);
            }
        }
        for (const [id, copy] of copies) if (!rows.has(id)) rows.set(id, copy);
        put(merged, kind, [...rows.values()]);
    }
    return { merged, conflicts };
}

function validated(input: unknown, t: Translate): Settings {
    if (!input || typeof input !== 'object') throw new Error(t('driveSync.invalidSettings'));
    const value = input as Partial<Settings>;
    if (!KINDS.every((kind) => Array.isArray(value[kind]) && value[kind]!.length <= 1000))
        throw new Error(t('driveSync.invalidOrTooManySettings'));
    // Reuse the same style, group and site validators as file backups; never parse works.
    const result = parseBackup(
        JSON.stringify({
            eo3: 'backup',
            version: 1,
            createdAt: '',
            works: [],
            groups: value.groups,
            profiles: value.profiles,
            styles: value.styles,
        })
    );
    const normalized = {
        groups: result.groups,
        profiles: result.profiles,
        styles: result.styles ?? [],
    };
    for (const kind of KINDS) {
        const ids = normalized[kind].map(({ id }) => id);
        if (ids.some((id) => id.length > 150) || new Set(ids).size !== ids.length)
            throw new Error(t('driveSync.invalidOrDuplicateSettingsIds'));
    }
    return normalized;
}

function apply(before: Settings, after: Settings) {
    const operations = [
        [before.groups, after.groups, replaceLibraryGroups],
        [before.profiles, after.profiles, replaceProfiles],
        [before.styles, after.styles, replaceLibraryStyles],
    ] as const;
    const rollbacks: (() => void)[] = [];
    try {
        for (const [previous, next, store] of operations) {
            if (orderedJson(previous) === orderedJson(next)) continue;
            const write = store as (rows: Row[]) => void;
            write(next);
            rollbacks.unshift(() => write(previous));
        }
    } catch (error) {
        for (const rollback of rollbacks) {
            try {
                rollback();
            } catch {}
        }
        throw error;
    }
}

function refs(files: DriveFile[], t: Translate) {
    const unique = new Map<string, Remote>();
    for (const file of [...files].sort((a, b) => a.id.localeCompare(b.id))) {
        const meta = file.appProperties ?? {};
        if (!meta.revision || !HASH.test(meta.revision) || unique.has(meta.revision)) continue;
        const parents = Array.from({ length: MAX_HEADS }, (_, i) => meta['p' + i]).filter(Boolean);
        if (parents.some((parent) => !HASH.test(parent) || parent === meta.revision)) continue;
        const clock = readClock(file);
        if (meta.device && !clock)
            throw new Error(t('driveSync.invalidSettingsDeviceRevision'));
        unique.set(meta.revision, { file, revision: meta.revision, parents, clock });
    }
    return unique;
}

function commonAncestor(heads: Remote[], byId: Map<string, Remote>) {
    const paths = heads.map((head) => {
        const visited = new Map<string, number>();
        let queue = [{ id: head.revision, distance: 0 }];
        while (queue.length) {
            const next = [];
            for (const { id, distance } of queue) {
                if (visited.has(id)) continue;
                visited.set(id, distance);
                for (const parent of byId.get(id)?.parents ?? [])
                    next.push({ id: parent, distance: distance + 1 });
            }
            queue = next;
        }
        return visited;
    });
    return [...(paths[0]?.keys() ?? [])]
        .filter((id) => byId.has(id) && paths.every((path) => path.has(id)))
        .sort(
            (a, b) =>
                paths.reduce((sum, map) => sum + map.get(a)! - map.get(b)!, 0) || a.localeCompare(b)
        )[0];
}

function envelope(settings: Settings, parents: string[]) {
    return orderedJson({ format: FORMAT, version: 1, parents, settings });
}

async function readSnapshot(api: DriveApi, ref: Remote, t: Translate) {
    const source = await api.read(ref.file);
    if ((await sha256(source)) !== ref.revision)
        throw new Error(t('driveSync.settingsRevisionMismatch'));
    const parsed = JSON.parse(source);
    if (
        parsed?.format !== FORMAT ||
        parsed.version !== 1 ||
        orderedJson(parsed.parents) !== orderedJson(ref.parents)
    )
        throw new Error(t('driveSync.unknownSettingsFormat'));
    return validated(parsed.settings, t);
}

export async function syncSettings(
    api: DriveApi,
    account: DriveAccount,
    active: () => boolean,
    allowWrites: boolean,
    t: Translate
) {
    const { folders, files } = await api.listSnapshots('settings');
    const byId = refs(files, t);
    if (files.length && !byId.size)
        throw new Error(t('driveSync.noValidSettingsVersions'));
    const superseded = new Set([...byId.values()].flatMap(({ parents }) => parents));
    const heads = [...byId.values()]
        .filter(
            ({ revision, clock }) =>
                !superseded.has(revision) &&
                ![...byId.values()].some((other) => dominates(other.clock, clock))
        )
        .sort((a, b) => a.revision.localeCompare(b.revision));
    if (heads.length > MAX_HEADS || (byId.size && !heads.length))
        throw new Error(t('driveSync.tooManySettingsVersions'));
    let cloud = empty();
    const hasConflicts = new Set<string>();
    if (heads.length) {
        const [head, ...rest] = await Promise.all(
            heads.map((row) => readSnapshot(api, row, t))
        );
        cloud = head;
        const ancestorId = heads.length > 1 ? commonAncestor(heads, byId) : undefined;
        const ancestor = ancestorId ? await readSnapshot(api, byId.get(ancestorId)!, t) : empty();
        const common = { seen: await fingerprints(ancestor), order: order(ancestor), hidden: [] };
        for (const settings of rest) {
            const result = await merge(cloud, settings, common, t);
            cloud = result.merged;
            result.conflicts.forEach((key) => hasConflicts.add(key));
        }
    }
    // Read local late so edits made while downloading are included, then recheck before any apply.
    const local = read();
    const before = orderedJson(local);
    const base = loadBase(account);
    const { merged, conflicts } = await merge(local, cloud, base, t);
    conflicts.forEach((key) => hasConflicts.add(key));
    const seen = await fingerprints(merged);
    const localKeys = new Set(KINDS.flatMap((kind) => local[kind].map(({ id }) => ref(kind, id))));
    // A local removal stays local; it neither deletes Drive data nor reappears on every poll.
    const hidden = new Set(
        [...base.hidden, ...Object.keys(base.seen)].filter((key) => !localKeys.has(key))
    );
    const visible = empty();
    for (const kind of KINDS)
        put(
            visible,
            kind,
            merged[kind].filter(({ id }) => !hidden.has(ref(kind, id)))
        );
    const parents = heads.map(({ revision }) => revision);
    const final = envelope(merged, parents);
    const shouldUpload =
        KINDS.some((kind) => merged[kind].length) &&
        (heads.length !== 1 || orderedJson(merged) !== orderedJson(cloud));
    if (shouldUpload && new TextEncoder().encode(final).byteLength > MAX_SNAPSHOT_BYTES)
        throw new Error(t('driveSync.settingsExceedSyncLimit'));
    if (!active() || orderedJson(read()) !== before) return { retry: true, conflicts: 0 };
    apply(local, visible);
    if (shouldUpload && !allowWrites) return { retry: true, conflicts: hasConflicts.size };
    if (shouldUpload) {
        const revision = await sha256(final);
        if (!active() || orderedJson(read()) !== orderedJson(visible))
            return { retry: true, conflicts: 0 };
        const folder = await api.folder(account.permissionId, folders);
        if (!active() || orderedJson(read()) !== orderedJson(visible))
            return { retry: true, conflicts: 0 };
        const device = deviceId();
        const own = files.find((file) => file.appProperties?.device === device);
        const clock = nextClock(
            device,
            own,
            heads.map((head) => head.clock)
        );
        const properties = {
            ...Object.fromEntries(parents.map((parent, i) => ['p' + i, parent])),
            ...clockProperties(clock),
        };
        await api.writeSlot(
            folder,
            account.permissionId,
            'fanf.ink settings.json',
            revision,
            properties,
            final,
            'settings',
            { device, logical: 'library', own }
        );
    }
    if (active()) {
        localStorage.setItem(
            stateKey(account),
            JSON.stringify({ seen, hidden: [...hidden], order: order(visible) })
        );
    }
    return {
        retry: active() && orderedJson(read()) !== orderedJson(visible),
        conflicts: hasConflicts.size,
    };
}
