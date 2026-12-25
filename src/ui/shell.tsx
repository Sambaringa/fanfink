import { createContext, ReactNode, useContext, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

/**
 * Places in the app's frame that the work on screen fills in: the frame (`index.tsx`) owns the
 * title bar, sidebar and status bar, but what they say about chapters, the preview and posting
 * is only known inside the editor (`eo3.tsx`).
 */
export type ShellSlotName =
    /** The Post button, at the end of the title bar. */
    | 'post'
    /** Under the open work's name in the sidebar. */
    | 'chapters'
    /** The status bar. */
    | 'status'
    /** Phones: the title bar's middle, naming the open chapter. */
    | 'chapterTitle'
    /** Phones: inside the title bar's ⋯ menu, while it is open. */
    | 'phoneMenu';

export interface Shell {
    slots: Readonly<Partial<Record<ShellSlotName, HTMLElement | null>>>;
    /** Whether the work is saved, in a word or two ("saved"); null before it has loaded. */
    saveCaption: ReactNode;
    downloadWork(format?: string): void;
    /** On phones the sidebar covers the editor; choosing something in it uncovers it again. */
    closeSidebarIfCompact(): void;
}

/** Null for works in background tabs, and where there is no frame (tests). */
export const ShellContext = createContext<Shell | null>(null);

export const useShell = () => useContext(ShellContext);

/** Renders its children in a place in the frame, while that place is on screen. */
export function ShellSlot({ name, children }: { name: ShellSlotName; children: ReactNode }) {
    const slot = useShell()?.slots[name];
    return slot ? createPortal(children, slot) : null;
}

/** Phone-sized screens show one thing at a time instead of panes side by side. */
export const COMPACT_QUERY = '(max-width: 700px)';

export const isCompact = () =>
    typeof window.matchMedia === 'function' && window.matchMedia(COMPACT_QUERY).matches;

export function useCompact(): boolean {
    const [compact, setCompact] = useState(isCompact);
    useEffect(() => {
        if (typeof window.matchMedia !== 'function') return;
        const query = window.matchMedia(COMPACT_QUERY);
        const update = () => setCompact(isCompact());
        query.addEventListener('change', update);
        return () => query.removeEventListener('change', update);
    }, []);
    return compact;
}
