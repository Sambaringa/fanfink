import React, { createRef, RefObject, PureComponent, useState, useRef, useEffect } from 'react';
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
} from '../../document';
import { AnimationController, Spring } from '../../uikit/frame-animation';
import { shouldReduceMotion } from '../../uikit/animation';
import { ModulePicker } from './module-picker';
import { GroupFile } from '../../storage/group-file';
import './module-list.css';
import { TextField } from '../../uikit/text-field';
import { EditIcon } from './icons';
import { useSiteTarget } from '../../targets/context';
import { useI18n } from '../../i18n';
import { moduleTitle, moduleInstanceDescription } from '../../plugins';
import { Select } from '../../uikit/select';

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
    userData?: Map<ModuleId, UserData>;
}

export type ModuleListHandle = ModuleListInner;

export const ModuleList = React.forwardRef<ModuleListInner, ModuleListProps>(
    function ModuleList(props, ref) {
        const { t } = useI18n();
        return <ModuleListInner {...props} t={t} ref={ref} />;
    }
);

class ModuleListInner extends PureComponent<
    ModuleListProps & { t: ReturnType<typeof useI18n>['t'] },
    ModuleListState
> {
    state = {
        selection: NONE_SELECTION,
        focusedMove: null,
        moveDragging: null,
    };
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

    /** Unfolds a module's editor, scrolls it into view and puts the cursor in it. */
    reveal(id: ModuleId) {
        const item = this.listItems.get(id)?.ref.current;
        if (!item) return;
        item.setState({ collapsed: false }, () => {
            const node = item.node.current;
            // a jump the author asked for: no animation, which a busy or hidden page can drop
            node?.scrollIntoView?.({ block: 'start' });
            node?.querySelector<HTMLElement>(
                '.i-editor .cm-content, .i-editor textarea, .i-editor [contenteditable="true"]'
            )?.focus({ preventScroll: true });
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
        this.props.onSelect(id);
    };

    handleChange = (module: AnyModule) => {
        this.props.document.insertModule(module);
    };

    handleRemove = (id: ModuleId) => {
        this.props.document.removeModule(id);
    };

    layoutItems(didResize = false) {
        if (this.state.moveDragging) return;
        let shouldUpdate = false;
        let y = 0;

        const prevHeight = this.listHeight;
        this.listHeight = 0;

        for (const module of this.props.document.modules) {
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
        for (const item of this.listItems.values()) {
            if (reducedMotion) item.position.value = item.position.target;
            isDone = item.position.update(dt) && isDone;
        }
        this.forceUpdate();
        return isDone;
    }

    onModuleMove = (module: AnyModule, i: number, action: string, data: any) => {
        const { document } = this.props;

        if (action === 'focus') {
            this.setState({ focusedMove: module.id });
        } else if (action === 'blur') {
            if (this.state.focusedMove === module.id) {
                this.setState({ focusedMove: null });
            }
        } else if (action === 'delta') {
            const delta: number = data;
            if (i + delta < 0) return;
            if (i + delta >= document.modules.length) return;

            const modules = document.modules.slice();
            const tmp = modules[i + delta];
            modules[i + delta] = module;
            modules[i] = tmp;

            const tmpTop = this.listItems.get(module.id)!.offsetTop;
            this.listItems.get(module.id)!.offsetTop = this.listItems.get(tmp.id)!.offsetTop;
            this.listItems.get(tmp.id)!.offsetTop = tmpTop;

            document.pushModulesState(modules, { type: ChangeType.RearrangeModules });
        } else if (action === 'dragStart') {
            const moduleItem = this.listItems.get(module.id)!;
            const moveButton = moduleItem.ref.current!.moveButton.current!;
            moveButton.setPointerCapture(data.pointerId);

            const moduleTop = moduleItem.offsetTop;
            let precedingHeight = 0;

            const modules = this.props.document.modules;
            const itemHeights = new Map<ModuleId, number>();
            for (let j = 0; j < modules.length; j++) {
                const m = modules[j];
                const li = this.listItems.get(m.id)!;
                const headerHeight = li.ref.current?.header?.current?.offsetHeight || 0;
                const borderHeight = 2;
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
                const modules = this.props.document.modules;

                const listPos = data.clientY + state.pointerOffset - state.topOffset;
                let insertionPos = 0;
                {
                    let y = 0;
                    for (let j = 0; j < modules.length; j++) {
                        const height = state.itemHeights.get(modules[j].id)!;
                        if (listPos < y + height / 2) {
                            insertionPos = j;
                            break;
                        }
                        y += height;
                    }
                }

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
                const modules = this.props.document.modules;

                const [moveButton, pointerId] = state.pointerCapture;
                moveButton.releasePointerCapture(pointerId);
                this.setState({ moveDragging: null }, () => {
                    this.animCtrl.add(this);
                });

                const listPos = data.clientY + state.pointerOffset - state.topOffset;
                let insertionPos = 0;
                {
                    let y = 0;
                    for (let j = 0; j < modules.length; j++) {
                        const height = state.itemHeights.get(modules[j].id)!;
                        if (listPos < y + height / 2) {
                            insertionPos = j;
                            break;
                        }
                        y += height;
                    }
                }

                if (insertionPos !== i) {
                    const newModules = modules.slice();
                    newModules.splice(i, 1);
                    newModules.splice(insertionPos, 0, module);
                    document.pushModulesState(newModules, { type: ChangeType.RearrangeModules });
                }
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

        // Собираем именованные входы по целевым модулям за один проход.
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

        // Ключ меняется при изменении названий, порядка или структуры модулей и частей.
        const targetsKey =
            document.modules
                .map((module) =>
                    String(module.id) + '\0' +
                    String(module.title) + '\0' +
                    module.plugin.id + '\0' +
                    module.plugin.description(module.data)
                )
                .join('\x01') +
            '\x02' +
            document.parts
                .map((part) => String(part.id) + '\0' + String(part.title))
                .join('\x01') +
            '\x02' +
            document.sharedStylesReach().length;

        const { selection, focusedMove, moveDragging } = this.state;
        const draggingModule = (moveDragging as ModDraggingState | null)?.module ?? null;
        const isDraggingAny = !!moveDragging;
        const moduleCount = document.modules.length;

        return (
            <div className="module-list-container" aria-label={this.props.t('moduleList.ariaLabel')}>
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
                                isSelected={selection.selected === module.id}
                                isSendingToSelected={selection.inputs.includes(module.id)}
                                isReceivingSelected={selection.sends.includes(module.id)}
                                document={document}
                                module={module}
                                namedInputKeys={getNamedInputKeys(module.id)}
                                onSelect={this.handleSelect}
                                onChange={this.handleChange}
                                onMove={this.onModuleMove}
                                offsetTop={offsetTop}
                                translateY={translateY}
                                isFocusedMove={focusedMove === module.id}
                                isBeingDragged={draggingModule === module.id}
                                isDraggingAny={isDraggingAny}
                                onRemove={this.handleRemove}
                                userData={this.props.userData?.get(module.id)}
                                t={this.props.t}
                            />
                        );
                    })}
                    <AddModule
                        onAdd={(module) => {
                            document.insertModule(module);
                        }}
                        onAddGroup={async (file) => {
                            const group = await document.insertGroupFile(file);
                            this.props.onSelect(group.moduleIds[0]);
                        }}
                    />
                </div>
            </div>
        );
    }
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
    const button = useRef<HTMLElement>();

    return (
        <div className="add-module">
            <button
                ref={button as any}
                onClick={() => setOpen(true)}
                aria-label={t('moduleList.add')}
            />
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
        </div>
    );
}

class ModuleItem extends PureComponent<ModuleItem.Props> {
    state = {
        // Reusable renderer groups start folded, leaving the writing input visible.
        collapsed:
            this.props.document.groups.some((group) =>
                group.moduleIds.includes(this.props.module.id)
            ) &&
            (this.props.module.plugin.id.startsWith('source.svelte') ||
                this.props.module.plugin.id === 'source.script' ||
                ['javascript', 'typescript'].includes(
                    (this.props.module.data as { language?: string }).language ?? ''
                )),
    };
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

    onRemoveClick = () => {
        this.props.onRemove(this.props.module.id);
    };

    onMoveKeyDown = (e: React.KeyboardEvent) => {
        const { module, index, onMove } = this.props;

        if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
            e.preventDefault();
            onMove(module, index, 'delta', -1);
        } else if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
            e.preventDefault();
            onMove(module, index, 'delta', 1);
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
            onChange,
            onMove,
            offsetTop,
            translateY,
            isSelected,
            isSendingToSelected,
            isReceivingSelected,
            isBeingDragged,
            isDraggingAny,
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
        if (this.state.collapsed || isDraggingAny) className += ' is-collapsed';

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
            >
                <div className="i-header" ref={this.header} role="group" aria-label={t('moduleList.header')}>
                    <div className="i-title">
                        <button
                            className="i-remove"
                            onClick={this.onRemoveClick}
                            aria-label={t('moduleList.remove')}
                        />
                        <span className="i-label" id={this.labelNodeId}>
                            <span className="i-index">{index + 1}</span>
                            <ModuleTitle
                                document={this.props.document}
                                module={module}
                                onChange={onChange}
                            />
                        </span>
                    </div>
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
                            onFocus={() => onMove(module, index, 'focus', null)}
                            onBlur={() => onMove(module, index, 'blur', null)}
                            onKeyDown={this.onMoveKeyDown}
                            onTouchStart={(e) => {
                                e.preventDefault();
                            }}
                            onPointerDown={(e) => {
                                e.preventDefault();
                                onMove(module, index, 'dragStart', e);
                            }}
                            onPointerMove={(e) => {
                                e.preventDefault();
                                onMove(module, index, 'maybeDragMove', e);
                            }}
                            onPointerUp={(e) => {
                                e.preventDefault();
                                onMove(module, index, 'dragEnd', e);
                            }}
                        >
                            <span className="i-drag-icon">
                                <span className="i-line"></span>
                                <span className="i-line"></span>
                                <span className="i-line"></span>
                            </span>
                        </button>
                        <button
                            className="i-collapse-button"
                            aria-expanded={!this.state.collapsed}
                            aria-controls={this.nodeId}
                            aria-label={t('moduleList.showContents')}
                            onClick={() => this.setState({ collapsed: !this.state.collapsed })}
                        >
                            {this.state.collapsed ? '▶' : '▼'}
                        </button>
                    </div>
                </div>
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
        module: AnyModule;
        namedInputKeys: Set<string>;
        onSelect: (id: ModuleId) => void;
        onChange: (module: AnyModule) => void;
        onMove: (module: AnyModule, index: number, action: string, data: any) => void;
        offsetTop: number;
        translateY: number;
        isFocusedMove: boolean;
        isBeingDragged: boolean;
        isDraggingAny: boolean;
        onRemove: (id: ModuleId) => void;
        isSelected: boolean;
        isSendingToSelected: boolean;
        isReceivingSelected: boolean;
        userData?: UserData;
        t: ReturnType<typeof useI18n>['t'];
    }
}

function ModuleTitle({
    document,
    module,
    onChange,
}: {
    document: Document;
    module: AnyModule;
    onChange: (m: AnyModule) => void;
}) {
    const [editing, setEditing] = useState(false);
    const { t } = useI18n();
    const partLabel = useSiteTarget().plugin?.partLabel ?? t('moduleList.partLabel');

    const description = moduleDescription(document, module, partLabel, t);

    const displayTitle =
        moduleInstanceDescription(module.plugin.id, module.data, t) ??
        (module.id === document.sharedStylesModuleId || module.plugin.id === 'source.text'
            ? description
            : moduleTitle(module.plugin.id, t));

    const textField = useRef<TextField>(null);
    useEffect(() => {
        if (textField.current) {
            textField.current.focus();
            textField.current.input.current?.select();
        }
    }, [textField.current]);

    if (editing) {
        return (
            <TextField
                ref={textField}
                className="i-title is-editing"
                placeholder={displayTitle}
                value={module.title}
                onChange={(title) => {
                    const m = module.shallowClone();
                    m.title = title;
                    onChange(m);
                }}
                onKeyDown={(e) => {
                    if (e.key === 'Escape' || e.key === 'Enter') e.currentTarget.blur();
                }}
                onBlur={() => {
                    if (module.title.trim() !== module.title) {
                        const m = module.shallowClone();
                        m.title = m.title.trim();
                        onChange(m);
                    }
                    setEditing(false);
                }}
            />
        );
    }

    if (module.title) {
        return (
            <div className="i-title has-custom is-static">
                <div className="i-display-title" onClick={() => setEditing(true)}>
                    {module.title}
                    <button className="i-edit-icon" aria-label={t('moduleList.editName')}>
                        <EditIcon />
                    </button>
                </div>
                <div className="i-description">{description}</div>
            </div>
        );
    }

    return (
        <div className="i-title is-static">
            <div className="i-display-title" onClick={() => setEditing(true)}>
                {displayTitle}
                <button className="i-edit-icon" aria-label={t('moduleList.editName')}>
                    <EditIcon />
                </button>
            </div>
        </div>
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
                        })}
                        {' '}{t('moduleList.as')}{' '}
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
