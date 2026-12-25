import { useEffect } from 'react';

/**
 * Moves focus to `target()` once a popover or dialog that just opened is actually on screen.
 * `DirPopover` opens its `<dialog>` a frame or two after `open` turns true and mounts its
 * contents after that, so focusing in the same tick does nothing.
 */
export function useFocusWhenShown(open: boolean, target: () => HTMLElement | null | undefined) {
    useEffect(() => {
        if (!open) return;
        let frame = 0;
        let tries = 0;
        const focus = () => {
            const node = target();
            const dialog = node?.closest('dialog');
            if (node && (!dialog || dialog.open)) {
                node.focus();
            } else if (tries++ < 30) {
                frame = requestAnimationFrame(focus);
            }
        };
        focus();
        return () => cancelAnimationFrame(frame);
    }, [open]);
}

const EDITOR = '.cm-content, textarea, [contenteditable="true"]';

/**
 * Puts the cursor in the first editor under `root`, waiting a moment for it if need be: editors
 * mount when their module unfolds, and their code loads the first time one does.
 */
export function focusEditor(root: HTMLElement) {
    const focus = () => {
        const editor = root.querySelector<HTMLElement>(EDITOR);
        editor?.focus({ preventScroll: true });
        return !!editor;
    };
    if (focus()) return;
    const observer = new MutationObserver(() => {
        if (focus()) stop();
    });
    const timer = setTimeout(() => stop(), 3000);
    const stop = () => {
        observer.disconnect();
        clearTimeout(timer);
    };
    observer.observe(root, { childList: true, subtree: true });
}

/** True on touch-first devices, where focusing a text field brings up the on-screen keyboard. */
export function isCoarsePointer(): boolean {
    return (
        typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches
    );
}
