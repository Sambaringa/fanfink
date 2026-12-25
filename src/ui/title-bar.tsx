import { useRef, useState } from 'react';
import type { SaveState } from '../storage/save-controller';
import { DirPopover } from '../uikit/dir-popover';
import { CompactChoice, CompactPopover } from './compact-popover';
import { LineIcon } from './components/icons';
import { SaveStatus } from './components/save-recovery';
import { EditorView, EditorViewSwitch } from './editor-view';
import { openHelp } from './help-content';
import type { ShellSlotName } from './shell';
import './title-bar.css';

export interface TitleBarTab {
    /** Null for a work that isn't saved yet. */
    id: string | null;
    title: string;
    active: boolean;
    open: () => void;
    close: () => void;
}

interface OpenWork {
    canUndo: boolean;
    canRedo: boolean;
    undo: () => void;
    redo: () => void;
    saveState: SaveState | null;
    openHistory: () => void;
}

interface Props {
    compact: boolean;
    sidebarId: string;
    sidebarOpen: boolean;
    onToggleSidebar: () => void;
    tabs: TitleBarTab[];
    onNew: () => void;
    onImportFile: () => void;
    onDownload: () => void;
    view: EditorView;
    work?: OpenWork;
    memoryOnly: boolean;
    storageError?: Error;
    slotRef: (name: ShellSlotName) => (node: HTMLElement | null) => void;
}

/**
 * The bar across the top. Desktops: works as tabs, the view, undo, saving and Post. Phones: the
 * open chapter and Post, with the rest in a menu.
 */
export function TitleBar(props: Props) {
    const { compact, sidebarOpen, tabs, onNew, view, work, memoryOnly, slotRef } = props;
    const sidebarLabel = sidebarOpen ? 'Close Works and settings' : 'Open Works and settings';
    const sidebarToggle = (
        <button
            type="button"
            className={'icon-button i-sidebar-toggle' + (sidebarOpen ? ' is-on' : '')}
            aria-label={sidebarLabel}
            aria-expanded={sidebarOpen}
            aria-controls={props.sidebarId}
            title={sidebarLabel}
            onClick={props.onToggleSidebar}
        >
            <LineIcon name="sidebar" />
        </button>
    );

    if (compact) {
        return (
            <header className="title-bar is-compact" role="toolbar" aria-label="Work">
                {sidebarToggle}
                {/* apart, or replacing the words would take what the editor put in the slot along */}
                {!work && <div className="i-chapter">No work open</div>}
                <div className="i-chapter" ref={slotRef('chapterTitle')} hidden={!work} />
                <PhoneMenu {...props} />
                <div className="i-post" ref={slotRef('post')} />
            </header>
        );
    }

    return (
        <header className="title-bar" role="toolbar" aria-label="Work">
            <div className="i-start">
                {sidebarToggle}
                <div className="application-tabs" role="tablist" aria-label="Open works">
                    {tabs.map((tab) => (
                        <WorkTab key={tab.id ?? 'virtual'} tab={tab} />
                    ))}
                </div>
                <button
                    type="button"
                    className="icon-button"
                    aria-label="New work"
                    title="New work"
                    onClick={onNew}
                >
                    <LineIcon name="plus" />
                </button>
            </div>
            <EditorViewSwitch view={view} />
            <div className="i-end">
                {memoryOnly && <MemoryStorageWarning error={props.storageError} />}
                <button
                    type="button"
                    className="icon-button"
                    aria-label="Undo"
                    title="Undo"
                    disabled={!work?.canUndo}
                    onClick={() => work?.undo()}
                >
                    <LineIcon name="undo" />
                </button>
                <button
                    type="button"
                    className="icon-button"
                    aria-label="Redo"
                    title="Redo"
                    disabled={!work?.canRedo}
                    onClick={() => work?.redo()}
                >
                    <LineIcon name="redo" />
                </button>
                {work?.saveState && (
                    <SaveStatus
                        state={work.saveState}
                        memoryOnly={memoryOnly}
                        onOpenHistory={work.openHistory}
                    />
                )}
                <div className="i-post" ref={slotRef('post')} />
            </div>
        </header>
    );
}

function WorkTab({ tab }: { tab: TitleBarTab }) {
    const controlsId = tab.id ? `application-tab-doc-${tab.id}` : 'application-tab-virtual';
    return (
        <div
            onPointerDown={(event) => {
                if (event.button === 0) tab.open();
            }}
            className={'i-tab' + (tab.active ? ' is-active' : '')}
        >
            <button
                type="button"
                className="i-open"
                role="tab"
                aria-selected={tab.active}
                aria-controls={controlsId}
                title={tab.title}
                onClick={tab.open}
            >
                {tab.id ? tab.title : <em>{tab.title}</em>}
            </button>
            <button
                type="button"
                className="i-close"
                onClick={(e) => {
                    e.stopPropagation();
                    tab.close();
                }}
                onPointerDown={(e) => e.stopPropagation()}
                aria-label={`close tab “${tab.title}”`}
                title={`close tab “${tab.title}”`}
            >
                <LineIcon name="close" />
            </button>
        </div>
    );
}

/** What doesn't fit on a phone's title bar. */
function PhoneMenu({
    tabs,
    onImportFile,
    onDownload,
    onNew,
    view,
    work,
    memoryOnly,
    slotRef,
}: Props) {
    const current = tabs.find((tab) => tab.active);
    return (
        <CompactPopover label="More" ellipsis actionList>
            {(close) => (
                <>
                    <div className="i-pair">
                        <CompactChoice disabled={!work?.canUndo} onClick={() => work?.undo()}>
                            Undo
                        </CompactChoice>
                        <CompactChoice disabled={!work?.canRedo} onClick={() => work?.redo()}>
                            Redo
                        </CompactChoice>
                    </div>
                    <div className="i-view">
                        <EditorViewSwitch view={view} />
                    </div>
                    <div className="i-from-editor" ref={slotRef('phoneMenu')} />
                    <CompactChoice
                        disabled={!work?.saveState}
                        onClick={() => close(work?.openHistory)}
                    >
                        Version history
                    </CompactChoice>
                    <CompactChoice onClick={() => close(onNew)}>New work</CompactChoice>
                    <CompactChoice
                        onClick={() => {
                            // the file picker only opens during the tap itself
                            onImportFile();
                            close();
                        }}
                    >
                        Import a file
                    </CompactChoice>
                    <CompactChoice disabled={!work} onClick={() => close(onDownload)}>
                        Download work file
                    </CompactChoice>
                    {current && (
                        <CompactChoice onClick={() => close(current.close)}>
                            Close this work
                        </CompactChoice>
                    )}
                    <CompactChoice onClick={() => close(openHelp)}>Help</CompactChoice>
                    {memoryOnly && (
                        <p>Browser storage is unavailable. Download your work to keep it.</p>
                    )}
                </>
            )}
        </CompactPopover>
    );
}

function MemoryStorageWarning({ error }: { error?: Error }) {
    const button = useRef<HTMLButtonElement>(null);
    const [popoverOpen, setPopoverOpen] = useState(false);

    return (
        <>
            <button
                className="i-memory-storage-warning"
                ref={button}
                onClick={() => setPopoverOpen(true)}
            >
                Storage unavailable
            </button>
            <DirPopover
                open={popoverOpen}
                onClose={() => setPopoverOpen(false)}
                anchor={button.current}
            >
                <div className="i-memory-storage-warning-details">
                    <div className="i-title">IndexedDB Storage could not be initialized</div>
                    <div className="i-subtitle">
                        Your open works will disappear when you close this tab.
                    </div>
                    <div className="i-error-title">
                        Storage initialization failed because of the following error:
                    </div>
                    <pre className="i-error">
                        {error ? error.toString() : '???'}
                        {'\n'}
                        {error?.stack}
                    </pre>
                </div>
            </DirPopover>
        </>
    );
}
