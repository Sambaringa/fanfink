import { describe, expect, it, vi } from 'vitest';
import { AnyModule, Document, Module } from '../../src/document';
import {
    destinations,
    feeding,
    listed,
    partList,
    partReach,
    placeAmong,
} from '../../src/ui/node-reach';

vi.mock('../../src/plugins', () => ({ MODULES: {} }));

const PLUGIN = { id: 'source.text', acceptsInputs: true, acceptsNamedInputs: true } as any;

/** contacts → phone (as "contacts") → chapter 1 and 2; other → chapter 2; loose on its own. */
function work() {
    const doc = new Document();
    doc.addPart();
    const [contacts, phone, other, loose] = ['contacts', 'phone', 'other', 'loose'].map((title) => {
        const mod = new Module(PLUGIN, { contents: title }) as unknown as AnyModule;
        mod.title = title;
        return mod;
    });
    const [one, two] = doc.parts;
    contacts.namedSends = new Map([[phone.id, new Set(['contacts'])]]);
    phone.sends = [one.outputId, two.outputId];
    other.sends = [two.outputId];
    for (const mod of [contacts, phone, other, loose]) doc.insertModule(mod);
    return { doc, contacts, phone, other, loose, one, two };
}
const titleOf = (doc: Document) => (id: string) => doc.findModule(id)!.title;

describe('what nodes feed', () => {
    it('follows connections through other nodes', () => {
        const { doc, contacts, phone, other, loose, one } = work();
        const reach = partReach(doc);
        expect(reach.get(contacts.id)).toEqual([0, 1]);
        expect(reach.get(phone.id)).toEqual([0, 1]);
        expect(reach.get(other.id)).toEqual([1]);
        expect(reach.get(loose.id)).toEqual([]);
        expect(feeding(doc, one)).toEqual(new Set([one.outputId, contacts.id, phone.id]));
    });

    it('ends on a loop of nodes', () => {
        const { doc, contacts, phone } = work();
        const looped = phone.shallowClone();
        looped.sends = [...phone.sends, contacts.id];
        doc.insertModule(looped);
        expect(partReach(doc).get(contacts.id)).toEqual([0, 1]);
    });

    it('names parts in words', () => {
        expect(partList([], 3, 'Chapter')).toBeNull();
        expect(partList([1], 3, 'Chapter')).toBe('chapter 2');
        expect(partList([1, 3], 5, 'Chapter')).toBe('chapters 2 and 4');
        expect(partList([0, 1, 3], 5, 'Post')).toBe('posts 1, 2 and 4');
        expect(partList([0, 1], 2, 'Chapter')).toBe('every chapter');
        expect(partList([0], 1, 'Chapter')).toBe('chapter 1');
    });

    it('lists where a node sends, with the input names', () => {
        const { doc, contacts, phone, loose } = work();
        expect(destinations(doc, contacts.id, titleOf(doc))).toEqual({
            nodes: [{ id: phone.id, as: ['contacts'], index: 1, title: 'phone' }],
            parts: [],
        });
        expect(destinations(doc, phone.id, titleOf(doc))).toEqual({ nodes: [], parts: [0, 1] });
        expect(destinations(doc, loose.id, titleOf(doc))).toEqual({ nodes: [], parts: [] });
    });
});

describe('the filtered list', () => {
    it('shows the whole work, what feeds the open part, or the selection', () => {
        const { doc, contacts, phone, other, loose, one } = work();
        const ids = (scope: Parameters<typeof listed>[1], selected: string[] = []) =>
            listed(doc, scope, one, selected).map((mod) => mod.id);
        expect(ids('full')).toEqual([contacts.id, phone.id, other.id, loose.id]);
        expect(ids('scoped')).toEqual([contacts.id, phone.id]);
        expect(ids('selected', [loose.id, 'an-edge'])).toEqual([loose.id]);
    });

    it('moves a node next to the shown one it was dropped beside, past hidden ones', () => {
        const all = ['a', 'x', 'b', 'y', 'c'];
        const shown = ['a', 'b', 'c'];
        expect(placeAmong(all, shown, 'a', 1)).toEqual(['x', 'b', 'a', 'y', 'c']);
        expect(placeAmong(all, shown, 'c', 0)).toEqual(['c', 'a', 'x', 'b', 'y']);
        expect(placeAmong(all, shown, 'b', 1)).toEqual(all);
        expect(placeAmong(all, all, 'a', 4)).toEqual(['x', 'b', 'y', 'c', 'a']);
    });
});
