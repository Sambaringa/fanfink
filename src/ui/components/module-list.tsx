import React, { createRef, RefObject, PureComponent, useState, useRef } from 'react';
import {
    Document,
    Module,
    ModuleId,
    AnyModule,
    JsonValue,
    NamedSends,
    ChangeType,
    ModulePluginProps,
    UserData,
    moduleDescription,
    Part,
} from '../../document';
import { focusEditor } from '../focus-when-shown';
import { AnimationController, Spring } from '../../uikit/frame-animation';
import { shouldReduceMotion } from '../../uikit/animation';
import { PartPicker } from './part-picker';
import { ModulePicker } from './module-picker';
import { GroupFile } from '../../storage/group-file';
import './module-list.css';
import { TextField } from '../../uikit/text-field';
import { EyeIcon, LineIcon } from './icons';
import { ActionMenu, ContextMenu, ContextMenuRequest, MenuEntry } from './action-menu';
import { useSiteTarget } from '../../targets/context';
import { useI18n } from '../../i18n';
import { moduleInstanceDescription } from '../../plugins';
import { Select } from '../../uikit/select';
import { Segmented } from '../../uikit/segmented';
import { DirPopover } from '../../uikit/dir-popover';
import {
    destinations,
    listed,
    partList,
    partReach,
    placeAmong,
    type Destination,
    type ListScope,
} from '../node-reach';

type ModuleSelection = {
    selected: ModuleId | null;
    inputs: ModuleId[];
    namedInputs: Map<ModuleId, Set<string>>;
    sends: ModuleId[];
    namedSends: Map<ModuleId, Set<string>>;
};
const NONE_SELECTION: ModuleSelection = {
    selected: null,
    inputs: [],
    namedInputs: new Map(),
    sends: [],
    namedSends: new Map(),
};

interface ModuleListState {
    selection: ModuleSelection;
    focusedMove: ModuleId | null;
    moveDragging: ModDraggingState | null;
    menu: ContextMenuRequest | null;
    /** Rows showing their editor. */
    open: ReadonlySet<ModuleId>;
}

interface ModDraggingState {
    module: ModuleId;
    topOffset: number;
    pointerOffset: number;
    itemHeights: Map<ModuleId, number>;
    pointerCapture: [HTMLElement, number];
}

interface ListItemState {
    position: Spring;
    ref: RefObject<ModuleItem>;
    offsetTop: number;
    offsetHeight: number;
}

const SCOPE_DEFS: { value: ListScope; labelKey: string; titleKey: string }[] = [
    {
        value: 'selected',
        labelKey: 'moduleList.scope.selected',
        titleKey: 'moduleList.scope.selectedTitle',
    },
    {
        value: 'scoped',
        labelKey: 'moduleList.scope.scoped',
        titleKey: 'moduleList.scope.scopedTitle',
    },
    {
        value: 'full',
        labelKey: 'moduleList.scope.full',
        titleKey: 'moduleList.scope.fullTitle',
    },
];

const EMPTY_NAMED_KEYS = new Set<string>();
const EMPTY_USER_DATA: UserData = {};

function setsEqual(a: Set<string>, b: Set<string>): boolean {
    if (a.size !== b.size) return false;
    for (const item of a) if (!b.has(item)) return false;
    return true;
}

export interface ModuleListProps {
    document: Document;
    selected: ModuleId | null;
    onSelect: (m: ModuleId | null) => void;
    /** Everything selected in the graph, when that's more than `selected`. */
    graphSelection?: ModuleId[];
    /** The open part, which "Scoped" and the header refer to; the first one by default. */
    part?: Part;
    /** Opens another part, from the header. */
    onSelectPart?: (partId: string) => void;
    scope?: ListScope;
    onScopeChange?: (scope: ListScope) => void;
    userData?: Map<ModuleId, UserData>;
    /** The module whose output the preview shows instead of the finished page. */
    examined?: ModuleId | null;
    onExamine?: (id: ModuleId | null) => void;
    /** What a row's menu offers; without it rows have no menu. */
    rowActions?: (id: ModuleId) => MenuEntry[];
}

export type ModuleListHandle = ModuleListInner;

export const ModuleList = React.forwardRef<ModuleListInner, ModuleListProps>(function ModuleList(
    props,
    ref
) {
    const { t } = useI18n();
    return <ModuleListInner {...props} t={t} ref={ref} />;
});

class ModuleListInner extends PureComponent<
    ModuleListProps & { t: ReturnType<typeof useI18n>['t'] },
    ModuleListState
> {
    state = {
        selection: NONE_SELECTION,
        focusedMove: null,
        moveDragging: null,
        menu: null,
        // A work with a single node has nothing else to show.
        open: new Set(
            this.props.document.modules.length === 1 ? [this.props.document.modules[0].id] : []
        ),
    } as ModuleListState;
    list = createRef<HTMLDivElement>();
    listItems = new Map<ModuleId, ListItemState>();
    observedNodes = new WeakSet<Element>();
    namedInputKeyCache = new Map<ModuleId, Set<string>>();
    listHeight = 0;
    animCtrl = new AnimationController();
    listItemResizeObserver = new ResizeObserver(() => this.layoutItems(true));

    select(mod: ModuleId | null) {
        if (!mod) {
            this.setState({ selection: NONE_SELECTION });
            return;
        }
        const module = this.props.document.findModule(mod);
        if (!module) {
            this.setState({ selection: NONE_SELECTION });
            return;
        }
        const sends = module.sends;
        const namedSends = module.namedSends;
        const { inputs, namedInputs: namedInputsRev } = this.props.document.findModuleInputIds(mod);

        const namedInputs = new Map();
        for (const [key, modId] of namedInputsRev) {
            if (!namedInputs.has(modId)) namedInputs.set(modId, new Set());
            namedInputs.get(modId)!.add(key);
        }

        this.setState({
            selection: {
                selected: mod,
                inputs,
                namedInputs,
                sends,
                namedSends,
            },
        });
    }

    /** The rows on screen, in render order. */
    shown(): readonly AnyModule[] {
        const { document, scope = 'full', part = document.parts[0] } = this.props;
        return listed(document, scope, part, this.listedSelection());
    }

    private listedSelection(): ModuleId[] {
        const { selected, graphSelection = [] } = this.props;
        if (!selected || graphSelection.includes(selected)) return graphSelection;
        return [selected];
    }

    /** "Selected" shows what is selected to edit it, so those rows are open. */
    isOpen(id: ModuleId) {
        return this.props.scope === 'selected' || this.state.open.has(id);
    }

    setOpen = (id: ModuleId, isOpen: boolean, then?: () => void) => {
        const open = new Set(this.state.open);
        if (isOpen) open.add(id);
        else open.delete(id);
        this.setState({ open }, then);
    };

    /** Unfolds a module's editor, scrolls it into view and puts the cursor in it. */
    reveal(id: ModuleId) {
        if (!this.props.document.findModule(id)) return;
        this.setOpen(id, true, () => {
            const node = this.listItems.get(id)?.ref.current?.node.current;
            // a jump the author asked for: no animation, which a busy or hidden page can drop
            node?.scrollIntoView?.({ block: 'start' });
            const editor = node?.querySelector<HTMLElement>('.i-editor');
            if (editor) focusEditor(editor);
        });
    }

    componentDidMount() {
        this.props.document.addEventListener('change', this.onDocumentChange);
        this.select(this.props.selected);
        // Switching to the nodes view mounts the list on a loaded work, with no update to follow.
        this.layoutItems();
    }

    componentDidUpdate(prevProps: ModuleListProps) {
        if (this.props.document !== prevProps.document) {
            prevProps.document.removeEventListener('change', this.onDocumentChange);
            this.props.document.addEventListener('change', this.onDocumentChange);
        }
        if (this.props.selected !== prevProps.selected) {
            this.select(this.props.selected);

            if (this.props.selected) {
                const node = this.list.current!.querySelector(
                    `.module-item[data-id="${this.props.selected}"]`
                );
                if (node && node.scrollIntoView) {
                    node.scrollIntoView({
                        behavior: 'smooth',
                        block: 'nearest',
                    });
                }
            }
        }

        this.layoutItems();
    }

    componentWillUnmount() {
        this.props.document.removeEventListener('change', this.onDocumentChange);
        this.listItemResizeObserver.disconnect();
    }

    onDocumentChange = () => {
        this.forceUpdate();
    };

    handleSelect = (id: ModuleId) => {
        // Picking one of several selected rows would take the others off the list.
        if (this.props.scope === 'selected') return;
        this.props.onSelect(id);
    };

    handleChange = (module: AnyModule) => {
        this.props.document.insertModule(module);
    };

    /** Right-click on a row's header. */
    handleMenu = (id: ModuleId, at: [number, number]) => {
        const { rowActions, t } = this.props;
        if (!rowActions) return;
        this.setState({
            menu: { at, label: t('moduleGraph.nodeActions'), actions: rowActions(id) },
        });
    };

    handleStopExamining = () => {
        this.props.onExamine?.(null);
    };

    layoutItems(didResize = false) {
        if (this.state.moveDragging) return;
        let shouldUpdate = false;
        let y = 0;

        const prevHeight = this.listHeight;
        this.listHeight = 0;

        for (const module of this.shown()) {
            const item = this.listItems.get(module.id);
            if (!item) continue;
            const node = item.ref.current?.node?.current;
            if (node && !this.observedNodes.has(node)) {
                this.observedNodes.add(node);
                this.listItemResizeObserver.observe(node);
            }
            item.offsetTop = y;

            if (!item.offsetHeight || didResize) {
                item.offsetHeight = node?.offsetHeight || 0;
            }

            y += item.offsetHeight;
            item.position.target = item.offsetTop;
            this.listHeight += item.offsetHeight;

            shouldUpdate = shouldUpdate || item.position.value !== item.position.target;
        }

        shouldUpdate = shouldUpdate || this.listHeight !== prevHeight;

        if (shouldUpdate) this.animCtrl.add(this);
    }

    update(dt: number) {
        const reducedMotion = shouldReduceMotion();

        let isDone = true;
        for (const { id } of this.shown()) {
            const item = this.listItems.get(id);
            if (!item) continue;
            if (reducedMotion) item.position.value = item.position.target;
            isDone = item.position.update(dt) && isDone;
        }
        this.forceUpdate();
        return isDone;
    }

    /** Where a dragged row would land among the rows on screen. */
    private dropPosition(modules: readonly AnyModule[], clientY: number) {
        const state = this.state.moveDragging!;
        const listPos = clientY + state.pointerOffset - state.topOffset;
        let y = 0;
        for (let j = 0; j < modules.length; j++) {
            const height = state.itemHeights.get(modules[j].id)!;
            if (listPos < y + height / 2) return j;
            y += height;
        }
        return modules.length - 1;
    }

    private moveTo(module: AnyModule, position: number) {
        const { document } = this.props;
        const all = document.modules.map((item) => item.id);
        const order = placeAmong(
            all,
            this.shown().map((item) => item.id),
            module.id,
            position
        );
        if (order.every((id, index) => id === all[index])) return;
        document.pushModulesState(
            order.map((id) => document.findModule(id)!),
            { type: ChangeType.RearrangeModules }
        );
    }

    onModuleMove = (module: AnyModule, action: string, data: any) => {
        const modules = this.shown();
        const i = modules.findIndex((item) => item.id === module.id);

        if (action === 'focus') {
            this.setState({ focusedMove: module.id });
        } else if (action === 'blur') {
            if (this.state.focusedMove === module.id) {
                this.setState({ focusedMove: null });
            }
        } else if (action === 'delta') {
            const delta: number = data;
            if (i + delta < 0 || i + delta >= modules.length) return;
            const other = modules[i + delta];

            const item = this.listItems.get(module.id)!;
            const passed = this.listItems.get(other.id)!;
            [item.offsetTop, passed.offsetTop] = [passed.offsetTop, item.offsetTop];
            this.moveTo(module, i + delta);
        } else if (action === 'dragStart') {
            const moduleItem = this.listItems.get(module.id)!;
            const moveButton = moduleItem.ref.current!.moveButton.current!;
            moveButton.setPointerCapture(data.pointerId);

            const moduleTop = moduleItem.offsetTop;
            let precedingHeight = 0;

            const itemHeights = new Map<ModuleId, number>();
            for (let j = 0; j < modules.length; j++) {
                const m = modules[j];
                const li = this.listItems.get(m.id)!;
                const headerHeight = li.ref.current?.header?.current?.offsetHeight || 0;
                const borderHeight = 1;
                const totalHeight = headerHeight + borderHeight;

                if (j < i) precedingHeight += totalHeight;
                itemHeights.set(m.id, totalHeight);
            }
            const topOffset = moduleTop - precedingHeight;

            this.setState(
                {
                    moveDragging: {
                        module: module.id,
                        topOffset,
                        pointerOffset: moduleTop - data.clientY,
                        itemHeights,
                        pointerCapture: [moveButton, data.pointerId],
                    },
                },
                () => {
                    let y = topOffset;
                    for (let j = 0; j < modules.length; j++) {
                        const li = this.listItems.get(modules[j].id)!;
                        if (modules[j].id !== module.id) li.position.target = y;
                        y += itemHeights.get(modules[j].id)!;
                    }
                    this.animCtrl.add(this);
                }
            );
        } else if (action === 'maybeDragMove') {
            if (this.state.moveDragging) {
                const state = this.state.moveDragging as ModDraggingState;
                const insertionPos = this.dropPosition(modules, data.clientY);

                const newOrder = modules.map((m) => m.id);
                newOrder.splice(i, 1);
                newOrder.splice(insertionPos, 0, module.id);

                let y = state.topOffset;
                for (const id of newOrder) {
                    const li = this.listItems.get(id)!;
                    if (id !== module.id) li.position.target = y;
                    y += state.itemHeights.get(id)!;
                }

                this.listItems.get(module.id)!.position.target = data.clientY + state.pointerOffset;

                this.animCtrl.add(this);
            }
        } else if (action === 'dragEnd') {
            if (this.state.moveDragging) {
                const state = this.state.moveDragging as ModDraggingState;
                const insertionPos = this.dropPosition(modules, data.clientY);

                const [moveButton, pointerId] = state.pointerCapture;
                moveButton.releasePointerCapture(pointerId);
                this.setState({ moveDragging: null }, () => {
                    this.animCtrl.add(this);
                });
                if (insertionPos !== i) this.moveTo(module, insertionPos);
            }
        }
    };

    render() {
        const { document } = this.props;
        const knownModules = new Set();
        for (const mod of document.modules) {
            knownModules.add(mod.id);
            if (!this.listItems.has(mod.id)) {
                this.listItems.set(mod.id, {
                    position: new Spring({
                        value: NaN,
                        stiffness: 439,
                        damping: 42,
                    }),
                    ref: createRef(),
                    offsetTop: 0,
                    offsetHeight: 0,
                });
            }
        }
        for (const k of [...this.listItems.keys()]) {
            if (!knownModules.has(k)) {
                this.listItems.delete(k);
                this.namedInputKeyCache.delete(k);
            }
        }

        // Collects named inputs by target module in a single pass.
        const namedKeysByTarget = new Map<ModuleId, Set<string>>();
        for (const mod of document.modules) {
            for (const [targetId, names] of mod.namedSends) {
                let set = namedKeysByTarget.get(targetId);
                if (!set) {
                    set = new Set();
                    namedKeysByTarget.set(targetId, set);
                }
                for (const name of names) set.add(name);
            }
        }

        const getNamedInputKeys = (id: ModuleId): Set<string> => {
            const next = namedKeysByTarget.get(id);
            if (!next || !next.size) {
                this.namedInputKeyCache.delete(id);
                return EMPTY_NAMED_KEYS;
            }

            const previous = this.namedInputKeyCache.get(id);
            if (previous && setsEqual(previous, next)) return previous;

            this.namedInputKeyCache.set(id, next);
            return next;
        };

        // The key changes when module or part names, order, or structure change.
        const targetsKey =
            document.modules
                .map(
                    (module) =>
                        String(module.id) +
                        '\0' +
                        String(module.title) +
                        '\0' +
                        module.plugin.id +
                        '\0' +
                        module.plugin.description(module.data)
                )
                .join('\x01') +
            '\x02' +
            document.parts.map((part) => String(part.id) + '\0' + String(part.title)).join('\x01') +
            '\x02' +
            document.sharedStylesReach().length;

        const { selection, focusedMove, moveDragging } = this.state;
        const draggingModule = moveDragging?.module ?? null;
        const isDraggingAny = !!moveDragging;
        const moduleCount = document.modules.length;
        const { scope = 'full', onScopeChange, part = document.parts[0] } = this.props;
        const shown = this.shown();
        const shownIds = new Set(shown.map((module) => module.id));
        const reach = partReach(document);

        return (
            <section
                className="module-list-container"
                aria-label={this.props.t('moduleList.ariaLabel')}
            >
                <ListHeader
                    part={part}
                    document={document}
                    scope={scope}
                    shown={shown.length}
                    onSelectPart={this.props.onSelectPart}
                    onScopeChange={onScopeChange}
                    onAdd={(module) => {
                        document.insertModule(module);
                        this.showAdded(module.id);
                    }}
                    onAddGroup={async (file) => {
                        const group = await document.insertGroupFile(file);
                        this.showAdded(group.moduleIds[0]);
                    }}
                />
                <div className="module-list" ref={this.list} role="list">
                    <div style={{ height: this.listHeight }} className="module-list-height" />
                    {document.modules.map((module, i) => {
                        const itemState = this.listItems.get(module.id)!;
                        const offsetTop = itemState.offsetTop;
                        const offsetLoc = itemState.position.value - offsetTop;
                        const translateY = Math.abs(offsetLoc) > 0.5 ? offsetLoc : 0;

                        return (
                            <ModuleItem
                                key={module.id}
                                ref={itemState.ref}
                                index={i}
                                moduleCount={moduleCount}
                                targetsKey={targetsKey}
                                reach={reach.get(module.id)!.join()}
                                isHidden={!shownIds.has(module.id)}
                                isOpen={this.isOpen(module.id)}
                                onOpenChange={this.setOpen}
                                isSelected={selection.selected === module.id}
                                isSendingToSelected={selection.inputs.includes(module.id)}
                                isReceivingSelected={selection.sends.includes(module.id)}
                                document={document}
                                module={module}
                                namedInputKeys={getNamedInputKeys(module.id)}
                                onSelect={this.handleSelect}
                                onGoTo={this.goTo}
                                onChange={this.handleChange}
                                onMove={this.onModuleMove}
                                offsetTop={offsetTop}
                                translateY={translateY}
                                isFocusedMove={focusedMove === module.id}
                                isBeingDragged={draggingModule === module.id}
                                isDraggingAny={isDraggingAny}
                                isExamined={this.props.examined === module.id}
                                onStopExamining={this.handleStopExamining}
                                rowActions={this.props.rowActions}
                                onMenu={this.handleMenu}
                                userData={this.props.userData?.get(module.id)}
                                t={this.props.t}
                            />
                        );
                    })}
                </div>
                {!shown.length && (
                    <p className="i-empty">
                        {!moduleCount
                            ? this.props.t('moduleList.empty.none')
                            : scope === 'selected'
                            ? this.props.t('moduleList.empty.selected')
                            : this.props.t('moduleList.empty.scoped')}
                    </p>
                )}
                <ContextMenu
                    request={this.state.menu}
                    onClose={() => this.setState({ menu: null })}
                />
            </section>
        );
    }

    /** A node just added is there to be edited: selected, open and on the list. */
    private showAdded(id: ModuleId) {
        this.setOpen(id, true);
        this.goTo(id);
    }

    /** Selects a node, widening the list if it isn't on it. */
    goTo = (id: ModuleId) => {
        const { scope, onScopeChange, onSelect } = this.props;
        const { document, part = document.parts[0] } = this.props;
        if (scope === 'scoped' && !listed(document, scope, part, []).some((mod) => mod.id === id)) {
            onScopeChange?.('full');
        }
        onSelect(id);
    };
}

function ListHeader({
    document,
    part,
    scope,
    shown,
    onSelectPart,
    onScopeChange,
    onAdd,
    onAddGroup,
}: {
    document: Document;
    part: Part;
    scope: ListScope;
    shown: number;
    onSelectPart?: (partId: string) => void;
    onScopeChange?: (scope: ListScope) => void;
    onAdd: (m: AnyModule) => void;
    onAddGroup: (file: GroupFile) => Promise<void>;
}) {
    const { t } = useI18n();
    const nameParts = usePartNames();
    const total = document.modules.length;
    const partName = nameParts([document.parts.indexOf(part)], document.parts.length) ?? '';
    const summary =
        scope === 'full'
            ? t('moduleList.summary.full')
            : scope === 'scoped'
            ? t('moduleList.summary.scoped', { shown, total, partName })
            : t('moduleList.summary.selected', { shown, total });
    const scopes = SCOPE_DEFS.map((s) => ({
        value: s.value,
        label: t(s.labelKey),
        title: t(s.titleKey),
    }));

    return (
        <header className="pane-header">
            <h2 className="i-heading">{t('editor.view.nodes')}</h2>
            {onSelectPart && (
                <PartPicker document={document} selected={part} onSelectPart={onSelectPart} />
            )}
            <span className="shell-tag" title={summary}>
                {summary}
            </span>
            <span className="i-spacer" />
            {onScopeChange && (
                <Segmented
                    small
                    label={t('moduleList.scope.ariaLabel')}
                    value={scope}
                    options={scopes}
                    onChange={onScopeChange}
                />
            )}
            <AddModule onAdd={onAdd} onAddGroup={onAddGroup} />
        </header>
    );
}

function AddModule({
    onAdd,
    onAddGroup,
}: {
    onAdd: (m: AnyModule) => void;
    onAddGroup: (file: GroupFile) => Promise<void>;
}) {
    const { t } = useI18n();
    const [open, setOpen] = useState(false);
    const button = useRef<HTMLButtonElement>(null);

    return (
        <>
            <button
                ref={button}
                type="button"
                className="icon-button"
                onClick={() => setOpen(true)}
                aria-label={t('moduleList.add')}
                title={t('moduleList.add')}
            >
                <LineIcon name="plus" />
            </button>
            <ModulePicker
                anchor={button.current}
                open={open}
                onClose={() => setOpen(false)}
                onPick={(plugin) => {
                    onAdd(new Module(plugin));
                    setOpen(false);
                }}
                onPickGroup={onAddGroup}
            />
        </>
    );
}

class ModuleItem extends PureComponent<ModuleItem.Props> {
    /** Editors are made when a row first opens, and then kept so they don't lose their place. */
    wasOpen = false;
    node = createRef<HTMLDivElement>();
    header = createRef<HTMLDivElement>();
    moveButton = createRef<HTMLButtonElement>();
    nodeId = Math.random().toString(36);
    labelNodeId = Math.random().toString(36);

    componentDidUpdate() {
        if (this.props.isFocusedMove) {
            this.moveButton.current?.focus();
            this.moveButton.current?.scrollIntoView({
                behavior: 'smooth',
                block: 'nearest',
                inline: 'nearest',
            });
        }
    }

    onPointerDown = () => {
        this.props.onSelect(this.props.module.id);
    };

    onHeaderContextMenu = (event: React.MouseEvent) => {
        const target = event.target as Element;
        // the browser's own menu, for text being edited; and not for the row menu's popover
        if (!this.header.current?.contains(target) || target.closest('input')) return;
        if (!this.props.rowActions) return;
        event.preventDefault();
        this.props.onMenu(this.props.module.id, [event.clientX, event.clientY]);
    };

    toggle = () => {
        this.props.onOpenChange(this.props.module.id, !this.props.isOpen);
    };

    onMoveKeyDown = (e: React.KeyboardEvent) => {
        const { module, onMove } = this.props;
        if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
            e.preventDefault();
            onMove(module, 'delta', -1);
        } else if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
            e.preventDefault();
            onMove(module, 'delta', 1);
        }
    };

    onEditorChange = (data: JsonValue) => {
        const module = this.props.module.shallowClone();
        module.data = data;
        this.props.onChange(module);
    };

    onSendsChange = (sends: ModuleId[]) => {
        const module = this.props.module.shallowClone();
        module.sends = sends;
        this.props.onChange(module);
    };

    onNamedSendsChange = (namedSends: NamedSends) => {
        const module = this.props.module.shallowClone();
        module.namedSends = namedSends;
        this.props.onChange(module);
    };

    render() {
        const {
            document,
            index,
            moduleCount,
            module,
            namedInputKeys,
            onMove,
            offsetTop,
            reach,
            isHidden,
            isOpen,
            onGoTo,
            translateY,
            isSelected,
            isSendingToSelected,
            isReceivingSelected,
            isBeingDragged,
            isDraggingAny,
            isExamined,
            onStopExamining,
            rowActions,
            userData,
            t,
        } = this.props;
        const Editor = module.plugin.component as React.FunctionComponent<
            ModulePluginProps<JsonValue>
        >;

        let className = 'module-item';
        if (isSelected) className += ' is-selected';
        if (isSendingToSelected) className += ' is-sending-to-selected';
        if (isReceivingSelected) className += ' is-receiving-selected';
        if (isBeingDragged) className += ' is-being-dragged';
        if (!isOpen || isDraggingAny) className += ' is-collapsed';
        if (isOpen) this.wasOpen = true;

        const transform = translateY ? 'translateY(' + translateY + 'px)' : '';

        return (
            <div
                id={this.nodeId}
                role="listitem"
                aria-labelledby={this.labelNodeId}
                className={className}
                onPointerDown={this.onPointerDown}
                data-id={module.id}
                style={{ top: offsetTop, transform }}
                ref={this.node}
                hidden={isHidden}
            >
                <div
                    className="i-header"
                    ref={this.header}
                    role="group"
                    aria-label={t('moduleList.header')}
                    onContextMenu={this.onHeaderContextMenu}
                >
                    <button
                        type="button"
                        className="i-collapse-button"
                        aria-expanded={isOpen}
                        aria-controls={this.nodeId}
                        aria-labelledby={this.labelNodeId}
                        onClick={this.toggle}
                    >
                        <LineIcon name={isOpen ? 'down' : 'right'} />
                        <span className="i-label" id={this.labelNodeId}>
                            <span className="i-index">{index + 1}</span>
                            <ModuleTitle document={document} module={module} />
                        </span>
                    </button>
                    {isExamined && (
                        <button
                            type="button"
                            className="i-examined"
                            aria-label={t('moduleList.stopExamining')}
                            title={t('moduleList.stopExaminingTitle')}
                            onClick={onStopExamining}
                        >
                            <EyeIcon />
                        </button>
                    )}
                    {!isOpen && (
                        <SendsSummary document={document} module={module} onGoTo={onGoTo} />
                    )}
                    <div className="i-header-controls">
                        <button
                            className="i-drag-button"
                            ref={this.moveButton}
                            aria-label={t('moduleList.move')}
                            role="slider"
                            aria-valuemin={1}
                            aria-valuenow={index + 1}
                            aria-valuemax={moduleCount}
                            aria-valuetext={t('moduleList.position', { position: index + 1 })}
                            onFocus={() => onMove(module, 'focus', null)}
                            onBlur={() => onMove(module, 'blur', null)}
                            onKeyDown={this.onMoveKeyDown}
                            onTouchStart={(e) => {
                                e.preventDefault();
                            }}
                            onPointerDown={(e) => {
                                e.preventDefault();
                                onMove(module, 'dragStart', e);
                            }}
                            onPointerMove={(e) => {
                                e.preventDefault();
                                onMove(module, 'maybeDragMove', e);
                            }}
                            onPointerUp={(e) => {
                                e.preventDefault();
                                onMove(module, 'dragEnd', e);
                            }}
                        >
                            <LineIcon name="grip" />
                        </button>
                        {rowActions && (
                            <ActionMenu
                                portal
                                label={t('moduleList.nodeActions', { index: index + 1 })}
                                actions={() => rowActions(module.id)}
                            />
                        )}
                    </div>
                </div>
                {this.wasOpen && (
                    <>
                        <SharedNotice document={document} reach={reach} />
                        <div className="i-editor">
                            <Editor
                                document={document}
                                id={module.id}
                                data={module.data}
                                namedInputKeys={namedInputKeys}
                                onChange={this.onEditorChange}
                                userData={userData || EMPTY_USER_DATA}
                            />
                        </div>
                        <div
                            className="i-footer"
                            role="group"
                            aria-label={t('moduleList.connections')}
                        >
                            <ModuleSends
                                document={document}
                                sends={module.sends}
                                onChange={this.onSendsChange}
                            />
                            <ModuleNamedSends
                                document={document}
                                namedSends={module.namedSends}
                                onChange={this.onNamedSendsChange}
                            />
                        </div>
                    </>
                )}
            </div>
        );
    }
}

namespace ModuleItem {
    export interface Props {
        document: Document;
        index: number;
        moduleCount: number;
        targetsKey: string;
        /** The parts it ends up in, as comma-separated indices. */
        reach: string;
        /** Left out of the list by its scope. */
        isHidden: boolean;
        isOpen: boolean;
        onOpenChange: (id: ModuleId, open: boolean) => void;
        /** Follows a connection to another node. */
        onGoTo: (id: ModuleId) => void;
        module: AnyModule;
        namedInputKeys: Set<string>;
        onSelect: (id: ModuleId) => void;
        onChange: (m: AnyModule) => void;
        onMove: (module: AnyModule, action: string, data: any) => void;
        offsetTop: number;
        translateY: number;
        isFocusedMove: boolean;
        isBeingDragged: boolean;
        isDraggingAny: boolean;
        isSelected: boolean;
        isSendingToSelected: boolean;
        isReceivingSelected: boolean;
        isExamined: boolean;
        onStopExamining: () => void;
        rowActions?: (id: ModuleId) => MenuEntry[];
        onMenu: (id: ModuleId, at: [number, number]) => void;
        userData?: UserData;
        t: ReturnType<typeof useI18n>['t'];
    }
}

function ModuleTitle({ document, module }: { document: Document; module: AnyModule }) {
    const { t } = useI18n();
    const target = useSiteTarget();
    const partLabel = target.plugin?.partLabelKey
        ? t(target.plugin.partLabelKey)
        : target.plugin?.partLabel ?? t('moduleList.partLabel');
    const description =
        moduleInstanceDescription(module.plugin.id, module.data, t) ??
        moduleDescription(document, module, partLabel, t);
    return (
        <>
            <span className="i-display-title">{module.title || description}</span>
            {module.title && <span className="shell-tag i-description">{description}</span>}
        </>
    );
}

/** Names parts, by index, in the open site's words: "chapters 2 and 4". */
function usePartNames(): (indices: readonly number[], total: number) => string | null {
    const { t, locale } = useI18n();
    const { plugin } = useSiteTarget();
    const key = plugin?.partLabelKey;
    const label = key ? t(key) : plugin?.partLabel ?? t('moduleList.partLabel');
    return (indices, total) => partList(indices, total, { label, key }, t, locale);
}

/** Where a folded row's output goes: "to chapter 2", "to 5 Phone", or a list of several. */
function SendsSummary({
    document,
    module,
    onGoTo,
}: {
    document: Document;
    module: AnyModule;
    onGoTo: (id: ModuleId) => void;
}) {
    const { t } = useI18n();
    const target = useSiteTarget();
    const label = target.plugin?.partLabelKey
        ? t(target.plugin.partLabelKey)
        : target.plugin?.partLabel ?? t('moduleList.partLabel');
    const nameParts = usePartNames();
    const button = useRef<HTMLButtonElement>(null);
    const [open, setOpen] = useState(false);
    const titleOf = (id: ModuleId) => {
        const mod = document.findModule(id)!;
        return (
            mod.title ||
            moduleInstanceDescription(mod.plugin.id, mod.data, t) ||
            moduleDescription(document, mod, label, t)
        );
    };
    const { nodes, parts } = destinations(document, module.id, titleOf);
    const partNames = nameParts(parts, document.parts.length);

    if (!nodes.length) {
        return (
            <span className={'shell-tag i-sends-to' + (partNames ? '' : ' is-none')}>
                {partNames
                    ? t('moduleList.sendsTo.to', { target: partNames })
                    : t('moduleList.sendsTo.none')}
            </span>
        );
    }
    const name = ({ index, title }: Destination) => `${index! + 1} ${title}`;
    const nodeSummary =
        nodes.length === 1
            ? t('moduleList.sendsTo.oneNode')
            : t('moduleList.sendsTo.manyNodes', { count: nodes.length });
    const summary =
        nodes.length === 1 && !partNames
            ? name(nodes[0])
            : partNames
            ? t('moduleList.sendsTo.nodesAndParts', { nodes: nodeSummary, parts: partNames })
            : nodeSummary;
    const listsNodes = nodes.length > 1 || !!partNames;
    return (
        <>
            <button
                ref={button}
                type="button"
                className={'shell-tag i-sends-to' + (listsNodes ? ' has-list' : '')}
                title={
                    listsNodes ? undefined : t('moduleList.sendsTo.goTo', { name: name(nodes[0]) })
                }
                aria-haspopup={listsNodes ? 'dialog' : undefined}
                aria-expanded={listsNodes ? open : undefined}
                onPointerDown={(event) => event.stopPropagation()}
                onClick={() => (listsNodes ? setOpen(true) : onGoTo(nodes[0].id))}
            >
                {t('moduleList.sendsTo.to', { target: summary })}
            </button>
            {listsNodes && (
                <DirPopover
                    portal
                    label={t('moduleList.sendsTo.label')}
                    shade={false}
                    anchor={button.current}
                    anchorBias="below"
                    open={open}
                    onClose={() => setOpen(false)}
                >
                    <ul className="sends-to-list">
                        {nodes.map((node) => (
                            <li key={node.id}>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setOpen(false);
                                        onGoTo(node.id);
                                    }}
                                >
                                    <span className="i-index">{node.index! + 1}</span>
                                    <span className="i-name">{node.title}</span>
                                    {node.as.some((as) => as) && (
                                        <span className="shell-tag">
                                            {t('moduleList.sendsTo.as', {
                                                names: node.as.filter((as) => as).join(', '),
                                            })}
                                        </span>
                                    )}
                                </button>
                            </li>
                        ))}
                        {partNames && (
                            <li className="i-parts">
                                {t('moduleList.sendsTo.andParts', { parts: partNames })}
                            </li>
                        )}
                    </ul>
                </DirPopover>
            )}
        </>
    );
}

/** Shown on a node that ends up in several parts, before someone edits it for just one. */
function SharedNotice({ document, reach }: { document: Document; reach: string }) {
    const { t } = useI18n();
    const nameParts = usePartNames();
    const parts = reach ? reach.split(',').map(Number) : [];
    if (parts.length < 2) return null;
    const names = nameParts(parts, document.parts.length) ?? '';
    return (
        <p className="i-shared" role="note">
            <LineIcon name="nodes" />
            <span>
                {parts.length === 2
                    ? t('moduleList.sharedNotice.both', { parts: names })
                    : t('moduleList.sharedNotice.all', { parts: names })}
            </span>
        </p>
    );
}

function ModuleSends({ document, sends, onChange }: ModuleSends.Props) {
    const { t } = useI18n();
    const target = useSiteTarget();
    const partLabel = target.plugin?.partLabel ?? t('moduleList.partLabel');
    const displayPartLabel = target.plugin?.partLabelKey
        ? t(target.plugin.partLabelKey)
        : partLabel;
    const makeModuleSelect = (
        key: string,
        value: ModuleId | null,
        onChange: (v: ModuleId) => void
    ) => {
        return (
            <Select
                narrow
                className="send-target"
                key={key}
                value={value || ''}
                onChange={(e) => onChange((e.target as HTMLSelectElement).value)}
            >
                <option value="" aria-label={t('moduleList.noTarget')}>
                    —
                </option>
                {document.modules
                    .map((mod, i) => {
                        if (!mod.plugin.acceptsInputs) return null;

                        const label = `${i + 1}. ${
                            mod.title || moduleDescription(document, mod, partLabel, t)
                        }`;
                        return (
                            <option key={i} value={mod.id}>
                                {label}
                            </option>
                        );
                    })
                    .filter((x) => x)}
                {document.parts.map((part, i) => (
                    <option key={part.id} value={part.outputId}>
                        {document.parts.length > 1
                            ? `${displayPartLabel} ${i + 1}${part.title ? `: ${part.title}` : ''}`
                            : t('moduleList.output')}
                    </option>
                ))}
            </Select>
        );
    };

    return (
        <div className="i-sends">
            <div className="i-label">{t('moduleList.sendTo')}</div>
            <ul className="i-list">
                {sends.map((target, i) => (
                    <li key={i} className="i-send-target">
                        {makeModuleSelect(i.toString(), target, (newTarget) => {
                            const newSends = sends.slice();
                            if (newTarget) newSends[i] = newTarget;
                            else newSends.splice(i, 1);
                            onChange(newSends);
                        })}
                    </li>
                ))}
                <li className="i-send-target is-new-target">
                    {makeModuleSelect(
                        (sends.length + 1).toString(),
                        null,
                        (newTarget) => newTarget && onChange(sends.concat([newTarget]))
                    )}
                </li>
            </ul>
        </div>
    );
}

namespace ModuleSends {
    export interface Props {
        document: Document;
        sends: ModuleId[];
        onChange: (v: ModuleId[]) => void;
    }
}

function ModuleNamedSends({ document, namedSends, onChange }: ModuleNamedSends.Props) {
    const { t } = useI18n();
    const partLabel = useSiteTarget().plugin?.partLabel ?? t('moduleList.partLabel');
    const makeModuleSelect = (
        key: string,
        value: ModuleId | null,
        onChange: (v: ModuleId) => void
    ) => {
        return (
            <Select
                narrow
                className="send-target"
                key={key}
                value={value || ''}
                onChange={(e) => onChange((e.target as HTMLSelectElement).value)}
            >
                <option value="" aria-label={t('moduleList.noTarget')}>
                    —
                </option>
                {document.modules
                    .map((mod, i) => {
                        if (!mod.plugin.acceptsNamedInputs) return null;

                        const label = `${i + 1}. ${
                            mod.title || moduleDescription(document, mod, partLabel, t)
                        }`;
                        return (
                            <option key={i} value={mod.id}>
                                {label}
                            </option>
                        );
                    })
                    .filter((x) => x)}
            </Select>
        );
    };

    // FIXME: this is super hacky and bad
    return (
        <div className={'i-sends is-named-sends' + (namedSends.size ? ' has-sends' : '')}>
            <div className="i-label">{t('moduleList.provideTo')}</div>
            <ul className="i-list">
                {[...namedSends.keys()].map((target, i) => (
                    <li key={i} className="i-send-target">
                        {makeModuleSelect(i.toString(), target, (newTarget) => {
                            const newSends = new Map(namedSends);
                            if (newTarget) {
                                const value = newSends.get(target)!;
                                newSends.set(newTarget, value);
                            }
                            newSends.delete(target);
                            onChange(newSends);
                        })}{' '}
                        {t('moduleList.as')}{' '}
                        <TextField
                            narrow
                            value={[...namedSends.get(target)!][0]}
                            onChange={(value) => {
                                const newSends = new Map(namedSends);
                                newSends.set(target, new Set([value]));
                                onChange(newSends);
                            }}
                        />
                    </li>
                ))}
                <li className="i-send-target is-new-target">
                    {makeModuleSelect((namedSends.size + 1).toString(), null, (newTarget) => {
                        if (newTarget) {
                            const newSends = new Map(namedSends);
                            newSends.set(newTarget, new Set());
                            onChange(newSends);
                        }
                    })}
                    <span className="text-field-placeholder" />
                </li>
            </ul>
        </div>
    );
}

namespace ModuleNamedSends {
    export interface Props {
        document: Document;
        namedSends: NamedSends;
        onChange: (v: NamedSends) => void;
    }
}
