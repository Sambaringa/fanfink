import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { DirPopover } from '../../uikit/dir-popover';
import {
    ModuleCategory,
    MODULES,
    moduleTitle,
    moduleDescription,
} from '../../plugins';
import { ModulePlugin, JsonValue } from '../../document';
import { GroupFile } from '../../storage/group-file';
import {
    LibraryGroup,
    listLibraryGroups,
    moveLibraryGroup,
    removeLibraryGroup,
    subscribeLibraryGroups,
} from '../../storage/group-library';
import { useExamples } from '../../groups/use-examples';
import { downloadGroupFile, pickGroupFile } from '../group-files';
import { ActionMenu } from './action-menu';
import { isCoarsePointer, useFocusWhenShown } from '../focus-when-shown';
import './module-picker.css';
import { showAlert, showConfirm } from '../dialogs';
import { useI18n } from '../../i18n';

type Translate = ReturnType<typeof useI18n>['t'];

/** The categories module types are listed under, in order. */
const MODULE_CATEGORY_KEYS: Record<ModuleCategory, string> = {
    writing: 'modulePicker.categories.writing',
    styles: 'modulePicker.categories.styles',
    media: 'modulePicker.categories.media',
    advanced: 'modulePicker.categories.advanced',
};

const MODULE_IDS = Object.keys(MODULES).filter((id) => !MODULES[id].managed);
const categoryOf = (id: string): ModuleCategory => MODULES[id].category ?? 'advanced';

/**
 * "add node": a search field over everything that can be added, module types by category, and
 * a "Groups and templates" entry that opens a second level with the author's saved groups, the
 * built-in templates, and importing a group file, so the first level stays short.
 */
export function ModulePicker({ open, anchor, onClose, onPick, onPickGroup }: ModulePicker.Props) {
    const { t, locale } = useI18n();
    const [level, setLevel] = useState<'modules' | 'groups'>('modules');
    const [query, setQuery] = useState('');
    /** The module type being fetched; its code is loaded on first use. */
    const [loading, setLoading] = useState<string | null>(null);
    const [failed, setFailed] = useState<string | null>(null);
    const library = useLibraryGroups();
    const examples = useExamples(open);
    const exampleGroups = useMemo(
        () => (examples ? examples.getExampleGroups(locale, t) : null),
        [examples, locale, t]
    );
    const container = useRef<HTMLDivElement | null>(null);
    const search = useRef<HTMLInputElement | null>(null);
    const isOpen = useRef(open);
    isOpen.current = open;

    useEffect(() => {
        if (open) return;
        setLevel('modules');
        setQuery('');
        setFailed(null);
    }, [open]);

    // Typing filters straight away, except on touch screens, where focusing the field would
    // cover half the list with the on-screen keyboard before anything was asked for.
    useFocusWhenShown(open, () => (isCoarsePointer() ? container.current : search.current));

    const pickModule = async (id: string) => {
        if (loading) return;
        setLoading(id);
        setFailed(null);
        let plugin: ModulePlugin<JsonValue>;
        try {
            plugin = await MODULES[id].load();
        } catch (error) {
            console.error('could not load module ' + id, error);
            if (isOpen.current) setFailed(id);
            else {
                void showAlert(t('modulePicker.loadFailed'), {
                    title: t('modulePicker.couldNotAdd', { title: moduleTitle(id, t) }),
                });
            }
            return;
        } finally {
            setLoading(null);
        }
        onPick(plugin);
    };

    const pickGroup = async (file: GroupFile) => {
        onClose();
        try {
            await onPickGroup?.(file);
        } catch (error) {
            showAlert((error as Error).message, {
                title: t('modulePicker.couldNotAddGroup'),
            });
        }
    };

    const moduleRow = (id: string) => (
        <Item
            key={id}
            title={moduleTitle(id, t)}
            description={moduleDescription(id, t)}
            busy={loading === id}
            disabled={loading !== null && loading !== id}
            error={failed === id ? t('modulePicker.loadFailed') : undefined}
            onPick={() => void pickModule(id)}
        />
    );
    const groupRow = (file: GroupFile, key: string, description: string) => (
        <Item
            key={key}
            title={file.title}
            description={description}
            disabled={loading !== null}
            onPick={() => void pickGroup(file)}
        />
    );

    const needle = query.trim().toLowerCase();
    const matches = (...texts: (string | undefined)[]) =>
        texts.some((text) => text?.toLowerCase().includes(needle));

    let contents: React.ReactNode;
    if (level === 'groups' && onPickGroup) {
        contents = (
            <GroupsLevel
                library={library}
                examples={examples}
                exampleGroups={exampleGroups}
                t={t}
                onBack={() => setLevel('modules')}
                onPick={(file) => void pickGroup(file)}
            />
        );
    } else if (needle) {
        const modules = MODULE_IDS.filter((id) =>
            matches(
                moduleTitle(id, t),
                moduleDescription(id, t),
                t(MODULE_CATEGORY_KEYS[categoryOf(id)])
            )
        );
        const saved = onPickGroup ? library.filter((entry) => matches(entry.file.title)) : [];
        const templates = onPickGroup
            ? (exampleGroups ?? []).filter((file) =>
                  matches(file.title, examples?.exampleGroupDescription(file))
              )
            : [];
        contents = (
            <>
                {modules.map(moduleRow)}
                {saved.length > 0 && (
                    <h3 className="i-section">{t('modulePicker.myGroups')}</h3>
                )}
                {saved.map((entry) =>
                    groupRow(entry.file, entry.id, moduleCount(entry.file, t))
                )}
                {templates.length > 0 && (
                    <h3 className="i-section">{t('modulePicker.templates')}</h3>
                )}
                {templates.map((file) =>
                    groupRow(file, file.title, templateDescription(file, examples, t))
                )}
                {!modules.length && !saved.length && !templates.length && (
                    <p className="i-empty" role="status">
                        {t('modulePicker.nothingMatches', { query: query.trim() })}
                    </p>
                )}
            </>
        );
    } else {
        contents = (
            <>
                {onPickGroup && (
                    <Item
                        title={t('modulePicker.groupsAndTemplates')}
                        description={t('modulePicker.groupsAndTemplatesDescription')}
                        opensLevel
                        disabled={loading !== null}
                        onPick={() => setLevel('groups')}
                    />
                )}
                {(Object.keys(MODULE_CATEGORY_KEYS) as ModuleCategory[]).map((category) => {
                    const ids = MODULE_IDS.filter((id) => categoryOf(id) === category);
                    if (!ids.length) return null;
                    return (
                        <section key={category} aria-label={t(MODULE_CATEGORY_KEYS[category])}>
                            <h3 className="i-section">{t(MODULE_CATEGORY_KEYS[category])}</h3>
                            {ids.map(moduleRow)}
                        </section>
                    );
                })}
            </>
        );
    }

    /** Arrow keys walk the rows; Enter in the search field adds the first match. */
    const onKeyDown = (event: React.KeyboardEvent) => {
        const root = container.current;
        // keys pressed inside a row's own "⋯" menu belong to that menu
        if (!root || (event.target as Element).closest('[role="menu"]')) return;
        const buttons = [
            ...root.querySelectorAll<HTMLButtonElement>('.i-add-button:not(:disabled)'),
        ];
        if (event.key === 'Enter' && event.target === search.current) {
            event.preventDefault();
            if (needle) buttons[0]?.click();
            return;
        }
        if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
        event.preventDefault();
        const at = buttons.indexOf(window.document.activeElement as HTMLButtonElement);
        const next = event.key === 'ArrowDown' ? at + 1 : at - 1;
        if (next < 0) search.current?.focus();
        else buttons[Math.min(next, buttons.length - 1)]?.focus();
    };

    return (
        <DirPopover portal open={open} onClose={onClose} anchor={anchor}>
            <div
                className="module-picker-items"
                tabIndex={-1}
                onKeyDown={onKeyDown}
                ref={(node) => {
                    container.current = node;
                    // where the dialog puts focus when it opens (see useFocusWhenShown above)
                    node?.toggleAttribute('autofocus', isCoarsePointer());
                }}
            >
                {level === 'modules' && (
                    <div className="i-search">
                        <input
                            type="search"
                            placeholder={
                                onPickGroup
                                    ? t('modulePicker.searchNodesAndTemplates')
                                    : t('modulePicker.searchNodes')
                            }
                            aria-label={
                                onPickGroup
                                    ? t('modulePicker.searchNodesAndTemplates')
                                    : t('modulePicker.searchNodes')
                            }
                            autoComplete="off"
                            value={query}
                            onChange={(event) => setQuery(event.target.value)}
                            ref={(node) => {
                                search.current = node;
                                node?.toggleAttribute('autofocus', !isCoarsePointer());
                            }}
                        />
                    </div>
                )}
                {contents}
            </div>
        </DirPopover>
    );
}
export namespace ModulePicker {
    export interface Props {
        open: boolean;
        anchor?: HTMLElement | [number, number] | null;
        onClose: () => void;
        onPick: (m: ModulePlugin<JsonValue>) => void;
        /** Adds a group to the work; enables the "Groups" level. May throw to report a problem. */
        onPickGroup?: (file: GroupFile) => Promise<void> | void;
    }
}

function useLibraryGroups(): LibraryGroup[] {
    const [groups, setGroups] = useState(listLibraryGroups);
    useEffect(() => subscribeLibraryGroups(() => setGroups(listLibraryGroups())), []);
    return groups;
}

const moduleCount = (file: GroupFile, t: Translate) =>
    t('modulePicker.moduleCount', { count: file.modules.length });

const templateDescription = (
    file: GroupFile,
    examples: ReturnType<typeof useExamples>,
    t: Translate
) => examples?.exampleGroupDescription(file) ?? moduleCount(file, t);

function GroupsLevel({
    library,
    examples,
    exampleGroups,
    t,
    onBack,
    onPick,
}: {
    library: LibraryGroup[];
    examples: ReturnType<typeof useExamples>;
    exampleGroups: GroupFile[] | null;
    t: Translate;
    onBack: () => void;
    onPick: (f: GroupFile) => void;
}) {
    return (
        <>
            <div className="i-level-header">
                <button className="i-back" onClick={onBack} aria-label={t('modulePicker.backToAllNodes')}>
                    ‹
                </button>
                <h2>{t('modulePicker.groupsAndTemplates')}</h2>
                <button
                    className="i-import"
                    onClick={async () => {
                        try {
                            const file = await pickGroupFile();
                            if (file) onPick(file);
                        } catch (error) {
                            showAlert((error as Error).message, {
                                title: t('modulePicker.couldNotAddGroup'),
                            });
                        }
                    }}
                >
                    {t('modulePicker.importFile')}
                </button>
            </div>
            <h3 className="i-section">{t('modulePicker.myGroups')}</h3>
            {!library.length && (
                <p className="i-empty">
                    {t('modulePicker.emptyGroups')}
                </p>
            )}
            {library.map((entry, i) => (
                <Item
                    key={entry.id}
                    title={entry.file.title}
                    description={templateDescription(entry.file, examples, t)}
                    onPick={() => onPick(entry.file)}
                    menu={
                        <ActionMenu
                            label={t('modulePicker.groupOptions', { title: entry.file.title })}
                            actions={[
                                {
                                    label: t('modulePicker.moveUp'),
                                    disabled: i === 0,
                                    run: () => moveLibraryGroup(entry.id, i - 1),
                                },
                                {
                                    label: t('modulePicker.moveDown'),
                                    disabled: i === library.length - 1,
                                    run: () => moveLibraryGroup(entry.id, i + 1),
                                },
                                {
                                    label: t('modulePicker.exportFile'),
                                    run: () => downloadGroupFile(entry.file),
                                },
                                {
                                    label: t('modulePicker.removeFromMyGroups'),
                                    danger: true,
                                    run: () => {
                                        return showConfirm(
                                            t('modulePicker.confirmRemoveGroup', { title: entry.file.title }),
                                            {
                                                confirmLabel: t('modulePicker.remove'),
                                                danger: true,
                                            }
                                        ).then((yes) => yes && removeLibraryGroup(entry.id));
                                    },
                                },
                            ]}
                        />
                    }
                />
            ))}
            <h3 className="i-section">{t('modulePicker.templates')}</h3>
            <p className="i-empty">{t('modulePicker.templatesDescription')}</p>
            {!exampleGroups && (
                <p className="i-empty" role="status">
                    {t('modulePicker.loadingTemplates')}
                </p>
            )}
            {exampleGroups?.map((file) => (
                <Item
                    key={file.title}
                    title={file.title}
                    description={templateDescription(file, examples, t)}
                    onPick={() => onPick(file)}
                />
            ))}
        </>
    );
}

/** One thing that can be added (or a row that opens a further list). The whole row is a target. */
function Item({
    title,
    description,
    onPick,
    opensLevel = false,
    menu,
    busy = false,
    disabled = false,
    error,
}: {
    title: string;
    description: string;
    onPick: () => void;
    /** Opens a further list instead of adding something. */
    opensLevel?: boolean;
    menu?: React.ReactNode;
    /** Being loaded after it was picked. */
    busy?: boolean;
    disabled?: boolean;
    /** Why picking it failed; the row stays, to try again. */
    error?: string;
}) {
    const titleId = useId();
    const { t } = useI18n();

    let buttonLabel = t('modulePicker.item.add', { title });
    if (opensLevel) buttonLabel = t('modulePicker.item.show', { title });
    else if (busy) buttonLabel = t('modulePicker.item.adding', { title });
    else if (error) buttonLabel = t('modulePicker.item.tryAgain', { title });

    return (
        <div
            className={
                'module-picker-item' + (busy ? ' is-busy' : '') + (disabled ? ' is-disabled' : '')
            }
            role="group"
            aria-labelledby={titleId}
            onClick={(event) => {
                const target = event.target as Element;
                // The row's own buttons handle themselves, and so does its "⋯" menu: a dialog
                // inside the row (the picker itself is in a dialog too, around the row).
                const dialog = target.closest('dialog');
                const inOwnMenu = !!dialog && event.currentTarget.contains(dialog);
                if (disabled || inOwnMenu || target.closest('button')) return;
                onPick();
            }}
        >
            <div className="i-details">
                <h4 id={titleId}>{title}</h4>
                <p>{description}</p>
                {error && (
                    <p className="i-error" role="alert">
                        {error}
                    </p>
                )}
            </div>
            {menu}
            <button
                className={'i-add-button' + (opensLevel ? ' is-level' : '')}
                onClick={onPick}
                disabled={disabled}
                aria-busy={busy}
                aria-label={buttonLabel}
            />
        </div>
    );
}
