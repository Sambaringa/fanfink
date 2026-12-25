import './sidebar.css';
import { ReactNode, useLayoutEffect, useRef, useState } from 'react';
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
import { OfflineDownload } from './components/offline-download';
import { DriveSyncControls } from './components/drive-sync';
import { openHelp } from './help-content';
import { LanguagePicker } from './language-picker';
import { useI18n } from '../i18n';
import { isCoarsePointer } from './focus-when-shown';

type PanelId = 'templates' | 'backup' | 'help';

const PANELS: { id: PanelId; titleKey: string; icon: LineIconName }[] = [
    { id: 'templates', titleKey: 'sidebar.panel.templates', icon: 'templates' },
    { id: 'backup', titleKey: 'sidebar.panel.backup', icon: 'cloud' },
    { id: 'help', titleKey: 'sidebar.panel.help', icon: 'help' },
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
    onLoad: (doc: Document, id: string) => void;
    isMemoryStorage?: boolean;
    liveWorks: () => Map<string, Document>;
    onImported: (ids: string[]) => void;
    /** Import and download buttons for work files. */
    fileActions: ReactNode;
}) {
    const { t } = useI18n();
    const [panel, setPanel] = useState<PanelId | null>(null);
    const entries = useRef(new Map<PanelId, HTMLButtonElement>());
    const backButton = useRef<HTMLButtonElement>(null);
    const drive = useDriveStatus();

    const panelTitle = (id: PanelId) => t(PANELS.find((entry) => entry.id === id)!.titleKey);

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
            aria-label={panelTitle(id)}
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
                        <span className="uikit-visually-hidden">
                            {t('sidebar.backToWorksFrom')}{' '}
                        </span>
                        {panelTitle(panel)}
                    </button>
                </header>
            ) : (
                <header className="i-heading">
                    <h2>{isMemoryStorage ? t('sidebar.worksInMemory') : t('sidebar.works')}</h2>
                    <button
                        type="button"
                        className="icon-button"
                        aria-label={t('sidebar.newWork')}
                        title={t('sidebar.newWork')}
                        onClick={onNew}
                    >
                        <LineIcon name="plus" />
                    </button>
                    <ActionMenu
                        portal
                        className="icon-button"
                        label={t('sidebar.moreWaysToAdd')}
                        actions={[
                            { label: t('sidebar.importFile'), run: onImportFile },
                            {
                                label: t('sidebar.startFromTemplate'),
                                run: () => open('templates'),
                            },
                            { label: t('sidebar.importBackup'), run: () => open('backup') },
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
                        <section className="i-backup" aria-label={t('sidebar.workFiles')}>
                            <h3 className="i-title">{t('sidebar.workFiles')}</h3>
                            <div className="i-buttons">
                                {fileActions}
                                <CreateShareUrl />
                            </div>
                        </section>
                    </>
                )}
                {show('help', <About />)}
            </div>
            <nav className="i-entries" aria-label={t('sidebar.more')}>
                {PANELS.map(({ id, titleKey, icon }) => (
                    <button
                        key={id}
                        type="button"
                        className="i-entry"
                        aria-expanded={panel === id}
                        aria-description={
                            id === 'backup' && drive ? t(DRIVE_LABELS[drive.state]) : undefined
                        }
                        ref={(node) => {
                            if (node) entries.current.set(id, node);
                            else entries.current.delete(id);
                        }}
                        onClick={() => (panel === id ? close() : open(id))}
                    >
                        <LineIcon name={icon} />
                        <span>{t(titleKey)}</span>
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
            <div className="i-language">
                <LanguagePicker />
            </div>
        </div>
    );
}

/** The name across the top; it stays while a panel is open. */
function Banner() {
    const { t } = useI18n();
    const [taglineBefore, taglineAfter = ''] = t('sidebar.tagline', { post: '\0' }).split('\0');
    return (
        <div className="i-banner">
            <div className="i-title-line">
                <h1>fanf.ink</h1>
                <span
                    className="i-version"
                    title={t('sidebar.revisionTitle', { hash: gitCommitHash })}
                >
                    {t('sidebar.revision')} {gitCommitHash}
                </span>
                <a href={sourceLink} target="_blank" rel="nofollow noreferrer">
                    {t('sidebar.source')}
                </a>
            </div>
            <p className="i-tagline">
                {taglineBefore}
                <PostName />
                {taglineAfter}
            </p>
        </div>
    );
}
const NAMES_FOR_POSTS = [
    'sidebar.postname.1',
    'sidebar.postname.2',
    'sidebar.postname.3',
    'sidebar.postname.4',
    'sidebar.postname.5',
    'sidebar.postname.6',
];

function PostName() {
    const { t, locale } = useI18n();
    const [nameIndex, setNameIndex] = useState(Math.floor(Math.random() * NAMES_FOR_POSTS.length));
    const node = useRef<HTMLSpanElement>(null);
    const prevWidth = useRef(0);
    const prevLocale = useRef(locale);

    useLayoutEffect(() => {
        const domNode = node.current;
        if (!domNode) return;
        const nodeWidth = domNode.offsetWidth;
        const fromWidth = prevLocale.current === locale ? prevWidth.current : 0;
        prevLocale.current = locale;
        prevWidth.current = nodeWidth;

        if (fromWidth && fromWidth !== nodeWidth) {
            for (const anim of domNode.getAnimations()) anim.cancel();
            domNode.animate([{ width: fromWidth + 'px' }, { width: nodeWidth + 'px' }], {
                duration: 200,
                easing: 'cubic-bezier(.2, .3, 0, 1)',
            });
        }
    }, [nameIndex, locale]);

    const cycle = () => {
        setNameIndex((nameIndex + 1) % NAMES_FOR_POSTS.length);
    };

    return (
        <span className="i-post" onClick={cycle} ref={node}>
            {t(NAMES_FOR_POSTS[nameIndex])}
        </span>
    );
}

function About() {
    const { t } = useI18n();
    return (
        <>
            <ul className="i-items" aria-label={t('sidebar.editorInfo')}>
                <li>
                    <Button run={() => openHelp()}>{t('sidebar.help.guides')}</Button>
                </li>
                <OfflineDownload />
            </ul>
            <nav className="i-legal" aria-label={t('sidebar.legal')}>
                <a href="/terms/" rel="noopener noreferrer" target="_blank">
                    {t('sidebar.legal.terms')}
                </a>
                <a href="/privacy/" rel="noopener noreferrer" target="_blank">
                    {t('sidebar.legal.privacy')}
                </a>
                <a href={sourceLink} rel="nofollow noreferrer" target="_blank">
                    {t('sidebar.legal.sourceCode')}
                </a>
                <p>{t('sidebar.legal.opensNewTab')}</p>
            </nav>
        </>
    );
}

function CreateShareUrl() {
    const { t } = useI18n();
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
                {t('sidebar.share.create')}
            </Button>
            <DirPopover
                label={t('sidebar.share.title')}
                open={open}
                onClose={() => {
                    setOpen(false);
                    setUrl('');
                }}
                anchor={button.current?.node}
                anchorBias="left"
            >
                <div className="i-dialog-contents">
                    <h1>{t('sidebar.share.title')}</h1>
                    <p>{t('sidebar.share.instructions')}</p>
                    <TextField
                        value={url}
                        onChange={setUrl}
                        aria-label={t('sidebar.share.uploadedUrl')}
                        placeholder={t('sidebar.share.placeholder')}
                    />
                    <p>{t('sidebar.share.result')}</p>
                    <TextField
                        value={shareUrl.toString()}
                        aria-label={t('sidebar.share.shareableUrl')}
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
            <p>{t('sidebar.share.description')}</p>
        </div>
    );
}
