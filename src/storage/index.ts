import { IDBPCursorWithValue, IDBPDatabase, IDBPObjectStore, openDB } from 'idb';
import { deserialize, migrate, Schema, serialize, nextDocumentId } from './versions';
import { Document } from '../document';
import { appendCheckpoint, emptyRecovery, RecoveryState } from './checkpoints';
import type { Locale } from '../i18n';

export interface StoredWork extends DocumentInfo {
    data: string;
    recovery: RecoveryState;
}

export async function initStorage(): Promise<Storage> {
    const newVersion = 2;
    let rejectBlocked!: (error: Error) => void;
    let abandoned = false;
    const blocked = new Promise<never>((_, reject) => (rejectBlocked = reject));
    const opening = openDB<Schema>('eo3_data', newVersion, {
        async upgrade(database: IDBPDatabase<any>, old, _, transaction) {
            console.log(`upgrade database ${old} → ${newVersion}`);
            await migrate(database, old, newVersion, transaction);
        },
        blocked() {
            abandoned = true;
            rejectBlocked(
                new Error('Another tab has browser storage open. Close it and reopen this page.')
            );
        },
        blocking(_currentVersion, _blockedVersion, _event) {
            // In-flight transactions may finish. Never reload an editor with pending changes.
            void opening.then(
                (db) => db.close(),
                () => {}
            );
        },
    });

    void opening.then(
        (db) => {
            if (abandoned) db.close();
        },
        () => {}
    );
    return new Storage(await Promise.race([opening, blocked]));
}

export { deserialize, serialize, nextDocumentId };

export async function getExampleDocument(id: string, locale: Locale = 'en') {
    const res = await fetch(`/assets/examples/${id}`);

    if (!res.ok) {
        throw new Error(
            `Example template not found: /assets/examples/${id} (${res.status})`
        );
    }

    const contentType = res.headers.get('content-type') ?? '';

    if (contentType.includes('text/html')) {
        throw new Error(
            `Expected TOML, but received HTML: /assets/examples/${id}`
        );
    }

    let docData = await res.text();

    if (id.endsWith('.toml')) {
        // A build joins each language's files into one, so the offline copy has fewer to fetch
        // (scripts/copy-example-assets.mjs).
        const dictionary = (language: Locale) =>
            import.meta.env.DEV
                ? `/assets/examples/${language}/${id.replace(/\.toml$/, '.json')}`
                : `/assets/examples/${language}.json`;

        // Loads the JSON dictionary and reports when the server returns a non-JSON response.
        const loadTranslations = async (path: string) => {
            const response = await fetch(path);

            if (!response.ok) {
                return {};
            }

            const contentType = response.headers.get('content-type') ?? '';

            if (contentType.includes('text/html')) {
                throw new Error(
                    `Expected JSON translations, but received HTML: ${path}`
                );
            }

            const source = await response.text();

            try {
                const parsed = JSON.parse(source);

                if (
                    !parsed ||
                    typeof parsed !== 'object' ||
                    Array.isArray(parsed)
                ) {
                    throw new Error('Expected a JSON object');
                }

                return parsed as Record<string, string>;
            } catch (error) {
                throw new Error(
                    `Failed to parse translation file: ${path}\n` +
                    `Response starts with: ${source.slice(0, 100)}\n` +
                    `Cause: ${String(error)}`
                );
            }
        };

        // English dictionary.
        const enTranslations = await loadTranslations(dictionary('en'));

        let translations = { ...enTranslations };

        // Dictionary for the selected language.
        if (locale !== 'en') {
            const localeTranslations = await loadTranslations(dictionary(locale));

            translations = {
                ...translations,
                ...localeTranslations,
            };
        }

        // Replaces {{t:key}} placeholders with translations.
        docData = docData.replace(
            /\{\{t:([^}]+)\}\}/g,
            (match, key: string) => translations[key] ?? match
        );
    }

    return deserialize(docData);
}

export interface DocumentInfo {
    id: string;
    title: string;
    /** ISO date string */
    dateModified: string;
}

type WorkRow = Schema['documents']['value'];
export type DraftRevision = string;
export interface SaveCommit {
    id: string;
    revision: DraftRevision;
    conflict: 'changed' | 'deleted' | null;
    recovery?: RecoveryState;
}

// Bind the token to the exact contents handed to the editor, not a later read.
const loadedRevisions = new WeakMap<Document, { id: string; revision: DraftRevision }>();
export function revisionOfWork(document: Document, id: string): DraftRevision | null {
    const token = loadedRevisions.get(document);
    return token?.id === id ? token.revision : null;
}
export function rememberWorkRevision(document: Document, id: string, revision: DraftRevision) {
    loadedRevisions.set(document, { id, revision });
}
const revisionOfRow = (row: WorkRow | undefined): DraftRevision | null =>
    row ? row.revision ?? 'legacy:' + row.dateModified + ':' + row.data : null;

function readWork(row: WorkRow): Document {
    const document = deserialize(row.data);
    rememberWorkRevision(document, row.id, revisionOfRow(row)!);
    return document;
}

function createWorkRow(id: string, doc: Document, data: string, conflictCopy: boolean): WorkRow {
    return {
        id,
        data,
        title: conflictCopy ? (doc.title || 'Untitled') + ' (conflict copy)' : doc.title,
        dateModified: new Date().toISOString(),
        revision:
            'rev:' +
            (crypto.randomUUID?.() ??
                Array.from(crypto.getRandomValues(new Uint32Array(4)), (value) =>
                    value.toString(16).padStart(8, '0')
                ).join('')),
        ...(conflictCopy ? { conflictCopy } : {}),
    };
}

function recoveryForCopy(data: string, enabled: boolean): RecoveryState {
    const state = { ...emptyRecovery(), enabled };
    return enabled ? appendCheckpoint(state, data, 0, true) : state;
}

export interface IStorage {
    getOpenDocuments(): Promise<string[]>;
    addOpenDocument(doc: string): Promise<void>;
    removeOpenDocument(doc: string): Promise<void>;
    hasAnySavedDocuments(): Promise<boolean>;
    listAllDocumentIds(): Promise<string[]>;
    listDocumentsByDate(fromDate: string | null, count: number): Promise<DocumentInfo[]>;
    listDocumentsByIdInclusive(fromId: string, count: number): Promise<DocumentInfo[]>;
    getDocument(id: string): Promise<Document | null>;
    saveDocument(
        id: string,
        doc: Document,
        expected?: DraftRevision | null,
        keepVersions?: boolean
    ): Promise<SaveCommit>;
    deleteDocument(id: string): Promise<void>;
    getRecovery(id: string): Promise<RecoveryState>;
    updateRecovery(
        id: string,
        update: (state: RecoveryState) => RecoveryState,
        expected?: DraftRevision | null
    ): Promise<RecoveryState>;
    listStoredWorks(): Promise<StoredWork[]>;
    importStoredWorks(works: StoredWork[], open?: boolean): Promise<void>;
    listDriveWorks(): Promise<Omit<StoredWork, 'recovery'>[]>;
    getStoredWork(id: string): Promise<{ work: StoredWork; revision: DraftRevision } | null>;
    replaceClosedWorkFromDrive(
        work: Omit<StoredWork, 'recovery'>,
        expected: DraftRevision
    ): Promise<void>;
    close(): void;

    addEventListener(event: string, handler: EventListener): void;
    removeEventListener(event: string, handler: EventListener): void;
}

export class Storage extends EventTarget implements IStorage {
    db: IDBPDatabase<Schema>;

    constructor(db: IDBPDatabase<Schema>) {
        super();
        this.db = db;
    }

    async getOpenDocuments(): Promise<string[]> {
        return await this.db.getAllKeys('openDocuments');
    }

    async addOpenDocument(doc: string): Promise<void> {
        await this.db.put('openDocuments', { id: doc });
        this.dispatchEvent(new CustomEvent('update-open-documents'));
    }

    async removeOpenDocument(doc: string): Promise<void> {
        await this.db.delete('openDocuments', doc);
        this.dispatchEvent(new CustomEvent('update-open-documents'));
    }

    async hasAnySavedDocuments(): Promise<boolean> {
        const res = await this.listDocumentsByDate(null, 1);
        return !!res.length;
    }

    listAllDocumentIds(): Promise<string[]> {
        return this.db
            .getAllKeysFromIndex('documents', 'byDateModified')
            .then((res) => res.reverse());
    }

    private async listDocumentsImpl(
        openCursor: (
            store: IDBPObjectStore<Schema, any, 'documents'>
        ) => Promise<IDBPCursorWithValue<Schema, any, any> | null>,
        count: number
    ): Promise<DocumentInfo[]> {
        const trans = this.db.transaction('documents');
        const cursor = await openCursor(trans.objectStore('documents'));
        if (!cursor) return [];

        const results = [];

        for (let i = 0; i < count; i++) {
            results.push({
                id: cursor.value.id,
                title: cursor.value.title,
                dateModified: cursor.value.dateModified,
            });

            if (!(await cursor.continue())) break;
        }
        return results;
    }

    listDocumentsByDate(fromDate: string | null, count: number): Promise<DocumentInfo[]> {
        return this.listDocumentsImpl(
            (store) =>
                store
                    .index('byDateModified')
                    .openCursor(fromDate ? IDBKeyRange.upperBound(fromDate, true) : null, 'prev'),
            count
        );
    }

    listDocumentsByIdInclusive(fromId: string, count: number): Promise<DocumentInfo[]> {
        return this.listDocumentsImpl(
            (store) => store.openCursor(IDBKeyRange.upperBound(fromId), 'prev'),
            count
        );
    }

    async getDocument(id: string): Promise<Document | null> {
        const docData = await this.db.get('documents', id);
        if (!docData) return null;
        return readWork(docData);
    }

    async saveDocument(
        id: string,
        doc: Document,
        expected?: DraftRevision | null,
        keepVersions = false
    ): Promise<SaveCommit> {
        const data = serialize(doc);
        const tx = this.db.transaction(['documents', 'openDocuments', 'recovery'], 'readwrite');
        const documents = tx.objectStore('documents');
        let result: SaveCommit;
        try {
            const current = await documents.get(id);
            if (expected !== undefined && expected !== revisionOfRow(current)) {
                const copyId = nextDocumentId();
                const copy = createWorkRow(copyId, doc, data, true);
                const recovery = recoveryForCopy(data, keepVersions);
                // If any of the three writes fails, the original and its history are untouched.
                await documents.add(copy, copyId);
                await tx.objectStore('openDocuments').add({ id: copyId });
                if (recovery.enabled) await tx.objectStore('recovery').add(recovery, copyId);
                result = {
                    id: copyId,
                    revision: copy.revision!,
                    conflict: current ? 'changed' : 'deleted',
                    recovery,
                };
            } else {
                const row = createWorkRow(id, doc, data, !!current?.conflictCopy);
                await documents.put(row, id);
                result = { id, revision: row.revision!, conflict: null };
            }
            await tx.done;
        } catch (error) {
            try {
                tx.abort();
            } catch {
                /* Already aborted or completed. */
            }
            await tx.done.catch(() => {});
            throw error;
        }
        rememberWorkRevision(doc, result.id, result.revision);
        this.dispatchEvent(new CustomEvent('update-documents'));
        if (result.conflict) this.dispatchEvent(new CustomEvent('update-open-documents'));
        return result;
    }

    async deleteDocument(id: string) {
        const tx = this.db.transaction(['documents', 'openDocuments', 'recovery'], 'readwrite');
        await tx.objectStore('documents').delete(id);
        await tx.objectStore('openDocuments').delete(id);
        await tx.objectStore('recovery').delete(id);
        await tx.done;
        this.dispatchEvent(new CustomEvent('update-documents'));
        this.dispatchEvent(new CustomEvent('update-open-documents'));
        this.dispatchEvent(new CustomEvent('delete-document', { detail: id }));
    }

    close() {
        this.db.close();
    }

    async getRecovery(id: string): Promise<RecoveryState> {
        return (await this.db.get('recovery', id)) ?? emptyRecovery();
    }

    async updateRecovery(
        id: string,
        update: (state: RecoveryState) => RecoveryState,
        expected?: DraftRevision | null
    ) {
        const tx = this.db.transaction(['documents', 'recovery'], 'readwrite');
        const store = tx.objectStore('recovery');
        try {
            if (
                expected !== undefined &&
                expected !== revisionOfRow(await tx.objectStore('documents').get(id))
            ) {
                throw new Error('This work was changed or deleted in another tab.');
            }
            const state = update((await store.get(id)) ?? emptyRecovery());
            await store.put(state, id);
            await tx.done;
            this.dispatchEvent(new CustomEvent('update-recovery', { detail: id }));
            return state;
        } catch (error) {
            try {
                tx.abort();
            } catch {
                /* Already aborted or completed. */
            }
            await tx.done.catch(() => {});
            throw error;
        }
    }

    async listStoredWorks(): Promise<StoredWork[]> {
        const tx = this.db.transaction(['documents', 'recovery']);
        const documents = await tx.objectStore('documents').getAll();
        const works = await Promise.all(
            documents.map(async (doc) => ({
                id: doc.id,
                data: doc.data,
                title: doc.title,
                dateModified: doc.dateModified,
                recovery: (await tx.objectStore('recovery').get(doc.id)) ?? emptyRecovery(),
            }))
        );
        await tx.done;
        return works;
    }

    async getStoredWork(id: string) {
        const tx = this.db.transaction(['documents', 'recovery']);
        const row = await tx.objectStore('documents').get(id);
        const recovery = (await tx.objectStore('recovery').get(id)) ?? emptyRecovery();
        await tx.done;
        return row
            ? {
                  work: {
                      id,
                      data: row.data,
                      title: row.title,
                      dateModified: row.dateModified,
                      recovery,
                  },
                  revision: revisionOfRow(row)!,
              }
            : null;
    }

    async replaceClosedWorkFromDrive(work: Omit<StoredWork, 'recovery'>, expected: DraftRevision) {
        const document = deserialize(work.data);
        const tx = this.db.transaction(['documents', 'openDocuments'], 'readwrite');
        try {
            const docs = tx.objectStore('documents');
            const row = await docs.get(work.id);
            const open = await tx.objectStore('openDocuments').get(work.id);
            if (!row || revisionOfRow(row) !== expected)
                throw new Error('This local draft changed. Try again or save a separate copy.');
            if (open)
                throw new Error(
                    'Close this draft in fanf.ink before updating it from Drive, or save a separate copy.'
                );
            const replacement = createWorkRow(work.id, document, work.data, !!row.conflictCopy);
            await docs.put({ ...replacement, dateModified: work.dateModified }, work.id);
            await tx.done;
        } catch (error) {
            try {
                tx.abort();
            } catch {}
            await tx.done.catch(() => {});
            throw error;
        }
        this.dispatchEvent(new CustomEvent('update-documents'));
    }

    async listDriveWorks() {
        return (await this.db.getAll('documents')).map(({ id, title, data, dateModified }) => ({
            id,
            title,
            data,
            dateModified,
        }));
    }

    async importStoredWorks(works: StoredWork[], open = true) {
        const tx = this.db.transaction(['documents', 'recovery', 'openDocuments'], 'readwrite');
        try {
            for (const { recovery, ...doc } of works) {
                // add() prevents an accidental overwrite, even if another tab imports concurrently.
                await tx.objectStore('documents').add(doc, doc.id);
                await tx.objectStore('recovery').add(recovery, doc.id);
                if (open) await tx.objectStore('openDocuments').put({ id: doc.id });
            }
            await tx.done;
        } catch (error) {
            try {
                tx.abort();
            } catch {
                /* Already aborted or completed. */
            }
            await tx.done.catch(() => {});
            throw error;
        }
        this.dispatchEvent(new CustomEvent('update-documents'));
        if (open) this.dispatchEvent(new CustomEvent('update-open-documents'));
    }
}

export class MemoryStorage extends EventTarget implements IStorage {
    documents = new Map<string, WorkRow>();
    openDocuments = new Set<string>();
    recovery = new Map<string, RecoveryState>();

    async addOpenDocument(doc: string): Promise<void> {
        this.openDocuments.add(doc);
        this.dispatchEvent(new CustomEvent('update-open-documents'));
    }

    close(): void {
        // bye
    }

    async deleteDocument(id: string): Promise<void> {
        this.documents.delete(id);
        this.openDocuments.delete(id);
        this.recovery.delete(id);
        this.dispatchEvent(new CustomEvent('update-documents'));
        this.dispatchEvent(new CustomEvent('update-open-documents'));
        this.dispatchEvent(new CustomEvent('delete-document', { detail: id }));
    }

    async getDocument(id: string): Promise<Document | null> {
        const row = this.documents.get(id);
        return row ? readWork(row) : null;
    }

    async getOpenDocuments(): Promise<string[]> {
        return [...this.openDocuments];
    }

    async hasAnySavedDocuments(): Promise<boolean> {
        return this.documents.size > 0;
    }

    async listAllDocumentIds(): Promise<string[]> {
        return [...this.documents.keys()];
    }

    async listDocumentsByDate(fromDate: string | null, count: number): Promise<DocumentInfo[]> {
        return [...this.documents]
            .filter(([, entry]) => (fromDate ? +entry.dateModified <= +new Date(fromDate) : true))
            .sort(([, a], [, b]) => b.dateModified.localeCompare(a.dateModified))
            .slice(0, count)
            .map(([id, entry]) => ({ id, title: entry.title, dateModified: entry.dateModified }));
    }

    async listDocumentsByIdInclusive(fromId: string, count: number): Promise<DocumentInfo[]> {
        return [...this.documents]
            .filter(([id]) => id.localeCompare(fromId) >= 0)
            .sort(([a], [b]) => a.localeCompare(b))
            .slice(0, count)
            .map(([id, entry]) => ({ id, title: entry.title, dateModified: entry.dateModified }));
    }

    async removeOpenDocument(doc: string): Promise<void> {
        this.openDocuments.delete(doc);
        this.dispatchEvent(new CustomEvent('update-open-documents'));
    }

    async saveDocument(
        id: string,
        doc: Document,
        expected?: DraftRevision | null,
        keepVersions = false
    ): Promise<SaveCommit> {
        const current = this.documents.get(id);
        const conflict =
            expected !== undefined && expected !== revisionOfRow(current)
                ? current
                    ? 'changed'
                    : 'deleted'
                : null;
        const data = serialize(doc);
        const row = createWorkRow(
            conflict ? nextDocumentId() : id,
            doc,
            data,
            !!conflict || !!current?.conflictCopy
        );
        this.documents.set(row.id, row);
        const recovery = conflict ? recoveryForCopy(data, keepVersions) : undefined;
        if (recovery?.enabled) this.recovery.set(row.id, recovery);
        rememberWorkRevision(doc, row.id, row.revision!);
        this.dispatchEvent(new CustomEvent('update-documents'));
        if (conflict) await this.addOpenDocument(row.id);
        return { id: row.id, revision: row.revision!, conflict, recovery };
    }

    async getRecovery(id: string): Promise<RecoveryState> {
        return structuredClone(this.recovery.get(id) ?? emptyRecovery());
    }

    async updateRecovery(
        id: string,
        update: (state: RecoveryState) => RecoveryState,
        expected?: DraftRevision | null
    ) {
        if (expected !== undefined && expected !== revisionOfRow(this.documents.get(id))) {
            throw new Error('This work was changed or deleted in another tab.');
        }
        const state = update(structuredClone(this.recovery.get(id) ?? emptyRecovery()));
        this.recovery.set(id, structuredClone(state));
        this.dispatchEvent(new CustomEvent('update-recovery', { detail: id }));
        return state;
    }

    async listStoredWorks(): Promise<StoredWork[]> {
        return [...this.documents].map(([id, { title, data, dateModified }]) => ({
            id,
            title,
            data,
            dateModified,
            recovery: structuredClone(this.recovery.get(id) ?? emptyRecovery()),
        }));
    }

    async getStoredWork(id: string) {
        const row = this.documents.get(id);
        if (!row) return null;
        return {
            work: {
                id,
                data: row.data,
                title: row.title,
                dateModified: row.dateModified,
                recovery: await this.getRecovery(id),
            },
            revision: revisionOfRow(row)!,
        };
    }

    async replaceClosedWorkFromDrive(): Promise<void> {
        throw new Error('Drive sync needs persistent browser storage.');
    }

    async listDriveWorks() {
        return [...this.documents.values()].map(({ id, title, data, dateModified }) => ({
            id,
            title,
            data,
            dateModified,
        }));
    }

    async importStoredWorks(works: StoredWork[], open = true) {
        const prepared = works.map((work) => ({ work, doc: deserialize(work.data) }));
        if (prepared.some(({ work }) => this.documents.has(work.id))) {
            throw new Error('An imported work already exists.');
        }
        for (const { work } of prepared) {
            const { recovery, ...row } = work;
            this.documents.set(work.id, row);
            this.recovery.set(work.id, structuredClone(recovery));
            if (open) this.openDocuments.add(work.id);
        }
        this.dispatchEvent(new CustomEvent('update-documents'));
        if (open) this.dispatchEvent(new CustomEvent('update-open-documents'));
    }
}

export function recordCheckpoint(
    storage: IStorage,
    id: string,
    source: string,
    elapsedMs = 0,
    forceFull = false,
    expected?: DraftRevision | null
) {
    return storage.updateRecovery(
        id,
        (state) =>
            state.enabled || forceFull
                ? appendCheckpoint(state, source, elapsedMs, forceFull)
                : state,
        expected
    );
}
