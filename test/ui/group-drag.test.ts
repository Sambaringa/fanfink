import { t } from '../helpers/t';
import { describe, expect, it, vi } from 'vitest';
import { Document } from '../../src/document';
import { ModuleGraphView } from '../../src/ui/components/module-graph';
import { addExample } from '../helpers/examples';

vi.mock('../../src/plugins', () => ({
    MODULES: {
        'source.text': {
            load: async () => ({
                id: 'source.text',
                acceptsInputs: false,
                acceptsNamedInputs: false,
                component: () => null,
                initialData: () => ({ contents: '', language: 'text' }),
                description: () => 'Text',
                eval: async () => null,
            }),
        },
    },
}));

describe('dragging a collapsed group card', () => {
    it('tracks the controlled card position and commits one undoable move', async () => {
        const document = new Document();
        const instance = await addExample(document, 'Letter');
        const other = await addExample(document, 'Letter');
        const untouched = document.findModule(other.moduleIds[0]);
        const original = instance.moduleIds.map((id) => document.findModule(id)!);
        const graph = new ModuleGraphView({
            t,
            document,
            selected: null,
            render: {} as any,
            onSelect: vi.fn(),
            examined: null,
            onExamine: vi.fn(),
            onOpenModule: vi.fn(),
        });
        graph.setState = ((changes: object) => {
            graph.state = { ...graph.state, ...changes };
        }) as any;
        graph.modulePositions = new Map([
            [instance.moduleIds[0], { x: 10, y: 20 }],
            [instance.moduleIds[1], { x: 30, y: 40 }],
        ]);

        const nodeId = `group:${instance.id}`;
        graph.onNodeDragStart({ id: nodeId, position: { x: 30, y: 40 } });
        graph.onNodesChange([
            { id: nodeId, type: 'position', position: { x: 130, y: 30 }, dragging: true },
        ]);
        expect(graph.state.groupDragPosition?.position).toEqual({ x: 130, y: 30 });
        graph.onNodeDragStop({ id: nodeId, position: { x: 130, y: 30 } });

        expect(document.findModule(instance.moduleIds[0])!.graphPos).toEqual({ x: 110, y: 10 });
        expect(document.findModule(instance.moduleIds[1])!.graphPos).toEqual({ x: 130, y: 30 });
        expect(document.findModule(other.moduleIds[0])).toBe(untouched);
        expect(original.map((module) => module.graphPos)).toEqual([null, null]);
        expect(graph.state.groupDragPosition).toBeNull();
        document.undo();
        expect(instance.moduleIds.map((id) => document.findModule(id))).toEqual(original);
    });
});
