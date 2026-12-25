import { useEffect, useRef, useState } from 'react';
import { Document } from '../../document';
import { Checkpoint, checkpointSource, MAX_CHECKPOINTS } from '../../storage/checkpoints';
import { deserialize, serialize } from '../../storage';
import { SaveController, SaveState } from '../../storage/save-controller';
import { showConfirm } from '../dialogs';
import { downloadFile, safeFileName } from '../../util/download';
import { workWordCount } from '../../util/word-count';
import { useI18n } from '../../i18n';
import { translatePlural } from '../../i18n/messages';
import './save-recovery.css';
import { localizeVersionError } from '../../storage/versions/localize-error';
import Checkbox from '../../uikit/checkbox';
import { LineIcon } from './icons';

const STATUS_LABELS: Record<SaveState['status'], [short: string, long: string]> = {
    unsaved: ['save.status.unsaved', 'save.description.unsaved'],
    pending: ['save.status.pending', 'save.description.pending'],
    saving: ['save.status.saving', 'save.description.saving'],
    saved: ['save.status.saved', 'save.description.saved'],
    // unlike "Not saved yet", this one is a failure, so it must not read like it
    error: ['save.status.error', 'save.description.error'],
};

function saveFeedback(state: SaveState, memoryOnly: boolean, t: (key: string) => string) {
    const [labelKey, descriptionKey] =
        state.status === 'saved' && memoryOnly
            ? ['save.status.savedMemory', 'save.description.memoryOnly']
            : STATUS_LABELS[state.status];
    return {
        label: t(labelKey),
        description: t(descriptionKey),
        problem: state.status === 'error' || !!state.recoveryError,
    };
}

/** The same in passing, after the chapter's name on a phone ("Chapter 2 of 4, saved"). */
export function SaveCaption({ state, memoryOnly }: { state: SaveState; memoryOnly: boolean }) {
    const { t } = useI18n();
    const { label, description, problem } = saveFeedback(state, memoryOnly, t);
    return (
        <span
            className={'i-save-caption' + (problem ? ' has-problem' : '')}
            role="status"
            title={description}
        >
            {label.toLowerCase()}
        </span>
    );
}
/**
 * The title bar's save indicator for the work on screen. Autosave runs on its own; this only
 * reports it, and opens the work's version history.
 */
export function SaveStatus({
    state,
    memoryOnly,
    onOpenHistory,
}: {
    state: SaveState;
    memoryOnly: boolean;
    onOpenHistory: () => void;
}) {
    const { t, locale } = useI18n();
    const { label, description, problem } = saveFeedback(state, memoryOnly, t);
    const at =
        state.status === 'saved' &&
        state.savedAt &&
        new Date(state.savedAt).toLocaleTimeString(locale, {
            hour: 'numeric',
            minute: '2-digit',
        });
    return (
        <button
            className={'save-status is-' + state.status + (problem ? ' has-problem' : '')}
            // the status inside doesn't count towards the button's name
            aria-label={t('save.statusAriaLabel', {
                status: `${label}${at ? ` ${at}` : ''}`,
            })}
            title={`${description} ${t('save.clickHistory')}`}
            onClick={onOpenHistory}
        >
            <span className="i-dot" aria-hidden="true" />
            {/* the time stays out of the announcement, or every autosave would be read out */}
            <span>
                <span role="status">{label}</span>
                {at && ` ${at}`}
            </span>
            <LineIcon name="down" />
        </button>
    );
}

/** Shown above the editor only while the latest changes can't be saved. */
export function SaveErrorBanner({
    state,
    controller,
    work,
}: {
    state: SaveState;
    controller: SaveController;
    work: Document;
}) {
    const { t } = useI18n();
    const [busy, setBusy] = useState(false);
    const errorMessage = (error: unknown) =>
        localizeVersionError(error, t) ?? (error instanceof Error ? error.message : String(error));
    const conflictMessage =
        state.conflict === 'deleted'
            ? t('save.conflict.deleted')
            : state.conflict === 'changed'
            ? t('save.conflict.changed')
            : null;
    if (!state.error && !state.recoveryError && !conflictMessage) return null;
    return (
        <div className="save-error-banner" role="alert">
            <span className="i-message">
                {state.error || state.recoveryError
                    ? errorMessage(state.error ?? state.recoveryError)
                    : conflictMessage}
            </span>
            {state.error && (
                <>
                    <button
                        disabled={busy}
                        onClick={() => {
                            setBusy(true);
                            void controller
                                .flush()
                                .catch(() => {})
                                .finally(() => setBusy(false));
                        }}
                    >
                        {t('save.retry')}
                    </button>
                    <button
                        onClick={() =>
                            downloadFile(serialize(work, 'toml'), safeFileName(work.title, 'toml'))
                        }
                    >
                        {t('save.download')}
                    </button>
                </>
            )}
        </div>
    );
}

function formatWhen(
    at: string,
    now = new Date(),
    t: (key: string) => string,
    locale: string
): string {
    const date = new Date(at);
    const time = date.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' });
    const days = Math.round(
        (new Date(now.toDateString()).getTime() - new Date(date.toDateString()).getTime()) /
            86_400_000
    );
    if (days === 0) return `${t('history.today')}, ${time}`;
    if (days === 1) return `${t('history.yesterday')}, ${time}`;
    return `${date.toLocaleDateString(locale, {
        month: 'short',
        day: 'numeric',
        ...(date.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}),
    })}, ${time}`;
}

/** How much editing a version comes after; a tooltip, since what changed says more. */
function formatEditing(ms: number, t: (key: string) => string): string {
    const minutes = Math.floor(ms / 60_000);
    if (minutes < 1) return t('history.savedAtStart');
    if (minutes < 60) return `${t('history.savedAfter')} ${minutes} ${t('history.minutes')}`;
    return `${t('history.savedAfter')} ${Math.floor(minutes / 60)} ${t('history.hours')} ${
        minutes % 60
    } ${t('history.minutes')}`;
}

/** What a writer would compare two versions by; null when the version can't be read. */
export type VersionSummary = { words: number; chapters: number } | null;

/** Versions never change, so each is summarized once per session, by checkpoint id. */
const summaries = new Map<string, VersionSummary>();

function summarize(source: string): VersionSummary {
    try {
        const work = deserialize(source);
        return { words: workWordCount(work), chapters: work.parts.length };
    } catch {
        return null;
    }
}

/**
 * Summarizes every version while the dialog is open, newest first (the top of the list), in
 * short slices so a long history doesn't freeze the page.
 */
function useVersionSummaries(
    open: boolean,
    recovery: SaveState['recovery']
): Map<string, VersionSummary> {
    const [, repaint] = useState(0);
    const { entries } = recovery;
    useEffect(() => {
        if (!open || entries.every((entry) => summaries.has(entry.id))) return;
        let cancelled = false;
        void (async () => {
            let sliceStart = Date.now();
            for (const { id } of [...entries].reverse()) {
                if (summaries.has(id)) continue;
                let summary: VersionSummary = null;
                try {
                    summary = summarize(checkpointSource(recovery, id));
                } catch {
                    // Damaged history: the version keeps its date, and opening it says why.
                }
                summaries.set(id, summary);
                if (Date.now() - sliceStart < 12) continue;
                repaint((n) => n + 1);
                await new Promise((resolve) => setTimeout(resolve));
                if (cancelled) return;
                sliceStart = Date.now();
            }
            if (!cancelled) repaint((n) => n + 1);
        })();
        return () => {
            cancelled = true;
        };
    }, [open, entries]);
    return summaries;
}

/** "1,200 words": the plural form comes from the language's own rules (one/few/many/other). */
function plural(
    t: (key: string, values?: Record<string, string | number>) => string,
    base: string,
    n: number,
    locale: string
): string {
    return translatePlural(t, base, n, locale, {
        count: n.toLocaleString(locale),
    });
}

/** What changed in a version since the one before it, e.g. "+85 words · 1 chapter added". */
export function describeVersion(
    version: VersionSummary | undefined,
    previous: VersionSummary | undefined,
    t: (key: string, values?: Record<string, string | number>) => string,
    locale = 'en'
): string {
    if (version === undefined) return '';
    if (version === null) return t('history.unreadable');

    if (!previous) {
        return [
            plural(t, 'history.wordsCount', version.words, locale),
            plural(t, 'history.chaptersCount', version.chapters, locale),
        ].join(' · ');
    }

    const changes = [];
    const words = version.words - previous.words;
    if (words) {
        changes.push(
            `${words > 0 ? '+' : '−'}${plural(t, 'history.wordsCount', Math.abs(words), locale)}`
        );
    }

    const chapters = version.chapters - previous.chapters;
    if (chapters) {
        const base = chapters > 0 ? 'history.chaptersAdded' : 'history.chaptersRemoved';
        changes.push(plural(t, base, Math.abs(chapters), locale));
    }

    return changes.join(' · ') || t('history.sameWordCount');
}

/** A version's contents, read on demand; damaged history reports its error instead. */
function readVersion(
    entries: Checkpoint[],
    state: SaveState['recovery'],
    id: string,
    t: (key: string, values?: Record<string, string | number>) => string
): { source: string; work: Document } | { error: 'gone' | 'unknown'; details?: string } {
    if (!entries.some((entry) => entry.id === id)) {
        return { error: 'gone' };
    }
    try {
        const source = checkpointSource(state, id);
        return { source, work: deserialize(source) };
    } catch (error) {
        const localizedError = localizeVersionError(error, t);

        return {
            error: 'unknown',
            details: localizedError ?? String(error),
        };
    }
}

/**
 * The work's version history: turning it on, browsing saved versions, and restoring or
 * downloading one. Restoring is undoable and keeps the current draft as a version too.
 */
export function VersionHistory({
    open,
    onClose,
    state,
    controller,
    memoryOnly,
}: {
    open: boolean;
    onClose: () => void;
    state: SaveState;
    controller: SaveController;
    memoryOnly: boolean;
}) {
    const { t, locale } = useI18n();
    const [selected, setSelected] = useState('');
    const [message, setMessage] = useState('');
    const [busy, setBusy] = useState(false);
    const dialog = useRef<HTMLDialogElement>(null);
    const errorMessage = (error: unknown) =>
        localizeVersionError(error, t) ?? (error instanceof Error ? error.message : String(error));
    useEffect(() => {
        if (open && !dialog.current?.open) {
            dialog.current?.showModal();
            setMessage('');
            void controller.refreshRecovery().catch((error) => setMessage(errorMessage(error)));
        }
        if (!open && dialog.current?.open) dialog.current.close();
    }, [open]);

    const run = async (action: () => Promise<void>) => {
        setBusy(true);
        setMessage('');
        try {
            await action();
        } catch (error) {
            setMessage(errorMessage(error));
        } finally {
            setBusy(false);
        }
    };

    const { enabled, entries } = state.recovery;
    const versionSummaries = useVersionSummaries(open, state.recovery);
    // newest first, each with what changed since the version before it
    const newestFirst = entries
        .map((entry, i) => ({
            entry,
            change: describeVersion(
                versionSummaries.get(entry.id),
                i > 0 ? versionSummaries.get(entries[i - 1].id) : null,
                t,
                locale
            ),
        }))
        .reverse();
    const version = selected ? readVersion(entries, state.recovery, selected, t) : null;

    return (
        <dialog
            ref={dialog}
            className="version-history"
            aria-labelledby="version-history-title"
            onCancel={(event) => {
                event.preventDefault();
                onClose();
            }}
        >
            <header className="i-heading">
                <h2 id="version-history-title">{t('history.title')}</h2>
                <button className="i-close" onClick={onClose} aria-label={t('history.close')}>
                    ×
                </button>
            </header>
            <p className="i-intro">{t('history.intro')}</p>
            {memoryOnly && <p className="i-warning">{t('history.memoryWarning')}</p>}
            <label className="i-toggle">
                <Checkbox
                    checked={enabled}
                    disabled={busy}
                    onChange={(checked) => {
                        const on = checked;
                        void run(async () => {
                            await controller.setEnabled(on);
                            await controller.flush();
                        });
                    }}
                />
                <span>
                    <strong>{t('history.keepVersions')}</strong>
                    <small>
                        {t('history.keepDescriptionBefore')} {MAX_CHECKPOINTS}{' '}
                        {t('history.keepDescriptionAfter')}
                    </small>
                </span>
            </label>
            {state.recoveryError && (
                <p className="i-warning">{errorMessage(state.recoveryError)}</p>
            )}
            {message && (
                <p className="i-message" role="status">
                    {message}
                </p>
            )}
            {entries.length ? (
                <div className="i-browser">
                    <ul className="i-versions" aria-label={t('history.savedVersions')}>
                        {newestFirst.map(({ entry, change }, i) => (
                            <li key={entry.id}>
                                <button
                                    aria-pressed={entry.id === selected}
                                    title={formatEditing(entry.activeMs, t)}
                                    onClick={() => setSelected(entry.id)}
                                >
                                    <span className="i-when">
                                        {formatWhen(entry.at, new Date(), t, locale)}
                                    </span>
                                    <span className="i-detail">
                                        {[i === 0 ? t('history.latest') : '', change]
                                            .filter(Boolean)
                                            .join(' · ')}
                                    </span>
                                </button>
                            </li>
                        ))}
                    </ul>
                    <div className="i-version">
                        {!version ? (
                            <p className="i-empty">{t('history.pickVersion')}</p>
                        ) : 'error' in version ? (
                            <p className="i-warning">
                                {version.error === 'gone'
                                    ? t('history.versionGone')
                                    : version.details}
                            </p>
                        ) : (
                            <>
                                <h3>{version.work.title || t('history.untitled')}</h3>
                                <p>
                                    {plural(
                                        t,
                                        'history.chaptersCount',
                                        version.work.parts.length,
                                        locale
                                    )}
                                    {' · '}
                                    {plural(
                                        t,
                                        'history.modulesCount',
                                        version.work.modules.length,
                                        locale
                                    )}
                                    {version.work.author
                                        ? ` · ${t('history.by')} ${version.work.author}`
                                        : ''}
                                </p>
                                <div className="i-actions">
                                    <button
                                        className="is-primary"
                                        disabled={busy}
                                        onClick={() =>
                                            void run(async () => {
                                                await controller.restore(selected);
                                                await controller.flush();
                                                setMessage(t('history.restored'));
                                            })
                                        }
                                    >
                                        {t('history.restore')}
                                    </button>
                                    <button
                                        disabled={busy}
                                        onClick={() =>
                                            downloadFile(
                                                version.source,
                                                safeFileName(version.work.title, 'toml')
                                            )
                                        }
                                    >
                                        {t('history.download')}
                                    </button>
                                </div>
                                <details>
                                    <summary>{t('history.showFile')}</summary>
                                    <pre>{version.source}</pre>
                                </details>
                            </>
                        )}
                    </div>
                </div>
            ) : (
                <p className="i-empty">
                    {enabled ? t('history.noVersions') : t('history.turnOnHint')}
                </p>
            )}
            {entries.length > 0 && (
                <footer className="i-footer">
                    <button
                        className="is-danger"
                        disabled={busy}
                        onClick={() =>
                            void run(async () => {
                                const yes = await showConfirm(t('history.confirmDelete'), {
                                    confirmLabel: t('history.confirmDeleteButton'),
                                    danger: true,
                                });
                                if (!yes) return;
                                await controller.clearHistory();
                                setSelected('');
                            })
                        }
                    >
                        {t('history.deleteAllVersions')}
                    </button>
                    <span className="i-hint">{t('history.libraryHint')}</span>
                </footer>
            )}
        </dialog>
    );
}
