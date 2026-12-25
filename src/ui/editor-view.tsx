import { useEffect, useRef, useState } from 'react';
import { Segmented } from '../uikit/segmented';
import { LineIcon } from './components/icons';
import './editor-view.css';

/**
 * How a work is laid out: "page" (the finished page, edited in place), "split" (the chapter's
 * sections beside the page; see `linear.ts`) or "nodes" (the graph). One choice for every work,
 * kept in this browser. Unset until the author answers the welcome question, and treated as
 * "page" until then.
 */
export type EditorView = 'page' | 'split' | 'nodes';

const STORAGE_KEY = 'eo3-editor-view';
const listeners = new Set<() => void>();
/** The choice when the browser refuses storage (some private windows); lasts until reload. */
let fallback: EditorView | null = null;

export function storedEditorView(): EditorView | null {
    try {
        const value = localStorage.getItem(STORAGE_KEY);
        // Page and Split used to be one view, "simple", with a panel to open
        if (value === 'simple') return 'page';
        return value === 'page' || value === 'split' || value === 'nodes' ? value : null;
    } catch {
        return null;
    }
}

export function setEditorView(view: EditorView) {
    try {
        localStorage.setItem(STORAGE_KEY, view);
    } catch {
        fallback = view;
    }
    for (const listener of listeners) listener();
}

const currentView = (): EditorView => storedEditorView() ?? fallback ?? 'page';

export function useEditorView(): EditorView {
    const [view, setView] = useState(currentView);
    useEffect(() => {
        const update = () => setView(currentView());
        const onStorage = (event: StorageEvent) => {
            if (event.key === STORAGE_KEY) update();
        };
        listeners.add(update);
        window.addEventListener('storage', onStorage);
        return () => {
            listeners.delete(update);
            window.removeEventListener('storage', onStorage);
        };
    }, []);
    return view;
}

const VIEWS: { value: EditorView; label: string; icon: React.ReactNode; title: string }[] = [
    {
        value: 'page',
        label: 'Page',
        icon: <LineIcon name="page" />,
        title: 'Write on the finished page',
    },
    {
        value: 'split',
        label: 'Split',
        icon: <LineIcon name="split" />,
        title: 'The chapter’s sections beside the page',
    },
    {
        value: 'nodes',
        label: 'Nodes',
        icon: <LineIcon name="nodes" />,
        title: 'Every node and how they connect',
    },
];

/** Page | Split | Nodes, in the title bar and the phone's ⋯ menu. */
export function EditorViewSwitch({ view }: { view: EditorView }) {
    return <Segmented label="Editor view" value={view} options={VIEWS} onChange={setEditorView} />;
}

/** Asked once, the first time fanf.ink opens in this browser. */
export function EditorViewWelcome() {
    const dialog = useRef<HTMLDialogElement>(null);
    const [asked, setAsked] = useState(() => storedEditorView() !== null || fallback !== null);

    useEffect(() => {
        if (!asked && dialog.current && !dialog.current.open) dialog.current.showModal();
    }, [asked]);

    if (asked) return null;
    const choose = (view: EditorView) => {
        setEditorView(view);
        dialog.current?.close();
        setAsked(true);
    };
    return (
        <dialog
            ref={dialog}
            className="app-dialog editor-view-welcome"
            aria-labelledby="editor-view-welcome-title"
            onCancel={(event) => {
                event.preventDefault();
                choose('page');
            }}
        >
            <h2 id="editor-view-welcome-title">How would you like to edit?</h2>
            <div className="i-choices">
                <button className="i-choice is-primary" autoFocus onClick={() => choose('page')}>
                    <strong>Page</strong>
                    <span>
                        Write on the finished page, and add styles and ready-made blocks where you
                        want them. Best if you just want to write and post.
                    </span>
                </button>
                <button className="i-choice" onClick={() => choose('nodes')}>
                    <strong>Nodes</strong>
                    <span>
                        Wire modules together in a graph. For full control, if you’ve used
                        prechoster or node editors before.
                    </span>
                </button>
            </div>
            <p className="i-note">
                To switch later, use Page, Split and Nodes at the top (in the ⋯ menu on a phone).
            </p>
        </dialog>
    );
}
