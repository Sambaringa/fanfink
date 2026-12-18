import { foregroundNetwork } from '../offline/network';
import type { DriveToken } from './oauth';

const GOOGLE = 'https://www.googleapis.com';
const API = GOOGLE + '/drive/v3';
const UPLOAD = GOOGLE + '/upload/drive/v3';
const FOLDER_MIME = 'application/vnd.google-apps.folder';
const TAG = 'fanfink-sync-v1';
const SETTINGS_TAG = 'fanfink-settings-v1';
const FILE_FIELDS = 'id,name,size,createdTime,modifiedTime,appProperties';
export const MAX_SNAPSHOT_BYTES = 5 * 1024 * 1024;
const MAX_RECORDS = 5000;

export interface DriveFile {
    id: string;
    name: string;
    size?: string;
    createdTime?: string;
    modifiedTime?: string;
    appProperties?: Record<string, string>;
}

export interface DriveAccount {
    permissionId: string;
    emailAddress: string;
}

export class DriveSessionExpired extends Error {
    constructor() {
        super('Drive sign-in expired. Connect again; your drafts are still on this device.');
    }
}

export class DriveHttpError extends Error {
    constructor(readonly status: number, readonly retryAt?: number, readonly rateLimited = false) {
        super('Google Drive could not complete this request (HTTP ' + status + ').');
    }
}
export class DriveNetworkError extends Error {}
export const isDriveTransient = (error: unknown): boolean =>
    error instanceof DriveNetworkError ||
    (error instanceof DriveHttpError &&
        (error.rateLimited || error.status === 429 || error.status === 408 || error.status >= 500));

function query(path: string, args: Record<string, string>) {
    return path + '?' + new URLSearchParams(args);
}

const escaped = (value: string) => value.replaceAll('\\', '\\\\').replaceAll("'", "\\'");
const property = (key: string, value: string) =>
    "appProperties has { key='" + escaped(key) + "' and value='" + escaped(value) + "' }";

export class DriveApi {
    private closed = false;
    private readonly requests = new Set<AbortController>();

    constructor(private readonly token: DriveToken) {}

    close() {
        this.closed = true;
        for (const request of this.requests) request.abort();
        this.requests.clear();
    }

    private async withResponse<T>(
        url: string,
        init: RequestInit,
        read: (res: Response) => Promise<T>
    ): Promise<T> {
        if (this.closed || this.token.expiresAt - Date.now() <= 5000)
            throw new DriveSessionExpired();
        const headers = new Headers(init.headers);
        headers.set('Authorization', 'Bearer ' + this.token.value);
        return foregroundNetwork(async () => {
            const controller = new AbortController();
            this.requests.add(controller);
            const timer = setTimeout(() => controller.abort(), 25000);
            try {
                let response: Response;
                try {
                    response = await fetch(url, {
                        ...init,
                        headers,
                        credentials: 'omit',
                        redirect: 'error',
                        cache: 'no-store',
                        signal: controller.signal,
                    });
                } catch {
                    throw new DriveNetworkError(
                        'Could not reach Google Drive. Check your connection and try again.'
                    );
                }
                if (response.status === 401) throw new DriveSessionExpired();
                if (!response.ok) {
                    const requested = response.headers.get('Retry-After');
                    const retryAt = requested
                        ? /^\d+$/.test(requested)
                            ? Date.now() + Number(requested) * 1000
                            : Date.parse(requested)
                        : undefined;
                    const detail =
                        response.status === 403 ? await response.json().catch(() => null) : null;
                    const rateLimited = !!detail?.error?.errors?.some?.(
                        ({ reason }: { reason?: string }) =>
                            reason === 'rateLimitExceeded' || reason === 'userRateLimitExceeded'
                    );
                    throw new DriveHttpError(response.status, retryAt, rateLimited);
                }
                return await read(response);
            } finally {
                clearTimeout(timer);
                this.requests.delete(controller);
            }
        });
    }

    private json<T>(url: string, init: RequestInit = {}) {
        return this.withResponse(url, init, (response) => response.json() as Promise<T>);
    }

    async account(): Promise<DriveAccount> {
        const result = await this.json<{ user?: Partial<DriveAccount> }>(
            query(API + '/about', { fields: 'user(permissionId,emailAddress)' })
        );
        if (!result.user?.permissionId || !result.user?.emailAddress)
            throw new Error('Google Drive did not identify the signed-in account.');
        return result.user as DriveAccount;
    }

    private async list(filter: string): Promise<DriveFile[]> {
        const result: DriveFile[] = [];
        let next = '';
        const pageTokens = new Set<string>();
        do {
            if (pageTokens.has(next) || pageTokens.size >= 100)
                throw new Error('Could not read the complete Drive version list.');
            pageTokens.add(next);
            const page = await this.json<{
                files?: DriveFile[];
                nextPageToken?: string;
                incompleteSearch?: boolean;
            }>(
                query(API + '/files', {
                    spaces: 'drive',
                    q: 'trashed = false and ' + filter,
                    fields: 'nextPageToken,incompleteSearch,files(' + FILE_FIELDS + ')',
                    pageSize: '100',
                    ...(next ? { pageToken: next } : {}),
                })
            );
            if (page.incompleteSearch)
                throw new Error('Drive returned an incomplete list. Sync stopped; try again.');
            result.push(...(page.files ?? []));
            if (result.length > MAX_RECORDS)
                throw new Error('The Drive library is too large for this version of fanf.ink.');
            next = page.nextPageToken ?? '';
        } while (next);
        return result;
    }

    async folders() {
        return this.list(
            "mimeType = '" + FOLDER_MIME + "' and " + property('fanfink', TAG + '-folder')
        );
    }

    async listSnapshots(kind: 'works' | 'settings' = 'works') {
        const folders = await this.folders();
        if (folders.length > 25) throw new Error('Too many fanf.ink folders found in Drive.');
        if (!folders.length) return { folders, files: [] };
        const filter = folders.map(({ id }) => "'" + escaped(id) + "' in parents").join(' or ');
        const files = await this.list(
            '(' + filter + ') and ' + property('fanfink', kind === 'settings' ? SETTINGS_TAG : TAG)
        );
        return { folders, files };
    }

    private async reserveId(storageKey: string): Promise<string> {
        const key = 'fanfink.drive.pending.' + storageKey;
        try {
            const pending = localStorage.getItem(key);
            if (pending) return pending;
        } catch {}
        const { ids } = await this.json<{ ids: string[] }>(
            query(API + '/files/generateIds', { count: '1', space: 'drive' })
        );
        if (!ids?.[0]) throw new Error('Drive could not reserve a file ID.');
        try {
            const pending = localStorage.getItem(key);
            if (pending) return pending;
            localStorage.setItem(key, ids[0]);
        } catch {}
        return ids[0];
    }

    async folder(account: string, known: DriveFile[]) {
        if (known.length) return [...known].sort((a, b) => a.id.localeCompare(b.id))[0].id;
        const key = account + '.folder';
        const id = await this.reserveId(key);
        try {
            const result = await this.json<DriveFile>(
                query(API + '/files', { fields: FILE_FIELDS }),
                {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        id,
                        name: 'fanf.ink',
                        mimeType: FOLDER_MIME,
                        appProperties: { fanfink: TAG + '-folder' },
                    }),
                }
            );
            if (result.id !== id) throw new Error('Drive returned an unexpected folder ID.');
        } catch (error) {
            if (!(error instanceof DriveHttpError && error.status === 409)) throw error;
            const existing = await this.json<DriveFile>(
                query(API + '/files/' + encodeURIComponent(id), {
                    fields: 'id,trashed,appProperties',
                })
            );
            if (
                (existing as DriveFile & { trashed?: boolean }).trashed ||
                existing.appProperties?.fanfink !== TAG + '-folder'
            )
                throw new Error('Drive cannot reuse the folder created for this upload.');
        }
        return id;
    }

    async writeSlot(
        folder: string,
        account: string,
        name: string,
        revision: string,
        properties: Record<string, string>,
        source: string,
        kind: 'works' | 'settings',
        slot: { device: string; logical: string; own?: DriveFile }
    ) {
        const key = [account, kind, slot.device, slot.logical].join('.');
        const id = slot.own?.id ?? (await this.reserveId(key));
        const boundary = 'fanfink_' + crypto.randomUUID().replaceAll('-', '');
        const tag = kind === 'settings' ? SETTINGS_TAG : TAG;
        const isOwn = (file: DriveFile & { trashed?: boolean }) =>
            !file.trashed &&
            file.appProperties?.fanfink === tag &&
            file.appProperties?.device === slot.device &&
            file.appProperties?.logical === slot.logical;
        const appProperties = {
            fanfink: tag,
            revision,
            ...properties,
            device: slot.device,
            logical: slot.logical,
        };
        const upload = async (previous?: DriveFile) => {
            if (previous && !isOwn(previous))
                throw new Error('Drive did not confirm this file belongs to this browser.');
            if (previous?.appProperties?.revision === revision) return;
            // Drive maps merge when PATCHing. Null stale metadata, preserving app properties we don't manage.
            const previousMeta = previous?.appProperties ?? {};
            const stale = Object.fromEntries(
                Object.keys(previousMeta)
                    .filter(
                        (field) =>
                            !(field in appProperties) &&
                            (field.startsWith('v_') ||
                                /^p\d+$/.test(field) ||
                                field === 'parent' ||
                                field === 'legacy')
                    )
                    .map((field) => [field, null])
            );
            const metadata = {
                name,
                ...(!previous ? { id, parents: [folder], mimeType: 'application/json' } : {}),
                appProperties: { ...stale, ...appProperties },
            };
            const result = await this.json<DriveFile>(
                query(UPLOAD + '/files' + (previous ? '/' + encodeURIComponent(id) : ''), {
                    uploadType: 'multipart',
                    fields: FILE_FIELDS,
                    keepRevisionForever: 'false',
                }),
                {
                    method: previous ? 'PATCH' : 'POST',
                    headers: { 'Content-Type': 'multipart/related; boundary=' + boundary },
                    body: [
                        '--' + boundary,
                        'Content-Type: application/json; charset=UTF-8',
                        '',
                        JSON.stringify(metadata),
                        '--' + boundary,
                        'Content-Type: application/json',
                        '',
                        source,
                        '--' + boundary + '--',
                        '',
                    ].join('\r\n'),
                }
            );
            if (result.id !== id) throw new Error('Drive returned an unexpected file ID.');
        };
        try {
            let previous = slot.own;
            if (previous) {
                const current = await this.json<DriveFile>(
                    query(API + '/files/' + encodeURIComponent(id), {
                        fields: 'id,trashed,appProperties',
                    })
                );
                if (!isOwn(current))
                    throw new Error('Drive did not confirm this file belongs to this browser.');
                if (current.appProperties?.revision === revision) return;
                if (current.appProperties?.revision !== previous.appProperties?.revision)
                    throw new DriveNetworkError(
                        'Drive is still refreshing this version. Sync will retry.'
                    );
                previous = current;
            }
            await upload(previous);
        } catch (error) {
            if (slot.own || !(error instanceof DriveHttpError && error.status === 409)) throw error;
            // A create whose response was lost may already exist. Do not overwrite an unseen revision.
            const existing = await this.json<DriveFile>(
                query(API + '/files/' + encodeURIComponent(id), {
                    fields: 'id,trashed,appProperties',
                })
            );
            if (!isOwn(existing) || existing.appProperties?.revision !== revision)
                throw new Error('Drive cannot confirm the earlier upload.');
        }
    }

    async read(file: DriveFile): Promise<string> {
        if (file.size && Number(file.size) > MAX_SNAPSHOT_BYTES)
            throw new Error('This Drive work exceeds the 5 MiB sync limit.');
        return this.withResponse(
            query(API + '/files/' + encodeURIComponent(file.id), { alt: 'media' }),
            {},
            async (response) => {
                const reader = response.body?.getReader();
                if (!reader) throw new Error('Drive did not return a file.');
                const parts: Uint8Array<ArrayBuffer>[] = [];
                let size = 0;
                while (true) {
                    const { done, value } = await reader.read();
                    if (done) break;
                    size += value.length;
                    if (size > MAX_SNAPSHOT_BYTES) {
                        await reader.cancel();
                        throw new Error('This Drive work exceeds the 5 MiB sync limit.');
                    }
                    parts.push(new Uint8Array(value));
                }
                return new Blob(parts).text();
            }
        );
    }
}
