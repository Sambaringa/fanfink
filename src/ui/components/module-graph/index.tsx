import { createRef, lazy, PureComponent, Suspense } from 'react';
import {
    ChangeType,
    Document,
    Module,
    ModuleId,
    RenderState,
    isCssModule,
    isPartOutput,
} from '../../../document';
import {
    Connection,
    EdgeChange,
    NodeChange,
    NodePositionChange,
    NodeRemoveChange,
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
    groupCards,
    isGroupNode,
    routeEdge,
    translateGroupMembers,
} from './group-cards';
import { GroupActions } from './group-node';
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
import { ModulePicker } from '../module-picker';
import { NamePopover } from '../name-popover';
import 'reactflow/dist/style.css';
import './index.css';
import { Button } from '../../../uikit/button';
import { showAlert } from '../../dialogs';
import { useI18n } from '../../../i18n';
import { moduleInstanceDescription } from '../../../plugins';

type Translate = ReturnType<typeof useI18n>['t'];

export type EdgeId = string;

/** Node id for the "+ styles" placeholder docked to a part without styles. */
const DOCKED_PLACEHOLDER_PREFIX = 'styles:';

type Naming =
    | { kind: 'group'; moduleIds: ModuleId[] }
    | { kind: 'rename'; groupId: string; title: string }
    | { kind: 'input'; source: ModuleId; target: ModuleId };

function namingText(naming: Naming | null, t: Translate) {
    switch (naming?.kind) {
        case 'rename':
            return {
                label: t('moduleGraph.naming.groupName'),
                initial: naming.title,
                submitLabel: t('moduleGraph.naming.rename'),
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
        modulePickerAnchor: null,
        groupSelection: [] as ModuleId[],
        groupDragPosition: null as {
            nodeId: string;
            position: { x: number; y: number };
        } | null,
        /** Group instances shown as their member nodes; the rest are one card each. */
        expandedGroups: [] as string[],
        /** What the name popover is asking a name for, if it's open. */
        naming: null as Naming | null,
    };

    groupButton = createRef<Button>();

    onNamed = (name: string) => {
        const { document } = this.props;
        const naming = this.state.naming;
        if (naming?.kind === 'group') {
            document.createGroup(name, naming.moduleIds, this.modulePositions);
            this.setState({ groupSelection: [] });
        } else if (naming?.kind === 'rename') {
            document.renameGroup(naming.groupId, name);
        } else if (naming?.kind === 'input') {
            this.insertNamedConnection(naming.source, naming.target, name);
        }
    };

    toggleGroup(groupId: string) {
        const expanded = this.state.expandedGroups;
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

    componentDidUpdate(previous: ModuleGraph.Props) {
        if (previous.selected === this.props.selected) return;
        if (
            this.selectionChangeFromGraph !== this.props.selected &&
            this.state.groupSelection.length
        ) {
            this.setState({ groupSelection: [] });
        }
        this.selectionChangeFromGraph = null;
    }

    containerNode = createRef<HTMLDivElement>();
    addModuleButton = createRef<Button>();
    reactFlow: ReactFlowInstance | null = null;
    modulePositions = new Map<ModuleId, { x: number; y: number }>();
    groupDrag: {
        nodeId: string;
        origin: { x: number; y: number };
        members: ModuleId[];
        positions: Map<ModuleId, { x: number; y: number }>;
    } | null = null;

    onNodeDragStart = (node: { id: string; position: { x: number; y: number } }) => {
        if (isGroupNode(node.id)) {
            const hidden = collapsedStyles(this.props.document);
            const { cards } = groupCards(
                this.props.document,
                hidden,
                this.state.expandedGroups,
                this.props.t
            );
            const card = cards.find((item) => item.nodeId === node.id);
            if (card && !card.expanded) {
                this.groupDrag = {
                    nodeId: node.id,
                    origin: { ...node.position },
                    members: card.members,
                    positions: new Map(this.modulePositions),
                };
            }
        }
        this.setState({
            draggingNode: true,
            groupDragPosition: this.groupDrag
                ? { nodeId: node.id, position: { ...node.position } }
                : null,
        });
    };

    onNodeDragStop = (node: { id: string; position: { x: number; y: number } }) => {
        const drag = this.groupDrag;
        this.groupDrag = null;
        if (drag?.nodeId === node.id) {
            const delta = {
                x: node.position.x - drag.origin.x,
                y: node.position.y - drag.origin.y,
            };
            if (delta.x || delta.y) {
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

    onReactFlowInit = (instance: ReactFlowInstance) => {
        this.reactFlow = instance;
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

    onConnect = ({ source, target, targetHandle }: Connection) => {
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
        document.insertModule(sourceModule);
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
        document.insertModule(sourceModule);
    }

    currentConnectionParams: OnConnectStartParams | null = null;
    graphPosForNextAdd: [number, number] | null = null;
    connectionForNextAdd: [string, ModuleId] | null = null;

    onConnectStart = (_e: unknown, params: OnConnectStartParams) => {
        this.currentConnectionParams = params;
    };

    onConnectEnd = (e: any) => {
        const isPaneDrop = e.target.classList?.contains('react-flow__pane');
        if (!isPaneDrop) return;

        const params = this.currentConnectionParams;
        if (!params?.nodeId) return;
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

        const { top, left } = this.containerNode.current!.getBoundingClientRect();
        const projected = this.reactFlow!.project({
            x: e.clientX - left,
            y: e.clientY - top,
        });

        const nodeX = Math.floor((projected.x - MOD_BASE_WIDTH / 2) / GRID_SIZE) * GRID_SIZE;
        const nodeY = Math.floor(projected.y / GRID_SIZE) * GRID_SIZE;
        this.graphPosForNextAdd = [nodeX, nodeY];
        this.setState({
            addingModule: true,
            modulePickerAnchor: [e.clientX, e.clientY],
        });
    };

    getNewCenteredNodePos = () => {
        const { width, height } = this.containerNode.current!.getBoundingClientRect();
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

    /** What a group card's menu does. */
    groupActions(groupId: string, title: string, members: ModuleId[]): GroupActions {
        const { document, t } = this.props;
        const file = () => document.groupFile(groupId)!;
        return {
            rename: () => this.setState({ naming: { kind: 'rename', groupId, title } }),
            save: () => {
                saveLibraryGroup(file());
                showAlert(
                    t('moduleGraph.group.savedMessage', { title }),
                    {
                        title: t('moduleGraph.group.savedTitle'),
                    }
                );
            },
            export: () => downloadGroupFile(file()),
            duplicate: async () => {
                const first = this.modulePositions.get(members[0]) ?? { x: 0, y: 0 };
                const group = await document.insertGroupFile(file(), {
                    x: first.x,
                    y: first.y + GRID_SIZE * 4,
                });
                this.props.onSelect(group.moduleIds[0]);
            },
            ungroup: () => {
                this.setState({
                    expandedGroups: this.state.expandedGroups.filter((id) => id !== groupId),
                });
                document.ungroup(groupId);
            },
        };
    }

    onNodesChange = (changes: NodeChange[]) => {
        let newSelected = this.props.selected;
        const groupSelection = new Set(this.state.groupSelection);
        let groupSelectionChanged = false;
        const nodePositionChanges: NodePositionChange[] = [];
        const nodeRemoveChanges: NodeRemoveChange[] = [];

        for (const change of changes) {
            if ('id' in change && change.id.startsWith(DOCKED_PLACEHOLDER_PREFIX)) continue;
            if ('id' in change && isGroupNode(change.id)) {
                if (
                    change.type === 'position' &&
                    change.position &&
                    this.groupDrag?.nodeId === change.id
                ) {
                    this.setState({
                        groupDragPosition: { nodeId: change.id, position: change.position },
                    });
                }
                continue;
            }
            if (change.type === 'select') {
                if (change.selected && !isPartOutput(change.id)) {
                    newSelected = change.id;
                    groupSelection.add(change.id);
                    groupSelectionChanged = true;
                } else if (!change.selected && newSelected === change.id) {
                    newSelected = null;
                    groupSelection.delete(change.id);
                    groupSelectionChanged = true;
                } else if (!change.selected) {
                    groupSelection.delete(change.id);
                    groupSelectionChanged = true;
                }
            } else if (change.type === 'position') {
                nodePositionChanges.push(change);
            } else if (change.type === 'remove') {
                nodeRemoveChanges.push(change);
                groupSelection.delete(change.id);
                groupSelectionChanged = true;
            }
        }

        if (groupSelectionChanged) this.setState({ groupSelection: [...groupSelection] });
        if (newSelected !== this.props.selected) {
            this.selectionChangeFromGraph = newSelected;
            this.props.onSelect(newSelected);
        }

        if (nodePositionChanges.length || nodeRemoveChanges.length) {
            const { document } = this.props;

            for (const change of nodePositionChanges) {
                const module = document.findModule(change.id);
                if (!module || !change.position) continue;
                const newModule = module.shallowClone();
                newModule.graphPos = change.position;
                document.insertModule(newModule);
            }

            for (const change of nodeRemoveChanges) {
                document.removeModule(change.id);
            }
        }
    };

    onEdgesChange = (changes: EdgeChange[]) => {
        let newSelected = this.props.selected;
        const edgesToRemove: EdgeId[] = [];

        for (const change of changes) {
            if (change.type !== 'select' && change.type !== 'remove') continue;
            const id = connectionId(change.id);
            if (change.type === 'select') {
                if (change.selected) {
                    newSelected = id;
                } else if (!change.selected && newSelected === id) {
                    newSelected = null;
                }
            } else {
                edgesToRemove.push(id);
            }
        }

        if (newSelected !== this.props.selected) this.props.onSelect(newSelected);

        const { document } = this.props;
        if (edgesToRemove.length) {
            const edges = getConnections(document, null, this.props.t);

            for (const edgeId of edgesToRemove) {
                const edge = edges.find((item) => item.id === edgeId);
                if (!edge) continue;

                let module = document.findModule(edge.source);
                if (!module) continue;
                module = module.shallowClone();
                document.insertModule(module);

                if (edge.targetHandle === 'in') {
                    module.sends = [...module.sends];
                    const targetIndex = module.sends.indexOf(edge.target);
                    if (targetIndex > -1) module.sends.splice(targetIndex, 1);
                } else if (edge.targetHandle.startsWith('named-in-')) {
                    const { name } = edge.data;
                    if (!module.namedSends.has(edge.target)) continue;
                    module.namedSends.set(edge.target, new Set(module.namedSends.get(edge.target)));
                    module.namedSends.get(edge.target)!.delete(name);

                    if (!module.namedSends.get(edge.target)!.size) {
                        module.namedSends = new Map(module.namedSends);
                        module.namedSends.delete(edge.target);
                    }
                }
            }
        }
    };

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
        const { document, selected, render, t } = this.props;
        const hidden = collapsedStyles(document);
        const groups = groupCards(document, hidden, this.state.expandedGroups, t);
        const { cards, collapsedInto } = groups;
        const layout = layoutNodes(document, groups);
        const nodes: any[] = [];
        const canGroup = document.canGroup(this.state.groupSelection);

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
            const output = render?.output ? render.output.outputs.get(module.id) || null : null;
            const error =
                render?.error && render.error.source === module.id ? render.error.error : null;
            const selected =
                this.state.groupSelection.includes(module.id) || module.id === this.props.selected;

            const autoPos = autoLayoutPos(module.id);
            if (module.graphPos?.x === autoPos.x && module.graphPos?.y === autoPos.y) {
                module.graphPos = null;
            }
            positions.set(module.id, module.graphPos || autoPos);

            nodes.push({
                id: module.id,
                position: module.graphPos || autoPos,
                type: 'module',
                selected,
                data: {
                    document,
                    index: layout.indices.get(module.id)!,
                    module,
                    namedInputs: nodeLayout.namedInputs,
                    selected,
                    currentOutput: output,
                    currentError: error,
                },
            });
        }

        for (const card of cards) {
            const { groupId, members, nodeId, title } = card;
            const onToggle = () => this.toggleGroup(groupId);
            const actions = this.groupActions(groupId, title, members);

            if (card.expanded) {
                // A frame around the members, with its header in the room layout left above them.
                const boxes = members.map((id) => ({
                    ...positions.get(id)!,
                    bottom: positions.get(id)!.y + layout.layouts.get(id)!.height,
                }));
                const left = Math.min(...boxes.map((b) => b.x)) - GROUP_FRAME_PADDING;
                const top = Math.min(...boxes.map((b) => b.y)) - GROUP_HEADER_HEIGHT;
                const right =
                    Math.max(...boxes.map((b) => b.x)) + MOD_BASE_WIDTH + GROUP_FRAME_PADDING;
                const bottom = Math.max(...boxes.map((b) => b.bottom)) + GROUP_FRAME_PADDING;
                nodes.push({
                    id: nodeId,
                    position: { x: left, y: top },
                    type: 'groupFrame',
                    zIndex: -1,
                    draggable: false,
                    selectable: false,
                    deletable: false,
                    data: { title, width: right - left, height: bottom - top, actions, onToggle },
                });
                continue;
            }

            // The card sits where its first member is, so dragging it moves them all together.
            const anchor = document.findModule(members[0])!;
            const cardPos = anchor.graphPos ?? autoLayoutPos(nodeId);
            let memberY = cardPos.y;
            for (const id of members) {
                const module = document.findModule(id)!;
                positions.set(id, module.graphPos ?? { x: cardPos.x, y: memberY });
                memberY += getNodeHeight(document, module) + MIN_ROW_GAP;
            }
            const transient = this.state.groupDragPosition;
            const outputData = new Map(
                members.flatMap((id) => {
                    const data = render?.output?.outputs.get(id);
                    return data ? [[id, data] as const] : [];
                })
            );
            nodes.push({
                id: nodeId,
                position: transient?.nodeId === nodeId ? transient.position : cardPos,
                type: 'groupCard',
                deletable: false,
                data: {
                    title,
                    memberCount: members.length,
                    inputs: card.inputs,
                    outputs: card.outputs,
                    outputData,
                    selected: !!selected && members.includes(selected),
                    actions,
                    onToggle,
                },
            });
        }
        this.modulePositions = positions;

        const renderedParts = render.output?.work?.parts;
        document.parts.forEach((part, i) => {
            const outputLayout = layout.layouts.get(part.outputId)!;
            nodes.push({
                id: part.outputId,
                position: { x: 0, y: outputLayout.y },
                type: 'modOutput',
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
                // React Flow ignores pointers on nodes that can't be dragged or selected.
                style: { pointerEvents: 'all' },
                draggable: false,
                selectable: !!stylesModule,
                deletable: false,
                selected: stylesModule?.id === selected,
                data: {
                    partIndex: i,
                    partCount: document.parts.length,
                    selected: !!stylesModule && stylesModule.id === selected,
                    hasModule: !!stylesModule,
                    onCreate: async (title: string) => {
                        const id = await document.partStyles(part.id, title);
                        if (id) this.props.onSelect(id);
                    },
                },
            });
        });

        const outputHandle = (source: ModuleId) => {
            const rendered = render?.output?.outputs.get(source);
            const module = document.findModule(source);
            const css = rendered ? rendered.typeId === 'text/css' : !!module && isCssModule(module);
            return css ? 'css' : 'in';
        };
        const edges = getConnections(document, selected, t).flatMap((edge) => {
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

        return (
            <div
                className={'module-graph' + (this.state.draggingNode ? ' is-dragging-node' : '')}
                aria-label={t('moduleGraph.ariaLabel')}
                ref={this.containerNode}
            >
                <Suspense fallback={<div>{t('moduleGraph.loading')}</div>}>
                    <ReactFlow
                        fitView
                        snapToGrid
                        snapGrid={[GRID_SIZE, GRID_SIZE]}
                        panOnScroll
                        panOnScrollSpeed={1}
                        nodes={nodes}
                        edges={edges}
                        onInit={this.onReactFlowInit}
                        onNodesChange={this.onNodesChange}
                        onEdgesChange={this.onEdgesChange}
                        onConnect={this.onConnect}
                        onConnectStart={this.onConnectStart}
                        onConnectEnd={this.onConnectEnd}
                        onNodeDragStart={(_event, node) => this.onNodeDragStart(node)}
                        onNodeDragStop={(_event, node) => this.onNodeDragStop(node)}
                        multiSelectionKeyCode={['Meta', 'Control']}
                    />
                </Suspense>
                <div className="i-actions">
                    <Button run={this.runAutoLayout}>
                        {t('moduleGraph.autoLayout')}
                    </Button>{' '}
                    {this.state.groupSelection.length > 1 && (
                        <Button
                            ref={this.groupButton}
                            disabled={!canGroup}
                            title={
                                canGroup
                                    ? t('moduleGraph.group.collapseTooltip')
                                    : t('moduleGraph.group.invalidTooltip')
                            }
                            run={() => {
                                if (!canGroup) return;
                                this.setState({
                                    naming: { kind: 'group', moduleIds: this.state.groupSelection },
                                });
                            }}
                        >
                            {t('moduleGraph.group.button', {
                                count: this.state.groupSelection.length,
                            })}
                        </Button>
                    )}{' '}
                    <Button
                        ref={this.addModuleButton}
                        run={() => {
                            this.graphPosForNextAdd = this.getNewCenteredNodePos();
                            this.setState({ addingModule: true, modulePickerAnchor: null });
                        }}
                    >
                        {t('moduleGraph.addNode')}
                    </Button>
                    <NamePopover
                        open={!!this.state.naming}
                        anchor={
                            this.state.naming?.kind === 'group'
                                ? this.groupButton.current?.node
                                : null
                        }
                        {...namingText(this.state.naming, t)}
                        onSubmit={this.onNamed}
                        onClose={() => this.setState({ naming: null })}
                    />
                    <ModulePicker
                        anchor={this.state.modulePickerAnchor || this.addModuleButton.current?.node}
                        open={this.state.addingModule}
                        onClose={() => this.setState({ addingModule: false })}
                        onPick={this.onAddModule}
                        onPickGroup={
                            // A connection being dragged out needs a single module at its end.
                            this.connectionForNextAdd ? undefined : this.onAddGroup
                        }
                    />
                </div>
            </div>
        );
    }
}

export function ModuleGraph(props: Omit<ModuleGraph.Props, 't'>) {
    const { t } = useI18n();
    return <ModuleGraphView {...props} t={t} />;
}

namespace ModuleGraph {
    export interface Props {
        document: Document;
        selected: ModuleId | EdgeId | null;
        render: RenderState;
        onSelect: (m: ModuleId | EdgeId | null) => void;
        t: Translate;
    }
}

function getConnections(document: Document, selected: ModuleId | EdgeId | null, t: Translate) {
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
            const highlighted = selected === mod.id || selected === target;
            const edgeId = `${mod.id}->${target}`;
            connections.push({
                id: edgeId,
                source: mod.id,
                target,
                sourceHandle: 'out',
                targetHandle: 'in',
                className: 'i-connection' + (highlighted ? ' is-highlighted' : ''),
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
                const highlighted = selected === mod.id || selected === target;
                const edgeId = `${mod.id}-(${name})>${target}`;
                connections.push({
                    id: edgeId,
                    source: mod.id,
                    target,
                    sourceHandle: 'out',
                    targetHandle: `named-in-${name}`,
                    className: 'i-connection' + (highlighted ? ' is-highlighted' : ''),
                    selected: selected === edgeId,
                    data: { name },
                    ariaLabel:
                        t('moduleGraph.connection.namedInput', {
                            source: ownDesc ?? '',
                            target: modDescriptions.get(target) ?? '',
                            name,
                        }) + (selected === edgeId ? t('moduleGraph.connection.selectedSuffix') : ''),
                });
            }
        }
    }

    return connections;
}
