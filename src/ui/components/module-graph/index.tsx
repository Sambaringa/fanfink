import React, { createRef, lazy, PureComponent, Suspense } from 'react';
import {
    ChangeType,
    Document,
    AnyModule,
    Data,
    Module,
    ModuleCopies,
    ModuleId,
    Part,
    RenderState,
    WorkOutput,
    isCssModule,
    isPartOutput,
} from '../../../document';
import {
    Connection,
    EdgeChange,
    NodeChange,
    OnConnectStartParams,
    ReactFlowInstance,
} from 'reactflow';
import {
    collapsedStyles,
    getNodeHeight,
    GROUP_HEADER_HEIGHT,
    GROUP_FRAME_PADDING,
    layoutNodes,
} from './auto-layout';
import {
    connectionId,
    groupCardHeight,
    groupCards,
    groupNodeId,
    isGroupNode,
    routeEdge,
    translateGroupMembers,
} from './group-cards';
import { GroupActions, groupMenuEntries } from './group-node';
import { GroupFile } from '../../../storage/group-file';
import { saveLibraryGroup } from '../../../storage/group-library';
import { downloadGroupFile } from '../../group-files';
import {
    DOCK_GAP,
    GRID_SIZE,
    MIN_COL_GAP,
    MIN_ROW_GAP,
    MOD_BASE_WIDTH,
    MOD_HEADER_HEIGHT,
    MOD_INPUT_HEIGHT,
    MOD_OUTPUT_HEIGHT,
} from './consts';
import { feeding } from '../../node-reach';
import { useSiteTarget } from '../../../targets/context';
import { LineIcon } from '../icons';
import { ModulePicker } from '../module-picker';
import { NamePopover } from '../name-popover';
import 'reactflow/dist/style.css';
import '../../../uikit/shell.css';
import './index.css';
import { showAlert } from '../../dialogs';
import { lowerLabel, useI18n } from '../../../i18n';
import { moduleInstanceDescription } from '../../../plugins';
import { ContextMenu, ContextMenuRequest, MenuEntry, shortcutLabel } from '../action-menu';
import { Box, clearOffset, connectionBetween, dropTarget, panToShow } from './interactions';

type Translate = ReturnType<typeof useI18n>['t'];

export type EdgeId = string;

/** Node id for the "+ styles" placeholder docked to a part without styles. */
const DOCKED_PLACEHOLDER_PREFIX = 'styles:';

/** A press that moves less than this many screen pixels is a click, not a drag. */
const DRAG_THRESHOLD = 3;

/** What was last copied in a graph, so nodes can be pasted into another open work too. */
let clipboard: ModuleCopies | null = null;

type Point = { x: number; y: number };

type Naming =
    | { kind: 'group'; moduleIds: ModuleId[] }
    | { kind: 'rename'; groupId: string; title: string }
    | { kind: 'rename-module'; id: ModuleId; title: string }
    | { kind: 'input'; source: ModuleId; target: ModuleId };

function namingText(naming: Naming | null, t: Translate) {
    switch (naming?.kind) {
        case 'rename':
            return {
                label: t('moduleGraph.naming.groupName'),
                initial: naming.title,
                submitLabel: t('worksList.renameSubmit'),
            };
        case 'rename-module':
            return {
                label: t('moduleGraph.naming.nodeName'),
                initial: naming.title,
                submitLabel: t('worksList.renameSubmit'),
            };
        case 'input':
            return {
                label: t('moduleGraph.naming.sideInputName'),
                submitLabel: t('moduleGraph.naming.connect'),
            };
        default:
            return {
                label: t('moduleGraph.naming.groupName'),
                submitLabel: t('moduleGraph.naming.group'),
            };
    }
}

const ReactFlow = lazy(() => import('./reactflow'));

export class ModuleGraphView extends PureComponent<ModuleGraph.Props> {
    state = {
        draggingNode: false,
        addingModule: false,
        modulePickerAnchor: null as [number, number] | null,
        /**
         * Selected nodes by graph node id (modules and groups). Empty when the selection came
         * from outside the graph; `selection()` covers both.
         */
        selected: [] as string[],
        /** The node being dragged; everything selected with it moves by the same distance. */
        groupDragPosition: null as {
            nodeId: string;
            position: { x: number; y: number };
        } | null,
        /** Group instances shown as their member nodes; the rest are one card each. */
        expandedGroups: [] as string[],
        /** What the name popover is asking a name for, if it's open. */
        naming: null as Naming | null,
        /** A connection is being dragged out of a port. */
        connecting: false,
        menu: null as ContextMenuRequest | null,
    };

    groupButton = createRef<HTMLButtonElement>();
    zoomLabel = createRef<HTMLButtonElement>();

    onNamed = (name: string) => {
        const { document } = this.props;
        const naming = this.state.naming;
        if (naming?.kind === 'group') {
            const group = document.createGroup(name, naming.moduleIds, this.modulePositions);
            if (group) this.selectNodes([groupNodeId(group.id)]);
            this.keepFocus();
        } else if (naming?.kind === 'rename') {
            document.renameGroup(naming.groupId, name);
        } else if (naming?.kind === 'rename-module') {
            const module = document.findModule(naming.id)?.shallowClone();
            if (!module || name === naming.title) return;
            module.title = name;
            document.insertModule(module);
        } else if (naming?.kind === 'input') {
            this.insertNamedConnection(naming.source, naming.target, name);
        }
    };

    toggleGroup(groupId: string) {
        const expanded = this.state.expandedGroups;
        this.selectNodes([groupNodeId(groupId)]);
        this.keepFocus();
        this.setState(
            {
                expandedGroups: expanded.includes(groupId)
                    ? expanded.filter((id) => id !== groupId)
                    : [...expanded, groupId],
            },
            this.fitGraph
        );
    }

    private selectionChangeFromGraph: ModuleId | EdgeId | null = null;
    /** What was last asked for through `onSelect`, until the props catch up. */
    private pendingSelected: ModuleId | EdgeId | null | undefined = undefined;

    private get selectedNow() {
        return this.pendingSelected !== undefined ? this.pendingSelected : this.props.selected;
    }

    private select(id: ModuleId | EdgeId | null) {
        if (id === this.selectedNow) return;
        this.pendingSelected = id;
        this.selectionChangeFromGraph = id;
        this.props.onSelect(id);
    }

    /** The selected graph nodes, wherever they were selected. */
    selection(): string[] {
        const { document } = this.props;
        const live = this.state.selected.filter((id) =>
            isGroupNode(id)
                ? document.groups.some((group) => groupNodeId(group.id) === id)
                : document.findModule(id)
        );
        if (live.length) return live;
        const selected = this.selectedNow;
        if (!selected || !document.findModule(selected)) return [];
        return [this.nodeShowing(selected)];
    }

    /** The node a module is drawn as: itself, or the collapsed card it is in. */
    private nodeShowing(id: ModuleId): string {
        const group = this.props.document.groups.find((item) => item.moduleIds.includes(id));
        const collapsed = group && !this.state.expandedGroups.includes(group.id);
        return collapsed ? groupNodeId(group.id) : id;
    }

    /** The modules graph nodes stand for: a group is all of its members. */
    modulesOf(nodeIds: readonly string[]): ModuleId[] {
        const { document } = this.props;
        const ids = nodeIds.flatMap((id) =>
            isGroupNode(id)
                ? document.groups.find((group) => groupNodeId(group.id) === id)?.moduleIds ?? []
                : [id]
        );
        return [...new Set(ids)].filter((id) => document.findModule(id));
    }

    /** Selects nodes; `primary` is the one the list scrolls to. */
    selectNodes(nodeIds: string[], primary = nodeIds[nodeIds.length - 1]) {
        // A selected group already stands for its members.
        const covered = new Set(this.modulesOf(nodeIds.filter(isGroupNode)));
        this.setState({ selected: nodeIds.filter((id) => !covered.has(id)) });
        // Wait for the end of a selection box, or the list would chase it.
        if (this.boxSelecting) return;
        this.select(primary === undefined ? null : this.modulesOf([primary])[0] ?? null);
    }

    private reportedSelection: ModuleId[] = [];
    /** Tells the list about nodes selected together; `selected` only names one of them. */
    private reportSelection() {
        const modules = this.modulesOf(this.selection());
        const before = this.reportedSelection;
        if (modules.length === before.length && modules.every((id, i) => id === before[i])) return;
        this.reportedSelection = modules;
        this.props.onSelectionChange?.(modules);
    }

    componentDidUpdate(previous: ModuleGraph.Props) {
        this.reportSelection();
        if (previous.selected === this.props.selected) return;
        this.pendingSelected = undefined;
        if (this.selectionChangeFromGraph !== this.props.selected && this.state.selected.length) {
            this.setState({ selected: [] });
        }
        this.selectionChangeFromGraph = null;
    }

    containerNode = createRef<HTMLDivElement>();
    addModuleButton = createRef<HTMLButtonElement>();
    reactFlow: ReactFlowInstance | null = null;
    modulePositions = new Map<ModuleId, Point>();
    /** Every node as drawn, by node id, to find free space and to scroll to. */
    nodeBoxes = new Map<string, Box>();
    /** The latest known type of each output, for when only one node's output is rendered. */
    knownOutputs = new Map<ModuleId, Data>();
    /** The pointer, in client coordinates, while it is over the graph: where a paste goes. */
    pointer: [number, number] | null = null;
    boxSelecting = false;
    knownParts: WorkOutput['parts'] = [];
    groupDrag: {
        nodeId: string;
        origin: Point;
        members: ModuleId[];
        positions: Map<ModuleId, Point>;
        moved: boolean;
    } | null = null;

    /** `nodes`: everything React Flow drags along, which is the selection. */
    onNodeDragStart = (
        node: { id: string; position: Point },
        nodes: readonly { id: string }[] = [node]
    ) => {
        this.groupDrag = {
            nodeId: node.id,
            origin: { ...node.position },
            members: this.modulesOf(nodes.map((item) => item.id)),
            positions: new Map(this.modulePositions),
            moved: false,
        };
        this.setState({
            draggingNode: true,
            groupDragPosition: { nodeId: node.id, position: { ...node.position } },
        });
    };

    onNodeDragStop = (node: { id: string; position: Point }) => {
        const drag = this.groupDrag;
        this.groupDrag = null;
        if (drag?.nodeId === node.id && drag.moved) {
            const delta = {
                x: node.position.x - drag.origin.x,
                y: node.position.y - drag.origin.y,
            };
            if ((delta.x || delta.y) && drag.members.length) {
                this.props.document.pushModulesState(
                    translateGroupMembers(
                        this.props.document.modules,
                        drag.members,
                        drag.positions,
                        delta
                    ),
                    { type: ChangeType.RearrangeModules }
                );
            }
        }
        this.setState({ draggingNode: false, groupDragPosition: null });
    };

    /** Nodes follow the pointer freely while dragged and settle on the grid when dropped. */
    private onDrop = (
        event: { ctrlKey?: boolean; metaKey?: boolean; shiftKey?: boolean } | null,
        node: { id: string; position: Point }
    ) => {
        const drag = this.groupDrag;
        const moved = drag?.moved;
        if (drag) {
            // A group's frame sits off the grid, around its members; it's a member that snaps.
            const from = drag.positions.get(node.id) ?? drag.positions.get(drag.members[0]);
            const snapped = (axis: 'x' | 'y') => {
                const start = from?.[axis] ?? drag.origin[axis];
                const end = start + node.position[axis] - drag.origin[axis];
                return drag.origin[axis] + Math.round(end / GRID_SIZE) * GRID_SIZE - start;
            };
            this.onNodeDragStop({ id: node.id, position: { x: snapped('x'), y: snapped('y') } });
        }
        // A plain click on one of several selected nodes selects just that one.
        const extending = event?.ctrlKey || event?.metaKey || event?.shiftKey;
        if (!moved && !extending && this.selection().length > 1) {
            if (this.selection().includes(node.id)) this.selectNodes([node.id]);
        }
    };

    /** Where dragged modules are drawn until they are dropped. */
    private draggedPositions(): Map<ModuleId, Point> {
        const drag = this.groupDrag;
        const at = this.state.groupDragPosition;
        if (!drag || !at || !drag.moved) return new Map();
        const delta = { x: at.position.x - drag.origin.x, y: at.position.y - drag.origin.y };
        return new Map(
            drag.members.flatMap((id) => {
                const start = drag.positions.get(id);
                return start ? [[id, { x: start.x + delta.x, y: start.y + delta.y }]] : [];
            })
        );
    }

    onReactFlowInit = (instance: ReactFlowInstance) => {
        this.reactFlow = instance;
        this.onViewportMove(instance.getViewport());
    };

    fitGraph = () => {
        // Let React Flow measure newly expanded members before fitting their bounds.
        requestAnimationFrame(() =>
            requestAnimationFrame(() => {
                if (this.containerNode.current) {
                    this.reactFlow?.fitView({ padding: 0.2, duration: 300 });
                }
            })
        );
    };

    /** Written straight to the label: re-rendering the graph on every zoom step would drag. */
    onViewportMove = ({ zoom }: { zoom: number }) => {
        if (this.zoomLabel.current) {
            this.zoomLabel.current.textContent = `${Math.round(zoom * 100)}%`;
        }
    };

    onConnect = ({ source, target, targetHandle }: Connection) => {
        this.connected = true;
        if (!source || !target || !targetHandle) return;

        // A part output sorts its inputs by type, so either of its rows takes any connection.
        if (targetHandle === 'in' || (targetHandle === 'css' && isPartOutput(target))) {
            this.insertConnection(source, target);
        } else if (targetHandle === 'named-new') {
            this.insertNewNamedConnection(source, target);
        } else if (targetHandle.startsWith('named-in-')) {
            // duplicate named inputs make no sense
            return;
        }
    };

    insertConnection(source: ModuleId, target: ModuleId) {
        const { document } = this.props;

        let sourceModule = document.findModule(source);
        const targetModule = document.findModule(target);
        if (!sourceModule || (!isPartOutput(target) && !targetModule)) return;
        if (sourceModule.sends.includes(target)) return;
        if (!isPartOutput(target) && !targetModule?.plugin?.acceptsInputs) return;

        sourceModule = sourceModule.shallowClone();
        sourceModule.sends = [...sourceModule.sends];
        sourceModule.sends.push(target);
        this.rewire([sourceModule]);
    }

    /**
     * Commits modules whose connections changed. In a graph the author has arranged, every node
     * stays where it is drawn: auto layout would move the unplaced ones, maybe onto the others.
     */
    private rewire(changed: AnyModule[]) {
        const { document } = this.props;
        const arranged = document.modules.some((mod) => mod.graphPos);
        document.pushModulesState(
            document.modules.map((mod) => {
                const next = changed.find((item) => item.id === mod.id) ?? mod;
                const drawnAt = this.modulePositions.get(mod.id);
                if (!arranged || next.graphPos || !drawnAt) return next;
                const placed = next.shallowClone();
                placed.graphPos = { ...drawnAt };
                return placed;
            }),
            { type: ChangeType.RearrangeModules }
        );
    }

    insertNewNamedConnection(source: ModuleId, target: ModuleId) {
        const targetModule = this.props.document.findModule(target);
        if (!this.props.document.findModule(source) || !targetModule) return;
        if (!targetModule.plugin.acceptsNamedInputs) return;
        this.setState({ naming: { kind: 'input', source, target } });
    }

    insertNamedConnection(source: ModuleId, target: ModuleId, name: string) {
        const { document } = this.props;
        let sourceModule = document.findModule(source);
        if (!sourceModule || !document.findModule(target)) return;

        sourceModule = sourceModule.shallowClone();
        if (!sourceModule.namedSends.has(target)) {
            sourceModule.namedSends = new Map(sourceModule.namedSends);
            sourceModule.namedSends.set(target, new Set());
        }
        sourceModule.namedSends.set(target, new Set(sourceModule.namedSends.get(target)));
        sourceModule.namedSends.get(target)!.add(name);
        this.rewire([sourceModule]);
    }

    currentConnectionParams: OnConnectStartParams | null = null;
    /** The connection being dragged already landed on a port. */
    connected = false;
    graphPosForNextAdd: [number, number] | null = null;
    connectionForNextAdd: [string, ModuleId] | null = null;

    onConnectStart = (_e: unknown, params: OnConnectStartParams) => {
        this.currentConnectionParams = params;
        this.connected = false;
        this.setState({ connecting: true });
    };

    onConnectEnd = (e: any) => {
        this.setState({ connecting: false });
        const params = this.currentConnectionParams;
        this.currentConnectionParams = null;
        if (this.connected || !params?.nodeId) return;

        // Dropped somewhere on a node rather than exactly on a port.
        const over = dropTarget(e.target);
        if (over) {
            const connection = connectionBetween(params, over, (id) => {
                if (isPartOutput(id)) return { inputs: true, namedInputs: false };
                const plugin = this.props.document.findModule(id)?.plugin;
                return {
                    inputs: !!plugin?.acceptsInputs,
                    namedInputs: !!plugin?.acceptsNamedInputs,
                };
            });
            if (connection?.named) {
                this.insertNewNamedConnection(connection.source, connection.target);
            } else if (connection) {
                this.insertConnection(connection.source, connection.target);
            }
            return;
        }

        const isPaneDrop = e.target.classList?.contains('react-flow__pane');
        if (!isPaneDrop) return;

        if (params.handleId === 'out') {
            this.connectionForNextAdd = ['out', params.nodeId];
        } else if (params.handleId === 'in') {
            this.connectionForNextAdd = ['in', params.nodeId];
        } else if (params.handleId === 'named-new') {
            this.connectionForNextAdd = ['named', params.nodeId];
        } else {
            // invalid: cannot create a new connection
            return;
        }
        this.openPickerAt(e.clientX, e.clientY);
    };

    /** The graph position under a point on screen. */
    private graphPoint(clientX: number, clientY: number): Point {
        const { top, left } = this.canvasRect();
        return this.reactFlow!.project({ x: clientX - left, y: clientY - top });
    }

    private canvasRect() {
        const canvas = this.containerNode.current!.querySelector('.react-flow');
        return (canvas ?? this.containerNode.current!).getBoundingClientRect();
    }

    private openPickerAt(clientX: number, clientY: number) {
        const { x, y } = this.graphPoint(clientX, clientY);
        this.graphPosForNextAdd = [
            Math.floor((x - MOD_BASE_WIDTH / 2) / GRID_SIZE) * GRID_SIZE,
            Math.floor(y / GRID_SIZE) * GRID_SIZE,
        ];
        this.setState({ addingModule: true, modulePickerAnchor: [clientX, clientY] });
    }

    getNewCenteredNodePos = () => {
        const { width, height } = this.canvasRect();
        const projected = this.reactFlow!.project({
            x: width / 2,
            y: height / 2,
        });
        const nodeX = Math.floor((projected.x - MOD_BASE_WIDTH / 2) / GRID_SIZE) * GRID_SIZE;
        const nodeY = Math.floor(projected.y / GRID_SIZE) * GRID_SIZE;
        return [nodeX, nodeY] as [number, number];
    };

    onAddModule = (plugin: any) => {
        const { document } = this.props;

        this.setState({ addingModule: false });

        const module = new Module(plugin);
        if (this.graphPosForNextAdd) {
            module.graphPos = {
                x: this.graphPosForNextAdd[0],
                y: this.graphPosForNextAdd[1],
            };
            this.graphPosForNextAdd = null;
        }
        document.insertModule(module);

        if (this.connectionForNextAdd) {
            const [type, otherModuleId] = this.connectionForNextAdd;
            this.connectionForNextAdd = null;

            const batch = document.beginBatch();
            if (type === 'out') {
                this.insertConnection(otherModuleId, module.id);
            } else if (type === 'in') {
                this.insertConnection(module.id, otherModuleId);
            } else if (type === 'named') {
                this.insertNewNamedConnection(module.id, otherModuleId);
            }
            batch.end();
        }

        this.props.onSelect(module.id);
    };

    onAddGroup = async (file: GroupFile) => {
        const [x, y] = this.graphPosForNextAdd ?? this.getNewCenteredNodePos();
        this.graphPosForNextAdd = null;
        const group = await this.props.document.insertGroupFile(file, { x, y });
        this.props.onSelect(group.moduleIds[0]);
    };

    private examinedTitle(members: ModuleId[]) {
        const { document, examined } = this.props;
        const module = examined && members.includes(examined) && document.findModule(examined);
        return module ? module.title || module.plugin.description(module.data) : null;
    }

    /** What a group card's menu does. */
    groupActions(groupId: string, title: string, members: ModuleId[]): GroupActions {
        const { document, t } = this.props;
        const file = () => document.groupFile(groupId)!;
        return {
            rename: () => this.setState({ naming: { kind: 'rename', groupId, title } }),
            save: () => {
                saveLibraryGroup(file());
                showAlert(t('moduleGraph.group.savedMessage', { title }), {
                    title: t('moduleGraph.group.savedTitle'),
                });
            },
            export: () => downloadGroupFile(file()),
            duplicate: () => this.duplicate([groupNodeId(groupId)]),
            ungroup: () => {
                this.setState({
                    expandedGroups: this.state.expandedGroups.filter((id) => id !== groupId),
                });
                document.ungroup(groupId);
                this.selectNodes(members);
            },
        };
    }

    /** Duplicates nodes below themselves and selects the copies. */
    duplicate(nodeIds: string[]) {
        const { document } = this.props;
        const boxes = nodeIds.flatMap((id) => this.nodeBoxes.get(id) ?? []);
        const copies = document.copyModules(this.modulesOf(nodeIds), this.modulePositions);
        this.addCopies(copies, clearOffset(boxes, [...this.nodeBoxes.values()], GRID_SIZE));
    }

    copy(nodeIds: string[]) {
        const modules = this.modulesOf(nodeIds);
        if (modules.length) {
            clipboard = this.props.document.copyModules(modules, this.modulePositions);
        }
    }

    /** Pastes with the top left copy at a point on screen, or in the middle of the graph. */
    paste(at: [number, number] | null = null) {
        if (!clipboard) return;
        const placed = clipboard.modules.flatMap((mod) => mod.graphPos ?? []);
        const center = this.getNewCenteredNodePos();
        const point = at ? this.graphPoint(...at) : { x: center[0], y: center[1] };
        const snap = (value: number) => Math.round(value / GRID_SIZE) * GRID_SIZE;
        this.addCopies(clipboard, {
            x: placed.length ? snap(point.x - Math.min(...placed.map((p) => p.x))) : 0,
            y: placed.length ? snap(point.y - Math.min(...placed.map((p) => p.y))) : 0,
        });
    }

    private addCopies(copies: ModuleCopies, offset: Point) {
        const added = this.props.document.insertCopies(copies, offset);
        const grouped = new Set(added.groups.flatMap((group) => group.moduleIds));
        const nodes = [
            ...added.groups.map((group) => groupNodeId(group.id)),
            ...added.modules.filter((mod) => !grouped.has(mod.id)).map((mod) => mod.id),
        ];
        if (!nodes.length) return;
        this.selectNodes(nodes, nodes[0]);
        this.afterRender(() => this.scrollIntoView(nodes));
    }

    remove(nodeIds: string[]) {
        this.setState({ selected: [] });
        this.select(null);
        this.props.document.removeModules(this.modulesOf(nodeIds));
        this.keepFocus();
    }

    selectAll() {
        this.selectNodes(
            [...this.nodeBoxes.keys()].filter(
                (id) => !isPartOutput(id) && !(isGroupNode(id) && this.isExpanded(id))
            )
        );
    }

    private isExpanded(nodeId: string) {
        return this.state.expandedGroups.some((id) => groupNodeId(id) === nodeId);
    }

    private group(nodeIds: string[]) {
        const moduleIds = this.modulesOf(nodeIds);
        if (!this.props.document.canGroup(moduleIds)) return;
        this.setState({ naming: { kind: 'group', moduleIds } });
    }

    /** Keeps the keyboard shortcuts working when the node that had focus is gone. */
    private keepFocus() {
        this.afterRender(() => {
            const active = window.document.activeElement;
            if (active && active !== window.document.body) return;
            this.containerNode.current?.focus({ preventScroll: true });
        });
    }

    private afterRender(run: () => void) {
        requestAnimationFrame(() =>
            requestAnimationFrame(() => {
                if (this.containerNode.current && this.reactFlow) run();
            })
        );
    }

    /** Pans just far enough to show nodes, keeping the zoom; nodes in view don't move. */
    private scrollIntoView(nodeIds: string[]) {
        const boxes = nodeIds.flatMap((id) => this.nodeBoxes.get(id) ?? []);
        if (!boxes.length) return;
        const { x, y, zoom } = this.reactFlow!.getViewport();
        const { width, height } = this.canvasRect();
        const starts = (axis: 'x' | 'y') => Math.min(...boxes.map((box) => box[axis])) * zoom;
        const right = Math.max(...boxes.map((box) => box.x + box.width)) * zoom;
        const bottom = Math.max(...boxes.map((box) => box.y + box.height)) * zoom;
        const next = {
            x: panToShow(starts('x'), right, x, width),
            y: panToShow(starts('y'), bottom, y, height),
            zoom,
        };
        if (next.x !== x || next.y !== y) this.reactFlow!.setViewport(next, { duration: 300 });
    }

    /** Selects a module's node and brings it on screen, e.g. from the list. */
    showModule(id: ModuleId) {
        this.selectNodes([this.nodeShowing(id)]);
        this.afterRender(() => this.scrollIntoView([this.nodeShowing(id)]));
    }

    /** What can be done with one module; also the menu of its row in the list. */
    moduleActions(id: ModuleId): MenuEntry[] {
        const { document, examined, onExamine, t } = this.props;
        const module = document.findModule(id);
        if (!module) return [];
        const examining = examined === id;
        return [
            {
                label: examining
                    ? t('moduleGraph.action.stopExamining')
                    : t('moduleGraph.action.examineOutput'),
                run: () => onExamine(examining ? null : id),
            },
            '-',
            {
                label: t('moduleGraph.naming.rename'),
                run: () =>
                    this.setState({
                        naming: {
                            kind: 'rename-module',
                            id,
                            title: module.title || module.plugin.description(module.data),
                        },
                    }),
            },
            ...this.editActions([id]),
        ];
    }

    private editActions(nodeIds: string[]): MenuEntry[] {
        const { t } = this.props;
        const many = nodeIds.length > 1;
        return [
            {
                label: many
                    ? t('moduleGraph.action.duplicateNodes', { count: nodeIds.length })
                    : t('moduleGraph.group.duplicate'),
                shortcut: shortcutLabel('D'),
                run: () => this.duplicate(nodeIds),
            },
            {
                label: many
                    ? t('moduleGraph.action.copyNodes', { count: nodeIds.length })
                    : t('moduleGraph.action.copy'),
                shortcut: shortcutLabel('C'),
                run: () => this.copy(nodeIds),
            },
            '-',
            {
                label: many
                    ? t('moduleGraph.action.removeNodes', { count: nodeIds.length })
                    : t('inlineChapter.remove'),
                shortcut: 'Del',
                danger: true,
                run: () => this.remove(nodeIds),
            },
        ];
    }

    private nodeMenu(nodeIds: string[]): Omit<ContextMenuRequest, 'at'> {
        const { document, t } = this.props;
        const [id] = nodeIds;
        if (nodeIds.length > 1) {
            const canGroup = document.canGroup(this.modulesOf(nodeIds));
            return {
                label: t('moduleGraph.selectedNodesLabel', { count: nodeIds.length }),
                actions: [
                    {
                        label: t('moduleGraph.action.groupNodes', { count: nodeIds.length }),
                        shortcut: shortcutLabel('G'),
                        disabled: !canGroup,
                        title: canGroup ? undefined : t('moduleGraph.group.alreadyGrouped'),
                        run: () => this.group(nodeIds),
                    },
                    ...this.editActions(nodeIds),
                ],
            };
        }
        const group = document.groups.find((item) => groupNodeId(item.id) === id);
        if (group) {
            const actions = this.groupActions(group.id, group.title, group.moduleIds);
            const count = group.moduleIds.length;
            return {
                label: t('modulePicker.groupOptions', { title: group.title }),
                actions: [
                    {
                        label: this.isExpanded(id)
                            ? t('moduleGraph.action.collapse')
                            : t('moduleGraph.action.expand'),
                        run: () => this.toggleGroup(group.id),
                    },
                    '-',
                    ...groupMenuEntries(actions, t),
                    {
                        label: t('moduleGraph.action.copy'),
                        shortcut: shortcutLabel('C'),
                        run: () => this.copy([id]),
                    },
                    '-',
                    {
                        label: t('moduleGraph.action.removeGroupAndNodes', { count }),
                        shortcut: 'Del',
                        danger: true,
                        run: () => this.remove([id]),
                    },
                ],
            };
        }
        const [examine, ...rest] = this.moduleActions(id);
        return {
            label: t('moduleGraph.nodeActions'),
            actions: [
                examine,
                {
                    label: t('moduleGraph.action.openEditor'),
                    run: () => this.props.onOpenModule(id),
                },
                ...rest,
            ],
        };
    }

    private canvasMenu([x, y]: [number, number]): Omit<ContextMenuRequest, 'at'> {
        const { t } = this.props;
        return {
            label: t('moduleGraph.graphActions'),
            actions: [
                {
                    label: t('moduleGraph.action.addNodeHere'),
                    run: () => this.openPickerAt(x, y),
                },
                {
                    label: t('moduleGraph.action.paste'),
                    shortcut: shortcutLabel('V'),
                    disabled: !clipboard,
                    run: () => this.paste([x, y]),
                },
                '-',
                {
                    label: t('moduleGraph.action.selectAll'),
                    shortcut: shortcutLabel('A'),
                    disabled: !this.props.document.modules.length,
                    run: () => this.selectAll(),
                },
                { label: t('moduleGraph.autoLayout'), run: this.runAutoLayout },
                { label: t('moduleGraph.action.fitToView'), run: this.fitGraph },
            ],
        };
    }

    private openMenu(event: React.MouseEvent, menu: Omit<ContextMenuRequest, 'at'>) {
        event.preventDefault();
        this.setState({ menu: { ...menu, at: [event.clientX, event.clientY] } });
    }

    /** Popovers opened from a node are its React children, but not part of the graph. */
    private isInGraph(event: { target: EventTarget }) {
        return !!this.containerNode.current?.contains(event.target as Node);
    }

    onNodeContextMenu = (event: React.MouseEvent, node: { id: string }) => {
        if (!this.isInGraph(event)) return;
        const isNode = isGroupNode(node.id) || this.props.document.findModule(node.id);
        if (!isNode) return this.onPaneContextMenu(event);
        const selection = this.selection();
        const nodes = selection.includes(node.id) ? selection : [node.id];
        if (nodes !== selection) this.selectNodes(nodes);
        this.openMenu(event, this.nodeMenu(nodes));
    };

    onEdgeContextMenu = (event: React.MouseEvent, edge: { id: string }) => {
        const id = connectionId(edge.id);
        this.setState({ selected: [] });
        this.select(id);
        this.openMenu(event, {
            label: this.props.t('moduleGraph.connectionActions'),
            actions: [
                {
                    label: this.props.t('moduleGraph.action.removeConnection'),
                    shortcut: 'Del',
                    danger: true,
                    run: () => this.removeConnections([id]),
                },
            ],
        });
    };

    onPaneContextMenu = (event: React.MouseEvent) => {
        if (!this.isInGraph(event)) return;
        this.openMenu(event, this.canvasMenu([event.clientX, event.clientY]));
    };

    onNodeDoubleClick = (event: React.MouseEvent, node: { id: string }) => {
        if (!this.isInGraph(event) || (event.target as Element).closest('button')) return;
        const group = this.props.document.groups.find((item) => groupNodeId(item.id) === node.id);
        if (group) this.toggleGroup(group.id);
        else if (this.props.document.findModule(node.id)) this.props.onOpenModule(node.id);
    };

    onKeyDown = (event: React.KeyboardEvent) => {
        const target = event.target as HTMLElement;
        if (!this.isInGraph(event) || target.closest('input, textarea, select')) return;
        this.boxSelecting = false;
        const selection = this.selection();
        const command = (event.ctrlKey || event.metaKey) && !event.altKey;
        const key = event.key.toLowerCase();

        if (command && !event.shiftKey && key === 'a') this.selectAll();
        else if (command && !event.shiftKey && key === 'd') this.duplicate(selection);
        else if (command && !event.shiftKey && key === 'c') this.copy(selection);
        else if (command && !event.shiftKey && key === 'x') {
            this.copy(selection);
            this.remove(selection);
        } else if (command && !event.shiftKey && key === 'v') this.paste(this.pointer);
        else if (command && !event.shiftKey && key === 'g') this.group(selection);
        else if (key === 'delete' || key === 'backspace') {
            const selected = this.selectedNow;
            if (selection.length) this.remove(selection);
            else if (selected) this.removeConnections([selected]);
        } else if (key === 'enter') {
            // The first Enter selects the focused node (React Flow does that); the next opens it.
            const id = target.classList.contains('react-flow__node') && target.dataset.id;
            if (!id || id !== this.props.selected) return;
            this.props.onOpenModule(id);
        } else if (key === 'escape') {
            this.selectNodes([]);
            return;
        } else return;
        event.preventDefault();
    };

    /** Shift is held for a selection box; on a node, it adds to the selection instead. */
    onMouseDownCapture = (event: React.MouseEvent) => {
        this.boxSelecting = false;
        const target = event.target as Element;
        if (!target.classList.contains('react-flow__selectionpane')) return;
        const node = window.document
            .elementsFromPoint(event.clientX, event.clientY)
            .map((element) => element.closest<HTMLElement>('.react-flow__node'))
            .find((element) => element);
        const id = node?.dataset.id;
        if (!id || !(isGroupNode(id) || this.props.document.findModule(id))) {
            this.boxSelecting = true;
            return;
        }
        event.stopPropagation();
        const selection = this.selection();
        this.selectNodes(
            selection.includes(id) ? selection.filter((item) => item !== id) : [...selection, id]
        );
    };

    onMouseUpCapture = () => {
        if (!this.boxSelecting) return;
        this.boxSelecting = false;
        const [first] = this.state.selected;
        if (first !== undefined) this.select(this.modulesOf([first])[0] ?? null);
    };

    onNodesChange = (changes: NodeChange[]) => {
        const before = this.selection();
        const selected = new Set(before);
        const moved = new Map<ModuleId, Point>();

        for (const change of changes) {
            if (change.type === 'select') {
                const selectable =
                    isGroupNode(change.id) || !!this.props.document.findModule(change.id);
                if (change.selected && selectable) selected.add(change.id);
                else selected.delete(change.id);
            } else if (change.type === 'position' && change.position) {
                if (this.groupDrag) this.onDragMove(change.id, change.position);
                else this.collectMove(change.id, change.position, moved);
            }
        }

        if (selected.size !== before.length || before.some((id) => !selected.has(id))) {
            this.selectNodes([...selected]);
        }
        // Moved with the arrow keys.
        if (moved.size) {
            this.props.document.pushModulesState(
                this.props.document.modules.map((module) => {
                    const position = moved.get(module.id);
                    if (!position) return module;
                    const copy = module.shallowClone();
                    copy.graphPos = position;
                    return copy;
                }),
                { type: ChangeType.RearrangeModules, moving: [...moved.keys()].sort().join() }
            );
        }
    };

    private onDragMove(nodeId: string, position: Point) {
        const drag = this.groupDrag!;
        if (drag.nodeId !== nodeId) return;
        const distance = Math.hypot(position.x - drag.origin.x, position.y - drag.origin.y);
        const zoom = this.reactFlow?.getViewport().zoom ?? 1;
        if (!drag.moved && distance * zoom < DRAG_THRESHOLD) return;
        drag.moved = true;
        this.setState({ groupDragPosition: { nodeId, position } });
    }

    private collectMove(nodeId: string, position: Point, moved: Map<ModuleId, Point>) {
        const from = this.nodeBoxes.get(nodeId);
        if (!from) return;
        for (const id of this.modulesOf([nodeId])) {
            const start = this.modulePositions.get(id);
            if (!start || moved.has(id)) continue;
            moved.set(id, {
                x: start.x + position.x - from.x,
                y: start.y + position.y - from.y,
            });
        }
    }

    onEdgesChange = (changes: EdgeChange[]) => {
        // React Flow also selects the connections of nodes in a selection box.
        if (this.boxSelecting) return;
        for (const change of changes) {
            if (change.type !== 'select') continue;
            const id = connectionId(change.id);
            if (change.selected) {
                this.setState({ selected: [] });
                this.select(id);
            } else if (this.selectedNow === id) {
                this.select(null);
            }
        }
    };

    /** Removes connections by edge id. One undo step. */
    removeConnections(edgeIds: EdgeId[]) {
        const { document, t } = this.props;
        const edges = getConnections(document, new Set(), null, null, t).filter((edge) =>
            edgeIds.includes(edge.id)
        );
        if (!edges.length) return;
        const changed = document.modules.flatMap((module) => {
            const own = edges.filter((edge) => edge.source === module.id);
            if (!own.length) return [];
            const copy = module.shallowClone();
            copy.sends = [...module.sends];
            copy.namedSends = new Map(module.namedSends);
            for (const { target, data } of own) {
                if (!data) {
                    copy.sends = copy.sends.filter((id) => id !== target);
                    continue;
                }
                const names = new Set(copy.namedSends.get(target));
                names.delete(data.name);
                if (names.size) copy.namedSends.set(target, names);
                else copy.namedSends.delete(target);
            }
            return copy;
        });
        this.select(null);
        this.rewire(changed);
        this.keepFocus();
    }

    runAutoLayout = () => {
        const { document } = this.props;

        const hasManualLayout = document.modules.find((m) => !!m.graphPos);
        if (hasManualLayout) {
            document.pushModulesState(
                document.modules.map((m) => {
                    m = m.shallowClone();
                    m.graphPos = null;
                    return m;
                }),
                { type: ChangeType.RearrangeModules }
            );
        }
        this.fitGraph();
    };

    render() {
        const { document, selected, render, examined, part = document.parts[0], t } = this.props;
        const fed = feeding(document, part);
        // With one part, or a work not wired up yet, there is nothing to tell apart.
        const dims =
            document.parts.length > 1 && document.modules.some((module) => fed.has(module.id));
        const dimmed = (ids: readonly ModuleId[]) =>
            dims && !ids.some((id) => fed.has(id)) ? 'is-dimmed' : '';
        const hidden = collapsedStyles(document);
        const groups = groupCards(document, hidden, this.state.expandedGroups, t);
        const { cards, collapsedInto } = groups;
        const layout = layoutNodes(document, groups);
        const nodes: any[] = [];
        const selection = this.selection();
        const selectedModules = new Set(this.modulesOf(selection));
        const canGroup = document.canGroup([...selectedModules]);
        const dragged = this.draggedPositions();
        const boxes = new Map<string, Box>();
        const toggleExamined = this.props.onExamine;

        // Examining one node renders only what feeds it; keep the other nodes' types on screen.
        for (const [id, data] of render?.output?.outputs ?? []) this.knownOutputs.set(id, data);
        const outputs = render?.output?.target ? this.knownOutputs : render?.output?.outputs;

        const colStride = Math.ceil((MOD_BASE_WIDTH + MIN_COL_GAP) / GRID_SIZE) * GRID_SIZE;
        const maxLayoutX = (layout.columns.length - 1) * colStride;
        const autoLayoutPos = (id: string) => {
            const nodeLayout = layout.layouts.get(id)!;
            return { x: nodeLayout.column * colStride - maxLayoutX, y: nodeLayout.y };
        };
        const positions = new Map<ModuleId, { x: number; y: number }>();

        for (const module of document.modules) {
            if (hidden.has(module.id) || collapsedInto.has(module.id)) continue;
            const nodeLayout = layout.layouts.get(module.id)!;
            const output = outputs?.get(module.id) ?? null;
            const error =
                render?.error && render.error.source === module.id ? render.error.error : null;
            const selected = selection.includes(module.id);

            const autoPos = autoLayoutPos(module.id);
            if (module.graphPos?.x === autoPos.x && module.graphPos?.y === autoPos.y) {
                module.graphPos = null;
            }
            const position = dragged.get(module.id) ?? module.graphPos ?? autoPos;
            positions.set(module.id, position);
            boxes.set(module.id, {
                ...position,
                width: MOD_BASE_WIDTH,
                height: nodeLayout.height,
            });

            nodes.push({
                id: module.id,
                position,
                type: 'module',
                className: dimmed([module.id]),
                selected,
                data: {
                    document,
                    index: layout.indices.get(module.id)!,
                    module,
                    namedInputs: nodeLayout.namedInputs,
                    selected,
                    currentOutput: output,
                    currentError: error,
                    examined: examined === module.id,
                    onStopExamining: () => toggleExamined(null),
                },
            });
        }

        for (const card of cards) {
            const { groupId, members, nodeId, title } = card;
            const isSelected = selection.includes(nodeId);
            const onToggle = () => this.toggleGroup(groupId);
            const actions = this.groupActions(groupId, title, members);

            if (card.expanded) {
                // A frame around the members, with its header in the room layout left above them.
                const inner = members.map((id) => boxes.get(id)!);
                const left = Math.min(...inner.map((b) => b.x)) - GROUP_FRAME_PADDING;
                const top = Math.min(...inner.map((b) => b.y)) - GROUP_HEADER_HEIGHT;
                const right = Math.max(...inner.map((b) => b.x + b.width)) + GROUP_FRAME_PADDING;
                const bottom = Math.max(...inner.map((b) => b.y + b.height)) + GROUP_FRAME_PADDING;
                boxes.set(nodeId, { x: left, y: top, width: right - left, height: bottom - top });
                nodes.push({
                    id: nodeId,
                    position: { x: left, y: top },
                    type: 'groupFrame',
                    className: dimmed(members),
                    zIndex: -1,
                    // The header moves the whole group; the rest lets the pointer through.
                    dragHandle: '.i-group-header',
                    style: { pointerEvents: 'none' },
                    selected: isSelected,
                    data: {
                        title,
                        width: right - left,
                        height: bottom - top,
                        selected: isSelected,
                        actions,
                        onToggle,
                    },
                });
                continue;
            }

            // The card sits where its first member is, so dragging it moves them all together.
            const anchor = document.findModule(members[0])!;
            const cardPos = dragged.get(members[0]) ?? anchor.graphPos ?? autoLayoutPos(nodeId);
            boxes.set(nodeId, {
                ...cardPos,
                width: MOD_BASE_WIDTH,
                height: groupCardHeight(card),
            });
            let memberY = cardPos.y;
            for (const id of members) {
                const module = document.findModule(id)!;
                positions.set(
                    id,
                    dragged.get(id) ?? module.graphPos ?? { x: cardPos.x, y: memberY }
                );
                memberY += getNodeHeight(document, module) + MIN_ROW_GAP;
            }
            const outputData = new Map(
                members.flatMap((id) => {
                    const data = outputs?.get(id);
                    return data ? [[id, data] as const] : [];
                })
            );
            nodes.push({
                id: nodeId,
                position: cardPos,
                type: 'groupCard',
                className: dimmed(members),
                selected: isSelected,
                data: {
                    title,
                    memberCount: members.length,
                    inputs: card.inputs,
                    outputs: card.outputs,
                    outputData,
                    selected: isSelected,
                    examinedTitle: this.examinedTitle(members),
                    onStopExamining: () => toggleExamined(null),
                    actions,
                    onToggle,
                },
            });
        }
        this.modulePositions = positions;
        this.nodeBoxes = boxes;

        if (render.output?.work) this.knownParts = render.output.work.parts;
        const renderedParts = render.output && this.knownParts;
        document.parts.forEach((part, i) => {
            const outputLayout = layout.layouts.get(part.outputId)!;
            boxes.set(part.outputId, {
                x: 0,
                y: outputLayout.y,
                width: MOD_BASE_WIDTH,
                height: outputLayout.height,
            });
            nodes.push({
                id: part.outputId,
                position: { x: 0, y: outputLayout.y },
                type: 'modOutput',
                className: dimmed([part.outputId]),
                data: {
                    hasOutput: !!renderedParts?.find((p) => p.id === part.id)?.content,
                    partIndex: i,
                    partTitle: part.title,
                    partCount: document.parts.length,
                },
            });

            // The part's own styles, docked to its right so its CSS row lines up with the output's.
            const docked = part.stylesModuleId && hidden.has(part.stylesModuleId);
            const stylesModule = docked ? document.findModule(part.stylesModuleId!) : null;
            if (part.stylesModuleId && !docked) return;
            nodes.push({
                id: stylesModule ? stylesModule.id : DOCKED_PLACEHOLDER_PREFIX + part.id,
                position: {
                    x: MOD_BASE_WIDTH + DOCK_GAP,
                    y:
                        outputLayout.y +
                        MOD_INPUT_HEIGHT * 1.5 -
                        MOD_HEADER_HEIGHT -
                        MOD_OUTPUT_HEIGHT / 2,
                },
                type: 'partStyles',
                className: dimmed([part.outputId]),
                // React Flow ignores pointers on nodes that can't be dragged or selected.
                style: { pointerEvents: 'all' },
                draggable: false,
                selectable: !!stylesModule,
                deletable: false,
                selected: !!stylesModule && selection.includes(stylesModule.id),
                data: {
                    partIndex: i,
                    partCount: document.parts.length,
                    selected: !!stylesModule && selection.includes(stylesModule.id),
                    examined: !!stylesModule && examined === stylesModule.id,
                    onStopExamining: () => toggleExamined(null),
                    hasModule: !!stylesModule,
                    onCreate: async (title: string) => {
                        const id = await document.partStyles(part.id, title);
                        if (id) this.props.onSelect(id);
                    },
                },
            });
        });

        const outputHandle = (source: ModuleId) => {
            const rendered = outputs?.get(source);
            const module = document.findModule(source);
            const css = rendered ? rendered.typeId === 'text/css' : !!module && isCssModule(module);
            return css ? 'css' : 'in';
        };
        const edges = getConnections(
            document,
            selectedModules,
            selected,
            dims ? fed : null,
            t
        ).flatMap((edge) => {
            if (hidden.has(edge.target)) return [];
            if (hidden.has(edge.source)) {
                // Only a docked part styles module is hidden from layout; it feeds its dock port.
                return isPartOutput(edge.target) ? [{ ...edge, targetHandle: 'styles' }] : [];
            }
            if (isPartOutput(edge.target) && edge.targetHandle === 'in') {
                edge = { ...edge, targetHandle: outputHandle(edge.source) };
            }
            return routeEdge(edge, collapsedInto) ?? [];
        });

        const count = selection.length;
        const className =
            'module-graph' +
            (this.state.draggingNode ? ' is-dragging-node' : '') +
            (this.state.connecting ? ' is-connecting' : '');

        return (
            <div
                className={className}
                aria-label={t('moduleGraph.ariaLabel')}
                ref={this.containerNode}
                tabIndex={-1}
                onKeyDown={this.onKeyDown}
                onMouseDownCapture={this.onMouseDownCapture}
                onMouseUpCapture={this.onMouseUpCapture}
                onPointerMove={(event) => {
                    this.pointer = [event.clientX, event.clientY];
                }}
                onPointerLeave={() => {
                    this.pointer = null;
                }}
            >
                <div
                    className="i-bar pane-header"
                    role="group"
                    aria-label={t('moduleGraph.toolsAriaLabel')}
                >
                    {/* The tools swap in place, so selecting never moves the graph. */}
                    {count > 1 ? (
                        <>
                            <span className="i-count" role="status">
                                {t('moduleGraph.selectedCount', { count })}
                            </span>
                            <button
                                ref={this.groupButton}
                                disabled={!canGroup}
                                title={
                                    canGroup
                                        ? t('moduleGraph.group.collapseTooltip')
                                        : t('moduleGraph.group.alreadyGrouped')
                                }
                                onClick={() => this.group(selection)}
                            >
                                {t('moduleGraph.naming.group')}
                            </button>
                            <button onClick={() => this.duplicate(selection)}>
                                {t('moduleGraph.group.duplicate')}
                            </button>
                            <button onClick={() => this.remove(selection)}>
                                {t('inlineChapter.remove')}
                            </button>
                        </>
                    ) : (
                        <>
                            <h2 className="i-heading">{t('eo3.pane.graph')}</h2>
                            {dims && <LitLabel index={document.parts.indexOf(part)} />}
                            <span className="i-spacer" />
                            <button
                                ref={this.addModuleButton}
                                title={t('moduleGraph.addNodeTitle')}
                                onClick={() => {
                                    this.graphPosForNextAdd = this.getNewCenteredNodePos();
                                    this.setState({ addingModule: true, modulePickerAnchor: null });
                                }}
                            >
                                <LineIcon name="plus" /> {t('moduleGraph.addNode')}
                            </button>
                            <button onClick={this.runAutoLayout}>
                                {t('moduleGraph.autoLayout')}
                            </button>
                        </>
                    )}
                    <div className="i-zoom">
                        <button
                            aria-label={t('moduleGraph.controls.zoomOut')}
                            title={t('moduleGraph.controls.zoomOut')}
                            onClick={() => this.reactFlow?.zoomOut({ duration: 150 })}
                        >
                            −
                        </button>
                        <button
                            ref={this.zoomLabel}
                            aria-label={t('moduleGraph.controls.zoom100')}
                            title={t('moduleGraph.controls.zoom100')}
                            onClick={() => this.reactFlow?.zoomTo(1, { duration: 150 })}
                        />
                        <button
                            aria-label={t('moduleGraph.controls.zoomIn')}
                            title={t('moduleGraph.controls.zoomIn')}
                            onClick={() => this.reactFlow?.zoomIn({ duration: 150 })}
                        >
                            +
                        </button>
                        <button
                            title={t('moduleGraph.controls.fitViewTitle')}
                            onClick={this.fitGraph}
                        >
                            {t('moduleGraph.controls.fit')}
                        </button>
                    </div>
                </div>
                <Suspense fallback={<div>{t('moduleGraph.loading')}</div>}>
                    <ReactFlow
                        fitView
                        // Low enough for Fit to show a long work whole.
                        minZoom={0.2}
                        // Free movement while dragging; the arrow keys step along the grid.
                        snapToGrid={!this.state.draggingNode}
                        snapGrid={[GRID_SIZE, GRID_SIZE]}
                        panOnScroll
                        panOnScrollSpeed={1}
                        zoomOnDoubleClick={false}
                        // Handled in onKeyDown, only while the graph has focus.
                        deleteKeyCode={null}
                        nodes={nodes}
                        edges={edges}
                        onInit={this.onReactFlowInit}
                        onMove={(_event, viewport) => this.onViewportMove(viewport)}
                        onNodesChange={this.onNodesChange}
                        onEdgesChange={this.onEdgesChange}
                        onConnect={this.onConnect}
                        onConnectStart={this.onConnectStart}
                        onConnectEnd={this.onConnectEnd}
                        onNodeDragStart={(_event, node, dragged) =>
                            this.onNodeDragStart(node, dragged)
                        }
                        onNodeDragStop={this.onDrop}
                        onNodeDoubleClick={this.onNodeDoubleClick}
                        onNodeContextMenu={this.onNodeContextMenu}
                        onEdgeContextMenu={this.onEdgeContextMenu}
                        onPaneContextMenu={this.onPaneContextMenu}
                        multiSelectionKeyCode={['Meta', 'Control']}
                    />
                </Suspense>
                <ContextMenu
                    request={this.state.menu}
                    onClose={() => this.setState({ menu: null })}
                />
                <NamePopover
                    open={!!this.state.naming}
                    anchor={this.state.naming?.kind === 'group' ? this.groupButton.current : null}
                    {...namingText(this.state.naming, t)}
                    onSubmit={this.onNamed}
                    onClose={() => this.setState({ naming: null })}
                />
                <ModulePicker
                    anchor={this.state.modulePickerAnchor || this.addModuleButton.current}
                    open={this.state.addingModule}
                    onClose={() => {
                        this.connectionForNextAdd = null;
                        this.setState({ addingModule: false });
                    }}
                    onPick={this.onAddModule}
                    onPickGroup={
                        // A connection being dragged out needs a single module at its end.
                        this.connectionForNextAdd ? undefined : this.onAddGroup
                    }
                />
            </div>
        );
    }
}

export type ModuleGraph = ModuleGraphView;

export const ModuleGraph = React.forwardRef<ModuleGraphView, Omit<ModuleGraph.Props, 't'>>(
    function ModuleGraph(props, ref) {
        const { t } = useI18n();
        return <ModuleGraphView {...props} t={t} ref={ref} />;
    }
);

export namespace ModuleGraph {
    export interface Props {
        document: Document;
        selected: ModuleId | EdgeId | null;
        render: RenderState;
        onSelect: (m: ModuleId | EdgeId | null) => void;
        t: Translate;
        /** The module whose output the preview shows instead of the finished page. */
        examined: ModuleId | null;
        onExamine: (id: ModuleId | null) => void;
        /** Brings a module's editor on screen. */
        onOpenModule: (id: ModuleId) => void;
        /** The open part: what feeds it is lit. The first one by default. */
        part?: Part;
        /** The modules selected together, whenever that changes. */
        onSelectionChange?: (ids: ModuleId[]) => void;
    }
}

function LitLabel({ index }: { index: number }) {
    const { t, locale } = useI18n();
    const target = useSiteTarget();
    const label = target.plugin?.partLabelKey
        ? t(target.plugin.partLabelKey)
        : target.plugin?.partLabel ?? t('moduleList.partLabel');
    return (
        <span className="shell-tag">
            {t('moduleGraph.litFeedsPart', {
                label: lowerLabel(label, locale),
                number: index + 1,
            })}
        </span>
    );
}

/** All connections as graph edges, highlighting those of the selected modules. */
function getConnections(
    document: Document,
    selectedModules: ReadonlySet<ModuleId>,
    selected: EdgeId | null,
    /** What feeds the open part, when other connections are to be dimmed. */
    fed: ReadonlySet<ModuleId> | null = null,
    t: Translate
) {
    const lit = (source: ModuleId, target: ModuleId) =>
        !fed ? '' : fed.has(source) && fed.has(target) ? ' is-lit' : ' is-dimmed';
    const connections: any[] = [];

    const modDescriptions = new Map<ModuleId, string>();
    document.parts.forEach((part, i) => {
        modDescriptions.set(
            part.outputId,
            document.parts.length > 1
                ? t('moduleGraph.connection.partOutput', { index: i + 1 })
                : t('moduleGraph.connection.output')
        );
    });

    let modIndex = 1;
    for (const mod of document.modules) {
        const description =
            moduleInstanceDescription(mod.plugin.id, mod.data, t) ??
            mod.plugin.description(mod.data);

        modDescriptions.set(mod.id, modIndex + ' ' + description);
        modIndex++;
    }

    for (const mod of document.modules) {
        const ownDesc = modDescriptions.get(mod.id);

        for (const target of mod.sends) {
            const highlighted = selectedModules.has(mod.id) || selectedModules.has(target);
            const edgeId = `${mod.id}->${target}`;
            connections.push({
                id: edgeId,
                source: mod.id,
                target,
                sourceHandle: 'out',
                targetHandle: 'in',
                className:
                    'i-connection' + (highlighted ? ' is-highlighted' : '') + lit(mod.id, target),
                selected: selected === edgeId,
                ariaLabel:
                    t('moduleGraph.connection.send', {
                        source: ownDesc ?? '',
                        target: modDescriptions.get(target) ?? '',
                    }) + (selected === edgeId ? t('moduleGraph.connection.selectedSuffix') : ''),
            });
        }

        for (const [target, names] of mod.namedSends) {
            for (const name of names) {
                const highlighted = selectedModules.has(mod.id) || selectedModules.has(target);
                const edgeId = `${mod.id}-(${name})>${target}`;
                connections.push({
                    id: edgeId,
                    source: mod.id,
                    target,
                    sourceHandle: 'out',
                    targetHandle: `named-in-${name}`,
                    className:
                        'i-connection' +
                        (highlighted ? ' is-highlighted' : '') +
                        lit(mod.id, target),
                    selected: selected === edgeId,
                    data: { name },
                    ariaLabel:
                        t('moduleGraph.connection.namedInput', {
                            source: ownDesc ?? '',
                            target: modDescriptions.get(target) ?? '',
                            name,
                        }) +
                        (selected === edgeId ? t('moduleGraph.connection.selectedSuffix') : ''),
                });
            }
        }
    }

    return connections;
}
