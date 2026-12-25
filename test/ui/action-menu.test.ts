import { createElement } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { act, Simulate } from 'react-dom/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ActionMenu, ContextMenu } from '../../src/ui/components/action-menu';

vi.mock('../../src/ui/dialogs', () => ({ showAlert: vi.fn() }));
vi.mock('../../src/uikit/dir-popover', () => ({
    DirPopover: ({ open, children }: { open: boolean; children: React.ReactNode }) =>
        open ? children : null,
}));

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
});
afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
});

describe('action menu keyboard use', () => {
    it('says whether it is open and moves between enabled actions with the arrow keys', async () => {
        act(() =>
            root.render(
                createElement(ActionMenu, {
                    label: 'Chapter 1 actions',
                    actions: [
                        { label: 'Move up', disabled: true, run: vi.fn() },
                        { label: 'Add styles', run: vi.fn() },
                        null,
                        { label: 'Move down', run: vi.fn() },
                        { label: 'Remove chapter', danger: true, run: vi.fn() },
                    ],
                })
            )
        );
        const trigger = container.querySelector<HTMLButtonElement>('.action-menu-button')!;
        expect(trigger.getAttribute('aria-expanded')).toBe('false');

        await act(async () => trigger.click());
        expect(trigger.getAttribute('aria-expanded')).toBe('true');
        const menu = container.querySelector<HTMLElement>('[role="menu"]')!;
        const focused = () => document.activeElement?.textContent;
        // opens on the first action that can be used
        expect(focused()).toBe('Add styles');

        const press = (key: string) => act(() => Simulate.keyDown(menu, { key }));
        press('ArrowDown');
        expect(focused()).toBe('Move down');
        press('ArrowDown');
        press('ArrowDown');
        expect(focused()).toBe('Add styles');
        press('ArrowUp');
        expect(focused()).toBe('Remove chapter');
        press('Home');
        expect(focused()).toBe('Add styles');
        press('End');
        expect(focused()).toBe('Remove chapter');
    });
});

describe('context menu', () => {
    it('marks choices that are on, and draws lines only between actions', async () => {
        const run = vi.fn();
        const onClose = vi.fn();
        act(() =>
            root.render(
                createElement(ContextMenu, {
                    request: {
                        at: [10, 20],
                        label: 'Graph actions',
                        actions: [
                            '-',
                            { label: 'Live update', checked: true, run },
                            '-',
                            false,
                            '-',
                            { label: 'Remove', shortcut: 'Del', run: vi.fn() },
                            '-',
                        ],
                    },
                    onClose,
                })
            )
        );
        const menu = container.querySelector<HTMLElement>('[role="menu"]')!;
        expect(menu.querySelectorAll('hr')).toHaveLength(1);
        const live = menu.querySelector<HTMLButtonElement>('[role="menuitemcheckbox"]')!;
        expect(live.getAttribute('aria-checked')).toBe('true');
        expect(document.activeElement).toBe(live);
        await act(async () => live.click());
        expect(onClose).toHaveBeenCalledOnce();
        expect(run).toHaveBeenCalledOnce();
    });

    it('is closed without a request', () => {
        act(() => root.render(createElement(ContextMenu, { request: null, onClose: vi.fn() })));
        expect(container.querySelector('[role="menu"]')).toBeNull();
    });
});
