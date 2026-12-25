import { describe, expect, it, vi } from 'vitest';
import { AnyModule, ChangeType, Document, Module } from '../../src/document';

vi.mock('../../src/plugins', () => ({ MODULES: {} }));

const PLUGIN = { id: 'source.text', acceptsInputs: true, acceptsNamedInputs: true } as any;

/** a → b (plain and as "side"), b → the page; c on its own. */
function work() {
    const doc = new Document();
    const [a, b, c] = ['a', 'b', 'c'].map((title) => {
        const mod = new Module(PLUGIN, { contents: title }) as unknown as AnyModule;
        mod.title = title;
        return mod;
    });
    a.sends = [b.id];
    a.namedSends = new Map([[b.id, new Set(['side'])]]);
    b.sends = [doc.parts[0].outputId];
    b.graphPos = { x: 48, y: 24 };
    for (const mod of [a, b, c]) doc.insertModule(mod);
    return { doc, a, b, c };
}

const steps = (doc: Document) => doc.history.length;

describe('copying modules', () => {
    it('keeps links among the copies and sends nothing to the rest of the work', () => {
        const { doc, a, b } = work();
        const before = steps(doc);
        const copies = doc.copyModules([a.id, b.id], new Map([[a.id, { x: 0, y: 0 }]]));
        const { modules } = doc.insertCopies(copies, { x: 24, y: 48 });

        expect(steps(doc)).toBe(before + 1);
        expect(doc.modules.map((mod) => mod.title)).toEqual(['a', 'b', 'c', 'a', 'b']);
        const [a2, b2] = modules;
        expect(new Set(doc.modules.map((mod) => mod.id)).size).toBe(5);
        expect(a2.sends).toEqual([b2.id]);
        expect(a2.namedSends).toEqual(new Map([[b2.id, new Set(['side'])]]));
        expect(b2.sends).toEqual([]);
        expect(a2.graphPos).toEqual({ x: 24, y: 48 });
        expect(b2.graphPos).toEqual({ x: 72, y: 72 });
        // the originals are as they were
        expect(doc.findModule(a.id)).toBe(a);
        expect(doc.findModule(b.id)).toBe(b);
    });

    it('copies a group only when all of it is copied', () => {
        const { doc, a, b, c } = work();
        doc.createGroup('Pair', [a.id, b.id]);
        doc.setGroupInputs(doc.groups[0].id, [{ moduleId: b.id, label: 'Text' }]);

        expect(doc.copyModules([a.id, c.id]).groups).toEqual([]);
        const added = doc.insertCopies(doc.copyModules([a.id, b.id]));
        expect(doc.groups).toHaveLength(2);
        expect(doc.groups[1]).toMatchObject({
            title: 'Pair',
            moduleIds: added.modules.map((mod) => mod.id),
            inputs: [{ moduleId: added.modules[1].id, label: 'Text' }],
        });
    });

    it('pastes what was copied, however often, whatever happened to the original', () => {
        const { doc, c } = work();
        const copies = doc.copyModules([c.id]);
        const edited = doc.findModule(c.id)!.shallowClone();
        edited.data = { contents: 'edited' };
        doc.insertModule(edited);
        doc.removeModule(c.id);

        const first = doc.insertCopies(copies).modules[0];
        const second = doc.insertCopies(copies).modules[0];
        expect(first.data).toEqual({ contents: 'c' });
        expect(first.id).not.toBe(second.id);
        expect(first.data).not.toBe(second.data);
    });
});

describe('removing modules', () => {
    it('removes several, and every link to them, in one undo step', () => {
        const { doc, a, b, c } = work();
        const d = new Module(PLUGIN, { contents: 'd' }) as unknown as AnyModule;
        d.sends = [b.id, doc.parts[0].outputId];
        d.namedSends = new Map([[c.id, new Set(['x'])]]);
        doc.insertModule(d);
        doc.createGroup('Trio', [a.id, b.id, d.id]);
        const before = steps(doc);

        doc.removeModules([b.id, c.id]);
        expect(steps(doc)).toBe(before + 1);
        expect(doc.modules.map((mod) => mod.id)).toEqual([a.id, d.id]);
        expect(doc.findModule(a.id)!.sends).toEqual([]);
        expect(doc.findModule(a.id)!.namedSends.size).toBe(0);
        expect(doc.findModule(d.id)!.sends).toEqual([doc.parts[0].outputId]);
        expect(doc.findModule(d.id)!.namedSends.size).toBe(0);
        expect(doc.groups[0].moduleIds).toEqual([a.id, d.id]);

        doc.undo();
        expect(doc.modules).toHaveLength(4);
        expect(doc.findModule(a.id)!.sends).toEqual([b.id]);
        expect(doc.groups[0].moduleIds).toEqual([a.id, b.id, d.id]);
    });

    it('does nothing for modules that are not there', () => {
        const { doc } = work();
        const before = steps(doc);
        doc.removeModules(['nope']);
        expect(steps(doc)).toBe(before);
    });
});

it('keeps repeated moves of the same nodes in one undo step, and separate drags apart', () => {
    const { doc } = work();
    const before = steps(doc);
    const move = (moving?: string) =>
        doc.pushModulesState(doc.modules.slice(), { type: ChangeType.RearrangeModules, moving });
    move('a');
    move('a');
    expect(steps(doc)).toBe(before + 1);
    move('a,b');
    move();
    move();
    expect(steps(doc)).toBe(before + 4);
});
