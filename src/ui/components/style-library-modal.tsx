import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CSS_PIECES, type CssPiece, type CssPieceKind } from '../../editor/css-pieces';
import { lintStyleTemplate, type StyleField } from '../../editor/style-template';
import {
    inspectStyleForAo3,
    isValidCssClassName,
    normalizeStyleEntry,
    parseStylePackFile,
    slugifyClassName,
    stringifyStylePackFile,
    stylePackFileName,
    type StylePackFile,
    type StylePackStyle,
} from '../../storage/style-file';
import {
    buildStylePackExport,
    importStylePack,
    listLibraryStyles,
    removeLibraryStyle,
    saveLibraryStyle,
    subscribeLibraryStyles,
    updateLibraryStyle,
    type LibraryStyle,
} from '../../storage/style-library';
import { downloadFile } from '../../util/download';
import { StyleSwatch } from './style-swatch';
import './style-library-modal.css';
import { useI18n } from '../../i18n';
import { translatePlural } from '../../i18n/messages';
import Checkbox from '../../uikit/checkbox';

export type StyleLibraryTab = 'create' | 'import' | 'library';

const MAX_IMPORT_BYTES = 2 * 1024 * 1024;

type Translate = ReturnType<typeof useI18n>['t'];

function getFieldCountLabel(count: number, t: Translate, locale: string): string {
    return translatePlural(t, 'styleModal.fields', count, locale);
}

function getStyleCountLabel(count: number, t: Translate, locale: string): string {
    return translatePlural(t, 'styleModal.import.styleCount', count, locale);
}

function getWarningCountLabel(count: number, t: Translate, locale: string): string {
    return translatePlural(t, 'styleModal.import.warningCount', count, locale);
}
interface DraftStyle {
    label: string;
    description: string;
    kind: CssPieceKind;
    className: string;
    previewSample: string;
    css: string;
    templateHtml: string;
    fields: StyleField[];
    previewHtml: string;
    previewCss: string;
    author: string;
    pack: string;
}

const STARTERS: Record<CssPieceKind, Omit<DraftStyle, 'author' | 'pack'>> = {
    inline: {
        label: 'Golden glint',
        description: 'Warm gilded accent text for magic or emphasis',
        kind: 'inline',
        className: 'fx-gold-glint',
        previewSample: 'shimmer',
        css: `.fx-gold-glint {
  color: #8a5a00;
  background-color: #fff6d6;
  border-bottom: 2px solid #d4a017;
  padding: 0 0.25em;
  border-radius: 0.2em;
  font-weight: bold;
}`,
        templateHtml: '',
        fields: [],
        previewHtml: '',
        previewCss: '',
    },
    block: {
        label: 'System alert',
        description: 'Crisp sci-fi notification panel for HUD messages',
        kind: 'block',
        className: 'fx-sys-alert',
        previewSample: '[ALERT] Hull breach',
        css: `.fx-sys-alert {
  background-color: #101926;
  color: #9be8ff;
  border: 1px solid #2b6cb0;
  border-left: 4px solid #38bdf8;
  border-radius: 0.35em;
  padding: 0.85em 1.1em;
  margin: 1em 0;
  font-family: monospace;
  line-height: 1.5;
}
.fx-sys-alert p:last-child {
  margin-bottom: 0;
}`,
        templateHtml: '',
        fields: [],
        previewHtml: '',
        previewCss: '',
    },
    template: {
        label: 'Social post',
        description: 'Compact social media card with handle and timestamp',
        kind: 'template',
        className: 'fx-social-post',
        previewSample: 'Wait, did that really just happen?!',
        css: `.fx-social-post {
  max-width: 28em;
  margin: 1em auto;
  padding: 0.9em 1.1em;
  border: 1px solid #d8dee6;
  border-radius: 0.75em;
  background-color: #ffffff;
  color: #1c2430;
  font-family: sans-serif;
  line-height: 1.45;
}
.fx-social-post .fx-social-head {
  margin: 0 0 0.45em;
  font-size: 0.92em;
}
.fx-social-post .fx-social-handle {
  color: #5b6b7c;
  font-size: 0.92em;
}
.fx-social-post .fx-social-body {
  margin: 0 0 0.55em;
}
.fx-social-post .fx-social-meta {
  margin: 0;
  color: #6b7785;
  font-size: 0.8em;
}`,
        templateHtml: `<div class="fx-social-post">
  <p class="fx-social-head"><strong>Display Name</strong> <span class="fx-social-handle">@handle</span></p>
  <p class="fx-social-body">{{selection|Write the post text here…}}</p>
  <p class="fx-social-meta">11:42 PM · 1.2K Likes</p>
</div>`,
        fields: [],
        previewHtml: '',
        previewCss: '',
    },
};

function getLocalizedStarter(
    kind: CssPieceKind,
    t: Translate
): Omit<DraftStyle, 'author' | 'pack'> {
    const starter = STARTERS[kind];

    const labelKey = `styleModal.starter.${kind}.label`;
    const descriptionKey = `styleModal.starter.${kind}.description`;
    const previewKey = `styleModal.starter.${kind}.previewSample`;

    const label = t(labelKey);
    const description = t(descriptionKey);
    const previewSample = t(previewKey);

    return {
        ...starter,
        label: label === labelKey ? starter.label : label,
        description: description === descriptionKey
            ? starter.description
            : description,
        previewSample: previewSample === previewKey
            ? starter.previewSample
            : previewSample,
    };
}

function blankDraft(
    kind: CssPieceKind,
    t: Translate
): DraftStyle {
    return {
        ...getLocalizedStarter(kind, t),
        author: '',
        pack: '',
    };
}

function entryToDraft(entry: LibraryStyle): DraftStyle {
    return {
        label: entry.style.label,
        description: entry.style.description,
        kind: entry.style.kind,
        className: entry.style.className,
        previewSample: entry.style.previewSample,
        css: entry.style.css,
        templateHtml: entry.style.templateHtml ?? '',
        fields: entry.style.fields ?? [],
        previewHtml: entry.style.previewHtml ?? '',
        previewCss: entry.style.previewCss ?? '',
        author: entry.style.author ?? entry.author ?? '',
        pack: entry.pack ?? '',
    };
}

function getPieceText(
    piece: CssPiece,
    part: 'label' | 'description',
    t: Translate
): string {
    const key = `editor.styles.pieces.${piece.id}.${part}`;
    const translated = t(key);

    return translated === key ? piece[part] : translated;
}

/**
 * A built-in style as a starting point for your own: everything it does is ordinary style data,
 * so a copy behaves the same. Its main class gets a new name so the two don't clash.
 */
function pieceToDraft(piece: CssPiece, t: Translate): DraftStyle {
    const next = `my-${piece.className.replace(/^fx-/, '')}`;
    const pattern = new RegExp(
        `(?<![\\w-])${piece.className.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w-])`,
        'g'
    );
    const rename = (text = '') => text.replace(pattern, next);
    return {
        label: t('styleModal.builtIn.copyName', {
            name: getPieceText(piece, 'label', t),
        }),
        description: getPieceText(piece, 'description', t),
        kind: piece.kind,
        className: next,
        previewSample: piece.previewSample,
        css: rename(piece.css),
        templateHtml: rename(piece.templateHtml),
        fields: (piece.fields ?? []).map((field) => ({ ...field })),
        previewHtml: rename(piece.previewHtml),
        previewCss: rename(piece.previewCss),
        author: '',
        pack: '',
    };
}

function kindLabel(kind: CssPieceKind, t: Translate): string {
    if (kind === 'inline') return t('styleModal.kind.inline');
    if (kind === 'block') return t('styleModal.kind.block');
    return t('styleModal.kind.template');
}

export function StyleLibraryModal({
    open,
    initialTab = 'import',
    initialEditId = null,
    onClose,
}: {
    open: boolean;
    initialTab?: StyleLibraryTab;
    initialEditId?: string | null;
    onClose: () => void;
}) {
    const dialogRef = useRef<HTMLDialogElement>(null);
    const [tab, setTab] = useState<StyleLibraryTab>(initialTab);
    const [entries, setEntries] = useState<LibraryStyle[]>(() => listLibraryStyles());
    const [editingId, setEditingId] = useState<string | null>(initialEditId);
    const { t } = useI18n();
    /** A built-in copied as the start of a new style ("Copy & edit"). */
    const [seed, setSeed] = useState<DraftStyle | null>(null);

    // Sync library entries across mutations / tabs.
    useEffect(() => {
        const refresh = () => setEntries(listLibraryStyles());
        refresh();
        return subscribeLibraryStyles(refresh);
    }, []);

    // Open/close native <dialog> and reset initial tab when opened.
    useEffect(() => {
        const node = dialogRef.current;
        if (!node) return;
        if (open) {
            setTab(initialTab);
            setEditingId(initialEditId);
            if (!node.open) node.showModal();
        } else if (node.open) {
            node.close();
        }
    }, [open, initialTab, initialEditId]);

    const dialog = (
        <dialog
            ref={dialogRef}
            className="eo3-style-modal"
            aria-label={t('styleModal.title')}
            onCancel={(e) => {
                e.preventDefault();
                onClose();
            }}
            onClick={(e) => {
                if (e.target === dialogRef.current) onClose();
            }}
        >
            {open ? (
                <div className="i-modal-shell">
                    <header className="i-modal-header">
                        <div className="i-modal-title-group">
                            <h2>{t('styleModal.title')}</h2>
                            <div
                                className="i-modal-tabs"
                                role="tablist"
                                aria-label={t('styleModal.tabs')}
                            >
                                <button
                                    type="button"
                                    role="tab"
                                    aria-selected={tab === 'import'}
                                    className={tab === 'import' ? 'is-active' : ''}
                                    onClick={() => setTab('import')}
                                >
                                    {t('styleModal.import')}
                                </button>
                                <button
                                    type="button"
                                    role="tab"
                                    aria-selected={tab === 'create'}
                                    className={tab === 'create' ? 'is-active' : ''}
                                    onClick={() => setTab('create')}
                                >
                                    {editingId ? t('styleModal.edit') : t('styleModal.createExport')}
                                </button>
                                <button
                                    type="button"
                                    role="tab"
                                    aria-selected={tab === 'library'}
                                    className={tab === 'library' ? 'is-active' : ''}
                                    onClick={() => setTab('library')}
                                >
                                    <span>{t('styleModal.libraryExport')}</span>
                                    {entries.length ? (
                                        <span className="i-tab-count">{entries.length}</span>
                                    ) : null}
                                </button>
                            </div>
                        </div>
                        <button
                            type="button"
                            className="i-modal-close"
                            aria-label={t('styleModal.close')}
                            onClick={onClose}
                        >
                            ×
                        </button>
                    </header>

                    <div className="i-modal-body">
                        {tab === 'import' ? (
                            <ImportPackTab onImported={() => setTab('library')} />
                        ) : tab === 'create' ? (
                            <CreateStyleTab
                                seed={seed}
                                editingEntry={
                                    editingId
                                        ? entries.find((e) => e.id === editingId) ?? null
                                        : null
                                }
                                onDoneEditing={() => setEditingId(null)}
                            />
                        ) : (
                            <LibraryExportTab
                                entries={entries}
                                onEdit={(id) => {
                                    setEditingId(id);
                                    setTab('create');
                                }}
                                onDuplicate={(piece) => {
                                    setEditingId(null);
                                    setSeed(pieceToDraft(piece, t));
                                    setTab('create');
                                }}
                                onGoImport={() => setTab('import')}
                                onGoCreate={() => {
                                    setEditingId(null);
                                    setTab('create');
                                }}
                            />
                        )}
                    </div>
                </div>
            ) : null}
        </dialog>
    );

    return typeof document !== 'undefined' ? createPortal(dialog, document.body) : dialog;
}

/* ── Import Tab ─────────────────────────────────────────────────────────────────────────────── */

function ImportPackTab({ onImported }: { onImported: () => void }) {
    const fileInputRef = useRef<HTMLInputElement>(null);
    const [pendingPack, setPendingPack] = useState<StylePackFile | null>(null);
    const [cleanCssOnImport, setCleanCssOnImport] = useState(false);
    const [pastedJson, setPastedJson] = useState('');
    const [dragOver, setDragOver] = useState(false);
    const [error, setError] = useState('');
    const [status, setStatus] = useState('');
    const { t, locale } = useI18n();

    const loadSource = (source: string) => {
        setError('');
        setStatus('');
        try {
            const pack = parseStylePackFile(source, t);
            setPendingPack(pack);
        } catch (err) {
            setPendingPack(null);
            setError(err instanceof Error ? err.message : String(err));
        }
    };

    const handleFile = async (file: File | undefined) => {
        if (!file) return;
        if (file.size > MAX_IMPORT_BYTES) {
            setError(t('styleModal.import.error.fileTooLarge'));
            return;
        }
        try {
            const text = await file.text();
            loadSource(text);
        } catch (err) {
            setError(err instanceof Error ? err.message : String(err));
        }
    };

    const inspections = useMemo(() => {
        if (!pendingPack) return [];
        return pendingPack.styles.map((style) => inspectStyleForAo3(style, t));
    }, [pendingPack, t]);

    const anyCssWarnings = inspections.some((item) => item.cssWarnings.length > 0);

    const confirmImport = () => {
        if (!pendingPack) return;
        try {
            const result = importStylePack(pendingPack, { cleanCssForAo3: cleanCssOnImport });
            const parts: string[] = [];

            if (result.added) {
                parts.push(t('styleModal.import.status.added', { count: result.added }));
            }

            if (result.updated) {
                parts.push(t('styleModal.import.status.updated', { count: result.updated }));
            }

            setStatus(
                t('styleModal.import.status.success', {
                    title: pendingPack.title,
                    details: parts.join(', ') || t('styleModal.import.status.noChanges'),
                })
            );
            setPendingPack(null);
            setPastedJson('');
            onImported();
        } catch (err) {
            setError(err instanceof Error ? err.message : String(err));
        }
    };

    return (
        <div className="i-tab-import">
            <p className="i-tab-intro">
                {t('styleModal.import.intro')}
            </p>

            <div
                className={'i-dropzone' + (dragOver ? ' is-dragover' : '')}
                onDragOver={(e) => {
                    e.preventDefault();
                    setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => {
                    e.preventDefault();
                    setDragOver(false);
                    void handleFile(e.dataTransfer.files?.[0]);
                }}
            >
                <span className="i-dropzone-icon" aria-hidden="true">
                    <svg viewBox="0 0 24 24" width="24" height="24">
                        <path
                            d="M12 15V4m0 0-4 4m4-4 4 4M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.8"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                        />
                    </svg>
                </span>
                <p>{t('styleModal.import.dropFile')}</p>
                <button
                    type="button"
                    className="i-btn is-primary"
                    onClick={() => fileInputRef.current?.click()}
                >
                    {t('styleModal.import.chooseFile')}
                </button>
                <input
                    ref={fileInputRef}
                    type="file"
                    accept=".eo3styles.json,.json,application/json"
                    hidden
                    onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        void handleFile(file);
                    }}
                />
            </div>

            <details className="i-paste-details">
                <summary>{t('styleModal.import.orPaste')}</summary>
                <div className="i-paste-box">
                    <textarea
                        rows={5}
                        placeholder='{"eo3": "styles", "version": 1, "title": "My Pack", "styles": [...]}'
                        aria-label={t('styleModal.import.pasteLabel')}
                        value={pastedJson}
                        onChange={(e) => setPastedJson(e.target.value)}
                    />
                    <div className="i-row-actions">
                        <button
                            type="button"
                            className="i-btn"
                            disabled={!pastedJson.trim()}
                            onClick={() => loadSource(pastedJson)}
                        >
                            {t('styleModal.import.preview')}
                        </button>
                    </div>
                </div>
            </details>

            {error ? (
                <p className="i-banner is-error" role="alert">
                    {error}
                </p>
            ) : null}
            {status ? (
                <p className="i-banner is-ok" role="status">
                    {status}
                </p>
            ) : null}

            {pendingPack ? (
                <div className="i-import-preview">
                    <div className="i-pack-header">
                        <div className="i-pack-header-top">
                            <h3>{pendingPack.title}</h3>
                            <span className="i-kind-pill is-accent">
                                {pendingPack.styles.length}{' '}
                                {getStyleCountLabel(pendingPack.styles.length, t, locale)}
                            </span>
                            {pendingPack.author ? (
                                <span className="i-pack-author">
                                    {t('styleModal.import.byAuthor', { author: pendingPack.author })}
                                </span>
                            ) : null}
                        </div>
                        {pendingPack.description ? (
                            <p className="i-pack-desc">{pendingPack.description}</p>
                        ) : null}
                    </div>

                    <div className="i-import-list">
                        {pendingPack.styles.map((style, idx) => {
                            const report = inspections[idx];
                            const warnings = [...report.cssWarnings, ...report.htmlWarnings];
                            return (
                                <div key={`${style.className}-${idx}`} className="i-style-card">
                                    <div className="i-style-card-main">
                                        <StyleSwatch piece={style} mode="compact" />
                                        <div className="i-style-card-info">
                                            <div className="i-style-card-title">
                                                <strong>{style.label}</strong>
                                                <span className="i-kind-pill">
                                                    {kindLabel(style.kind, t)}
                                                </span>
                                                {style.fields?.length ? (
                                                    <span className="i-kind-pill">
                                                        {style.fields.length}{' '}
                                                        {getFieldCountLabel(style.fields.length, t, locale)}
                                                    </span>
                                                ) : null}
                                                {warnings.length === 0 ? (
                                                    <span className="i-status-dot is-ok">
                                                        {t('styleModal.import.ao3Ready')}
                                                    </span>
                                                ) : (
                                                    <span className="i-status-dot is-warn">
                                                        {warnings.length}{' '}
                                                        {getWarningCountLabel(warnings.length, t, locale)}
                                                    </span>
                                                )}
                                            </div>
                                            {style.description ? (
                                                <p className="i-style-card-desc">
                                                    {style.description}
                                                </p>
                                            ) : null}
                                            <p className="i-style-card-sub">
                                                <code>.{style.className}</code>
                                                {style.author && style.author !== pendingPack.author
                                                ? ` · ${t('styleModal.import.byAuthor', { author: style.author })}`
                                                : ''}
                                            </p>
                                        </div>
                                    </div>
                                    {warnings.length ? (
                                        <ul className="i-warning-list">
                                            {warnings.map((w, wi) => (
                                                <li key={wi}>{w}</li>
                                            ))}
                                        </ul>
                                    ) : null}
                                </div>
                            );
                        })}
                    </div>

                    {anyCssWarnings ? (
                        <label className="i-check-row">
                            <Checkbox
                                checked={cleanCssOnImport}
                                onChange={(checked) => setCleanCssOnImport(checked)}
                            />
                            <span>
                                {t('styleModal.import.stripUnsupportedCss')}
                            </span>
                        </label>
                    ) : null}

                    <div className="i-modal-footer">
                        <button
                            type="button"
                            className="i-btn"
                            onClick={() => setPendingPack(null)}
                        >
                            {t('styleModal.import.cancel')}
                        </button>
                        <button type="button" className="i-btn is-primary" onClick={confirmImport}>
                            {t('styleModal.import.confirm')} {pendingPack.styles.length}{' '}
                            {getStyleCountLabel(pendingPack.styles.length, t, locale)}
                        </button>
                    </div>
                </div>
            ) : null}
        </div>
    );
}

/* ── Create / Edit & Single-Style Export Tab ────────────────────────────────────────────────── */

function CreateStyleTab({
    seed,
    editingEntry,
    onDoneEditing,
}: {
    seed: DraftStyle | null;
    editingEntry: LibraryStyle | null;
    onDoneEditing: () => void;
}) {
    const { t } = useI18n();

    const [draft, setDraft] = useState<DraftStyle>(() =>
        editingEntry ? entryToDraft(editingEntry) : seed ?? blankDraft('inline', t)
    );
    const [classTouched, setClassTouched] = useState<boolean>(!!editingEntry || !!seed);

    useEffect(() => {
        if (seed && !editingEntry) {
            setDraft(seed);
            setClassTouched(true);
        }
    }, [seed, editingEntry]);
    const [error, setError] = useState('');
    const [status, setStatus] = useState('');

    useEffect(() => {
        if (editingEntry) {
            setDraft(entryToDraft(editingEntry));
            setClassTouched(true);
            setError('');
            setStatus('');
        }
    }, [editingEntry]);

    const update = <K extends keyof DraftStyle>(key: K, value: DraftStyle[K]) => {
        setDraft((prev) => ({ ...prev, [key]: value }));
        setError('');
        setStatus('');
    };

    const switchKind = (nextKind: CssPieceKind) => {
        setDraft((prev) => {
            // If user hasn't modified CSS/template from the previous starter, swap to the matching starter.
            const prevStarter = STARTERS[prev.kind];
            const isUnmodifiedStarter =
                !editingEntry &&
                prev.css.trim() === prevStarter.css.trim() &&
                prev.templateHtml.trim() === prevStarter.templateHtml.trim();
            if (isUnmodifiedStarter) {
                return {
                    ...getLocalizedStarter(nextKind, t),
                    author: prev.author,
                    pack: prev.pack,
                };
            }
            const nextStarter = STARTERS[nextKind];
            return {
                ...prev,
                kind: nextKind,
                templateHtml:
                    nextKind === 'template' && !prev.templateHtml.trim()
                        ? `<div class="${
                              prev.className || 'custom-card'
                          }">\n  <p>{{selection|Write your text here…}}</p>\n</div>`
                        : prev.templateHtml,
                css: prev.css.trim() ? prev.css : nextStarter.css,
            };
        });
        setError('');
        setStatus('');
    };

    /** Template HTML counts for templates, and makes an inline style an inline template. */
    const usesTemplate =
        draft.kind === 'template' || (draft.kind === 'inline' && !!draft.templateHtml.trim());

    const previewPiece = useMemo(
        () => ({
            kind: draft.kind,
            className: draft.className.replace(/^\.+/, '').trim() || slugifyClassName(draft.label),
            previewSample:
                draft.previewSample.trim() ||
                draft.label.trim() ||
                t('styleModal.preview.sample'),
            css: draft.css,
            templateHtml: usesTemplate ? draft.templateHtml : undefined,
            fields: usesTemplate && draft.fields.length ? draft.fields : undefined,
            previewHtml: draft.previewHtml.trim() || undefined,
            previewCss: draft.previewCss.trim() || undefined,
        }),
        [draft, usesTemplate, t]
    );

    const inspection = useMemo(
        () => inspectStyleForAo3(previewPiece, t),
        [previewPiece, t]
    );
    const templateProblems = useMemo(
        () => (usesTemplate ? lintStyleTemplate(draft.templateHtml, draft.fields, t) : []),
        [usesTemplate, draft.templateHtml, draft.fields, t]
    );
    const allWarnings = [
        ...templateProblems,
        ...inspection.cssWarnings,
        ...inspection.htmlWarnings,
    ];

    const buildNormalizedStyle = (): StylePackStyle => {
        const cleanClass = draft.className.replace(/^\.+/, '').trim();
        if (cleanClass && !isValidCssClassName(cleanClass)) {
            throw new Error(t('styleModal.error.invalidCssClass'));
        }
        return normalizeStyleEntry({
            id: editingEntry?.style.id ?? slugifyClassName(draft.label || cleanClass),
            label: draft.label,
            description: draft.description,
            kind: draft.kind,
            className: cleanClass,
            previewSample: draft.previewSample,
            css: draft.css,
            ...(usesTemplate ? { templateHtml: draft.templateHtml } : {}),
            ...(usesTemplate && draft.fields.length ? { fields: draft.fields } : {}),
            ...(draft.previewHtml.trim() ? { previewHtml: draft.previewHtml } : {}),
            ...(draft.previewCss.trim() ? { previewCss: draft.previewCss } : {}),
            ...(draft.author.trim() ? { author: draft.author.trim() } : {}),
        }, t('styleModal.validation.style'), t);
    };

    const handleSave = (e: React.FormEvent) => {
        e.preventDefault();
        setError('');
        setStatus('');
        try {
            const style = buildNormalizedStyle();
            if (editingEntry) {
                updateLibraryStyle(editingEntry.id, style, {
                    pack: draft.pack,
                    author: draft.author,
                });
                setStatus(t('styleModal.status.updated', { name: style.label }));
            } else {
                saveLibraryStyle(style, {
                    pack: draft.pack,
                    author: draft.author,
                });
                setStatus(t('styleModal.status.saved', { name: style.label }));
            }
        } catch (err) {
            setError(err instanceof Error ? err.message : String(err));
        }
    };

    const handleExportSingle = () => {
        setError('');
        setStatus('');
        try {
            const style = buildNormalizedStyle();
            const pack: StylePackFile = {
                eo3: 'styles',
                version: 1,
                title: draft.pack.trim() || style.label,
                ...(draft.author.trim() ? { author: draft.author.trim() } : {}),
                styles: [style],
            };
            downloadFile(
                stringifyStylePackFile(pack),
                stylePackFileName(pack.title),
                'application/json'
            );
            setStatus(
                t('styleModal.status.downloaded', {
                    filename: stylePackFileName(pack.title),
                })
            );
        } catch (err) {
            setError(err instanceof Error ? err.message : String(err));
        }
    };

    return (
        <form className="i-tab-create" onSubmit={handleSave}>
            <div className="i-create-grid">
                <div className="i-create-form">
                    <section className="i-form-section">
                        <h3 className="i-section-title">{t('styleModal.section.basics')}</h3>

                        <div className="i-field-group">
                            <div className="i-kind-toggle" role="group" aria-label={t('styleModal.type')}>
                                {(['inline', 'block', 'template'] as const).map((k) => (
                                    <button
                                        key={k}
                                        type="button"
                                        className={draft.kind === k ? 'is-active' : ''}
                                        onClick={() => switchKind(k)}
                                    >
                                        {k === 'inline'
                                            ? t('styleModal.kind.inline')
                                            : k === 'block'
                                            ? t('styleModal.kind.block')
                                            : t('styleModal.kind.template')}
                                    </button>
                                ))}
                            </div>
                            <p className="i-kind-hint">
                                {draft.kind === 'inline'
                                    ? t('styleModal.kindHint.inline')
                                    : draft.kind === 'block'
                                    ? t('styleModal.kindHint.block')
                                    : t('styleModal.kindHint.template')}
                            </p>
                        </div>

                        <div className="i-two-col">
                            <label className="i-field">
                                <span>{t('styleModal.field.name')}</span>
                                <input
                                    type="text"
                                    required
                                    placeholder={t('styleModal.field.namePlaceholder')}
                                    value={draft.label}
                                    onChange={(e) => {
                                        const nextLabel = e.target.value;
                                        setDraft((prev) => ({
                                            ...prev,
                                            label: nextLabel,
                                            ...(classTouched
                                                ? {}
                                                : { className: slugifyClassName(nextLabel) }),
                                        }));
                                        setError('');
                                        setStatus('');
                                    }}
                                />
                            </label>

                            <label className="i-field">
                                <span>{t('styleModal.field.cssClass')}</span>
                                <input
                                    type="text"
                                    className="i-mono-input"
                                    required={draft.kind !== 'template'}
                                    placeholder={t('styleModal.field.cssClassPlaceholder')}
                                    value={draft.className}
                                    onChange={(e) => {
                                        setClassTouched(true);
                                        update('className', e.target.value);
                                    }}
                                />
                            </label>
                        </div>

                        <label className="i-field">
                            <span>{t('styleModal.field.description')}</span>
                            <input
                                type="text"
                                placeholder={t('styleModal.field.descriptionPlaceholder')}
                                value={draft.description}
                                onChange={(e) => update('description', e.target.value)}
                            />
                        </label>

                        <div className="i-three-col">
                            <label className="i-field">
                                <span>{t('styleModal.field.previewText')}</span>
                                <input
                                    type="text"
                                    placeholder={t('styleModal.field.previewTextPlaceholder')}
                                    value={draft.previewSample}
                                    onChange={(e) => update('previewSample', e.target.value)}
                                />
                            </label>
                            <label className="i-field">
                                <span>{t('styleModal.field.packName')}</span>
                                <input
                                    type="text"
                                    placeholder={t('styleModal.field.packNamePlaceholder')}
                                    value={draft.pack}
                                    onChange={(e) => update('pack', e.target.value)}
                                />
                            </label>
                            <label className="i-field">
                                <span>{t('styleModal.field.author')}</span>
                                <input
                                    type="text"
                                    placeholder={t('styleModal.field.authorPlaceholder')}
                                    value={draft.author}
                                    onChange={(e) => update('author', e.target.value)}
                                />
                            </label>
                        </div>
                    </section>

                    <section className="i-form-section">
                        <h3 className="i-section-title">
                            {draft.kind === 'block'
                                ? t('styleModal.field.workSkinCss')
                                : t('styleModal.section.cssTemplate')}
                        </h3>

                        <label className="i-field">
                            <span>
                                {t('styleModal.field.workSkinCss')}{' '}
                                <em className="i-field-hint">{t('styleModal.hint.noWorkskin')}</em>
                            </span>
                            <textarea
                                className="i-code-input"
                                rows={6}
                                spellCheck={false}
                                placeholder={`.${draft.className || 'my-style'} {\n  ...\n}`}
                                value={draft.css}
                                onChange={(e) => update('css', e.target.value)}
                            />
                        </label>

                        {draft.kind !== 'block' ? (
                            <label className="i-field">
                                <span>
                                    {draft.kind === 'template'
                                        ? t('styleModal.field.templateHtml')
                                        : t('styleModal.field.inlineTemplateHtml')}{' '}
                                    <em className="i-field-hint">
                                        {draft.kind === 'template'
                                            ? t('styleModal.hint.templateFields')
                                            : t('styleModal.hint.inlineTemplate')}
                                    </em>
                                </span>
                                <textarea
                                    className="i-code-input"
                                    rows={draft.kind === 'template' ? 5 : 3}
                                    spellCheck={false}
                                    placeholder={
                                        draft.kind === 'template'
                                            ? '<div class="my-card"><p>{{selection|Write here…}}</p></div>'
                                            : `<span class="${
                                                  draft.className || 'my-style'
                                              }">{{selection}}<span class="${
                                                  draft.className || 'my-style'
                                              }-note">{{note}}</span></span>`
                                    }
                                    value={draft.templateHtml}
                                    onChange={(e) => update('templateHtml', e.target.value)}
                                />
                            </label>
                        ) : null}

                        {usesTemplate ? (
                            <StyleFieldsEditor
                                fields={draft.fields}
                                inline={draft.kind === 'inline'}
                                onChange={(fields) => update('fields', fields)}
                            />
                        ) : null}

                        {draft.kind !== 'block' ? <TemplateSyntaxHelp /> : null}
                    </section>

                    <details className="i-advanced-details">
                        <summary>{t('styleModal.field.swatchPreview')}</summary>
                        <div className="i-advanced-body">
                            <div className="i-two-col">
                                <label className="i-field">
                                    <span>{t('styleModal.field.swatchHtml')}</span>
                                    <textarea
                                        className="i-code-input"
                                        rows={2}
                                        spellCheck={false}
                                        placeholder={t('styleModal.field.swatchHtmlPlaceholder')}
                                        value={draft.previewHtml}
                                        onChange={(e) => update('previewHtml', e.target.value)}
                                    />
                                </label>
                                <label className="i-field">
                                    <span>{t('styleModal.field.swatchCss')}</span>
                                    <textarea
                                        className="i-code-input"
                                        rows={2}
                                        spellCheck={false}
                                        placeholder={t('styleModal.field.swatchCssPlaceholder')}
                                        value={draft.previewCss}
                                        onChange={(e) => update('previewCss', e.target.value)}
                                    />
                                </label>
                            </div>
                        </div>
                    </details>
                </div>

                <aside
                    className="i-create-preview"
                    aria-label={t('styleModal.preview.live')}
                >
                    <div className="i-preview-section">
                        <h4>{t('styleModal.preview.howItLooks')}</h4>
                        <div className="i-menu-row-preview">
                            <StyleSwatch piece={previewPiece} mode="compact" />
                            <div className="i-menu-row-meta">
                                <span className="i-menu-row-name">
                                    {draft.label.trim() || t('styleModal.preview.untitled')}
                                </span>
                                <span className="i-menu-row-desc">
                                    {draft.description.trim() || `.${previewPiece.className}`}
                                </span>
                                {draft.author.trim() || draft.pack.trim() ? (
                                    <span className="i-menu-row-credit">
                                        {[
                                            draft.pack.trim(),
                                            draft.author.trim()
                                                ? t('styleModal.import.byAuthor', { author: draft.author.trim() })
                                                : '',
                                        ]
                                            .filter(Boolean)
                                            .join(' · ')}
                                    </span>
                                ) : null}
                            </div>
                        </div>
                    </div>

                    <div className="i-preview-section">
                        <h4>{t('styleModal.preview.chapter')}</h4>
                        <StyleSwatch piece={previewPiece} mode="full" />
                    </div>

                    <div className="i-preview-section">
                        <h4>{t('styleModal.preview.ao3Compatibility')}</h4>
                        {allWarnings.length === 0 ? (
                            <p className="i-ao3-ok">
                                ✓ {t('styleModal.preview.workSkinReady')}
                            </p>
                        ) : (
                            <ul className="i-warning-list">
                                {allWarnings.map((w, i) => (
                                    <li key={i}>{w}</li>
                                ))}
                            </ul>
                        )}
                    </div>
                </aside>
            </div>

            {error ? (
                <p className="i-banner is-error" role="alert">
                    {error}
                </p>
            ) : null}
            {status ? (
                <p className="i-banner is-ok" role="status">
                    {status}
                </p>
            ) : null}

            <div className="i-modal-footer">
                {editingEntry ? (
                    <button
                        type="button"
                        className="i-btn"
                        onClick={() => {
                            onDoneEditing();
                            setDraft(blankDraft('inline', t));
                            setClassTouched(false);
                        }}
                    >
                        {t('styleModal.create.newBlankStyle')}
                    </button>
                ) : null}
                <button type="button" className="i-btn" onClick={handleExportSingle}>
                    {t('styleModal.create.downloadSingle')}
                </button>
                <button type="submit" className="i-btn is-primary">
                    {editingEntry
                        ? t('styleModal.create.updateStyle')
                        : t('styleModal.create.saveToStyles')}
                </button>
            </div>
        </form>
    );
}

/* ── Library & Pack Export Builder Tab ──────────────────────────────────────────────────────── */

function LibraryExportTab({
    entries,
    onEdit,
    onDuplicate,
    onGoImport,
    onGoCreate,
}: {
    entries: LibraryStyle[];
    onEdit: (id: string) => void;
    onDuplicate: (piece: CssPiece) => void;
    onGoImport: () => void;
    onGoCreate: () => void;
}) {
    const { t, locale } = useI18n();
    const [filter, setFilter] = useState('');
    const [selectedIds, setSelectedIds] = useState<Set<string>>(
        () => new Set(entries.map((e) => e.id))
    );
    const [packTitle, setPackTitle] = useState('');
    const [packAuthor, setPackAuthor] = useState('');
    const [packDescription, setPackDescription] = useState('');
    const [status, setStatus] = useState('');

    // Keep selection valid as entries are added/removed.
    useEffect(() => {
        setSelectedIds((prev) => {
            const valid = new Set(entries.map((e) => e.id));
            const next = new Set<string>();
            for (const id of prev) {
                if (valid.has(id)) next.add(id);
            }
            if (next.size === 0 && entries.length > 0 && prev.size === 0) {
                for (const e of entries) next.add(e.id);
            }
            return next;
        });
    }, [entries]);

    const packCounts = useMemo(() => {
        const counts = new Map<string, number>();
        for (const e of entries) {
            if (e.pack) counts.set(e.pack, (counts.get(e.pack) ?? 0) + 1);
        }
        return [...counts.entries()];
    }, [entries]);

    const query = filter.trim().toLowerCase();
    const visibleEntries = entries.filter(
        (e) =>
            !query ||
            e.style.label.toLowerCase().includes(query) ||
            e.style.description.toLowerCase().includes(query) ||
            e.style.className.toLowerCase().includes(query) ||
            (e.pack?.toLowerCase().includes(query) ?? false) ||
            ((e.style.author ?? e.author)?.toLowerCase().includes(query) ?? false)
    );

    const selectedEntries = entries.filter((e) => selectedIds.has(e.id));

    const toggleId = (id: string) => {
        setSelectedIds((prev) => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });
    };

    const buildSelectedPack = (): StylePackFile =>
        buildStylePackExport(selectedEntries, {
            title:
                packTitle.trim() ||
                (selectedEntries.length === 1
                    ? selectedEntries[0].style.label
                    : selectedEntries[0]?.pack || t('styleModal.export.defaultPackTitle')),
            author: packAuthor.trim() || undefined,
            description: packDescription.trim() || undefined,
        });

    const handleDownloadPack = () => {
        if (!selectedEntries.length) return;
        const pack = buildSelectedPack();
        const filename = stylePackFileName(pack.title);
        downloadFile(stringifyStylePackFile(pack), filename, 'application/json');
        setStatus(
            t('styleModal.export.status.downloaded', {
                count: pack.styles.length,
                styleLabel: getStyleCountLabel(pack.styles.length, t, locale),
                filename,
            })
        );
    };

    const handleCopyPack = async () => {
        if (!selectedEntries.length) return;
        const pack = buildSelectedPack();
        const json = stringifyStylePackFile(pack);
        try {
            await navigator.clipboard.writeText(json);
            setStatus(
                t('styleModal.export.status.copied', {
                    count: pack.styles.length,
                })
            );
        } catch {
            setStatus(t('styleModal.export.status.clipboardUnavailable'));
        }
    };

    if (!entries.length) {
        return (
            <div className="i-tab-library">
                <div className="i-library-empty">
                   <p>{t('styleModal.library.empty')}</p>
                    <div className="i-row-actions">
                       <button type="button" className="i-btn is-primary" onClick={onGoImport}>
                            {t('styleModal.library.importPack')}
                        </button>

                        <button type="button" className="i-btn" onClick={onGoCreate}>
                            {t('styleModal.library.createStyle')}
                        </button>
                    </div>
                </div>
                <BuiltInStyles onDuplicate={onDuplicate} defaultOpen />
            </div>
        );
    }

    return (
        <div className="i-tab-library">
            <section className="i-form-section">
                <div className="i-section-head">
                    <div className="i-section-title-row">
                        <h3 className="i-section-title">
                            {t('styleModal.library.savedStyles')}
                        </h3>
                        <span className="i-section-meta">
                            {t('styleModal.library.selectionCount', {
                                selected: selectedEntries.length,
                                total: entries.length,
                            })}
                        </span>
                    </div>
                    <div className="i-select-links">
                        <button
                            type="button"
                            onClick={() => setSelectedIds(new Set(entries.map((e) => e.id)))}
                        >
                            {t('styleModal.library.selectAll')}
                        </button>
                        <button type="button" onClick={() => setSelectedIds(new Set())}>
                           {t('styleModal.library.clearSelection')}
                        </button>
                        {packCounts.map(([packName, count]) => {
                            const packIds = entries
                                .filter((e) => e.pack === packName)
                                .map((e) => e.id);
                            const allPackSelected =
                                packIds.length > 0 &&
                                packIds.every((id) => selectedIds.has(id)) &&
                                selectedIds.size === packIds.length;
                            return (
                                <button
                                    key={packName}
                                    type="button"
                                    className={
                                        'i-pack-chip' + (allPackSelected ? ' is-selected' : '')
                                    }
                                    title={t('styleModal.library.selectPack', { pack: packName })}
                                    onClick={() => {
                                        setSelectedIds(new Set(packIds));
                                        if (!packTitle.trim()) setPackTitle(packName);
                                    }}
                                >
                                    {packName} <span className="i-chip-count">{count}</span>
                                </button>
                            );
                        })}
                    </div>
                </div>

                <div className="i-library-controls">
                    <input
                        type="search"
                        placeholder={t('styleModal.library.filterPlaceholder')}
                        aria-label={t('styleModal.library.filterLabel')}
                        value={filter}
                        onChange={(e) => setFilter(e.target.value)}
                    />
                </div>

                <div className="i-library-list">
                    {visibleEntries.map((entry) => {
                        const checked = selectedIds.has(entry.id);
                        const author = entry.style.author ?? entry.author;
                        return (
                            <div
                                key={entry.id}
                                className={'i-style-card' + (checked ? ' is-selected' : '')}
                            >
                                <div className="i-style-card-main">
                                    <Checkbox
                                        checked={checked}
                                        aria-label={t('styleModal.library.selectForExport', {
                                            name: entry.style.label,
                                        })}
                                        onChange={() => toggleId(entry.id)}
                                    />
                                    <StyleSwatch piece={entry.style} mode="compact" />
                                    <div className="i-style-card-info">
                                        <div className="i-style-card-title">
                                            <strong>{entry.style.label}</strong>
                                            <span className="i-kind-pill">
                                                {kindLabel(entry.style.kind, t)}
                                            </span>
                                            {entry.style.fields?.length ? (
                                                <span className="i-kind-pill">
                                                    {entry.style.fields.length}{' '}
                                                    {getFieldCountLabel(entry.style.fields.length, t, locale)}
                                                </span>
                                            ) : null}
                                            {entry.pack ? (
                                                <span className="i-kind-pill is-accent">
                                                    {entry.pack}
                                                </span>
                                            ) : null}
                                        </div>
                                        {entry.style.description ? (
                                            <p className="i-style-card-desc">
                                                {entry.style.description}
                                            </p>
                                        ) : null}
                                        <p className="i-style-card-sub">
                                            <code>.{entry.style.className}</code>
                                            {author
                                                ? ` · ${t('styleModal.import.byAuthor', { author })}`
                                                : ''}
                                        </p>
                                    </div>
                                    <div className="i-style-card-actions">
                                        <button
                                            type="button"
                                            className="i-btn-sm"
                                            onClick={() => onEdit(entry.id)}
                                        >
                                            {t('styleModal.library.edit')}
                                        </button>
                                        <button
                                            type="button"
                                            className="i-btn-sm is-danger"
                                            onClick={() => removeLibraryStyle(entry.id)}
                                        >
                                            {t('styleModal.library.delete')}
                                        </button>
                                    </div>
                                </div>
                            </div>
                        );
                    })}
                    {!visibleEntries.length ? (
                        <p className="i-empty-filter">
                            {t('styleModal.library.noMatches', { filter })}
                        </p>
                    ) : null}
                </div>
            </section>

            <section className="i-form-section i-export-panel">
                <div className="i-section-head">
                    <div className="i-section-title-row">
                        <h4 className="i-section-title">
                            {t('styleModal.export.title')}
                        </h4>
                        <span className="i-kind-pill is-accent">
                            {t('styleModal.library.selectedCount', {
                                count: selectedEntries.length,
                            })}
                        </span>
                    </div>
                </div>
                <div className="i-three-col">
                    <label className="i-field">
                        <span>{t('styleModal.export.packTitle')}</span>
                        <input
                            type="text"
                            placeholder={t('styleModal.export.packTitlePlaceholder')}
                            value={packTitle}
                            onChange={(e) => setPackTitle(e.target.value)}
                        />
                    </label>
                    <label className="i-field">
                        <span>{t('styleModal.field.author')}</span>
                        <input
                            type="text"
                            placeholder={t('styleModal.field.authorPlaceholder')}
                            value={packAuthor}
                            onChange={(e) => setPackAuthor(e.target.value)}
                        />
                    </label>
                    <label className="i-field">
                        <span>{t('styleModal.field.description')}</span>
                        <input
                            type="text"
                            placeholder={t('styleModal.export.descriptionPlaceholder')}
                            value={packDescription}
                            onChange={(e) => setPackDescription(e.target.value)}
                        />
                    </label>
                </div>

                {status ? (
                    <p className="i-banner is-ok" role="status">
                        {status}
                    </p>
                ) : null}

                <div className="i-export-actions">
                    <button
                        type="button"
                        className="i-btn"
                        disabled={!selectedEntries.length}
                        onClick={() => void handleCopyPack()}
                    >
                        {t('styleModal.export.copyJson')}
                    </button>
                    <button
                        type="button"
                        className="i-btn is-primary"
                        disabled={!selectedEntries.length}
                        onClick={handleDownloadPack}
                    >
                        {t('styleModal.export.download', {
                            count: selectedEntries.length,
                        })}
                    </button>
                </div>
            </section>

            <BuiltInStyles onDuplicate={onDuplicate} />
        </div>
    );
}

/* ── Style fields, template help, built-ins ─────────────────────────────────────────────────── */

const FIELD_KEY_RE = /^[A-Za-z_][\w-]*$/;

/** What a template style asks the writer for when it's applied. */
function StyleFieldsEditor({
    fields,
    inline,
    onChange,
}: {
    fields: StyleField[];
    inline: boolean;
    onChange: (fields: StyleField[]) => void;
}) {
    const { t } = useI18n();
    const set = (i: number, changes: Partial<StyleField>) =>
        onChange(fields.map((f, j) => (j === i ? { ...f, ...changes } : f)));
    const keys = fields.map((f) => f.key);
    const hasSelectionField = keys.includes('selection');

    const addField = () => {
        let n = fields.length + 1;
        while (keys.includes(`field${n}`)) n++;
        onChange([
            ...fields,
            {
                key: `field${n}`,
                label: t('styleModal.fields.defaultFieldLabel', { count: n }),
            },
        ]);
    };

    return (
        <div
            className="i-style-fields"
            role="group"
            aria-label={t('styleModal.fields.groupTitle')}
        >
            <div className="i-sf-header">
                <div className="i-sf-title-group">
                    <span className="i-sf-title">
                        {t('styleModal.fields.groupTitle')}
                    </span>
                    {fields.length ? <span className="i-kind-pill">{fields.length}</span> : null}
                </div>
                <div className="i-sf-header-actions">
                    {inline && !hasSelectionField ? (
                        <button
                            type="button"
                            className="i-btn-sm"
                            onClick={() =>
                                onChange([
                                    {
                                        key: 'selection',
                                        label: t('styleModal.fields.selectedTextLabel'),
                                        required: true,
                                    },
                                    ...fields,
                                ])
                            }
                        >
                            {t('styleModal.fields.labelSelection')}
                        </button>
                    ) : null}
                    <button type="button" className="i-btn-sm" onClick={addField}>
                        {t('styleModal.fields.addField')}
                    </button>
                </div>
            </div>

            <p className="i-sf-hint">
                {t('styleModal.fields.fillPrefix')}{' '}
                <code>{'{{key}}'}</code>{' '}
                {t('styleModal.fields.fillMiddle')}{' '}
                <code>{'{{#if key}}'}</code>{' '}
                {t('styleModal.fields.fillSuffix')}
                {inline ? <> {t('styleModal.fields.selectionHint')}</> : null}
            </p>

            {fields.length ? (
                <div className="i-sf-list">
                    {fields.map((field, i) => {
                        const badKey =
                            !FIELD_KEY_RE.test(field.key) || keys.indexOf(field.key) !== i;
                        const isSelection = field.key === 'selection';
                        const isToggle = field.type === 'toggle';
                        return (
                            <div className="i-sf-row" key={i}>
                                <div className="i-sf-main">
                                    <span
                                        className={'i-sf-key-wrap' + (badKey ? ' is-invalid' : '')}
                                        title={
                                            badKey
                                                ? t('styleModal.fields.invalidKeyTitle')
                                                : t('styleModal.fields.templateKeyTitle')
                                        }
                                    >
                                        <span className="i-sf-braces" aria-hidden="true">
                                            {'{{'}
                                        </span>
                                        <input
                                            type="text"
                                            className="i-sf-key-input"
                                            aria-label={t('styleModal.fields.keyLabel')}
                                            value={field.key}
                                            placeholder="key"
                                            spellCheck={false}
                                            aria-invalid={badKey}
                                            onChange={(e) => set(i, { key: e.target.value.trim() })}
                                        />
                                        <span className="i-sf-braces" aria-hidden="true">
                                            {'}}'}
                                        </span>
                                    </span>

                                    <input
                                        type="text"
                                        className="i-sf-input i-sf-label-input"
                                        aria-label={t('styleModal.fields.labelLabel')}
                                        value={field.label}
                                        placeholder={field.key || t('styleModal.fields.labelPlaceholder')}
                                        onChange={(e) => set(i, { label: e.target.value })}
                                    />

                                    {isSelection ? (
                                        <input
                                            type="text"
                                            className="i-sf-input i-sf-inline-placeholder"
                                            aria-label={t('styleModal.fields.placeholderLabel')}
                                            value={field.placeholder ?? ''}
                                            placeholder={t('styleModal.fields.placeholderLabel')}
                                            onChange={(e) =>
                                                set(i, {
                                                    placeholder: e.target.value || undefined,
                                                })
                                            }
                                        />
                                    ) : (
                                        <select
                                            className="i-sf-select"
                                            aria-label={t('styleModal.fields.typeLabel')}
                                            value={field.type ?? 'text'}
                                            onChange={(e) =>
                                                set(i, {
                                                    type:
                                                        e.target.value === 'toggle'
                                                            ? 'toggle'
                                                            : undefined,
                                                    default: undefined,
                                                    required: undefined,
                                                })
                                            }
                                        >
                                            <option value="text">{t('styleModal.fields.typeText')}</option>
                                            <option value="toggle">{t('styleModal.fields.typeToggle')}</option>
                                        </select>
                                    )}

                                    {isToggle ? (
                                        <label
                                            className="i-sf-check"
                                            title={t('styleModal.fields.toggleDefaultTitle')}
                                        >
                                            <Checkbox
                                                checked={field.default === true}
                                                onChange={(checked) => set(i, { default: checked })}
                                            />
                                            <span>{t('styleModal.fields.toggleOn')}</span>
                                        </label>
                                    ) : (
                                        <label
                                            className="i-sf-check"
                                            title={t('styleModal.fields.requiredTitle')}
                                        >
                                            <Checkbox
                                                checked={!!field.required}
                                                onChange={(checked) =>
                                                    set(i, { required: checked || undefined })
                                                }
                                            />
                                            <span>{t('styleModal.fields.requiredShort')}</span>
                                        </label>
                                    )}

                                    <button
                                        type="button"
                                        className="i-sf-remove"
                                        title={t('styleModal.fields.removeField', {
                                            name: field.label || field.key,
                                        })}
                                        aria-label={t('styleModal.fields.removeField', {
                                            name: field.label || field.key,
                                        })}
                                        onClick={() => onChange(fields.filter((_, j) => j !== i))}
                                    >
                                        ×
                                    </button>
                                </div>

                                {!isToggle && !isSelection ? (
                                    <div className="i-sf-extras">
                                        <label className="i-sf-mini-field">
                                            <span>{t('styleModal.fields.default')}</span>
                                            <input
                                                type="text"
                                                value={
                                                    typeof field.default === 'string'
                                                        ? field.default
                                                        : ''
                                                }
                                                placeholder={t('styleModal.fields.optionalPlaceholder')}
                                                onChange={(e) =>
                                                    set(i, {
                                                        default: e.target.value || undefined,
                                                    })
                                                }
                                            />
                                        </label>
                                        <label className="i-sf-mini-field">
                                            <span>{t('styleModal.fields.hint')}</span>
                                            <input
                                                type="text"
                                                aria-label={t('styleModal.fields.placeholderLabel')}
                                                value={field.placeholder ?? ''}
                                                placeholder={t('styleModal.fields.hintPlaceholder')}
                                                onChange={(e) =>
                                                    set(i, {
                                                        placeholder: e.target.value || undefined,
                                                    })
                                                }
                                            />
                                        </label>
                                    </div>
                                ) : null}
                            </div>
                        );
                    })}
                </div>
            ) : (
                <p className="i-sf-empty">
                    {t('styleModal.fields.empty')}
                </p>
            )}
        </div>
    );
}

const SYNTAX = [
    ['{{selection}}', 'styleModal.syntax.selectedText'],
    ['{{selection|Starter}}', 'styleModal.syntax.starterText'],
    ['<p>{{selection}}</p>', 'styleModal.syntax.paragraphs'],
    ['{{key}}  {{key|Default}}', 'styleModal.syntax.fieldValue'],
    ['{{#if key}}…{{else}}…{{/if}}', 'styleModal.syntax.conditional'],
    ['{{#lines|A\\nB}}…{{/lines}}', 'styleModal.syntax.repeatLines'],
    ['{{line}}  {{index}}', 'styleModal.syntax.lineAndIndex'],
    ['{{speaker}}  {{text}}', 'styleModal.syntax.speakerAndText'],
    ['{{alt:in|out}}', 'styleModal.syntax.alternatives'],
    ['{{#if many-speakers}}', 'styleModal.syntax.speakerFlags'],
] as const;

function TemplateSyntaxHelp() {
    const { t } = useI18n();
    return (
        <details className="i-advanced-details i-syntax-help">
            <summary>{t('styleModal.syntax.reference')}</summary>
            <div className="i-advanced-body">
                <p className="i-field-hint">
                    {t('styleModal.syntax.tagsAnywhere')}{' '}
                    <code>{'class="{{alt:in|out}}"'}</code>
                    {t('styleModal.syntax.valuesCleaned')}
                </p>
                <dl className="i-syntax-grid">
                    {SYNTAX.map(([tag, meaning]) => (
                        <div key={tag}>
                            <dt>
                                <code>{tag}</code>
                            </dt>
                            <dd>{t(meaning)}</dd>
                        </div>
                    ))}
                </dl>
            </div>
        </details>
    );
}

/** The built-in styles, each a starting point for your own. */
function BuiltInStyles({
    onDuplicate,
    defaultOpen = false,
}: {
    onDuplicate: (piece: CssPiece) => void;
    defaultOpen?: boolean;
}) {
    const { t, locale } = useI18n();
    const [kindFilter, setKindFilter] = useState<'all' | CssPieceKind>('all');
    const items =
        kindFilter === 'all' ? CSS_PIECES : CSS_PIECES.filter((p) => p.kind === kindFilter);

    return (
        <details className="i-builtins" open={defaultOpen}>
            <summary>
                <span>
                    {t('styleModal.builtIn.title', { count: CSS_PIECES.length })}
                </span>
                <span className="i-builtins-sub">
                    {t('styleModal.builtIn.subtitle')}
                </span>
            </summary>
            <div className="i-builtins-body">
                <div
                    className="i-builtins-filter"
                    role="group"
                    aria-label={t('styleModal.builtIn.filterLabel')}
                >
                    {(['all', 'inline', 'block', 'template'] as const).map((k) => (
                        <button
                            key={k}
                            type="button"
                            className={kindFilter === k ? 'is-active' : ''}
                            onClick={() => setKindFilter(k)}
                        >
                            {k === 'all' ? t('styleModal.builtIn.all') : kindLabel(k, t)}
                        </button>
                    ))}
                </div>
                <div className="i-builtins-grid">
                    {items.map((piece) => {
                        const label = getPieceText(piece, 'label', t);
                        const description = getPieceText(piece, 'description', t);

                        return (
                            <div key={piece.id} className="i-style-card is-compact">
                                <div className="i-style-card-main">
                                    <StyleSwatch piece={piece} mode="compact" />
                                    <div className="i-style-card-info">
                                        <div className="i-style-card-title">
                                            <strong>{label}</strong>
                                            <span className="i-kind-pill">
                                                {kindLabel(piece.kind, t)}
                                            </span>
                                            {piece.fields?.length ? (
                                                <span className="i-kind-pill">
                                                    {piece.fields.length}{' '}
                                                    {getFieldCountLabel(piece.fields.length, t, locale)}
                                                </span>
                                            ) : null}
                                        </div>
                                        <p className="i-style-card-desc">{description}</p>
                                    </div>
                                    <div className="i-style-card-actions">
                                        <button
                                            type="button"
                                            className="i-btn-sm"
                                            aria-label={t('styleModal.builtIn.copyAria', {
                                                name: label,
                                            })}
                                            onClick={() => onDuplicate(piece)}
                                        >
                                            {t('styleModal.builtIn.copyEdit')}
                                        </button>
                                    </div>
                                </div>
                            </div>
                        );
                    })}
                </div>
            </div>
        </details>
    );
}
