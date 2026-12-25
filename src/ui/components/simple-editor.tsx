import { useEffect, useMemo, useRef, useState } from 'react';
import { lowerLabel, useI18n } from '../../i18n';
import {
    AnyModule,
    Document,
    instantiateGroupFile,
    JsonValue,
    Module,
    ModuleGroup,
    ModuleId,
    ModulePlugin,
    ModulePluginProps,
    moduleDescription,
    UserData,
} from '../../document';
import {
    isTransformModule,
    itemKey,
    LinearItem,
    LinearOrderError,
    managedModuleIds,
} from '../../linear';
import { MODULES, moduleInstanceDescription } from '../../plugins';
import { SettingsForm } from '../../plugins/source/settings';
import type { SettingsData } from '../../plugins/source/settings-values';
import { useExamples } from '../../groups/use-examples';
import { listLibraryGroups } from '../../storage/group-library';
import { GroupFile } from '../../storage/group-file';
import { DirPopover } from '../../uikit/dir-popover';
import { useSiteTarget } from '../../targets/context';
import { showAlert, showConfirm } from '../dialogs';
import { setEditorView } from '../editor-view';
import { focusEditor, useFocusWhenShown } from '../focus-when-shown';
import { ActionMenu, MenuAction } from './action-menu';
import { EditIcon, LineIcon } from './icons';
import { TextField } from '../../uikit/text-field';
import { ModulePicker } from './module-picker';
import { PartPicker } from './part-picker';
import './simple-editor.css';
type Translate = ReturnType<typeof useI18n>['t'];
/**
 * The Split view's sections: the selected part as a list of items, top to bottom, with the
 * wiring following from the order (see `linear.ts`). Works it can't show as a list get a notice
 * and a way into the nodes view instead.
 */
export function SimpleEditor({ document, partId, onSelectPart, userData }: SimpleEditor.Props) {
    const { t, locale } = useI18n();
    const target = useSiteTarget();
    const label = target.plugin?.partLabel ?? t('simpleEditor.partLabel');
    const displayLabel = target.plugin?.partLabelKey ? t(target.plugin.partLabelKey) : label;
    const lower = lowerLabel(displayLabel, locale);
    const part = document.findPart(partId ?? '') ?? document.parts[0];
    const partIndex = document.parts.indexOf(part);
    const result = document.linear;

    if (!('layout' in result)) {
        const reasonModule = result.reason.nameModuleId
            ? document.findModule(result.reason.nameModuleId)
            : undefined;

        const reasonValues = result.reason.nameModuleId
            ? {
                  ...result.reason.values,
                  module: reasonModule ? moduleName(reasonModule, t) : '',
              }
            : result.reason.values;
        return (
            <section className="simple-editor" aria-label={t('simpleEditor.sections')}>
                <header className="pane-header">
                    <h2 className="i-heading">{t('simpleEditor.sections')}</h2>
                    <PartPicker document={document} selected={part} onSelectPart={onSelectPart} />
                </header>
                <div className="i-notice">
                    <p>{t('simpleEditor.notice')}</p>
                    <p className="i-reason">{t(result.reason.key, reasonValues)}</p>
                    <button
                        className="shell-button is-primary"
                        onClick={() => setEditorView('nodes')}
                    >
                        {t('inlineChapter.openNodes')}
                    </button>
                </div>
            </section>
        );
    }

    const layout = result.layout;
    const items = layout.parts[part.id] ?? [];
    /** Applies changed lists (this part's and any others); explains an impossible order. */
    const apply = (lists: Record<string, LinearItem[]>, added?: Added) => {
        try {
            document.applyLinearLayout({ parts: { ...layout.parts, ...lists } }, added);
        } catch (error) {
            if (!(error instanceof LinearOrderError)) throw error;
            showAlert(t('simpleEditor.mirroredOrderError'), {
                title: t('simpleEditor.cannotPutThere'),
            });
        }
    };
    const setItems = (next: LinearItem[], added?: Added, other?: Record<string, LinearItem[]>) =>
        apply({ ...other, [part.id]: next }, added);

    /** The parts listing an item, by index. */
    const partsWith = (item: LinearItem) =>
        document.parts
            .map((p, j) => ({ p, j }))
            .filter(({ p }) =>
                (layout.parts[p.id] ?? []).some((other) => itemKey(other) === itemKey(item))
            );
    const isEffect = (item: LinearItem) => {
        const mod = item.kind === 'module' ? document.findModule(item.moduleId) : undefined;
        return !!mod && isTransformModule(mod);
    };

    const move = (index: number, to: number) => {
        const next = items.slice();
        const [item] = next.splice(index, 1);
        next.splice(to, 0, item);
        setItems(next);
    };
    const moveToPart = (index: number, partId: string) => {
        const next = items.slice();
        const [item] = next.splice(index, 1);
        setItems(next, undefined, { [partId]: [...(layout.parts[partId] ?? []), item] });
    };
    const mirrorTo = (item: LinearItem, partId: string) =>
        apply({ [partId]: [...(layout.parts[partId] ?? []), item] });
    /** Replaces a mirror in this part with its own copy, to edit separately. */
    const separate = async (index: number) => {
        const item = items[index];
        let copy: LinearItem;
        let added: Added;
        if (item.kind === 'module') {
            const original = document.findModule(item.moduleId)!;
            const mod = new Module(original.plugin, structuredClone(original.data));
            mod.title = original.title;
            copy = { kind: 'module', moduleId: mod.id };
            added = { modules: [mod] };
        } else {
            const { modules, group } = await instantiateGroupFile(
                document.groupFile(item.groupId)!
            );
            copy = { kind: 'block', groupId: group.id };
            added = { modules, groups: [group] };
        }
        setItems(
            items.map((other, i) => (i === index ? copy : other)),
            added
        );
    };
    const remove = async (index: number, name: string, mirrored: boolean) => {
        const message = mirrored
            ? t('simpleEditor.remove.confirmMirrored', { name, partLabel: lower })
            : t('simpleEditor.remove.confirm', { name, partLabel: lower });
        const yes = await showConfirm(message, {
            confirmLabel: t('simpleEditor.remove.confirmLabel'),
            danger: true,
        });
        if (yes) setItems(items.filter((_, i) => i !== index));
    };
    const add = (item: LinearItem, added?: Added) => setItems([...items, item], added);

    const pinned = pinnedModules(document, part.outputId, part.stylesModuleId);
    const partName = (i: number) => {
        const p = document.parts[i];
        return `${label} ${i + 1}${p.title ? `: ${p.title}` : ''}`;
    };
    const shortPartNames = (indices: number[]) =>
        t(indices.length > 1 ? 'simpleEditor.parts.many' : 'simpleEditor.parts.one', {
            label,
            numbers: indices.map((j) => j + 1).join(', '),
        });

    // Items in other parts that could be mirrored here, each once.
    const listedHere = new Set(items.map(itemKey));
    const elsewhere = new Map<string, { item: LinearItem; parts: number[] }>();
    document.parts.forEach((p, j) => {
        if (p.id === part.id) return;
        for (const item of layout.parts[p.id] ?? []) {
            const key = itemKey(item);
            if (listedHere.has(key) || isEffect(item)) continue;
            if (!elsewhere.has(key)) elsewhere.set(key, { item, parts: [] });
            elsewhere.get(key)!.parts.push(j);
        }
    });
    const mirrorChoices = [...elsewhere.values()].map(({ item, parts }) => ({
        title: itemName(document, item, t),
        description: t('simpleEditor.inParts', { parts: shortPartNames(parts) }),
        add: () => add(item),
    }));

    return (
        <section
            className="simple-editor"
            aria-label={t('simpleEditor.contents', { partName: partName(partIndex) })}
        >
            <header className="pane-header">
                <h2 className="i-heading">{t('simpleEditor.sections')}</h2>
                <PartPicker document={document} selected={part} onSelectPart={onSelectPart} />
                <span className="i-spacer" />
                <AddMenu
                    onAdd={add}
                    mirrorChoices={mirrorChoices}
                    buttonClassName="shell-button is-small"
                    anchorBias="below"
                    buttonLabel={
                        <>
                            <LineIcon name="plus" />
                            {t('simpleEditor.addSection')}
                        </>
                    }
                />
            </header>
            {items.length ? (
                <ItemList
                    document={document}
                    items={items}
                    userData={userData}
                    onMove={move}
                    onRename={(item, name) => {
                        if (item.kind === 'block') {
                            // A block keeps its name rather than having none.
                            if (name) document.renameGroup(item.groupId, name);
                            return;
                        }
                        const mod = document.findModule(item.moduleId)!.shallowClone();
                        mod.title = name;
                        document.insertModule(mod);
                    }}
                    sharing={(i) => {
                        const shared = partsWith(items[i]).filter(({ p }) => p.id !== part.id);
                        if (!shared.length) return null;
                        return {
                            label: lower,
                            others: shared.map(({ p, j }) => ({
                                number: j + 1,
                                open: () => onSelectPart(p.id),
                            })),
                            separate: () => separate(i),
                        };
                    }}
                    actions={(i, name) => {
                        const item = items[i];
                        const shown = new Set(partsWith(item).map(({ p }) => p.id));
                        const others = document.parts
                            .map((p, j) => ({ p, j }))
                            .filter(({ p }) => !shown.has(p.id));
                        const mirrored = shown.size > 1;
                        return [
                            ...(isEffect(item)
                                ? []
                                : others.map(({ p, j }) => ({
                                      label: t('simpleEditor.mirrorIn', { partName: partName(j) }),
                                      run: () => mirrorTo(item, p.id),
                                  }))),
                            ...others.map(({ p, j }) => ({
                                label: t('simpleEditor.moveTo', { partName: partName(j) }),
                                run: () => moveToPart(i, p.id),
                            })),
                            ...(mirrored
                                ? [
                                      {
                                          label: t('simpleEditor.makeSeparate'),
                                          run: () => separate(i),
                                      },
                                  ]
                                : []),
                            {
                                label: mirrored
                                    ? t('simpleEditor.removeFrom', { partLabel: lower })
                                    : t('simpleEditor.remove'),
                                danger: true,
                                run: () => remove(i, name, mirrored),
                            },
                        ];
                    }}
                />
            ) : (
                <p className="i-empty">{t('simpleEditor.empty', { partLabel: lower })}</p>
            )}
            {pinned.map((mod) => (
                <PinnedStyles
                    key={mod.id}
                    document={document}
                    module={mod}
                    partLabel={label}
                    userData={userData?.get(mod.id)}
                />
            ))}
        </section>
    );
}

/**
 * The part whose list shows a module, on its own or inside a block; the part on screen wins
 * when several do. Null when no list shows it (or the work can't be shown as lists).
 */
export function partListing(
    document: Document,
    moduleId: ModuleId,
    current: string | null
): string | null {
    const result = document.linear;
    if (!('layout' in result)) return null;
    const lists = (partId: string) =>
        (result.layout.parts[partId] ?? []).some((item) =>
            item.kind === 'module'
                ? item.moduleId === moduleId
                : !!document.findGroup(item.groupId)?.moduleIds.includes(moduleId)
        );
    if (current && lists(current)) return current;
    return document.parts.find((part) => lists(part.id))?.id ?? null;
}

/**
 * Unfolds the card holding a module, scrolls to it and puts the cursor in its editor, e.g.
 * from a preview error. False if the list under `root` has no card for it.
 */
export function revealSimpleItem(root: ParentNode, moduleId: ModuleId): boolean {
    const card = [...root.querySelectorAll<HTMLElement>('.simple-item[data-modules]')].find(
        (node) => node.dataset.modules!.split(' ').includes(moduleId)
    );
    if (!card) return false;
    card.querySelector<HTMLElement>('.i-collapse[aria-expanded="false"]')?.click();
    card.scrollIntoView?.({ block: 'start' });
    // after the card has unfolded
    setTimeout(() => {
        const body = card.querySelector<HTMLElement>('.i-body');
        if (body) focusEditor(body);
    });
    return true;
}

export namespace SimpleEditor {
    export interface Props {
        document: Document;
        partId: string | null;
        onSelectPart: (partId: string) => void;
        userData?: Map<ModuleId, UserData>;
    }
}

/** Managed styles that reach this part: "All chapters", an imported skin, its own styles. */
export function pinnedModules(doc: Document, outputId: ModuleId, stylesId: ModuleId | null) {
    const managed = managedModuleIds(doc.state);
    return doc.modules.filter(
        (mod) =>
            managed.has(mod.id) &&
            (mod.id === stylesId ||
                (mod.sends.includes(outputId) &&
                    !doc.parts.some((p) => p.stylesModuleId === mod.id)))
    );
}

export function itemName(doc: Document, item: LinearItem, t: Translate): string {
    if (item.kind === 'block') return doc.findGroup(item.groupId)?.title ?? t('itemKinds.block');
    const mod = doc.findModule(item.moduleId);
    return mod ? moduleName(mod, t) : t('itemKinds.module');
}

function moduleName(mod: AnyModule, t: Translate): string {
    return mod.title || defaultName(mod, t);
}

/** What a module is called when it has no title of its own. */
function defaultName(mod: AnyModule, t: Translate): string {
    if (mod.plugin.id === 'source.shared-styles') {
        return t('sharedStyles.allChapters');
    }

    if (mod.plugin.id === 'source.text') {
        const language = (mod.data as { language?: string }).language;

        if (language === 'css') return t('moduleDefaults.styles');
        if (language === 'html' || language === 'html-contenteditable' || language === 'text') {
            return t('moduleDefaults.text');
        }
    }

    return (
        moduleInstanceDescription(mod.plugin.id, mod.data, t) ?? mod.plugin.description(mod.data)
    );
}

function kindLabel(doc: Document, item: LinearItem, t: Translate): string {
    if (item.kind === 'block') return t('itemKinds.block');

    const mod = doc.findModule(item.moduleId);
    if (!mod) return '';

    if (mod.plugin.id === 'source.shared-styles') {
        return t('sharedStyles.allChapters');
    }

    if (isTransformModule(mod)) return t('itemKinds.effect');

    const moduleKindKeys: Record<string, string> = {
        'source.text': 'itemKinds.text',
        'source.settings': 'itemKinds.settings',
        'source.lesscss': 'itemKinds.lesscss',
        'source.sass': 'itemKinds.sass',
        'source.sass-module': 'itemKinds.sassModule',
        'source.svelte': 'itemKinds.svelte',
        'source.svelte-component': 'itemKinds.svelteComponent',
        'source.file-data': 'itemKinds.fileData',
        'source.file-data-url': 'itemKinds.fileDataUrl',
        'source.external-url-data': 'itemKinds.externalUrlData',
        'transform.style-inliner': 'itemKinds.styleInliner',
        'transform.svg-to-background': 'itemKinds.svgToBackground',
        'transform.svgo': 'itemKinds.svgo',
        'transform.to-data-url': 'itemKinds.toDataUrl',
        'transform.to-blob': 'itemKinds.toBlob',
    };

    const key = moduleKindKeys[mod.plugin.id];
    if (key) return t(key);

    return Object.hasOwn(MODULES, mod.plugin.id) ? MODULES[mod.plugin.id].title : '';
}

/** A module's own editor, as its plugin draws it. */
export function ModuleEditor({
    document,
    module,
    userData,
}: {
    document: Document;
    module: AnyModule;
    userData?: UserData;
}) {
    const Editor = module.plugin.component as React.FunctionComponent<ModulePluginProps<JsonValue>>;
    return (
        <Editor
            document={document}
            id={module.id}
            data={module.data}
            namedInputKeys={new Set(document.findModuleInputIds(module.id).namedInputs.keys())}
            onChange={(data) => {
                const mod = module.shallowClone();
                mod.data = data;
                document.insertModule(mod);
            }}
            userData={userData ?? {}}
        />
    );
}

interface DragState {
    index: number;
    startY: number;
    dy: number;
    /** Each card's height folded to its header, and the gap between cards. */
    heights: number[];
    gap: number;
    /** Moves the folded list so the dragged card stays under the pointer. */
    shift: number;
    /** The list's height before folding, kept so nothing below it jumps. */
    listHeight: number;
}

/** Where the dragged card would land, and how far each folded card moves for that order. */
function dragLayout({ index, heights, gap, dy }: DragState) {
    const tops: number[] = [];
    let y = 0;
    for (const h of heights) {
        tops.push(y);
        y += h + gap;
    }
    const center = tops[index] + dy + heights[index] / 2;
    const order = heights.map((_, k) => k).filter((k) => k !== index);
    let insertion = order.length;
    y = 0;
    for (let n = 0; n < order.length; n++) {
        if (center < y + heights[order[n]] / 2) {
            insertion = n;
            break;
        }
        y += heights[order[n]] + gap;
    }
    order.splice(insertion, 0, index);
    const offsets = new Map<number, number>();
    y = 0;
    for (const k of order) {
        offsets.set(k, y - tops[k]);
        y += heights[k] + gap;
    }
    return { insertion, offsets };
}

/**
 * The part's items. Drag a card's handle to move it (the cards fold to their headers while
 * dragging, as in the nodes view's list), or focus the handle and use the arrow keys.
 */
function ItemList({
    document,
    items,
    userData,
    onMove,
    onRename,
    sharing,
    actions,
}: {
    document: Document;
    items: LinearItem[];
    userData?: Map<ModuleId, UserData>;
    onMove: (from: number, to: number) => void;
    onRename: (item: LinearItem, name: string) => void;
    /** The other parts listing an item, or null when only this one does. */
    sharing: (index: number) => Sharing | null;
    actions: (index: number, name: string) => MenuAction[];
}) {
    const list = useRef<HTMLOListElement>(null);
    const [drag, setDrag] = useState<DragState | null>(null);
    const [focusKey, setFocusKey] = useState<string | null>(null);
    const { t } = useI18n();

    // Moving a card moves its handle in the page, which drops focus; put it back.
    useEffect(() => {
        if (!focusKey) return;
        list.current
            ?.querySelector<HTMLElement>(`[data-key="${focusKey}"] .i-drag-handle`)
            ?.focus();
        setFocusKey(null);
    }, [focusKey, items]);

    const startDrag = (index: number, event: React.PointerEvent<HTMLButtonElement>) => {
        const ol = list.current;
        if (!ol || event.button !== 0) return;
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        const cards = [...ol.children] as HTMLElement[];
        const heights = cards.map(
            (li) => li.querySelector<HTMLElement>('.i-header')?.offsetHeight ?? 0
        );
        const gap = parseFloat(getComputedStyle(ol).rowGap) || 0;
        const top = cards[index].getBoundingClientRect().top - ol.getBoundingClientRect().top;
        const foldedTop = heights.slice(0, index).reduce((sum, h) => sum + h + gap, 0);
        updateDrag({
            index,
            startY: event.clientY,
            dy: 0,
            heights,
            gap,
            shift: top - foldedTop,
            listHeight: ol.offsetHeight,
        });
    };
    // Pointer events can arrive faster than renders, so they read the drag from a ref.
    const dragRef = useRef<DragState | null>(null);
    const updateDrag = (next: DragState | null) => {
        dragRef.current = next;
        setDrag(next);
    };
    const moveDrag = (clientY: number) => {
        const current = dragRef.current;
        if (current) updateDrag({ ...current, dy: clientY - current.startY });
    };
    const endDrag = (clientY: number, commit: boolean) => {
        const current = dragRef.current;
        if (!current) return;
        const { insertion } = dragLayout({ ...current, dy: clientY - current.startY });
        updateDrag(null);
        if (commit && insertion !== current.index) onMove(current.index, insertion);
    };

    const offsets = drag ? dragLayout(drag).offsets : null;

    return (
        <>
            <ol
                ref={list}
                className={'i-items' + (drag ? ' is-dragging' : '')}
                style={drag ? { height: drag.listHeight } : undefined}
            >
                {items.map((item, i) => {
                    const name = itemName(document, item, t);
                    const key = itemKey(item);
                    const offset = drag
                        ? drag.shift + (i === drag.index ? drag.dy : offsets!.get(i)!)
                        : 0;
                    return (
                        <li
                            key={key}
                            data-key={key}
                            className={drag?.index === i ? 'is-being-dragged' : undefined}
                            style={drag ? { transform: `translateY(${offset}px)` } : undefined}
                        >
                            <ItemCard
                                document={document}
                                item={item}
                                name={name}
                                folded={!!drag}
                                sharing={sharing(i)}
                                userData={userData}
                                controls={
                                    <>
                                        <button
                                            className="i-drag-handle"
                                            aria-label={t('itemList.move', { name })}
                                            title={t('itemList.dragTitle')}
                                            role="slider"
                                            aria-valuemin={1}
                                            aria-valuenow={i + 1}
                                            aria-valuemax={items.length}
                                            aria-valuetext={t('itemList.position', {
                                                current: i + 1,
                                                total: items.length,
                                            })}
                                            onKeyDown={(e) => {
                                                const delta = ['ArrowUp', 'ArrowLeft'].includes(
                                                    e.key
                                                )
                                                    ? -1
                                                    : ['ArrowDown', 'ArrowRight'].includes(e.key)
                                                    ? 1
                                                    : 0;
                                                if (!delta) return;
                                                e.preventDefault();
                                                const to = i + delta;
                                                if (to < 0 || to >= items.length) return;
                                                onMove(i, to);
                                                setFocusKey(key);
                                            }}
                                            onPointerDown={(e) => startDrag(i, e)}
                                            onPointerMove={(e) => moveDrag(e.clientY)}
                                            onPointerUp={(e) => endDrag(e.clientY, true)}
                                            onPointerCancel={(e) => endDrag(e.clientY, false)}
                                        >
                                            <LineIcon name="grip" />
                                        </button>
                                        <ActionMenu
                                            className="icon-button"
                                            label={t('itemList.actions', { name })}
                                            actions={actions(i, name)}
                                        />
                                    </>
                                }
                                onRename={(name) => onRename(item, name)}
                            />
                        </li>
                    );
                })}
            </ol>
        </>
    );
}

/**
 * A name edited in place, like module titles in the nodes view's list: click it (or its pencil)
 * for a text field; Enter or leaving the field keeps the edit, Escape drops it. `value` is the
 * custom name, empty when there is none; `fallback` is what shows then.
 */
function EditableName({
    value,
    fallback,
    onRename,
    className = '',
}: {
    value: string;
    fallback: string;
    onRename: (name: string) => void;
    className?: string;
}) {
    const [editing, setEditing] = useState(false);
    const [draft, setDraft] = useState(value);
    const cancelled = useRef(false);
    const field = useRef<TextField>(null);
    const { t } = useI18n();
    useEffect(() => {
        if (!editing) return;
        field.current?.focus();
        field.current?.input.current?.select();
    }, [editing]);

    const shown = value || fallback;
    if (editing) {
        return (
            <TextField
                ref={field}
                className={'i-name-field ' + className}
                aria-label={t('editableName.ariaLabel')}
                placeholder={fallback}
                value={draft}
                onChange={setDraft}
                onKeyDown={(e) => {
                    if (e.key === 'Escape') cancelled.current = true;
                    if (e.key === 'Escape' || e.key === 'Enter') e.currentTarget.blur();
                }}
                onBlur={() => {
                    if (!cancelled.current && draft.trim() !== value) onRename(draft.trim());
                    setEditing(false);
                }}
            />
        );
    }
    const start = (e: React.MouseEvent) => {
        e.stopPropagation();
        cancelled.current = false;
        setDraft(value);
        setEditing(true);
    };
    return (
        <span className={'i-editable-name ' + className} onClick={start}>
            <span className="i-name-text">{shown}</span>
            <button
                className="i-edit-icon"
                aria-label={t('editableName.rename', { name: shown })}
                onClick={start}
            >
                <EditIcon />
            </button>
        </span>
    );
}

function ItemCard({
    document,
    item,
    name,
    controls,
    onRename,
    sharing = null,
    folded = false,
    userData,
}: {
    document: Document;
    item: LinearItem;
    name: string;
    controls: React.ReactNode;
    onRename: (name: string) => void;
    sharing?: Sharing | null;
    /** Shows only the header, as while dragging. */
    folded?: boolean;
    userData?: Map<ModuleId, UserData>;
}) {
    const [open, setOpen] = useState(true);
    const bodyId = useMemo(() => 'simple-item-' + Math.random().toString(36).slice(2), []);
    const mod = item.kind === 'module' ? document.findModule(item.moduleId) : undefined;
    const group = item.kind === 'block' ? document.findGroup(item.groupId) : undefined;
    const { t } = useI18n();
    const transform = mod && isTransformModule(mod);
    const kind = kindLabel(document, item, t);

    return (
        <article
            className={'simple-item' + (transform ? ' is-effect' : '')}
            aria-label={name}
            data-modules={(mod ? [mod.id] : group?.moduleIds ?? []).join(' ')}
        >
            <header className="i-header">
                <button
                    className="i-collapse"
                    aria-expanded={open}
                    aria-controls={bodyId}
                    aria-label={open ? t('itemCard.hide', { name }) : t('itemCard.show', { name })}
                    onClick={() => setOpen(!open)}
                >
                    <LineIcon name={open ? 'down' : 'right'} />
                </button>
                <div className="i-title">
                    <EditableName
                        className="i-name"
                        value={item.kind === 'block' ? group?.title ?? '' : mod?.title ?? ''}
                        fallback={
                            item.kind === 'block'
                                ? t('itemKinds.block')
                                : mod
                                ? defaultName(mod, t)
                                : name
                        }
                        onRename={onRename}
                    />
                    {kind && kind !== name ? <span className="i-kind">{kind}</span> : null}
                    {sharing && !folded ? <SharedWith sharing={sharing} /> : null}
                </div>
                <div className="i-controls">{controls}</div>
            </header>
            {transform && !folded ? (
                <p className="i-effect-note">{t('itemCard.effectNote')}</p>
            ) : null}
            <div className="i-body" id={bodyId} hidden={!open || folded}>
                {mod ? (
                    <ModuleEditor
                        document={document}
                        module={mod}
                        userData={userData?.get(mod.id)}
                    />
                ) : group ? (
                    <BlockBody document={document} group={group} userData={userData} />
                ) : null}
            </div>
        </article>
    );
}

/** An item listed in other parts too: the same module or block, so edits reach all of them. */
interface Sharing {
    /** What a part is called, in lower case. */
    label: string;
    others: { number: number; open: () => void }[];
    /** Replaces the item here with its own copy. */
    separate: () => Promise<void>;
}

/** "Also in chapter 4", which opens what can be done about it. */
function SharedWith({ sharing: { label, others, separate } }: { sharing: Sharing }) {
    const { t } = useI18n();
    const button = useRef<HTMLButtonElement>(null);
    const [open, setOpen] = useState(false);
    const names = t(others.length > 1 ? 'simpleEditor.parts.many' : 'simpleEditor.parts.one', {
        label,
        numbers: listNumbers(others, t),
    });
    return (
        <>
            <button
                type="button"
                className="i-shared"
                ref={button}
                aria-haspopup="dialog"
                aria-expanded={open}
                onClick={() => setOpen(true)}
            >
                {t('simpleEditor.alsoIn', { names })}
            </button>
            <DirPopover
                portal
                shade={false}
                anchor={button.current}
                anchorBias="corner"
                label={t('simpleEditor.sharedWith', { names })}
                open={open}
                onClose={() => setOpen(false)}
            >
                <div className="shared-section">
                    <h3>{t('simpleEditor.sharedWith', { names })}</h3>
                    <p>
                        {others.length > 1
                            ? t('simpleEditor.sharedEditsAll', {
                                  count: others.length + 1,
                                  label,
                              })
                            : t('simpleEditor.sharedEditsBoth', { label })}
                    </p>
                    <button
                        type="button"
                        className="shell-button"
                        onClick={() => {
                            setOpen(false);
                            void separate();
                        }}
                    >
                        <LineIcon name="copy" />
                        {t('simpleEditor.makeSeparate')}
                    </button>
                    {others.map((other) => (
                        <button
                            key={other.number}
                            type="button"
                            className="shell-button"
                            onClick={() => {
                                setOpen(false);
                                other.open();
                            }}
                        >
                            {t('simpleEditor.openPart', { label, number: other.number })}
                        </button>
                    ))}
                </div>
            </DirPopover>
        </>
    );
}

/** "4", "2 and 4", "2, 3 and 4". */
function listNumbers(others: { number: number }[], t: Translate): string {
    const numbers = others.map(({ number }) => number);
    const last = numbers.pop();
    return numbers.length
        ? t('simpleEditor.listJoin', { items: numbers.join(', '), last: String(last) })
        : String(last);
}

/** A block: its inputs up front, everything else folded under "Customize". */
export function BlockBody({
    document,
    group,
    userData,
}: {
    document: Document;
    group: ModuleGroup;
    userData?: Map<ModuleId, UserData>;
}) {
    const inputs = (group.inputs ?? [])
        .map((input) => ({ ...input, module: document.findModule(input.moduleId) }))
        .filter((input): input is typeof input & { module: AnyModule } => !!input.module);
    const inputIds = new Set(inputs.map((input) => input.moduleId));
    const setInputs = (next: { moduleId: ModuleId; label: string }[]) =>
        document.setGroupInputs(group.id, next);
    const rest = group.moduleIds
        .filter((id) => !inputIds.has(id))
        .map((id) => document.findModule(id))
        .filter((mod): mod is AnyModule => !!mod);
    const { t } = useI18n();

    return (
        <div className="i-block">
            {inputs.map(({ module, label }) => (
                <div className="i-input" key={module.id}>
                    <div className="i-input-header">
                        <h4>
                            <EditableName
                                value={label}
                                fallback={moduleName(module, t)}
                                onRename={(name) =>
                                    setInputs(
                                        (group.inputs ?? []).map((i) =>
                                            i.moduleId === module.id ? { ...i, label: name } : i
                                        )
                                    )
                                }
                            />
                        </h4>
                        <button
                            className="i-fold"
                            title={t('blockBody.moveToCustomize')}
                            onClick={() =>
                                setInputs(
                                    (group.inputs ?? []).filter((i) => i.moduleId !== module.id)
                                )
                            }
                        >
                            {t('blockBody.foldAway')}
                        </button>
                    </div>
                    {module.plugin.id === 'source.settings' ? (
                        <SettingsForm
                            data={module.data as unknown as SettingsData}
                            onChange={(data) => {
                                const mod = module.shallowClone();
                                mod.data = data as unknown as JsonValue;
                                document.insertModule(mod);
                            }}
                        />
                    ) : (
                        <ModuleEditor
                            document={document}
                            module={module}
                            userData={userData?.get(module.id)}
                        />
                    )}
                </div>
            ))}
            {rest.length ? (
                <details className="i-customize">
                    <summary>{t('blockBody.customizeCount', { count: rest.length })}</summary>
                    {rest.map((mod) => (
                        <div className="i-input" key={mod.id}>
                            <div className="i-input-header">
                                <h4>
                                    <EditableName
                                        value={mod.title}
                                        fallback={defaultName(mod, t)}
                                        onRename={(name) => {
                                            const renamed = mod.shallowClone();
                                            renamed.title = name;
                                            document.insertModule(renamed);
                                        }}
                                    />
                                </h4>
                                <button
                                    className="i-fold"
                                    title={t('blockBody.showAbove')}
                                    onClick={() =>
                                        setInputs([
                                            ...(group.inputs ?? []),
                                            { moduleId: mod.id, label: '' },
                                        ])
                                    }
                                >
                                    {t('blockBody.showUpFront')}
                                </button>
                            </div>
                            <ModuleEditor
                                document={document}
                                module={mod}
                                userData={userData?.get(mod.id)}
                            />
                        </div>
                    ))}
                </details>
            ) : null}
        </div>
    );
}

function PinnedStyles({
    document,
    module,
    partLabel,
    userData,
}: {
    document: Document;
    module: AnyModule;
    partLabel: string;
    userData?: UserData;
}) {
    const { t } = useI18n();
    const [open, setOpen] = useState(false);
    const name = module.title || moduleDescription(document, module, partLabel, t);
    return (
        <article className="simple-item is-pinned" aria-label={name} data-modules={module.id}>
            <header className="i-header">
                <button
                    className="i-collapse is-wide"
                    aria-expanded={open}
                    onClick={() => setOpen(!open)}
                >
                    <LineIcon name={open ? 'down' : 'right'} />
                    <span className="i-name">
                        <span className="i-name-text">{name}</span>
                    </span>
                    <span className="i-kind">{t('pinnedStyles.label')}</span>
                </button>
            </header>
            {open ? (
                <div className="i-body">
                    <ModuleEditor document={document} module={module} userData={userData} />
                </div>
            ) : null}
        </article>
    );
}

export type Added = { modules?: AnyModule[]; groups?: ModuleGroup[] };

/** "Add": text and styles first, then ready-made blocks, then every module type. */
export function AddMenu({
    onAdd,
    mirrorChoices,
    buttonClassName,
    buttonLabel,
    buttonTitle,
    ariaLabel,
    anchorBias = 'left',
    compact = false,
}: {
    onAdd: (item: LinearItem, added: Added) => void;
    /** Items listed in other parts, to mirror here. */
    mirrorChoices: { title: string; description: string; add: () => void }[];
    buttonClassName: string;
    buttonLabel: React.ReactNode;
    buttonTitle?: string;
    ariaLabel?: string;
    anchorBias?: 'above' | 'below' | 'left' | 'right';
    compact?: boolean;
}) {
    const { t, locale } = useI18n();
    const button = useRef<HTMLButtonElement>(null);
    const searchRef = useRef<HTMLInputElement>(null);
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState('');
    const [allTypes, setAllTypes] = useState(false);
    const library = open ? listLibraryGroups() : [];
    const examples = useExamples(open);
    const exampleGroups = useMemo(
        () => (examples ? examples.getExampleGroups(locale, t) : []),
        [examples, locale, t]
    );

    useEffect(() => {
        if (open) setQuery('');
    }, [open]);

    useFocusWhenShown(open, () => searchRef.current);

    const addModule = (plugin: ModulePlugin<JsonValue>, data?: JsonValue) => {
        const mod = new Module(plugin, data ?? plugin.initialData());
        onAdd({ kind: 'module', moduleId: mod.id }, { modules: [mod] });
    };
    const addText = async (language: string) => {
        setOpen(false);
        addModule(await MODULES['source.text'].load(), { contents: '', language });
    };
    const addGroup = async (file: GroupFile) => {
        setOpen(false);
        try {
            const { modules, group } = await instantiateGroupFile(file);
            if (modules.length === 1) {
                onAdd({ kind: 'module', moduleId: modules[0].id }, { modules });
            } else {
                onAdd({ kind: 'block', groupId: group.id }, { modules, groups: [group] });
            }
        } catch (error) {
            showAlert((error as Error).message, { title: t('addMenu.addBlockError') });
        }
    };

    const needle = query.trim().toLowerCase();
    const matches = (...fields: (string | undefined)[]) =>
        !needle || fields.some((field) => field?.toLowerCase().includes(needle));

    const writeEntries = [
        {
            key: 'text',
            title: t('addMenu.text'),
            description: t('addMenu.textDescription'),
            keywords: 'prose rich paragraph writing текст проза абзац письмо',
            onClick: () => addText('html-contenteditable'),
        },
        {
            key: 'styles',
            title: t('addMenu.styles'),
            description: t('addMenu.stylesDescription'),
            keywords: 'css workskin stylesheet стили оформление таблица стилей',
            onClick: () => addText('css'),
        },
    ].filter((entry) => matches(entry.title, entry.description, entry.keywords));

    const libraryEntries = library.filter((entry) =>
        matches(entry.file.title, t('addMenu.myGroups'), 'my groups')
    );
    const blockTitleKeys = {
        'Text messages': 'addMenu.blockTextMessages',
        'Group chat': 'addMenu.blockGroupChat',
        'Email correspondence': 'addMenu.blockEmailCorrespondence',
        'Personal letter': 'addMenu.blockPersonalLetter',
        'Journal entries': 'addMenu.blockJournalEntries',
        'Newspaper clipping': 'addMenu.blockNewspaperClipping',
        'Case file': 'addMenu.blockCaseFile',
        'Social feed': 'addMenu.blockSocialFeed',
        'Recording transcript': 'addMenu.blockRecordingTranscript',
        'Terminal log': 'addMenu.blockTerminalLog',
        'Poetry and lyrics': 'addMenu.blockPoetryAndLyrics',
        'Chapter opening & scene breaks': 'addMenu.blockChapterOpening',
        'Linked footnotes': 'addMenu.blockLinkedFootnotes',
        'Collapsible extras': 'addMenu.blockCollapsibleExtras',
        'Text message thread': 'addMenu.blockTextMessageThread',
        Letter: 'addMenu.blockLetter',
        'Chat log': 'addMenu.blockChatLog',
    } as const;

    const getBlockTitle = (file: typeof exampleGroups[number]) => {
        const originalTitle = file.title.replace(/^AO3 · /, '');
        const key = blockTitleKeys[originalTitle as keyof typeof blockTitleKeys];

        return key ? t(key) : originalTitle;
    };

    const blockEntries = exampleGroups.filter((file) =>
        matches(
            file.title,
            file.title.replace(/^AO3 · /, ''),
            getBlockTitle(file),
            'blocks templates'
        )
    );
    const filteredMirrors = mirrorChoices.filter((choice) =>
        matches(
            choice.title,
            choice.description,
            t('addMenu.mirror'),
            'mirror chapter',
            'из других глав зеркало главы'
        )
    );
    const showMore = matches(
        t('addMenu.otherModuleTypes'),
        'Other module types',
        'другие типы модулей',
        t('addMenu.moreDescription'),
        'Sass, Svelte, effects and more',
        'Sass Svelte эффекты',
        'less html raw code transform'
    );
    const hasMatches =
        writeEntries.length +
            libraryEntries.length +
            blockEntries.length +
            filteredMirrors.length +
            (showMore ? 1 : 0) >
        0;

    return (
        <>
            <button
                ref={button}
                type="button"
                className={buttonClassName + (open ? ' is-active' : '')}
                title={buttonTitle}
                aria-label={ariaLabel}
                aria-expanded={open}
                onClick={() => setOpen((v) => !v)}
            >
                {buttonLabel ?? `+ ${t('addMenu.add')}`}
            </button>
            <DirPopover
                portal
                anchor={button.current}
                anchorBias={anchorBias}
                open={open}
                onClose={() => setOpen(false)}
            >
                {open ? (
                    <div
                        className={'simple-add-menu' + (compact ? ' is-compact' : '')}
                        role="menu"
                        aria-label={t('addMenu.add')}
                    >
                        <div className="i-search">
                            <input
                                ref={searchRef}
                                type="search"
                                placeholder={t('addMenu.searchPlaceholder')}
                                aria-label={t('addMenu.searchLabel')}
                                value={query}
                                onChange={(e) => setQuery(e.target.value)}
                            />
                        </div>
                        <div className="i-list">
                            {writeEntries.length ? (
                                <>
                                    <h3>{t('addMenu.write')}</h3>
                                    {writeEntries.map((entry) => (
                                        <AddEntry
                                            key={entry.key}
                                            title={entry.title}
                                            description={entry.description}
                                            onClick={entry.onClick}
                                        />
                                    ))}
                                </>
                            ) : null}
                            {libraryEntries.length ? (
                                <>
                                    <h3>{t('addMenu.myGroups')}</h3>
                                    {libraryEntries.map((entry) => (
                                        <AddEntry
                                            key={entry.id}
                                            title={entry.file.title}
                                            onClick={() => addGroup(entry.file)}
                                        />
                                    ))}
                                </>
                            ) : null}
                            {blockEntries.length ? (
                                <>
                                    <h3>{t('addMenu.blocks')}</h3>
                                    {blockEntries.map((file) => (
                                        <AddEntry
                                            key={file.title}
                                            title={getBlockTitle(file)}
                                            onClick={() => addGroup(file)}
                                        />
                                    ))}
                                </>
                            ) : null}
                            {filteredMirrors.length ? (
                                <>
                                    <h3>{t('addMenu.mirror')}</h3>
                                    {filteredMirrors.map((choice, i) => (
                                        <AddEntry
                                            key={i}
                                            title={choice.title}
                                            description={choice.description}
                                            onClick={() => {
                                                setOpen(false);
                                                choice.add();
                                            }}
                                        />
                                    ))}
                                </>
                            ) : null}
                            {showMore ? (
                                <>
                                    <h3>{t('addMenu.more')}</h3>
                                    <AddEntry
                                        title={t('addMenu.otherModuleTypes')}
                                        description={t('addMenu.moreDescription')}
                                        onClick={() => {
                                            setOpen(false);
                                            setAllTypes(true);
                                        }}
                                    />
                                </>
                            ) : null}
                            {!hasMatches ? (
                                <div className="i-empty">
                                    <p>{t('addMenu.noMatches')}</p>
                                    <AddEntry
                                        title={t('addMenu.browseAll')}
                                        description={t('addMenu.moreDescription')}
                                        onClick={() => {
                                            setOpen(false);
                                            setAllTypes(true);
                                        }}
                                    />
                                </div>
                            ) : null}
                        </div>
                    </div>
                ) : null}
            </DirPopover>
            <ModulePicker
                open={allTypes}
                anchor={button.current}
                onClose={() => setAllTypes(false)}
                onPick={(plugin) => {
                    setAllTypes(false);
                    addModule(plugin);
                }}
                onPickGroup={addGroup}
            />
        </>
    );
}

function AddEntry({
    title,
    description,
    onClick,
}: {
    title: string;
    description?: string;
    onClick: () => void;
}) {
    return (
        <button type="button" className="i-entry" role="menuitem" onClick={onClick}>
            <span className="i-title">{title}</span>
            {description ? <span className="i-description">{description}</span> : null}
        </button>
    );
}
