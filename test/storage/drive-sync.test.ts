import 'fake-indexeddb/auto';
import { deleteDB } from 'idb';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { Document } from '../../src/document';
import { initStorage, serialize, Storage } from '../../src/storage';
import { appendCheckpoint, emptyRecovery } from '../../src/storage/checkpoints';

let storage: Storage;

beforeEach(async () => {
    storage = await initStorage();
});

afterEach(async () => {
    storage.close();
    await deleteDB('eo3_data');
});

function draft(title: string) {
    const d = new Document();
    d.setTitle(title);
    return d;
}

const remote = {
    id: 'draft',
    title: 'from Drive',
    data: serialize(draft('from Drive')),
    dateModified: '2026-12-18T08:00:00.000Z',
};

it('updates only a closed draft that still has the verified local revision', async () => {
    const initial = draft('original');
    await storage.saveDocument('draft', initial);
    const { revision } = (await storage.getStoredWork('draft'))!;
    const history = await storage.updateRecovery('draft', () =>
        appendCheckpoint({ ...emptyRecovery(), enabled: true }, serialize(initial))
    );
    await storage.addOpenDocument('draft');
    await expect(storage.replaceClosedWorkFromDrive(remote, revision)).rejects.toThrow(
        'Close this draft'
    );
    expect((await storage.getDocument('draft'))?.title).toBe('original');
    await storage.removeOpenDocument('draft');
    await storage.replaceClosedWorkFromDrive(remote, revision);
    expect((await storage.getDocument('draft'))?.title).toBe('from Drive');
    expect(await storage.getRecovery('draft')).toEqual(history);
});

it('cannot replace newer edits or a draft deleted during the pull', async () => {
    await storage.saveDocument('draft', draft('original'));
    const { revision } = (await storage.getStoredWork('draft'))!;
    await storage.saveDocument('draft', draft('edited after download started'), revision);
    await expect(storage.replaceClosedWorkFromDrive(remote, revision)).rejects.toThrow('changed');
    expect((await storage.getDocument('draft'))?.title).toBe('edited after download started');
    await storage.deleteDocument('draft');
    await expect(storage.replaceClosedWorkFromDrive(remote, revision)).rejects.toThrow('changed');
    expect(await storage.getDocument('draft')).toBeNull();
});
