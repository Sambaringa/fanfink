import 'fake-indexeddb/auto';
import { deleteDB, openDB } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Document } from '../../src/document';
import { initStorage, revisionOfWork, serialize, Storage } from '../../src/storage';
import { SaveController } from '../../src/storage/save-controller';
import { emptyRecovery } from '../../src/storage/checkpoints';

let a: Storage;
let b: Storage;
const writers: SaveController[] = [];
beforeEach(async () => {
    a = await initStorage();
    b = await initStorage();
});
afterEach(async () => {
    writers.splice(0).forEach((writer) => writer.dispose());
    a.close();
    b.close();
    await deleteDB('eo3_data');
});

function writer(storage: Storage, work: Document) {
    const onCopy = vi.fn();
    const controller = new SaveController(storage, 'draft', work, {
        persisted: true,
        isActive: () => false,
        onState: vi.fn(),
        onCopy,
        t: (key) => key,
    });
    writers.push(controller);
    return { controller, onCopy };
}

async function twoEditors() {
    const seed = new Document();
    seed.setTitle('First revision');
    await a.saveDocument('draft', seed);
    await a.addOpenDocument('draft');
    const one = (await a.getDocument('draft'))!;
    const two = (await b.getDocument('draft'))!;
    return { one, two, first: writer(a, one), second: writer(b, two) };
}

describe('concurrent drafts', () => {
    it('keeps both commits and keeps editing the conflict copy, without touching the original', async () => {
        const { first, second, one, two } = await twoEditors();
        one.setTitle('First tab');
        two.setTitle('Second tab');
        await Promise.all([first.controller.flush(), second.controller.flush()]);
        const rows = await a.listStoredWorks();
        expect(rows.map((r) => r.id)).toHaveLength(2);
        const fork = second.onCopy.mock.calls.length ? second : first;
        const winner = fork === second ? first : second;
        const forkDoc = fork === second ? two : one;
        const otherDoc = fork === second ? one : two;
        const copyId = fork.controller.workId;
        expect(fork.onCopy).toHaveBeenCalledExactlyOnceWith('draft', copyId);
        expect(winner.onCopy).not.toHaveBeenCalled();
        expect(fork.controller.state.conflict).toBe('changed');
        expect((await b.getDocument('draft'))?.title).toBe(otherDoc.title);
        expect((await b.getDocument(copyId))?.title).toBe(forkDoc.title);
        expect(await a.getOpenDocuments()).toContain(copyId);

        forkDoc.setTitle('The copy continues');
        await fork.controller.flush();
        expect((await b.getDocument('draft'))?.title).toBe(otherDoc.title);
        expect((await b.getDocument(copyId))?.title).toBe('The copy continues');
        expect((await a.listStoredWorks()).find((r) => r.id === copyId)?.title).toBe(
            'The copy continues (conflict copy)'
        );
        expect(fork.onCopy).toHaveBeenCalledTimes(1);
    });

    it('does not resurrect a deleted original or mutate its checkpoint history', async () => {
        const { second, two } = await twoEditors();
        await second.controller.setEnabled(true);
        await second.controller.flush();
        await a.deleteDocument('draft');
        await expect(second.controller.clearHistory()).rejects.toThrow('changed or deleted');
        two.setTitle('Continue writing after delete');
        await second.controller.flush();
        const copyId = second.controller.workId;
        expect(second.controller.state.conflict).toBe('deleted');
        expect(copyId).not.toBe('draft');
        expect(await a.getDocument('draft')).toBeNull();
        expect(await a.getRecovery('draft')).toEqual(emptyRecovery());
        expect((await a.getDocument(copyId))?.title).toBe('Continue writing after delete');
        expect((await a.getRecovery(copyId)).entries).toHaveLength(1);
    });

    it('reads legacy rows without a DB migration and detects an old client overwriting a revision', async () => {
        const legacy = new Document();
        legacy.setTitle('A legacy draft');
        const record = {
            id: 'draft',
            title: legacy.title,
            data: serialize(legacy),
            dateModified: new Date().toISOString(),
        };
        await a.db.put('documents', record, 'draft');
        const doc = (await b.getDocument('draft'))!;
        expect(revisionOfWork(doc, 'draft')).toMatch(/^legacy:/);
        const { controller } = writer(b, doc);
        doc.setTitle('Updated locally');
        await controller.flush();
        expect(controller.workId).toBe('draft');
        legacy.setTitle('Edited in old client');
        await a.db.put('documents', { ...record, data: serialize(legacy) }, 'draft');
        doc.setTitle('A new edit');
        await controller.flush();
        expect(controller.workId).not.toBe('draft');
        expect((await b.getDocument('draft'))?.title).toBe('Edited in old client');
        expect(a.db.version).toBe(2);
    });

    it('lets a database upgrade proceed without reloading the editor', async () => {
        const upgrading = await openDB('eo3_data', 3);
        try {
            expect(upgrading.version).toBe(3);
            await expect(a.hasAnySavedDocuments()).rejects.toThrow();
        } finally {
            upgrading.close();
        }
    });
});
