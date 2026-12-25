import { beforeEach, describe, expect, it, vi } from 'vitest';
import { t } from '../helpers/t';
import { AnyModule, Document, Module } from '../../src/document';
import { ModuleGraphView } from '../../src/ui/components/module-graph';
import { groupNodeId } from '../../src/ui/components/module-graph/group-cards';
import {
    clearOffset,
    connectionBetween,
    panToShow,
} from '../../src/ui/components/module-graph/interactions';

vi.mock('../../src/plugins', () => ({ MODULES: {}, moduleInstanceDescription: () => undefined }));

const PLUGIN = {
    id: 'source.text',
    acceptsInputs: true,
    acceptsNamedInputs: false,
    description: () => 'Text',
} as any;

describe('where copies go', () => {
    const box = (x: number, y: number) => ({ x, y, width: 128, height: 64 });

    it('puts them right below, or below whatever is in the way', () => {
        expect(clearOffset([box(0, 0)], [box(0, 0)], 24)).toEqual({ x: 0, y: 96 });
        const blocked = clearOffset([box(0, 0)], [box(0, 0), box(24, 96)], 24);
        expect(blocked.y).toBeGreaterThanOrEqual(96 + 64);
        expect(blocked.y % 24).toBe(0);
        // a node beside them is not in the way
        expect(clearOffset([box(0, 0)], [box(0, 0), box(200, 96)], 24)).toEqual({ x: 0, y: 96 });
        expect(clearOffset([], [box(0, 0)], 24)).toEqual({ x: 0, y: 0 });
    });
});

describe('panning to a node', () => {
    it('moves only as far as needed', () => {
        expect(panToShow(100, 200, 0, 500)).toBe(0);
        expect(panToShow(-100, 0, 0, 500)).toBe(116);
        expect(panToShow(450, 550, 0, 500)).toBe(-66);
        // too big to fit: show where it starts
        expect(panToShow(0, 900, -300, 500)).toBe(16);
    });
});

describe('dropping a connection anywhere on a node', () => {
    const accepts = (id: string) => ({ inputs: id === 'plain', namedInputs: id !== 'none' });
    const from = (handleId: string) => ({ nodeId: 'from', handleId });

    it('uses the plain input, or a named one when that is all there is', () => {
        expect(connectionBetween(from('out'), 'plain', accepts)).toEqual({
            source: 'from',
            target: 'plain',
            named: false,
        });
        expect(connectionBetween(from('out'), 'named', accepts)?.named).toBe(true);
        expect(connectionBetween(from('out'), 'none', accepts)).toBeNull();
        expect(connectionBetween(from('out'), 'from', accepts)).toBeNull();
    });

    it('works backwards from an input', () => {
        expect(connectionBetween(from('in'), 'none', accepts)).toEqual({
            source: 'none',
            target: 'from',
            named: false,
        });
        expect(connectionBetween(from('named-new'), 'none', accepts)?.named).toBe(true);
        expect(connectionBetween(from('named-in-x'), 'none', accepts)).toBeNull();
    });
});

describe('the graph', () => {
    let doc: Document;
    let ids: string[];
    let graph: ModuleGraphView;
    let onSelect: ReturnType<typeof vi.fn>;
    const at = (id: string) => doc.findModule(id)!.graphPos;
    const event = (changes: object = {}) => ({ ctrlKey: false, ...changes });

    beforeEach(() => {
        doc = new Document();
        ids = [0, 1, 2].map((i) => {
            const mod = new Module(PLUGIN, { contents: '' }) as unknown as AnyModule;
            mod.graphPos = { x: 0, y: i * 96 };
            doc.insertModule(mod);
            return mod.id;
        });
        onSelect = vi.fn();
        graph = new ModuleGraphView({
            t,
            document: doc,
            selected: null,
            render: {} as any,
            onSelect: onSelect as any,
            examined: null,
            onExamine: vi.fn(),
            onOpenModule: vi.fn(),
        });
        graph.setState = ((changes: object) => {
            graph.state = { ...graph.state, ...changes };
        }) as any;
        graph.modulePositions = new Map(ids.map((id) => [id, at(id)!]));
    });

    const drag = (id: string, nodes: string[], to: { x: number; y: number }, from: any) => {
        graph.onNodeDragStart(
            { id, position: from },
            nodes.map((node) => ({ id: node }))
        );
        graph.onNodesChange([{ id, type: 'position', position: to, dragging: true }]);
        (graph as any).onDrop(event(), { id, position: to });
    };

    it('drags every selected node by the same distance, snapped, in one undo step', () => {
        const before = doc.history.length;
        drag(ids[0], [ids[0], ids[1]], { x: 50, y: 11 }, { x: 0, y: 0 });
        expect(at(ids[0])).toEqual({ x: 48, y: 0 });
        expect(at(ids[1])).toEqual({ x: 48, y: 96 });
        expect(at(ids[2])).toEqual({ x: 0, y: 192 });
        expect(doc.history).toHaveLength(before + 1);
    });

    it('drags an expanded group by its frame, keeping its members on the grid', () => {
        const group = doc.createGroup('Pair', [ids[0], ids[1]])!;
        graph.setState({ expandedGroups: [group.id] });
        const frame = groupNodeId(group.id);
        drag(frame, [frame], { x: 42, y: -24 }, { x: -8, y: -24 });
        expect(at(ids[0])).toEqual({ x: 48, y: 0 });
        expect(at(ids[1])).toEqual({ x: 48, y: 96 });
    });

    it('treats a press that barely moves as a click', () => {
        const before = doc.history.length;
        graph.selectNodes([ids[0], ids[1]]);
        drag(ids[0], [ids[0], ids[1]], { x: 1, y: 1 }, { x: 0, y: 0 });
        expect(doc.history).toHaveLength(before);
        // and a click on one of several selected nodes selects just that one
        expect(graph.selection()).toEqual([ids[0]]);
    });

    it('adds to a selection that was made in the list', () => {
        (graph as any).props = { ...graph.props, selected: ids[0] };
        graph.onNodesChange([{ id: ids[1], type: 'select', selected: true }]);
        expect(graph.selection()).toEqual([ids[0], ids[1]]);
        expect(onSelect).toHaveBeenLastCalledWith(ids[1]);
        graph.onNodesChange([{ id: ids[1], type: 'select', selected: false }]);
        expect(graph.selection()).toEqual([ids[0]]);
    });

    it('selecting a group stands for its members', () => {
        const group = doc.createGroup('Pair', [ids[0], ids[1]])!;
        graph.selectNodes([ids[1], groupNodeId(group.id), ids[2]]);
        expect(graph.selection()).toEqual([groupNodeId(group.id), ids[2]]);
        expect(graph.modulesOf(graph.selection())).toEqual(ids);
    });

    it('does not take the connections in a selection box for the selection', () => {
        graph.boxSelecting = true;
        graph.onNodesChange([
            { id: ids[0], type: 'select', selected: true },
            { id: ids[1], type: 'select', selected: true },
        ]);
        graph.onEdgesChange([{ id: 'a->b', type: 'select', selected: true }]);
        expect(onSelect).not.toHaveBeenCalled();
        graph.onMouseUpCapture();
        expect(graph.selection()).toEqual([ids[0], ids[1]]);
        expect(onSelect).toHaveBeenCalledWith(ids[0]);
    });

    it('removes a connection without touching the history before it', () => {
        const [a, b] = ids.map((id) => doc.findModule(id)!.shallowClone());
        a.sends = [b.id];
        a.namedSends = new Map([[b.id, new Set(['one', 'two'])]]);
        doc.insertModule(a);
        const before = doc.history.length;
        graph.removeConnections([`${a.id}-(one)>${b.id}`]);
        expect(doc.findModule(a.id)!.namedSends.get(b.id)).toEqual(new Set(['two']));
        graph.removeConnections([`${a.id}->${b.id}`]);
        expect(doc.findModule(a.id)!.sends).toEqual([]);
        expect(doc.history).toHaveLength(before + 2);
        doc.undo();
        doc.undo();
        expect(doc.findModule(a.id)!.sends).toEqual([b.id]);
        expect(doc.findModule(a.id)!.namedSends.get(b.id)).toEqual(new Set(['one', 'two']));
    });

    it('leaves nodes where they are drawn when an arranged graph is rewired', () => {
        const unplaced = doc.findModule(ids[2])!.shallowClone();
        unplaced.graphPos = null;
        doc.insertModule(unplaced);
        graph.modulePositions.set(ids[2], { x: 192, y: 0 });
        graph.insertConnection(ids[0], ids[1]);
        expect(doc.findModule(ids[0])!.sends).toEqual([ids[1]]);
        expect(at(ids[2])).toEqual({ x: 192, y: 0 });
    });
});
