import { foregroundNetwork } from '../offline/network';
import type { DriveToken } from './oauth';

const GOOGLE = 'https://www.googleapis.com';
const API = GOOGLE + '/drive/v3';
const UPLOAD = GOOGLE + '/upload/drive/v3';
const FOLDER_MIME = 'application/vnd.google-apps.folder';
const TAG = 'fanfink-sync-v1';
const FILE_FIELDS = 'id,name,size,createdTime,appProperties';
export const MAX_SNAPSHOT_BYTES = 5 * 1024 * 1024;
const MAX_RECORDS = 5000;

export interface DriveFile {
    id: string;
    name: string;
    size?: string;
    createdTime?: string;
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

class DriveHttpError extends Error {
    constructor(readonly status: number) {
        super('Google Drive could not complete this request (HTTP ' + status + ').');
    }
}

function query(path: string, args: Record<string, string>) {
    return path + '?' + new URLSearchParams(args);
}

const escaped = (value: string) => value.replaceAll('\\', '\\\\').replaceAll("'", "\\'");
const property = (key: string, value: string) =>
    "appProperties has { key='" + escaped(key) + "' and value='" + escaped(value) + "' }";

export class DriveApi {
    constructor(private readonly token: DriveToken) {}

    private async withResponse<T>(
        url: string,
        init: RequestInit,
        read: (res: Response) => Promise<T>
    ): Promise<T> {
        if (this.token.expiresAt - Date.now() <= 5000) throw new DriveSessionExpired();
        const headers = new Headers(init.headers);
        headers.set('Authorization', 'Bearer ' + this.token.value);
        return foregroundNetwork(async () => {
            const controller = new AbortController();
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
                    throw new Error(
                        'Could not reach Google Drive. Check your connection and try again.'
                    );
                }
                if (response.status === 401) throw new DriveSessionExpired();
                if (!response.ok) throw new DriveHttpError(response.status);
                return await read(response);
            } finally {
                clearTimeout(timer);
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

    async listSnapshots() {
        const folders = await this.folders();
        if (folders.length > 25) throw new Error('Too many fanf.ink folders found in Drive.');
        if (!folders.length) return { folders, files: [] };
        const filter = folders.map(({ id }) => "'" + escaped(id) + "' in parents").join(' or ');
        const files = await this.list('(' + filter + ') and ' + property('fanfink', TAG));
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

    private finishReservation(storageKey: string) {
        try {
            localStorage.removeItem('fanfink.drive.pending.' + storageKey);
        } catch {}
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
        this.finishReservation(key);
        return id;
    }

    async write(
        folder: string,
        account: string,
        name: string,
        revision: string,
        properties: Record<string, string>,
        source: string
    ) {
        const key = account + '.' + revision;
        const id = await this.reserveId(key);
        const boundary = 'fanfink_' + crypto.randomUUID().replaceAll('-', '');
        const metadata = {
            id,
            name,
            parents: [folder],
            mimeType: 'application/json',
            appProperties: { fanfink: TAG, revision, ...properties },
        };
        try {
            const result = await this.json<DriveFile>(
                query(UPLOAD + '/files', { uploadType: 'multipart', fields: FILE_FIELDS }),
                {
                    method: 'POST',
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
        } catch (error) {
            if (!(error instanceof DriveHttpError && error.status === 409)) throw error;
            const existing = await this.json<DriveFile>(
                query(API + '/files/' + encodeURIComponent(id), {
                    fields: 'id,trashed,appProperties',
                })
            );
            if (
                (existing as DriveFile & { trashed?: boolean }).trashed ||
                existing.appProperties?.revision !== revision ||
                existing.appProperties?.fanfink !== TAG
            )
                throw new Error('Drive cannot confirm the earlier upload.');
        }
        this.finishReservation(key);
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
