import './sidebar.css';
import { ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Document } from '../document';
import { ExamplesMenu } from './examples';
// @ts-ignore
import { homepage as sourceLink } from '../../package.json';
import { gitCommitHash } from 'eo3:config';
import { Button } from '../uikit/button';
import { DirPopover } from '../uikit/dir-popover';
import { TextField } from '../uikit/text-field';
import { DRIVE_LABELS, useDriveStatus } from '../drive/status';
import { ActionMenu } from './components/action-menu';
import { LineIcon, LineIconName } from './components/icons';
import { LibraryBackupControls } from './components/library-backup';
import { openHelp } from './help-content';
import { OfflineDownload } from './components/offline-download';
import { DriveSyncControls } from './components/drive-sync';
import { isCoarsePointer } from './focus-when-shown';

type PanelId = 'templates' | 'backup' | 'help';

const PANELS: { id: PanelId; title: string; icon: LineIconName }[] = [
    { id: 'templates', title: 'Templates', icon: 'templates' },
    { id: 'backup', title: 'Backup and sync', icon: 'cloud' },
    { id: 'help', title: 'Help and about', icon: 'help' },
];

/**
 * The works in this browser, with three panels at the bottom that open in their place. The
 * panels stay mounted while closed: Drive keeps syncing, and a download keeps its progress.
 */
export function ApplicationSidebar({
    works,
    onNew,
    onImportFile,
    onLoad,
    isMemoryStorage,
    liveWorks,
    onImported,
    fileActions,
}: {
    /** The list of works (`WorksList`). */
    works: ReactNode;
    onNew: () => void;
    onImportFile: () => void;
    onLoad: (doc: Document) => void;
    isMemoryStorage?: boolean;
    liveWorks: () => Map<string, Document>;
    onImported: (ids: string[]) => void;
    /** Import and download buttons for work files. */
    fileActions: ReactNode;
}) {
    const [panel, setPanel] = useState<PanelId | null>(null);
    const entries = useRef(new Map<PanelId, HTMLButtonElement>());
    const backButton = useRef<HTMLButtonElement>(null);
    const drive = useDriveStatus();

    const open = (id: PanelId) => {
        setPanel(id);
        if (!isCoarsePointer()) setTimeout(() => backButton.current?.focus());
    };
    const close = () => {
        const from = panel;
        setPanel(null);
        if (from) setTimeout(() => entries.current.get(from)?.focus());
    };
    const show = (id: PanelId, contents: ReactNode) => (
        <div
            className="sidebar-panel"
            role="group"
            aria-label={PANELS.find((entry) => entry.id === id)!.title}
            hidden={panel !== id}
        >
            {contents}
        </div>
    );

    return (
        <div className="application-sidebar">
            <Banner />
            {panel ? (
                <header className="i-heading">
                    <button type="button" className="i-back" ref={backButton} onClick={close}>
                        <LineIcon name="right" />
                        <span className="uikit-visually-hidden">Back to works from </span>
                        {PANELS.find((entry) => entry.id === panel)!.title}
                    </button>
                </header>
            ) : (
                <header className="i-heading">
                    <h2>{isMemoryStorage ? 'Works in memory' : 'Works'}</h2>
                    <button
                        type="button"
                        className="icon-button"
                        aria-label="New work"
                        title="New work"
                        onClick={onNew}
                    >
                        <LineIcon name="plus" />
                    </button>
                    <ActionMenu
                        portal
                        className="icon-button"
                        label="More ways to add works"
                        actions={[
                            { label: 'Import a file…', run: onImportFile },
                            { label: 'Start from a template…', run: () => open('templates') },
                            { label: 'Import a backup…', run: () => open('backup') },
                        ]}
                    />
                </header>
            )}
            <div className="i-scroll">
                <div hidden={panel !== null}>{works}</div>
                {show('templates', <ExamplesMenu onLoad={onLoad} />)}
                {show(
                    'backup',
                    <>
                        {!isMemoryStorage && <DriveSyncControls onImported={onImported} />}
                        <LibraryBackupControls liveWorks={liveWorks} onImported={onImported} />
                        <section className="i-backup" aria-label="Work files">
                            <h3 className="i-title">Work files</h3>
                            <div className="i-buttons">
                                {fileActions}
                                <CreateShareUrl />
                            </div>
                        </section>
                    </>
                )}
                {show('help', <About />)}
            </div>
            <nav className="i-entries" aria-label="More">
                {PANELS.map(({ id, title, icon }) => (
                    <button
                        key={id}
                        type="button"
                        className="i-entry"
                        aria-expanded={panel === id}
                        aria-description={
                            id === 'backup' && drive ? DRIVE_LABELS[drive.state] : undefined
                        }
                        ref={(node) => {
                            if (node) entries.current.set(id, node);
                            else entries.current.delete(id);
                        }}
                        onClick={() => (panel === id ? close() : open(id))}
                    >
                        <LineIcon name={icon} />
                        <span>{title}</span>
                        {id === 'backup' && drive && (
                            <span
                                className={
                                    'status-dot is-' +
                                    {
                                        synced: 'ok',
                                        syncing: 'mute',
                                        offline: 'mute',
                                        problem: 'warn',
                                    }[drive.state]
                                }
                                title={drive.detail}
                            />
                        )}
                    </button>
                ))}
            </nav>
        </div>
    );
}

/** The name across the top; it stays while a panel is open. */
function Banner() {
    return (
        <div className="i-banner">
            <div className="i-title-line">
                <h1>fanf.ink</h1>
                <span className="i-version" title={'fanf.ink revision ' + gitCommitHash}>
                    rev. {gitCommitHash}
                </span>
                <a href={sourceLink} target="_blank" rel="nofollow noreferrer">
                    source
                </a>
            </div>
            <p className="i-tagline">
                <PostName /> <span className="i-end">preprocessor</span>
            </p>
        </div>
    );
}

const NAMES_FOR_POSTS = [
    'ao3 fanfic',
    'ao3 fanfiction',
    'ao3 fic',
    'archive o3 fanfic',
    'archive of our own fan fiction',
    'archive of our own fic',
];

function PostName() {
    const [nameIndex, setNameIndex] = useState(Math.floor(Math.random() * NAMES_FOR_POSTS.length));
    const node = useRef<HTMLSpanElement>(null);
    const [width, setWidth] = useState(0);

    useEffect(() => {
        // get initial width
        if (node.current) setWidth(node.current.offsetWidth);
    }, []);

    useLayoutEffect(() => {
        const domNode = node.current;
        if (!domNode) return;
        const nodeWidth = domNode.offsetWidth;
        const prevWidth = width;
        setWidth(nodeWidth);

        if (prevWidth) {
            for (const anim of domNode.getAnimations()) anim.cancel();
            domNode.animate([{ width: prevWidth + 'px' }, { width: nodeWidth + 'px' }], {
                duration: 200,
                easing: 'cubic-bezier(.2, .3, 0, 1)',
            });
        }
    }, [nameIndex]);

    const cycle = () => {
        setNameIndex((nameIndex + 1) % NAMES_FOR_POSTS.length);
    };

    return (
        <span className="i-post" onClick={cycle} ref={node}>
            {NAMES_FOR_POSTS[nameIndex]}
        </span>
    );
}

function About() {
    return (
        <>
            <ul className="i-items" aria-label="Editor information">
                <li>
                    <Button run={() => openHelp()}>Help and guides</Button>
                </li>
                <OfflineDownload />
            </ul>
            <nav className="i-legal" aria-label="Legal">
                <a href="/terms/" rel="noopener noreferrer" target="_blank">
                    Terms of Service
                </a>
                <a href="/privacy/" rel="noopener noreferrer" target="_blank">
                    Privacy Policy
                </a>
                <a href={sourceLink} rel="nofollow noreferrer" target="_blank">
                    Source code
                </a>
                <p>These open in a new tab.</p>
            </nav>
        </>
    );
}

function CreateShareUrl() {
    const button = useRef<Button>(null);
    const [open, setOpen] = useState(false);
    const [url, setUrl] = useState('');

    const shareUrl = new URL(location.href);
    const shareUrlParams = new URLSearchParams();
    shareUrlParams.append('open-url', url);
    shareUrl.search = shareUrlParams.toString();
    shareUrl.hash = '';

    return (
        <div className="create-share-url">
            <Button run={() => setOpen(true)} ref={button}>
                Create shareable URL
            </Button>
            <DirPopover
                label="Create shareable URL"
                open={open}
                onClose={() => {
                    setOpen(false);
                    setUrl('');
                }}
                anchor={button.current?.node}
                anchorBias="left"
            >
                <div className="i-dialog-contents">
                    <h1>Create Shareable URL</h1>
                    <p>
                        Save your document and upload it somewhere that allows cross-origin access
                        and paste it below!
                    </p>
                    <TextField
                        aria-label="Uploaded work URL"
                        value={url}
                        onChange={setUrl}
                        placeholder="e.g. https://gist.githubusercontent.com/..."
                    />
                    <p>Result:</p>
                    <TextField
                        aria-label="Shareable URL"
                        value={shareUrl.toString()}
                        onChange={() => {}}
                        readOnly
                        onFocus={(e) => {
                            e.target.select();
                        }}
                        onPointerUp={(e) => {
                            const field = e.currentTarget;
                            requestAnimationFrame(() => {
                                field.select();
                            });
                        }}
                    />
                </div>
            </DirPopover>
        </div>
    );
}
