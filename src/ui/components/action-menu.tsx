import { ReactNode, useRef, useState } from 'react';
import { DirPopover } from '../../uikit/dir-popover';
import { showAlert } from '../dialogs';
import { useFocusWhenShown } from '../focus-when-shown';
import './action-menu.css';
import { useI18n } from '../../i18n';

export interface MenuAction {
    label: string;
    run: () => void;
    disabled?: boolean;
    danger?: boolean;
    /** Shown at the end of the row, e.g. "Ctrl+D". The menu doesn't listen for it. */
    shortcut?: string;
    /** Makes the action a choice that is on or off, with a check mark when on. */
    checked?: boolean;
    /** Why the action is disabled, or more about it. */
    title?: string;
}

/** Falsy entries are left out; `'-'` draws a line between groups of actions. */
export type MenuEntry = MenuAction | '-' | null | false | undefined;

const enabledItems = (menu: HTMLElement | null) => [
    ...(menu?.querySelectorAll<HTMLButtonElement>('[role^="menuitem"]:not(:disabled)') ?? []),
];

/** "Ctrl+D", or "⌘D" on a Mac. */
export function shortcutLabel(key: string): string {
    return /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' + key : 'Ctrl+' + key;
}

/** Drops separators with nothing on one side of them. */
function tidy(entries: readonly MenuEntry[]): (MenuAction | '-')[] {
    const result: (MenuAction | '-')[] = [];
    for (const entry of entries) {
        if (!entry) continue;
        if (entry === '-' && (!result.length || result[result.length - 1] === '-')) continue;
        result.push(entry);
    }
    if (result[result.length - 1] === '-') result.pop();
    return result;
}

/** The menu itself, for use inside a popover. Focuses the current choice, or the first action. */
function Menu({
    label,
    actions,
    note,
    open,
    onClose,
}: {
    label: string;
    actions: readonly MenuEntry[];
    note?: string;
    open: boolean;
    onClose: () => void;
}) {
    const menu = useRef<HTMLDivElement>(null);
    const { t } = useI18n();
    useFocusWhenShown(open, () => {
        const items = enabledItems(menu.current);
        return items.find((item) => item.getAttribute('aria-checked') === 'true') ?? items[0];
    });

    const onKeyDown = (event: React.KeyboardEvent) => {
        const items = enabledItems(menu.current);
        if (!items.length) return;
        const at = items.indexOf(window.document.activeElement as HTMLButtonElement);
        let next: number;
        if (event.key === 'ArrowDown') next = (at + 1) % items.length;
        else if (event.key === 'ArrowUp') next = (at <= 0 ? items.length : at) - 1;
        else if (event.key === 'Home') next = 0;
        else if (event.key === 'End') next = items.length - 1;
        else return;
        event.preventDefault();
        // a menu inside a list (the module picker) keeps its own keys
        event.stopPropagation();
        items[next].focus();
    };

    const entries = tidy(actions);
    const hasChecks = entries.some((entry) => entry !== '-' && entry.checked !== undefined);

    return (
        <div
            ref={menu}
            className={'action-menu' + (hasChecks ? ' has-checks' : '')}
            role="menu"
            aria-label={label}
            onKeyDown={onKeyDown}
        >
            {note && <p className="i-note">{note}</p>}
            {entries.map((action, i) =>
                action === '-' ? (
                    <hr key={'separator ' + i} className="i-separator" />
                ) : (
                    <button
                        key={action.label}
                        role={action.checked === undefined ? 'menuitem' : 'menuitemcheckbox'}
                        aria-checked={action.checked}
                        className={'i-item' + (action.danger ? ' is-danger' : '')}
                        disabled={action.disabled}
                        title={action.title}
                        onClick={async () => {
                            onClose();
                            try {
                                await action.run();
                            } catch (error) {
                                showAlert(error instanceof Error ? error.message : String(error), {
                                    title: t('actionMenu.errorTitle'),
                                });
                            }
                        }}
                    >
                        {action.label}
                        {action.shortcut && (
                            <kbd className="i-shortcut" aria-hidden="true">
                                {action.shortcut}
                            </kbd>
                        )}
                    </button>
                )
            )}
        </div>
    );
}

/**
 * A "⋯" button opening a list of actions. Opening it focuses the first action, or the choice that
 * is on; arrow keys, Home and End move between actions, and Escape closes it.
 */
export function ActionMenu({
    label,
    actions,
    note,
    className = '',
    text = '⋯',
    portal,
}: {
    /** Accessible name, e.g. "Chapter 1 actions". */
    label: string;
    /** The actions, or a function making them when the menu opens. */
    actions: readonly MenuEntry[] | (() => readonly MenuEntry[]);
    /** A line of context shown above the actions. */
    note?: string;
    className?: string;
    /** What the button shows, when it says more than "⋯". */
    text?: ReactNode;
    /** Render the menu into the page body, away from the styles around the button. */
    portal?: boolean;
}) {
    const button = useRef<HTMLButtonElement>(null);
    const [open, setOpen] = useState(false);

    return (
        <>
            <button
                ref={button}
                type="button"
                className={'action-menu-button ' + className}
                aria-label={label}
                aria-haspopup="menu"
                aria-expanded={open}
                title={label}
                onPointerDown={(event) => event.stopPropagation()}
                onClick={(event) => {
                    event.stopPropagation();
                    setOpen(true);
                }}
            >
                {text}
            </button>
            <DirPopover
                portal={portal}
                anchor={button.current}
                open={open}
                onClose={() => setOpen(false)}
            >
                <Menu
                    label={label}
                    actions={typeof actions === 'function' ? (open ? actions() : []) : actions}
                    note={note}
                    open={open}
                    onClose={() => setOpen(false)}
                />
            </DirPopover>
        </>
    );
}

export interface ContextMenuRequest {
    /** Where it was asked for, in client coordinates, or what it belongs to. */
    at: [number, number] | HTMLElement;
    label: string;
    actions: readonly MenuEntry[];
    note?: string;
}

/**
 * A right-click menu, open while there is a `request`. Right-clicking somewhere else while it's
 * open closes it and asks again there, as system menus do.
 */
export function ContextMenu({
    request,
    onClose,
}: {
    request: ContextMenuRequest | null;
    onClose: () => void;
}) {
    return (
        <DirPopover
            portal
            shade={false}
            anchor={request?.at ?? null}
            anchorBias="corner"
            open={!!request}
            onClose={onClose}
            onBackdropContextMenu={([clientX, clientY]) => {
                onClose();
                // once the popover is gone and the page underneath can be hit again
                setTimeout(() => {
                    window.document.elementFromPoint(clientX, clientY)?.dispatchEvent(
                        new MouseEvent('contextmenu', {
                            bubbles: true,
                            cancelable: true,
                            clientX,
                            clientY,
                            button: 2,
                        })
                    );
                });
            }}
        >
            {request && (
                <Menu
                    label={request.label}
                    actions={request.actions}
                    note={request.note}
                    open
                    onClose={onClose}
                />
            )}
        </DirPopover>
    );
}
