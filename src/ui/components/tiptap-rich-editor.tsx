import React, {
    forwardRef,
    useCallback,
    useEffect,
    useId,
    useImperativeHandle,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
} from 'react';
import { EditorContent, useEditor, useEditorState } from '@tiptap/react';
import { BubbleMenu } from '@tiptap/react/menus';
import { PluginKey } from '@tiptap/pm/state';
import { getHTMLFromFragment, type Editor } from '@tiptap/core';
import { createEo3Extensions } from '../../editor/extensions';
import { editorContentToHtml, htmlToEditorContent } from '../../editor/html-sync';
import {
    findInlineTemplatePiece,
    isInlineTemplatePiece,
    readInlineTemplate,
    renderInlineTemplate,
    setInlineTemplateLibrary,
} from '../../editor/inline-template';
import { fieldValues, type StyleFieldValues } from '../../editor/style-template';
import type { RubyAttrs } from '../../editor/ruby';
import type { TextDirection } from '../../editor/ao3-attributes';
import { extractWorkCssClasses, scopeCanvasCss } from '../../editor/canvas-css';
import {
    BUILTIN_PIECE_CLASSES,
    CSS_PIECES,
    findPieceByClass,
    findPieceById,
    renderCustomTemplateHtml,
    type CssPiece,
} from '../../editor/css-pieces';
import { listCustomCssPieces, subscribeLibraryStyles } from '../../storage/style-library';
import { DirPopover } from '../../uikit/dir-popover';
import { ColorPickerPanel } from '../../uikit/color-picker';
import { isCoarsePointer, useFocusWhenShown } from '../focus-when-shown';
import { useCompact } from '../shell';
import { StyleLibraryModal, type StyleLibraryTab } from './style-library-modal';
import { StyleSwatch } from './style-swatch';
import { useI18n } from '../../i18n';
import Checkbox from '../../uikit/checkbox';

const SYNC_DEBOUNCE_MS = 200;

const BLOCK_STYLE_OPTIONS = [
    { value: 'p', label: 'editor.blockStyle.paragraph' },
    { value: 'h1', label: 'editor.blockStyle.heading1' },
    { value: 'h2', label: 'editor.blockStyle.heading2' },
    { value: 'h3', label: 'editor.blockStyle.heading3' },
    { value: 'h4', label: 'editor.blockStyle.heading4' },
] as const;

const BUBBLE_FLOATING_OPTIONS_TOP = {
    // The page scrolls sideways inside the Work Skin, which would cut the bar off on a phone.
    strategy: 'fixed' as const,
    placement: 'top' as const,
    offset: 8,
    flip: { padding: 8 },
    shift: { padding: 8 },
};

const BUBBLE_FLOATING_OPTIONS_BOTTOM = {
    ...BUBBLE_FLOATING_OPTIONS_TOP,
    // Phones and tablets show the OS selection popup above selected text, so put ours underneath.
    placement: 'bottom' as const,
    offset: 12,
};

const BUBBLE_CONTAINER_STYLE: React.CSSProperties = {
    zIndex: 20,
};

const COLOR_PRESETS = [
    '#000000',
    '#555555',
    '#870000',
    '#c62828',
    '#d84315',
    '#ef6c00',
    '#2e7d32',
    '#00695c',
    '#1565c0',
    '#4527a0',
    '#6a1b9a',
    '#ffffff',
];

const HIGHLIGHT_PRESETS = [
    '#fff59d',
    '#ffcc80',
    '#ffab91',
    '#f48fb1',
    '#ce93d8',
    '#90caf9',
    '#80deea',
    '#a5d6a7',
    '#e0e0e0',
];

export type PopoverAnchor = HTMLElement | [number, number] | null;

export interface RichTextEditorProps {
    value?: string;
    initialValue?: string;
    onChange?: (content: string) => void;
    onFocus?: () => void;
    onBlur?: () => void;
    disabled?: boolean;
    placeholder?: string;
    className?: string;
    footer?: React.ReactNode;
    /** 'card' renders the boxed editor with fixed toolbar; 'inline' renders seamlessly inside the live preview. */
    variant?: 'card' | 'inline';
    /** Live work/chapter CSS scoped directly onto the WYSIWYG canvas. */
    canvasCss?: string;
    /** Ensures a CSS Piece's AO3-safe stylesheet is added to the work. */
    onEnsurePieceCss?: (piece: CssPiece) => void | Promise<unknown>;
    /** Runs before the editor's own key handling; return true to take the key. */
    onKeyDown?: (event: KeyboardEvent) => boolean;
    /** Focuses the editor once it exists: at the start, the end, or the point clicked. */
    autoFocus?: RichTextAutoFocus;
}

export type RichTextAutoFocus = 'start' | 'end' | { x: number; y: number };

export interface RichTextEditorHandle {
    getEditor: () => Editor | null;
    getContent: () => string;
    setContent: (content: string) => void;
    insertChapterBreak: () => void;
    flush: () => void;
    cancelPending: () => void;
    focus: () => void;
    openStyles: (anchor: PopoverAnchor) => void;
    openFormat: (anchor: PopoverAnchor) => void;
    openLink: (anchor: PopoverAnchor) => void;
    openRuby: (anchor: PopoverAnchor) => void;
    /** The content before and after the selection, as HTML (the selection itself is dropped). */
    splitAtSelection: () => { before: string; after: string } | null;
    isEmpty: () => boolean;
}

function getSelectedRuby(editor: Editor): RubyAttrs | null {
    const { selection } = editor.state;
    if ('node' in selection && selection.node) {
        const node = selection.node as { type?: { name?: string }; attrs?: Partial<RubyAttrs> };
        if (node.type?.name === 'ruby') {
            return {
                base: String(node.attrs?.base ?? ''),
                ruby: String(node.attrs?.ruby ?? ''),
                useRp: node.attrs?.useRp !== false,
            };
        }
    }
    return null;
}

/** The inline template (Translate on hover, or a user's) the selection is, with its values. */
function getSelectedInlineTemplate(editor: Editor): {
    piece: CssPiece;
    selection: string;
    values: StyleFieldValues | null;
} | null {
    const { selection } = editor.state;
    if (!('node' in selection) || !selection.node) return null;
    const node = selection.node as { type?: { name?: string }; attrs?: Record<string, unknown> };
    if (node.type?.name !== 'inlineTemplate') return null;
    const piece = findInlineTemplatePiece(String(node.attrs?.styleId ?? ''));
    if (!piece) return null;
    const html = String(node.attrs?.html ?? '');
    const read = readInlineTemplate(piece, html);
    if (read) return { piece, selection: read.selection, values: read.values };
    const box = document.createElement('div');
    box.innerHTML = html;
    return { piece, selection: box.textContent ?? '', values: null };
}

/** Whether applying a piece asks for something first (its fields, or an inline template's text). */
function pieceNeedsForm(piece: CssPiece): boolean {
    return (
        isInlineTemplatePiece(piece) ||
        (piece.fields ?? []).some((field) => field.key !== 'selection')
    );
}

function isSafeUrl(url: string, allowRelative: boolean): boolean {
    const trimmed = url.trim();
    if (!trimmed) return false;
    if (allowRelative && (trimmed.startsWith('#') || trimmed.startsWith('/'))) return true;
    try {
        const parsed = new URL(trimmed);
        return (
            parsed.protocol === 'http:' ||
            parsed.protocol === 'https:' ||
            (allowRelative && (parsed.protocol === 'mailto:' || parsed.protocol === 'ftp:'))
        );
    } catch {
        return false;
    }
}

function anchorFromBubbleButton(el: HTMLElement): [number, number] {
    const rect = el.getBoundingClientRect();
    return [rect.left + rect.width / 2, rect.bottom];
}

const TipTapRichEditor = forwardRef<RichTextEditorHandle, RichTextEditorProps>(
    (
        {
            value,
            initialValue,
            onChange,
            onFocus,
            onBlur,
            disabled = false,
            placeholder,
            className,
            footer,
            variant = 'card',
            canvasCss = '',
            onEnsurePieceCss,
            onKeyDown,
            autoFocus,
        },
        ref
    ) => {
        const isInline = variant === 'inline';
        const initialHtml = value ?? initialValue ?? '';
        const onChangeRef = useRef(onChange);
        onChangeRef.current = onChange;
        const onFocusRef = useRef(onFocus);
        onFocusRef.current = onFocus;
        const onBlurRef = useRef(onBlur);
        onBlurRef.current = onBlur;
        const onEnsurePieceCssRef = useRef(onEnsurePieceCss);
        onEnsurePieceCssRef.current = onEnsurePieceCss;
        const onKeyDownRef = useRef(onKeyDown);
        onKeyDownRef.current = onKeyDown;
        const autoFocusRef = useRef(autoFocus);

        // Tracks the last HTML synchronized with the parent so debounced self-edits never
        // bounce back through `setContent` and disturb selection or undo history.
        const lastSyncedHtmlRef = useRef(initialHtml);
        const pendingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
        const dirtyRef = useRef(false);

        const rawCanvasId = useId();
        const safeCanvasId = useMemo(
            () => 'c' + rawCanvasId.replace(/[^a-zA-Z0-9_-]/g, ''),
            [rawCanvasId]
        );
        const [workskinEnabled, setWorkskinEnabled] = useState(true);

        const [customPieces, setCustomPieces] = useState<CssPiece[]>(() => listCustomCssPieces());

        useEffect(() => {
            const refresh = () => setCustomPieces(listCustomCssPieces());
            refresh();
            return subscribeLibraryStyles(refresh);
        }, []);

        // The editor finds user-made inline templates in saved HTML by their class.
        setInlineTemplateLibrary(customPieces);

        const knownPieceClasses = useMemo(
            () =>
                new Set([
                    ...BUILTIN_PIECE_CLASSES,
                    ...customPieces.flatMap((piece) => [
                        piece.className,
                        ...(piece.extraClasses ?? []),
                    ]),
                ]),
            [customPieces]
        );

        const scopedCanvasCss = useMemo(() => {
            if (isInline || !workskinEnabled || !canvasCss.trim()) return '';
            return scopeCanvasCss(canvasCss, `[data-eo3-canvas="${safeCanvasId}"]`);
        }, [isInline, workskinEnabled, canvasCss, safeCanvasId]);

        const workCssClasses = useMemo(
            () => extractWorkCssClasses(canvasCss, knownPieceClasses),
            [canvasCss, knownPieceClasses]
        );

        const extensions = useMemo(() => createEo3Extensions({ placeholder }), [placeholder]);

        const emitNow = useCallback((instance: Editor | null) => {
            if (pendingTimerRef.current !== null) {
                clearTimeout(pendingTimerRef.current);
                pendingTimerRef.current = null;
            }
            if (!instance || !dirtyRef.current) return;
            dirtyRef.current = false;
            const html = editorContentToHtml(instance.getHTML());
            if (html === lastSyncedHtmlRef.current) return;
            lastSyncedHtmlRef.current = html;
            onChangeRef.current?.(html);
        }, []);

        const scheduleEmit = useCallback(
            (instance: Editor) => {
                dirtyRef.current = true;
                if (pendingTimerRef.current !== null) clearTimeout(pendingTimerRef.current);
                pendingTimerRef.current = setTimeout(() => {
                    pendingTimerRef.current = null;
                    emitNow(instance);
                }, SYNC_DEBOUNCE_MS);
            },
            [emitNow]
        );

        const editor = useEditor(
            {
                extensions,
                content: htmlToEditorContent(initialHtml),
                editable: !disabled,
                // Keep keystrokes out of React's render loop; only `EditorToolbar` /
                // `SelectionBubble` subscribe via `useEditorState`.
                shouldRerenderOnTransaction: false,
                editorProps: {
                    handleKeyDown: (_view, event) => onKeyDownRef.current?.(event) ?? false,
                },
                onUpdate: ({ editor: instance }) => {
                    scheduleEmit(instance);
                },
                onFocus: () => {
                    onFocusRef.current?.();
                },
                onBlur: ({ editor: instance }) => {
                    emitNow(instance);
                    onBlurRef.current?.();
                },
            },
            [extensions]
        );

        // Focus once, where asked, after the editor's DOM is laid out.
        useEffect(() => {
            const target = autoFocusRef.current;
            if (!editor || !target) return;
            autoFocusRef.current = undefined;
            const frame = requestAnimationFrame(() => {
                if (editor.isDestroyed) return;
                if (typeof target === 'object') {
                    let pos: number | undefined;
                    try {
                        pos = editor.view.posAtCoords({ left: target.x, top: target.y })?.pos;
                    } catch {
                        pos = undefined; // no layout (tests) or a point outside the text
                    }
                    if (pos !== undefined) editor.chain().focus().setTextSelection(pos).run();
                    else editor.commands.focus('end');
                } else {
                    editor.commands.focus(target);
                }
            });
            return () => cancelAnimationFrame(frame);
        }, [editor]);

        // Keep editable state in sync.
        useEffect(() => {
            if (!editor || editor.isDestroyed) return;
            if (editor.isEditable !== !disabled) editor.setEditable(!disabled, false);
        }, [editor, disabled]);

        // Flush any pending debounced edits when unmounting, hiding the tab, or closing the page.
        const editorRef = useRef<Editor | null>(null);
        editorRef.current = editor;
        useEffect(() => {
            const flush = () => emitNow(editorRef.current);
            const onVisibility = () => {
                if (document.visibilityState === 'hidden') flush();
            };
            window.addEventListener('pagehide', flush);
            document.addEventListener('visibilitychange', onVisibility);
            return () => {
                window.removeEventListener('pagehide', flush);
                document.removeEventListener('visibilitychange', onVisibility);
                flush();
            };
        }, [emitNow]);

        // Sync external controlled `value` updates (Document undo/redo, version restore, code mode).
        useEffect(() => {
            if (value === undefined || !editor || editor.isDestroyed) return;
            if (value === lastSyncedHtmlRef.current) return;
            if (pendingTimerRef.current !== null) {
                clearTimeout(pendingTimerRef.current);
                pendingTimerRef.current = null;
            }
            dirtyRef.current = false;
            lastSyncedHtmlRef.current = value;
            const current = editorContentToHtml(editor.getHTML());
            if (current !== value) {
                editor.commands.setContent(htmlToEditorContent(value), { emitUpdate: false });
            }
        }, [editor, value]);

        const [linkAnchor, setLinkAnchor] = useState<PopoverAnchor>(null);
        const [rubyAnchor, setRubyAnchor] = useState<PopoverAnchor>(null);
        const [stylesAnchor, setStylesAnchor] = useState<PopoverAnchor>(null);
        const [formatAnchor, setFormatAnchor] = useState<PopoverAnchor>(null);
        const [colorAnchor, setColorAnchor] = useState<PopoverAnchor>(null);
        /** The style whose fields form is open (the selected inline template wins). */
        const [fieldsRequest, setFieldsRequest] = useState<{
            anchor: PopoverAnchor;
            pieceId: string;
        } | null>(null);
        const setTranslateAnchor = (anchor: PopoverAnchor) =>
            setFieldsRequest(anchor ? { anchor, pieceId: 'translate' } : null);
        const [imageAnchor, setImageAnchor] = useState<PopoverAnchor>(null);
        const [blockStyleAnchor, setBlockStyleAnchor] = useState<PopoverAnchor>(null);
        const [styleModal, setStyleModal] = useState<{
            open: boolean;
            tab: StyleLibraryTab;
            editId: string | null;
        }>({ open: false, tab: 'import', editId: null });

        const insertChapterBreakNow = useCallback(() => {
            if (!editor || editor.isDestroyed) return;
            editor.chain().focus().insertChapterBreak().run();
            dirtyRef.current = true;
            emitNow(editor);
        }, [editor, emitNow]);

        useImperativeHandle(
            ref,
            () => ({
                getEditor: () => editor,
                getContent: () => (editor ? editorContentToHtml(editor.getHTML()) : ''),
                setContent: (content: string) => {
                    if (!editor || editor.isDestroyed) return;
                    if (pendingTimerRef.current !== null) {
                        clearTimeout(pendingTimerRef.current);
                        pendingTimerRef.current = null;
                    }
                    dirtyRef.current = false;
                    lastSyncedHtmlRef.current = content;
                    editor.commands.setContent(htmlToEditorContent(content), { emitUpdate: false });
                },
                insertChapterBreak: insertChapterBreakNow,
                flush: () => emitNow(editor),
                cancelPending: () => {
                    if (pendingTimerRef.current !== null) {
                        clearTimeout(pendingTimerRef.current);
                        pendingTimerRef.current = null;
                    }
                    dirtyRef.current = false;
                },
                focus: () => {
                    editor?.commands.focus();
                },
                openStyles: (anchor: PopoverAnchor) => {
                    setFormatAnchor(null);
                    setStylesAnchor((prev) => (prev && prev === anchor ? null : anchor));
                },
                openFormat: (anchor: PopoverAnchor) => {
                    setStylesAnchor(null);
                    setFormatAnchor((prev) => (prev && prev === anchor ? null : anchor));
                },
                openLink: (anchor: PopoverAnchor) => setLinkAnchor(anchor),
                openRuby: (anchor: PopoverAnchor) => setRubyAnchor(anchor),
                splitAtSelection: () => {
                    if (!editor || editor.isDestroyed) return null;
                    const { doc, selection } = editor.state;
                    const html = (from: number, to: number) =>
                        editorContentToHtml(
                            getHTMLFromFragment(doc.cut(from, to).content, editor.schema)
                        );
                    return {
                        before: html(0, selection.from),
                        after: html(selection.to, doc.content.size),
                    };
                },
                isEmpty: () => !editor || editor.isDestroyed || editor.isEmpty,
            }),
            [editor, emitNow, insertChapterBreakNow]
        );

        /** Applies a style that asked for its fields (see StyleFieldsPopover). */
        const applyStyleFields = useCallback(
            (piece: CssPiece, selectionText: string, values: StyleFieldValues) => {
                if (!editor || editor.isDestroyed) return;
                void onEnsurePieceCssRef.current?.(piece);
                setWorkskinEnabled(true);
                if (isInlineTemplatePiece(piece)) {
                    editor
                        .chain()
                        .focus()
                        .insertInlineTemplate({
                            html: renderInlineTemplate(piece, selectionText, values),
                            styleId: piece.id,
                        })
                        .run();
                } else {
                    editor
                        .chain()
                        .focus()
                        .insertContent(
                            renderCustomTemplateHtml(
                                piece.templateHtml ?? '',
                                selectionText,
                                piece.previewSample || 'Your text here…',
                                piece.fields,
                                values
                            )
                        )
                        .run();
                }
                dirtyRef.current = true;
                emitNow(editor);
            },
            [editor, emitNow]
        );

        const removeInlineTemplate = useCallback(() => {
            if (!editor || editor.isDestroyed) return;
            editor.chain().focus().removeInlineTemplate().run();
            dirtyRef.current = true;
            emitNow(editor);
        }, [editor, emitNow]);

        const applyPiece = useCallback(
            (piece: CssPiece) => {
                if (!editor || editor.isDestroyed) return;
                void onEnsurePieceCssRef.current?.(piece);
                setWorkskinEnabled(true);

                if (piece.kind === 'inline') {
                    editor.chain().focus().toggleStyledSpan(piece.className).run();
                } else if (piece.kind === 'block') {
                    editor.chain().focus().wrapStyledBlock(piece.className).run();
                } else if (piece.kind === 'template') {
                    const { from, to, empty } = editor.state.selection;
                    const selectedText = empty ? '' : editor.state.doc.textBetween(from, to, '\n');
                    const templateHtml = renderCustomTemplateHtml(
                        piece.templateHtml ??
                            `<div class="${piece.className}"><p>{{selection}}</p></div>`,
                        selectedText,
                        piece.previewSample || 'Your text here…',
                        piece.fields
                    );
                    editor.chain().focus().insertContent(templateHtml).run();
                }

                dirtyRef.current = true;
                emitNow(editor);
            },
            [editor, emitNow]
        );

        const applyCustomClass = useCallback(
            (className: string, target: 'inline' | 'block') => {
                if (!editor || editor.isDestroyed) return;
                const clean = className.replace(/^\.+/, '').trim();
                if (!clean) return;
                if (target === 'inline') {
                    editor.chain().focus().toggleStyledSpan(clean).run();
                } else {
                    editor.chain().focus().wrapStyledBlock(clean).run();
                }
                dirtyRef.current = true;
                emitNow(editor);
            },
            [editor, emitNow]
        );

        const hasCanvasCss = !!canvasCss.trim();
        const openAnchored = (setter: (a: PopoverAnchor) => void, anchor: PopoverAnchor) => {
            setFormatAnchor(null);
            setter(anchor instanceof HTMLElement ? anchorFromBubbleButton(anchor) : anchor);
        };

        return (
            <div
                className={
                    'tiptap-rich-editor' +
                    (isInline ? ' is-inline' : '') +
                    (className ? ' ' + className : '')
                }
            >
                {scopedCanvasCss ? (
                    <style data-eo3-canvas-style={safeCanvasId}>{scopedCanvasCss}</style>
                ) : null}
                {editor ? (
                    <>
                        {isInline ? (
                            <DirPopover
                                portal
                                anchorBias="right"
                                anchor={formatAnchor}
                                open={!!formatAnchor}
                                onClose={() => {
                                    setFormatAnchor(null);
                                    editor.commands.focus();
                                }}
                            >
                                {formatAnchor ? (
                                    <div className="tiptap-format-popover">
                                        <EditorToolbar
                                            editor={editor}
                                            disabled={disabled}
                                            layout="rows"
                                            hasCanvasCss={false}
                                            workskinEnabled={true}
                                            customPieces={customPieces}
                                            onToggleWorkskin={() => {}}
                                            onOpenBlockStyle={(el) =>
                                                openAnchored(setBlockStyleAnchor, el)
                                            }
                                            onOpenLink={(el) => openAnchored(setLinkAnchor, el)}
                                            onOpenRuby={(el) => openAnchored(setRubyAnchor, el)}
                                            onOpenTranslate={(el) =>
                                                openAnchored(setTranslateAnchor, el)
                                            }
                                            onOpenStyles={(el) => openAnchored(setStylesAnchor, el)}
                                            onOpenColor={(el) => openAnchored(setColorAnchor, el)}
                                            onOpenImage={(el) => openAnchored(setImageAnchor, el)}
                                            onInsertChapterBreak={() => {
                                                setFormatAnchor(null);
                                                insertChapterBreakNow();
                                            }}
                                        />
                                    </div>
                                ) : null}
                            </DirPopover>
                        ) : (
                            <EditorToolbar
                                editor={editor}
                                disabled={disabled}
                                hasCanvasCss={hasCanvasCss}
                                workskinEnabled={workskinEnabled}
                                customPieces={customPieces}
                                onToggleWorkskin={() => setWorkskinEnabled((v) => !v)}
                                onOpenBlockStyle={setBlockStyleAnchor}
                                onOpenLink={setLinkAnchor}
                                onOpenRuby={setRubyAnchor}
                                onOpenTranslate={setTranslateAnchor}
                                onOpenStyles={setStylesAnchor}
                                onOpenColor={setColorAnchor}
                                onOpenImage={setImageAnchor}
                            />
                        )}
                        <SelectionBubble
                            editor={editor}
                            disabled={disabled}
                            customPieces={customPieces}
                            onOpenBlockStyle={(el) =>
                                setBlockStyleAnchor(anchorFromBubbleButton(el))
                            }
                            onOpenLink={(el) => setLinkAnchor(anchorFromBubbleButton(el))}
                            onOpenRuby={(el) => setRubyAnchor(anchorFromBubbleButton(el))}
                            onOpenTranslate={(el) => setTranslateAnchor(anchorFromBubbleButton(el))}
                            onOpenStyles={(el) => setStylesAnchor(anchorFromBubbleButton(el))}
                            onOpenColor={(el) => setColorAnchor(anchorFromBubbleButton(el))}
                            onOpenImage={(el) => setImageAnchor(anchorFromBubbleButton(el))}
                            onInsertChapterBreak={insertChapterBreakNow}
                        />
                        <BlockStylePopover
                            editor={editor}
                            anchor={blockStyleAnchor}
                            onClose={() => {
                                setBlockStyleAnchor(null);
                                editor.commands.focus();
                            }}
                        />
                        <StylesPopover
                            editor={editor}
                            anchor={stylesAnchor}
                            workClasses={workCssClasses}
                            customPieces={customPieces}
                            onApplyPiece={applyPiece}
                            onApplyCustomClass={applyCustomClass}
                            onOpenFields={(piece) => {
                                const nextAnchor = stylesAnchor;
                                setStylesAnchor(null);
                                setFieldsRequest({ anchor: nextAnchor, pieceId: piece.id });
                            }}
                            onOpenStyleManager={(tab, editId = null) => {
                                setStylesAnchor(null);
                                setStyleModal({ open: true, tab, editId });
                            }}
                            onClose={() => {
                                setStylesAnchor(null);
                                editor.commands.focus();
                            }}
                        />
                        <StyleLibraryModal
                            open={styleModal.open}
                            initialTab={styleModal.tab}
                            initialEditId={styleModal.editId}
                            onClose={() => setStyleModal((prev) => ({ ...prev, open: false }))}
                        />
                        <LinkPopover
                            editor={editor}
                            anchor={linkAnchor}
                            onClose={() => {
                                setLinkAnchor(null);
                                editor.commands.focus();
                            }}
                        />
                        <RubyPopover
                            editor={editor}
                            anchor={rubyAnchor}
                            onClose={() => {
                                setRubyAnchor(null);
                                editor.commands.focus();
                            }}
                        />
                        <StyleFieldsPopover
                            editor={editor}
                            request={fieldsRequest}
                            customPieces={customPieces}
                            onApply={applyStyleFields}
                            onRemove={removeInlineTemplate}
                            onClose={() => {
                                setFieldsRequest(null);
                                editor.commands.focus();
                            }}
                        />
                        <ColorPopover
                            editor={editor}
                            anchor={colorAnchor}
                            onClose={() => {
                                setColorAnchor(null);
                                editor.commands.focus();
                            }}
                        />
                        <ImagePopover
                            editor={editor}
                            anchor={imageAnchor}
                            onClose={() => {
                                setImageAnchor(null);
                                editor.commands.focus();
                            }}
                        />
                    </>
                ) : null}
                {isInline ? (
                    <EditorContent editor={editor} />
                ) : (
                    <div className="i-editor-surface">
                        <div
                            className={
                                'i-wysiwyg-workskin' +
                                (workskinEnabled && hasCanvasCss ? ' has-workskin' : '')
                            }
                            data-eo3-canvas={safeCanvasId}
                        >
                            <EditorContent editor={editor} />
                        </div>
                    </div>
                )}
                {footer ? <footer className="editor-footer">{footer}</footer> : null}
            </div>
        );
    }
);

TipTapRichEditor.displayName = 'TipTapRichEditor';

export default TipTapRichEditor;

/** Keeps focus inside the editor when clicking direct formatting toolbar buttons. */
function preventFocusSteal(e: React.MouseEvent) {
    e.preventDefault();
}

function ToolbarButton({
    label,
    active = false,
    disabled = false,
    onClick,
    children,
    buttonRef,
}: {
    label: string;
    active?: boolean;
    disabled?: boolean;
    onClick: (e: React.MouseEvent<HTMLButtonElement>) => void;
    children: React.ReactNode;
    buttonRef?: React.Ref<HTMLButtonElement>;
}) {
    return (
        <button
            ref={buttonRef}
            type="button"
            className={'i-tool-btn' + (active ? ' is-active' : '')}
            aria-label={label}
            aria-pressed={active}
            title={label}
            disabled={disabled}
            onMouseDown={preventFocusSteal}
            onClick={onClick}
        >
            {children}
        </button>
    );
}

interface ToolbarEditorState {
    blockStyle: string;
    bold: boolean;
    italic: boolean;
    underline: boolean;
    strike: boolean;
    subscript: boolean;
    superscript: boolean;
    code: boolean;
    link: boolean;
    ruby: boolean;
    blockquote: boolean;
    bulletList: boolean;
    orderedList: boolean;
    alignLeft: boolean;
    alignCenter: boolean;
    alignRight: boolean;
    alignJustify: boolean;
    color: string;
    backgroundColor: string;
    dir: TextDirection;
    styledBlockClass: string | null;
    styledSpanClass: string | null;
    /** The selected inline template's main field (or text), and its style's name. */
    inlineTemplate: string | null;
    inlineTemplateLabel: string | null;
    inDetails: boolean;
    canUndo: boolean;
    canRedo: boolean;
}

const EMPTY_TOOLBAR_STATE: ToolbarEditorState = {
    blockStyle: 'p',
    bold: false,
    italic: false,
    underline: false,
    strike: false,
    subscript: false,
    superscript: false,
    code: false,
    link: false,
    ruby: false,
    blockquote: false,
    bulletList: false,
    orderedList: false,
    alignLeft: false,
    alignCenter: false,
    alignRight: false,
    alignJustify: false,
    color: '',
    backgroundColor: '',
    dir: null,
    styledBlockClass: null,
    styledSpanClass: null,
    inlineTemplate: null,
    inlineTemplateLabel: null,
    inDetails: false,
    canUndo: false,
    canRedo: false,
};

function selectToolbarState(e: Editor): ToolbarEditorState {
    const blockStyle = e.isActive('heading', { level: 1 })
        ? 'h1'
        : e.isActive('heading', { level: 2 })
        ? 'h2'
        : e.isActive('heading', { level: 3 })
        ? 'h3'
        : e.isActive('heading', { level: 4 })
        ? 'h4'
        : 'p';
    const attrs = e.getAttributes('textStyle') as {
        color?: string;
        backgroundColor?: string;
    };
    const dir: TextDirection =
        (e.getAttributes('paragraph').dir as TextDirection) ||
        (e.getAttributes('heading').dir as TextDirection) ||
        (e.getAttributes('blockquote').dir as TextDirection) ||
        null;
    const styledBlockClass = e.isActive('styledBlock')
        ? (e.getAttributes('styledBlock').class as string | null) ?? null
        : null;
    const styledSpanClass = e.isActive('styledSpan')
        ? (e.getAttributes('styledSpan').class as string | null) ?? null
        : null;
    const selectedTemplate = getSelectedInlineTemplate(e);
    const templateSummary = selectedTemplate
        ? (selectedTemplate.piece.fields ?? [])
              .filter((f) => f.key !== 'selection' && f.type !== 'toggle')
              .map((f) => selectedTemplate.values?.[f.key])
              .find((v): v is string => typeof v === 'string' && !!v.trim()) ??
          selectedTemplate.selection
        : null;
    return {
        blockStyle,
        bold: e.isActive('bold'),
        italic: e.isActive('italic'),
        underline: e.isActive('underline'),
        strike: e.isActive('strike'),
        subscript: e.isActive('subscript'),
        superscript: e.isActive('superscript'),
        code: e.isActive('code'),
        link: e.isActive('link'),
        ruby: getSelectedRuby(e) !== null,
        blockquote: e.isActive('blockquote'),
        bulletList: e.isActive('bulletList'),
        orderedList: e.isActive('orderedList'),
        alignLeft: e.isActive({ textAlign: 'left' }),
        alignCenter: e.isActive({ textAlign: 'center' }),
        alignRight: e.isActive({ textAlign: 'right' }),
        alignJustify: e.isActive({ textAlign: 'justify' }),
        color: attrs.color ?? '',
        backgroundColor: attrs.backgroundColor ?? '',
        dir,
        styledBlockClass,
        styledSpanClass,
        inlineTemplate: templateSummary,
        inlineTemplateLabel: selectedTemplate ? selectedTemplate.piece.label : null,
        inDetails: e.isActive('details'),
        canUndo: e.can().undo(),
        canRedo: e.can().redo(),
    };
}

function applyBlockStyle(editor: Editor, value: string) {
    if (value === 'p') {
        editor.chain().focus().setParagraph().run();
        return;
    }
    const level = Number(value.slice(1)) as 1 | 2 | 3 | 4;
    editor.chain().focus().toggleHeading({ level }).run();
}

function ActiveStyleChips({
    editor,
    state,
    customPieces,
    onEditTranslate,
}: {
    editor: Editor;
    state: Pick<
        ToolbarEditorState,
        | 'styledBlockClass'
        | 'styledSpanClass'
        | 'inlineTemplate'
        | 'inlineTemplateLabel'
        | 'inDetails'
    >;
    customPieces: readonly CssPiece[];
    onEditTranslate: (anchor: HTMLElement) => void;
}) {
    const { t } = useI18n();
    const activeBlockPiece = findPieceByClass(state.styledBlockClass, customPieces);
    const activeSpanPiece = findPieceByClass(state.styledSpanClass, customPieces);
    const inlineTemplateLabel =
        state.inlineTemplateLabel ?? t('editor.activeStyle.templateFallback');

    return (
        <>
            {state.styledBlockClass ? (
                <span
                    className="i-active-chip"
                    title={t('editor.activeStyle.insideBlock', {
                        className: state.styledBlockClass,
                    })}
                >
                    <span className="i-chip-label">
                        {activeBlockPiece?.label ?? `.${state.styledBlockClass}`}
                    </span>
                    <button
                        type="button"
                        className="i-chip-btn"
                        aria-label={t('editor.activeStyle.insertParagraphAfterBlock')}
                        title={t('editor.activeStyle.exitBlockBelow')}
                        onMouseDown={preventFocusSteal}
                        onClick={() => editor.chain().focus().exitStyledBlock().run()}
                    >
                        ↵
                    </button>
                    <button
                        type="button"
                        className="i-chip-btn"
                        aria-label={t('editor.activeStyle.removeBlockStyle')}
                        title={t('editor.activeStyle.unwrapBlockStyle')}
                        onMouseDown={preventFocusSteal}
                        onClick={() => editor.chain().focus().unwrapStyledBlock().run()}
                    >
                        ×
                    </button>
                </span>
            ) : null}

            {state.styledSpanClass ? (
                <span
                    className="i-active-chip"
                    title={t('editor.activeStyle.insideInline', {
                        className: state.styledSpanClass,
                    })}
                >
                    <span className="i-chip-label">
                        {activeSpanPiece?.label ?? `.${state.styledSpanClass}`}
                    </span>
                    <button
                        type="button"
                        className="i-chip-btn"
                        aria-label={t('editor.activeStyle.removeInlineStyle')}
                        title={t('editor.activeStyle.removeInlineStyle')}
                        onMouseDown={preventFocusSteal}
                        onClick={() => editor.chain().focus().unsetStyledSpan().run()}
                    >
                        ×
                    </button>
                </span>
            ) : null}

            {state.inlineTemplate !== null ? (
                <span
                    className="i-active-chip"
                    title={`${inlineTemplateLabel}: ${state.inlineTemplate}`}
                >
                    <span className="i-chip-label">{state.inlineTemplate}</span>
                    <button
                        type="button"
                        className="i-chip-btn"
                        aria-label={t('editor.activeStyle.editTemplate', {
                            name: inlineTemplateLabel,
                        })}
                        title={t('editor.activeStyle.editTemplate', { name: inlineTemplateLabel })}
                        onMouseDown={preventFocusSteal}
                        onClick={(e) => onEditTranslate(e.currentTarget)}
                    >
                        ✎
                    </button>
                    <button
                        type="button"
                        className="i-chip-btn"
                        aria-label={t('editor.activeStyle.removeTemplate', {
                            name: inlineTemplateLabel,
                        })}
                        title={t('editor.activeStyle.removeTemplateKeepText', {
                            name: inlineTemplateLabel,
                        })}
                        onMouseDown={preventFocusSteal}
                        onClick={() => editor.chain().focus().removeInlineTemplate().run()}
                    >
                        ×
                    </button>
                </span>
            ) : null}

            {state.inDetails ? (
                <span className="i-active-chip" title={t('editor.activeStyle.insideSpoiler')}>
                    <span className="i-chip-label">{t('editor.activeStyle.spoiler')}</span>
                    <button
                        type="button"
                        className="i-chip-btn"
                        aria-label={t('editor.activeStyle.insertParagraphAfterSpoiler')}
                        title={t('editor.activeStyle.exitSpoilerBelow')}
                        onMouseDown={preventFocusSteal}
                        onClick={() => editor.chain().focus().exitDetails().run()}
                    >
                        ↵
                    </button>
                </span>
            ) : null}
        </>
    );
}

function BlockStyleButton({
    blockStyle,
    disabled = false,
    onClick,
}: {
    blockStyle: string;
    disabled?: boolean;
    onClick: (el: HTMLElement) => void;
}) {
    const { t } = useI18n();
    const labelKey =
        BLOCK_STYLE_OPTIONS.find((opt) => opt.value === blockStyle)?.label ??
        'editor.blockStyle.paragraph';
    const label = t(labelKey);
    return (
        <button
            type="button"
            className="i-tool-btn i-block-select"
            aria-label={t('editor.styles.title')}
            aria-haspopup="menu"
            title={t('editor.styles.title')}
            disabled={disabled}
            onMouseDown={preventFocusSteal}
            onClick={(e) => onClick(e.currentTarget)}
        >
            <span className="i-block-select-label">{label}</span>
            <svg
                className="i-block-select-caret"
                viewBox="0 0 12 12"
                width="10"
                height="10"
                aria-hidden="true"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
            >
                <path d="M2.5 4.25L6 7.75L9.5 4.25" />
            </svg>
        </button>
    );
}

function BlockStylePopover({
    editor,
    anchor,
    onClose,
}: {
    editor: Editor;
    anchor: PopoverAnchor;
    onClose: () => void;
}) {
    const open = !!anchor;
    return (
        <DirPopover portal anchor={anchor} open={open} onClose={onClose}>
            {open ? <BlockStyleMenuContent editor={editor} onClose={onClose} /> : null}
        </DirPopover>
    );
}

function BlockStyleMenuContent({ editor, onClose }: { editor: Editor; onClose: () => void }) {
    const { t } = useI18n();
    const current = editor.isActive('heading', { level: 1 })
        ? 'h1'
        : editor.isActive('heading', { level: 2 })
        ? 'h2'
        : editor.isActive('heading', { level: 3 })
        ? 'h3'
        : editor.isActive('heading', { level: 4 })
        ? 'h4'
        : 'p';

    return (
        <div className="tiptap-block-style-menu" role="menu" aria-label={t('editor.styles.title')}>
            {BLOCK_STYLE_OPTIONS.map((opt) => {
                const selected = current === opt.value;
                return (
                    <button
                        key={opt.value}
                        type="button"
                        role="menuitemradio"
                        aria-checked={selected}
                        className={'i-menu-item is-' + opt.value + (selected ? ' is-active' : '')}
                        onClick={() => {
                            applyBlockStyle(editor, opt.value);
                            onClose();
                        }}
                    >
                        <span className="i-menu-item-label">{t(opt.label)}</span>
                        {selected ? (
                            <span className="i-menu-check" aria-hidden="true">
                                ✓
                            </span>
                        ) : null}
                    </button>
                );
            })}
        </div>
    );
}

function EditorToolbar({
    editor,
    disabled,
    layout = 'flow',
    hasCanvasCss,
    workskinEnabled,
    customPieces,
    onToggleWorkskin,
    onOpenBlockStyle,
    onOpenLink,
    onOpenRuby,
    onOpenTranslate,
    onOpenStyles,
    onOpenColor,
    onOpenImage,
    onInsertChapterBreak,
}: {
    editor: Editor;
    disabled: boolean;
    layout?: 'flow' | 'rows';
    hasCanvasCss: boolean;
    workskinEnabled: boolean;
    customPieces: readonly CssPiece[];
    onToggleWorkskin: () => void;
    onOpenBlockStyle: (anchor: PopoverAnchor) => void;
    onOpenLink: (anchor: PopoverAnchor) => void;
    onOpenRuby: (anchor: PopoverAnchor) => void;
    onOpenTranslate: (anchor: PopoverAnchor) => void;
    onOpenStyles: (anchor: PopoverAnchor) => void;
    onOpenColor: (anchor: PopoverAnchor) => void;
    onOpenImage: (anchor: PopoverAnchor) => void;
    onInsertChapterBreak?: () => void;
}) {
    const state = useEditorState({
        editor,
        selector: ({ editor: e }) => selectToolbarState(e),
    });

    /** The one-row toolbar keeps what's used least behind its ⋯. */
    const [showAll, setShowAll] = useState(false);

    const hasActiveStyle = !!(
        state.styledBlockClass ||
        state.styledSpanClass ||
        state.inlineTemplate !== null ||
        state.inDetails
    );

    const blockSelectBtn = (
        <BlockStyleButton
            blockStyle={state.blockStyle}
            disabled={disabled}
            onClick={(el) => onOpenBlockStyle(el)}
        />
    );

    const { t } = useI18n();

    const stylesBtn = (
        <button
            type="button"
            className={'i-tool-btn i-styles-btn' + (hasActiveStyle ? ' is-active' : '')}
            aria-label={t('editor.styles.ariaLabel')}
            title={t('editor.styles.apply')}
            disabled={disabled}
            onMouseDown={preventFocusSteal}
            onClick={(e) => onOpenStyles(e.currentTarget)}
        >
            ✦ {t('editor.styles')}
        </button>
    );

    const primaryMarks = (
        <>
            <ToolbarButton
                label={t('editor.bold')}
                active={state.bold}
                disabled={disabled}
                onClick={() => editor.chain().focus().toggleBold().run()}
            >
                <strong>B</strong>
            </ToolbarButton>
            <ToolbarButton
                label={t('editor.italic')}
                active={state.italic}
                disabled={disabled}
                onClick={() => editor.chain().focus().toggleItalic().run()}
            >
                <em>I</em>
            </ToolbarButton>
            <ToolbarButton
                label={t('editor.underline')}
                active={state.underline}
                disabled={disabled}
                onClick={() => editor.chain().focus().toggleUnderline().run()}
            >
                <u>U</u>
            </ToolbarButton>
        </>
    );

    const moreMarks = (
        <>
            <ToolbarButton
                label={t('editor.strikethrough')}
                active={state.strike}
                disabled={disabled}
                onClick={() => editor.chain().focus().toggleStrike().run()}
            >
                <s>S</s>
            </ToolbarButton>
            <ToolbarButton
                label={t('editor.subscript')}
                active={state.subscript}
                disabled={disabled}
                onClick={() => editor.chain().focus().toggleSubscript().run()}
            >
                x<sub>2</sub>
            </ToolbarButton>
            <ToolbarButton
                label={t('editor.superscript')}
                active={state.superscript}
                disabled={disabled}
                onClick={() => editor.chain().focus().toggleSuperscript().run()}
            >
                x<sup>2</sup>
            </ToolbarButton>
            <ToolbarButton
                label={t('editor.inlineCode')}
                active={state.code}
                disabled={disabled}
                onClick={() => editor.chain().focus().toggleCode().run()}
            >
                <code>&lt;/&gt;</code>
            </ToolbarButton>
        </>
    );

    const colorAndClear = (
        <>
            <ToolbarButton
                label={t('editor.textHighlightColor')}
                active={!!state.color || !!state.backgroundColor}
                disabled={disabled}
                onClick={(e) => onOpenColor(e.currentTarget)}
            >
                <span
                    className="i-color-swatch-label"
                    style={{
                        borderBottomColor: state.color || 'currentColor',
                        backgroundColor: state.backgroundColor || 'transparent',
                    }}
                >
                    A
                </span>
            </ToolbarButton>
            <ToolbarButton
                label={t('editor.clearFormatting')}
                disabled={disabled}
                onClick={() => editor.chain().focus().unsetAllMarks().clearNodes().run()}
            >
                Tx
            </ToolbarButton>
        </>
    );

    const linkButton = (
        <ToolbarButton
            label={t('editor.link')}
            active={state.link}
            disabled={disabled}
            onClick={(e) => onOpenLink(e.currentTarget)}
        >
            {t('editor.link')}
        </ToolbarButton>
    );

    const insertButtons = (
        <>
            <ToolbarButton
                label={t('editor.insertImage')}
                disabled={disabled}
                onClick={(e) => onOpenImage(e.currentTarget)}
            >
                {t('editor.insertImage')}
            </ToolbarButton>
            <ToolbarButton
                label={t('editor.ruby')}
                active={state.ruby}
                disabled={disabled}
                onClick={(e) => onOpenRuby(e.currentTarget)}
            >
                漢
            </ToolbarButton>
        </>
    );

    const blockButtons = (
        <>
            <ToolbarButton
                label={t('editor.blockquote')}
                active={state.blockquote}
                disabled={disabled}
                onClick={() => editor.chain().focus().toggleBlockquote().run()}
            >
                “”
            </ToolbarButton>
            <ToolbarButton
                label={t('editor.bulletedList')}
                active={state.bulletList}
                disabled={disabled}
                onClick={() => editor.chain().focus().toggleBulletList().run()}
            >
                • {t('editor.bulletedList')}
            </ToolbarButton>
            <ToolbarButton
                label={t('editor.numberedList')}
                active={state.orderedList}
                disabled={disabled}
                onClick={() => editor.chain().focus().toggleOrderedList().run()}
            >
                1. {t('editor.numberedList')}
            </ToolbarButton>
            <ToolbarButton
                label={t('editor.horizontalRule')}
                disabled={disabled}
                onClick={() => editor.chain().focus().setHorizontalRule().run()}
            >
                ―
            </ToolbarButton>
        </>
    );

    const alignAndHistory = (
        <>
            <ToolbarButton
                label={t('editor.alignLeft')}
                active={state.alignLeft}
                disabled={disabled}
                onClick={() => editor.chain().focus().setTextAlign('left').run()}
            >
                ⇤
            </ToolbarButton>
            <ToolbarButton
                label={t('editor.alignCenter')}
                active={state.alignCenter}
                disabled={disabled}
                onClick={() => editor.chain().focus().setTextAlign('center').run()}
            >
                ↔
            </ToolbarButton>
            <ToolbarButton
                label={t('editor.alignRight')}
                active={state.alignRight}
                disabled={disabled}
                onClick={() => editor.chain().focus().setTextAlign('right').run()}
            >
                ⇥
            </ToolbarButton>
            <ToolbarButton
                label={t('editor.justify')}
                active={state.alignJustify}
                disabled={disabled}
                onClick={() => editor.chain().focus().setTextAlign('justify').run()}
            >
                ≡
            </ToolbarButton>
            <ToolbarButton
                label={t('editor.rightToLeft')}
                active={state.dir === 'rtl'}
                disabled={disabled}
                onClick={() =>
                    editor
                        .chain()
                        .focus()
                        .setTextDirection(state.dir === 'rtl' ? null : 'rtl')
                        .run()
                }
            >
                RTL
            </ToolbarButton>

            <span className="i-sep" aria-hidden="true" />

            <ToolbarButton
                label={t('editor.undo')}
                disabled={disabled || !state.canUndo}
                onClick={() => editor.chain().focus().undo().run()}
            >
                ↶
            </ToolbarButton>
            <ToolbarButton
                label={t('editor.redo')}
                disabled={disabled || !state.canRedo}
                onClick={() => editor.chain().focus().redo().run()}
            >
                ↷
            </ToolbarButton>

            {onInsertChapterBreak ? (
                <>
                    <span className="i-sep" aria-hidden="true" />
                    <ToolbarButton
                        label={t('editor.insertChapterBreak')}
                        disabled={disabled}
                        onClick={onInsertChapterBreak}
                    >
                        + {t('editor.chapterBreakShort')}
                    </ToolbarButton>
                </>
            ) : null}

            {hasCanvasCss ? (
                <>
                    <span className="i-sep" aria-hidden="true" />
                    <ToolbarButton
                        label={
                            workskinEnabled
                                ? t('editor.workSkin.liveEnabledTitle')
                                : t('editor.workSkin.showLiveTitle')
                        }
                        active={workskinEnabled}
                        disabled={disabled}
                        onClick={onToggleWorkskin}
                    >
                        {t('editor.workSkin.button')}
                    </ToolbarButton>
                </>
            ) : null}
        </>
    );

    const activeChips = (
        <ActiveStyleChips
            editor={editor}
            state={state}
            customPieces={customPieces}
            onEditTranslate={onOpenTranslate}
        />
    );

    if (layout === 'rows') {
        return (
            <div
                className="i-toolbar is-rows"
                role="toolbar"
                aria-label={t('editor.textFormattingToolbar')}
            >
                <div className="i-toolbar-row">
                    {blockSelectBtn}
                    {stylesBtn}
                    <span className="i-sep" aria-hidden="true" />
                    {primaryMarks}
                    {moreMarks}
                </div>
                <div className="i-toolbar-row">
                    {colorAndClear}
                    <span className="i-sep" aria-hidden="true" />
                    {linkButton}
                    {insertButtons}
                    <span className="i-sep" aria-hidden="true" />
                    {blockButtons}
                </div>
                <div className="i-toolbar-row">
                    {alignAndHistory}
                    {activeChips}
                </div>
            </div>
        );
    }

    return (
        <div className="i-toolbar" role="toolbar" aria-label={t('editor.textFormattingToolbar')}>
            {blockSelectBtn}
            <span className="i-sep" aria-hidden="true" />
            {primaryMarks}
            {linkButton}
            <span className="i-sep" aria-hidden="true" />
            {stylesBtn}
            {activeChips}
            <button
                type="button"
                className="i-tool-btn i-more-toggle"
                aria-label={t('editor.moreFormatting')}
                aria-expanded={showAll}
                title={t('editor.moreFormatting')}
                onMouseDown={preventFocusSteal}
                onClick={() => setShowAll(!showAll)}
            >
                ⋯
            </button>
            <div className="i-more-tools" hidden={!showAll}>
                {moreMarks}
                {colorAndClear}
                <span className="i-sep" aria-hidden="true" />
                {insertButtons}
                <span className="i-sep" aria-hidden="true" />
                {blockButtons}
                <span className="i-sep" aria-hidden="true" />
                {alignAndHistory}
            </div>
        </div>
    );
}

/**
 * Floating toolbar shown over non-empty text selections for fast inline formatting, CSS pieces,
 * and selection templates. Expands via its chevron button to 3 rows containing all formatting
 * controls.
 */
function shouldShowSelectionBubble({
    editor: e,
    state: s,
}: {
    editor: Editor;
    state: Editor['state'];
}): boolean {
    if (!e.isEditable) return false;
    if (s.selection.empty) return false;
    if (e.isActive('chapterBreak') || e.isActive('image') || e.isActive('codeBlock')) {
        return false;
    }
    return true;
}

function SelectionBubble({
    editor,
    disabled,
    customPieces,
    onOpenBlockStyle,
    onOpenLink,
    onOpenRuby,
    onOpenTranslate,
    onOpenStyles,
    onOpenColor,
    onOpenImage,
    onInsertChapterBreak,
}: {
    editor: Editor;
    disabled: boolean;
    customPieces: readonly CssPiece[];
    onOpenBlockStyle: (anchor: HTMLElement) => void;
    onOpenLink: (anchor: HTMLElement) => void;
    onOpenRuby: (anchor: HTMLElement) => void;
    onOpenTranslate: (anchor: HTMLElement) => void;
    onOpenStyles: (anchor: HTMLElement) => void;
    onOpenColor: (anchor: HTMLElement) => void;
    onOpenImage: (anchor: HTMLElement) => void;
    onInsertChapterBreak?: () => void;
}) {
    const [expanded, setExpanded] = useState(false);
    const compact = useCompact();
    const bubbleOptions =
        compact || isCoarsePointer() ? BUBBLE_FLOATING_OPTIONS_BOTTOM : BUBBLE_FLOATING_OPTIONS_TOP;
    const bubblePluginKey = useMemo(() => new PluginKey('selectionBubble'), []);
    const bubbleRef = useRef<HTMLDivElement>(null);

    const state = useEditorState({
        editor,
        selector: ({ editor: e }) => {
            if (e.state.selection.empty) return EMPTY_TOOLBAR_STATE;
            return selectToolbarState(e);
        },
    });

    const repositionBubble = useCallback(() => {
        if (disabled || editor.isDestroyed || editor.state.selection.empty) return;
        editor.view.dispatch(editor.state.tr.setMeta(bubblePluginKey, 'updatePosition'));
    }, [editor, disabled, bubblePluginKey]);

    // Reposition synchronously after DOM layout commits whenever rows expand/collapse or active chips change.
    useLayoutEffect(() => {
        repositionBubble();
    }, [
        repositionBubble,
        expanded,
        state.styledBlockClass,
        state.styledSpanClass,
        state.inlineTemplate,
        state.inDetails,
    ]);

    // Also recalculate position if the bubble resizes due to responsive wrapping or font metrics.
    useEffect(() => {
        if (disabled || typeof ResizeObserver === 'undefined') return;
        const el = bubbleRef.current;
        if (!el) return;
        let prevW = el.offsetWidth;
        let prevH = el.offsetHeight;
        const observer = new ResizeObserver((entries) => {
            const entry = entries[0];
            if (!entry) return;
            const nextW = Math.round(entry.contentRect.width);
            const nextH = Math.round(entry.contentRect.height);
            if (nextW === prevW && nextH === prevH) return;
            prevW = nextW;
            prevH = nextH;
            repositionBubble();
        });
        observer.observe(el);
        return () => observer.disconnect();
    }, [disabled, repositionBubble]);

    const { t } = useI18n();

    if (disabled) return null;

    const hasActiveStyle = !!(
        state.styledBlockClass ||
        state.styledSpanClass ||
        state.inlineTemplate !== null ||
        state.inDetails
    );

    return (
        <BubbleMenu
            pluginKey={bubblePluginKey}
            editor={editor}
            updateDelay={50}
            options={bubbleOptions}
            style={BUBBLE_CONTAINER_STYLE}
            shouldShow={shouldShowSelectionBubble}
        >
            <div
                ref={bubbleRef}
                className={'tiptap-bubble-menu' + (expanded ? ' is-expanded' : '')}
                role="toolbar"
                aria-label={t('editor.selectionFormatting')}
            >
                <div className="i-bubble-row">
                    <ToolbarButton
                        label={t('editor.styleSelection')}
                        active={hasActiveStyle}
                        onClick={(e) => onOpenStyles(e.currentTarget)}
                    >
                        ✦ {t('editor.style')}
                    </ToolbarButton>
                    <span className="i-sep" aria-hidden="true" />
                    <ToolbarButton
                        label={t('editor.bold')}
                        active={state.bold}
                        onClick={() => editor.chain().focus().toggleBold().run()}
                    >
                        <strong>B</strong>
                    </ToolbarButton>
                    <ToolbarButton
                        label={t('editor.italic')}
                        active={state.italic}
                        onClick={() => editor.chain().focus().toggleItalic().run()}
                    >
                        <em>I</em>
                    </ToolbarButton>
                    <ToolbarButton
                        label={t('editor.underline')}
                        active={state.underline}
                        onClick={() => editor.chain().focus().toggleUnderline().run()}
                    >
                        <u>U</u>
                    </ToolbarButton>
                    <ToolbarButton
                        label={t('editor.strikethrough')}
                        active={state.strike}
                        onClick={() => editor.chain().focus().toggleStrike().run()}
                    >
                        <s>S</s>
                    </ToolbarButton>
                    <ToolbarButton
                        label={t('editor.inlineCode')}
                        active={state.code}
                        onClick={() => editor.chain().focus().toggleCode().run()}
                    >
                        <code>&lt;/&gt;</code>
                    </ToolbarButton>
                    <ToolbarButton
                        label={t('editor.link')}
                        active={state.link}
                        onClick={(e) => onOpenLink(e.currentTarget)}
                    >
                        {t('editor.link')}
                    </ToolbarButton>
                    <ToolbarButton
                        label={t('editor.ruby')}
                        active={state.ruby}
                        onClick={(e) => onOpenRuby(e.currentTarget)}
                    >
                        漢
                    </ToolbarButton>
                    <ToolbarButton
                        label={t('editor.clearFormatting')}
                        onClick={() => editor.chain().focus().unsetAllMarks().run()}
                    >
                        Tx
                    </ToolbarButton>
                    <span className="i-bubble-expand">
                        <span className="i-sep" aria-hidden="true" />
                        <button
                            type="button"
                            className={'i-tool-btn i-chevron-btn' + (expanded ? ' is-open' : '')}
                            aria-label={
                                expanded ? t('editor.collapseOptions') : t('editor.expandOptions')
                            }
                            aria-expanded={expanded}
                            title={
                                expanded ? t('editor.showFewerOptions') : t('editor.showAllOptions')
                            }
                            onMouseDown={preventFocusSteal}
                            onClick={() => setExpanded((v) => !v)}
                        >
                            <svg
                                viewBox="0 0 12 12"
                                width="12"
                                height="12"
                                aria-hidden="true"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="1.75"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                            >
                                <path d="M2.5 4.25L6 7.75L9.5 4.25" />
                            </svg>
                        </button>
                    </span>
                </div>

                {expanded ? (
                    <>
                        <div className="i-bubble-row">
                            <BlockStyleButton
                                blockStyle={state.blockStyle}
                                onClick={(el) => onOpenBlockStyle(el)}
                            />
                            <span className="i-sep" aria-hidden="true" />
                            <ToolbarButton
                                label={t('editor.subscript')}
                                active={state.subscript}
                                onClick={() => editor.chain().focus().toggleSubscript().run()}
                            >
                                x<sub>2</sub>
                            </ToolbarButton>
                            <ToolbarButton
                                label={t('editor.superscript')}
                                active={state.superscript}
                                onClick={() => editor.chain().focus().toggleSuperscript().run()}
                            >
                                x<sup>2</sup>
                            </ToolbarButton>
                            <ToolbarButton
                                label={t('editor.textHighlightColor')}
                                active={!!state.color || !!state.backgroundColor}
                                onClick={(e) => onOpenColor(e.currentTarget)}
                            >
                                <span
                                    className="i-color-swatch-label"
                                    style={{
                                        borderBottomColor: state.color || 'currentColor',
                                        backgroundColor: state.backgroundColor || 'transparent',
                                    }}
                                >
                                    A
                                </span>
                            </ToolbarButton>
                            <ToolbarButton
                                label={t('editor.insertImage')}
                                onClick={(e) => onOpenImage(e.currentTarget)}
                            >
                                {t('editor.insertImage')}
                            </ToolbarButton>
                            <span className="i-sep" aria-hidden="true" />
                            <ToolbarButton
                                label={t('editor.blockquote')}
                                active={state.blockquote}
                                onClick={() => editor.chain().focus().toggleBlockquote().run()}
                            >
                                “”
                            </ToolbarButton>
                            <ToolbarButton
                                label={t('editor.bulletedList')}
                                active={state.bulletList}
                                onClick={() => editor.chain().focus().toggleBulletList().run()}
                            >
                                • {t('editor.bulletedList')}
                            </ToolbarButton>
                            <ToolbarButton
                                label={t('editor.numberedList')}
                                active={state.orderedList}
                                onClick={() => editor.chain().focus().toggleOrderedList().run()}
                            >
                                1. {t('editor.numberedList')}
                            </ToolbarButton>
                            <ToolbarButton
                                label={t('editor.horizontalRule')}
                                onClick={() => editor.chain().focus().setHorizontalRule().run()}
                            >
                                ―
                            </ToolbarButton>
                        </div>

                        <div className="i-bubble-row">
                            <ToolbarButton
                                label={t('editor.alignLeft')}
                                active={state.alignLeft}
                                onClick={() => editor.chain().focus().setTextAlign('left').run()}
                            >
                                ⇤
                            </ToolbarButton>
                            <ToolbarButton
                                label={t('editor.alignCenter')}
                                active={state.alignCenter}
                                onClick={() => editor.chain().focus().setTextAlign('center').run()}
                            >
                                ↔
                            </ToolbarButton>
                            <ToolbarButton
                                label={t('editor.alignRight')}
                                active={state.alignRight}
                                onClick={() => editor.chain().focus().setTextAlign('right').run()}
                            >
                                ⇥
                            </ToolbarButton>
                            <ToolbarButton
                                label={t('editor.justify')}
                                active={state.alignJustify}
                                onClick={() => editor.chain().focus().setTextAlign('justify').run()}
                            >
                                ≡
                            </ToolbarButton>
                            <ToolbarButton
                                label={t('editor.rightToLeft')}
                                active={state.dir === 'rtl'}
                                onClick={() =>
                                    editor
                                        .chain()
                                        .focus()
                                        .setTextDirection(state.dir === 'rtl' ? null : 'rtl')
                                        .run()
                                }
                            >
                                RTL
                            </ToolbarButton>
                            <span className="i-sep" aria-hidden="true" />
                            <ToolbarButton
                                label={t('editor.undo')}
                                disabled={!state.canUndo}
                                onClick={() => editor.chain().focus().undo().run()}
                            >
                                ↶
                            </ToolbarButton>
                            <ToolbarButton
                                label={t('editor.redo')}
                                disabled={!state.canRedo}
                                onClick={() => editor.chain().focus().redo().run()}
                            >
                                ↷
                            </ToolbarButton>
                            {onInsertChapterBreak ? (
                                <>
                                    <span className="i-sep" aria-hidden="true" />
                                    <ToolbarButton
                                        label={t('editor.insertChapterBreak')}
                                        onClick={onInsertChapterBreak}
                                    >
                                        + {t('editor.chapterBreakShort')}
                                    </ToolbarButton>
                                </>
                            ) : null}
                            <ActiveStyleChips
                                editor={editor}
                                state={state}
                                customPieces={customPieces}
                                onEditTranslate={onOpenTranslate}
                            />
                        </div>
                    </>
                ) : null}
            </div>
        </BubbleMenu>
    );
}

function LinkPopover({
    editor,
    anchor,
    onClose,
}: {
    editor: Editor;
    anchor: PopoverAnchor;
    onClose: () => void;
}) {
    const { t } = useI18n();
    const open = !!anchor;
    const [href, setHref] = useState('');
    const [error, setError] = useState('');
    const inputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        if (!open) return;
        const current = (editor.getAttributes('link').href as string | undefined) ?? '';
        setHref(current);
        setError('');
    }, [open, editor]);

    useFocusWhenShown(open, () => inputRef.current);

    const apply = (e: React.FormEvent) => {
        e.preventDefault();
        const trimmed = href.trim();
        if (!trimmed) {
            editor.chain().focus().extendMarkRange('link').unsetLink().run();
            onClose();
            return;
        }
        const normalized =
            /^[a-z][a-z0-9+.-]*:/i.test(trimmed) ||
            trimmed.startsWith('#') ||
            trimmed.startsWith('/')
                ? trimmed
                : `https://${trimmed}`;
        if (!isSafeUrl(normalized, true)) {
            setError(t('editor.link.invalid'));
            return;
        }
        editor.chain().focus().extendMarkRange('link').setLink({ href: normalized }).run();
        onClose();
    };

    const hasLink = open && editor.isActive('link');

    return (
        <DirPopover portal anchor={anchor} open={open} onClose={onClose}>
            <form className="tiptap-popover-form" onSubmit={apply}>
                <label className="i-field">
                    <span>{t('editor.link.url')}</span>
                    <input
                        ref={inputRef}
                        type="text"
                        placeholder="https://example.com"
                        value={href}
                        onChange={(e) => {
                            setHref(e.target.value);
                            setError('');
                        }}
                    />
                </label>
                {error ? <p className="i-error">{error}</p> : null}
                <div className="i-actions">
                    {hasLink ? (
                        <button
                            type="button"
                            onClick={() => {
                                editor.chain().focus().extendMarkRange('link').unsetLink().run();
                                onClose();
                            }}
                        >
                            {t('editor.styles.fields.actions.remove')}
                        </button>
                    ) : null}
                    <button type="button" onClick={onClose}>
                        {t('editor.styles.fields.actions.cancel')}
                    </button>
                    <button type="submit" className="is-primary">
                        {t('editor.link.apply')}
                    </button>
                </div>
            </form>
        </DirPopover>
    );
}

function ImagePopover({
    editor,
    anchor,
    onClose,
}: {
    editor: Editor;
    anchor: PopoverAnchor;
    onClose: () => void;
}) {
    const { t } = useI18n();
    const open = !!anchor;
    const [src, setSrc] = useState('');
    const [alt, setAlt] = useState('');
    const [error, setError] = useState('');
    const inputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        if (!open) return;
        const attrs = editor.isActive('image')
            ? (editor.getAttributes('image') as { src?: string; alt?: string })
            : {};
        setSrc(attrs.src ?? '');
        setAlt(attrs.alt ?? '');
        setError('');
    }, [open, editor]);

    useFocusWhenShown(open, () => inputRef.current);

    const apply = (e: React.FormEvent) => {
        e.preventDefault();
        const trimmed = src.trim();
        if (!isSafeUrl(trimmed, false)) {
            setError(t('editor.image.invalidUrl'));
            return;
        }
        editor.chain().focus().setImage({ src: trimmed, alt: alt.trim() }).run();
        onClose();
    };

    return (
        <DirPopover portal anchor={anchor} open={open} onClose={onClose}>
            <form className="tiptap-popover-form" onSubmit={apply}>
                <label className="i-field">
                    <span>{t('editor.image.url')}</span>
                    <input
                        ref={inputRef}
                        type="url"
                        placeholder="https://example.com/image.png"
                        value={src}
                        onChange={(e) => {
                            setSrc(e.target.value);
                            setError('');
                        }}
                    />
                </label>
                <label className="i-field">
                    <span>{t('editor.image.alt')}</span>
                    <input
                        type="text"
                        placeholder={t('editor.image.altPlaceholder')}
                        value={alt}
                        onChange={(e) => setAlt(e.target.value)}
                    />
                </label>
                {error ? <p className="i-error">{error}</p> : null}
                <div className="i-actions">
                    <button type="button" onClick={onClose}>
                        {t('editor.styles.fields.actions.cancel')}
                    </button>
                    <button type="submit" className="is-primary">
                        {t('editor.styles.fields.actions.insert')}
                    </button>
                </div>
            </form>
        </DirPopover>
    );
}

function RubyPopover({
    editor,
    anchor,
    onClose,
}: {
    editor: Editor;
    anchor: PopoverAnchor;
    onClose: () => void;
}) {
    const { t } = useI18n();
    const open = !!anchor;
    const [base, setBase] = useState('');
    const [ruby, setRuby] = useState('');
    const [useRp, setUseRp] = useState(true);
    const [editing, setEditing] = useState(false);
    const [error, setError] = useState('');
    const baseRef = useRef<HTMLInputElement>(null);
    const rubyRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        if (!open) return;
        const selected = getSelectedRuby(editor);
        if (selected) {
            setBase(selected.base);
            setRuby(selected.ruby);
            setUseRp(selected.useRp);
            setEditing(true);
        } else {
            const { from, to } = editor.state.selection;
            const text = from !== to ? editor.state.doc.textBetween(from, to, ' ') : '';
            setBase(text);
            setRuby('');
            setUseRp(true);
            setEditing(false);
        }
        setError('');
    }, [open, editor]);

    useFocusWhenShown(open, () => (base ? rubyRef.current : baseRef.current));

    const apply = (e: React.FormEvent) => {
        e.preventDefault();
        if (!base.trim() || !ruby.trim()) {
            setError(t('editor.ruby.required'));
            return;
        }
        editor.chain().focus().setRuby({ base, ruby, useRp }).run();
        onClose();
    };

    return (
        <DirPopover portal anchor={anchor} open={open} onClose={onClose}>
            <form className="tiptap-popover-form" onSubmit={apply}>
                <label className="i-field">
                    <span>{t('editor.ruby.baseText')}</span>
                    <input
                        ref={baseRef}
                        type="text"
                        value={base}
                        onChange={(e) => {
                            setBase(e.target.value);
                            setError('');
                        }}
                    />
                </label>
                <label className="i-field">
                    <span>{t('editor.ruby.reading')}</span>
                    <input
                        ref={rubyRef}
                        type="text"
                        value={ruby}
                        onChange={(e) => {
                            setRuby(e.target.value);
                            setError('');
                        }}
                    />
                </label>
                <label className="i-checkbox">
                    <Checkbox checked={useRp} onChange={(checked) => setUseRp(checked)} />
                    <span>{t('editor.ruby.includeFallback')}</span>
                </label>
                {error ? <p className="i-error">{error}</p> : null}
                <div className="i-actions">
                    {editing ? (
                        <button
                            type="button"
                            onClick={() => {
                                editor.chain().focus().unsetRuby().run();
                                onClose();
                            }}
                        >
                            {t('editor.styles.fields.actions.remove')}
                        </button>
                    ) : null}
                    <button type="button" onClick={onClose}>
                        {t('editor.styles.fields.actions.cancel')}
                    </button>
                    <button type="submit" className="is-primary">
                        {editing
                            ? t('editor.styles.fields.actions.update')
                            : t('editor.styles.fields.actions.insert')}
                    </button>
                </div>
            </form>
        </DirPopover>
    );
}

/**
 * The form a style with fields shows when it's applied: Translate on hover's original text and
 * translation, a spoiler's summary, or whatever a user's style asks for. With an inline template
 * selected, it edits that one instead (and can remove it, keeping its text).
 */
function StyleFieldsPopover({
    editor,
    request,
    customPieces,
    onApply,
    onRemove,
    onClose,
}: {
    editor: Editor;
    request: { anchor: PopoverAnchor; pieceId: string } | null;
    customPieces: readonly CssPiece[];
    onApply: (piece: CssPiece, selection: string, values: StyleFieldValues) => void;
    onRemove: () => void;
    onClose: () => void;
}) {
    const open = !!request?.anchor;
    const { t } = useI18n();
    const [piece, setPiece] = useState<CssPiece | null>(null);
    const [text, setText] = useState('');
    const [values, setValues] = useState<StyleFieldValues>({});
    const [editing, setEditing] = useState(false);
    const [error, setError] = useState('');
    const firstRef = useRef<HTMLInputElement>(null);
    const formId = useId();

    useEffect(() => {
        if (!open || !request) return;
        const selected = getSelectedInlineTemplate(editor);
        const target = selected?.piece ?? findPieceById(request.pieceId, customPieces) ?? null;
        setPiece(target);
        if (selected) {
            setText(selected.selection);
            setValues(fieldValues(selected.piece.fields, selected.values ?? {}));
            setEditing(true);
        } else {
            const { from, to } = editor.state.selection;
            const inline = target ? isInlineTemplatePiece(target) : false;
            setText(from !== to ? editor.state.doc.textBetween(from, to, inline ? ' ' : '\n') : '');
            setValues(fieldValues(target?.fields));
            setEditing(false);
        }
        setError('');
    }, [open, request, editor, customPieces]);

    useFocusWhenShown(open, () => firstRef.current);

    if (!piece) {
        return (
            <DirPopover portal anchor={request?.anchor ?? null} open={false} onClose={onClose}>
                {null}
            </DirPopover>
        );
    }

    const inline = isInlineTemplatePiece(piece);
    const fields = piece.fields ?? [];
    const textField = fields.find((f) => f.key === 'selection');
    const otherFields = fields.filter((f) => f.key !== 'selection');

    const pieceLabelKey = `editor.styles.pieces.${piece.id}.label`;
    const translatedPieceLabel = t(pieceLabelKey);
    const pieceLabel = translatedPieceLabel === pieceLabelKey ? piece.label : translatedPieceLabel;

    const getFieldText = (
        field: NonNullable<CssPiece['fields']>[number],
        part: 'label' | 'placeholder'
    ) => {
        const key = `editor.styles.pieces.${piece.id}.fields.${field.key}.${part}`;
        const translated = t(key);

        return translated === key ? field[part] : translated;
    };

    const getFieldLabel = (field: NonNullable<CssPiece['fields']>[number]) =>
        getFieldText(field, 'label') ?? field.label;

    const getFieldPlaceholder = (field: NonNullable<CssPiece['fields']>[number]) =>
        getFieldText(field, 'placeholder') ?? field.placeholder;

    const textLabel = textField ? getFieldLabel(textField) : t('editor.styles.fields.text');

    const textRequired = inline || !!textField?.required;

    const apply = (e: React.FormEvent) => {
        e.preventDefault();
        if (textRequired && inline && !text.trim()) {
            setError(t('editor.styles.fields.required', { field: textLabel }));
            return;
        }
        const missing = otherFields.find(
            (f) => f.required && f.type !== 'toggle' && !String(values[f.key] ?? '').trim()
        );
        if (missing) {
            setError(
                t('editor.styles.fields.required', {
                    field: getFieldLabel(missing),
                })
            );
            return;
        }
        onApply(piece, text, values);
        onClose();
    };

    let first = true;
    const takeFirst = () => {
        const isFirst = first;
        first = false;
        return isFirst ? firstRef : undefined;
    };

    return (
        <DirPopover portal anchor={request?.anchor ?? null} open={open} onClose={onClose}>
            <form
                className="tiptap-popover-form tiptap-style-fields-popover"
                aria-label={pieceLabel}
                onSubmit={apply}
            >
                <p className="i-form-title">{pieceLabel}</p>
                {inline ? (
                    <label className="i-field">
                        <span>{textLabel}</span>
                        <input
                            ref={takeFirst()}
                            type="text"
                            placeholder={textField ? getFieldPlaceholder(textField) : undefined}
                            aria-required={textRequired}
                            value={text}
                            onChange={(e) => {
                                setText(e.target.value);
                                setError('');
                            }}
                        />
                    </label>
                ) : null}
                {otherFields.map((field) =>
                    field.type === 'toggle' ? (
                        <label className="i-checkbox" key={field.key}>
                            <Checkbox
                                checked={values[field.key] === true}
                                onChange={(checked) =>
                                    setValues((v) => ({ ...v, [field.key]: checked }))
                                }
                            />
                            <span>{getFieldLabel(field)}</span>
                        </label>
                    ) : (
                        <label className="i-field" key={field.key}>
                            <span>{getFieldLabel(field)}</span>
                            <input
                                ref={takeFirst()}
                                id={`${formId}-${field.key}`}
                                type="text"
                                placeholder={getFieldPlaceholder(field)}
                                aria-required={!!field.required}
                                value={String(values[field.key] ?? '')}
                                onChange={(e) => {
                                    setValues((v) => ({ ...v, [field.key]: e.target.value }));
                                    setError('');
                                }}
                            />
                        </label>
                    )
                )}
                {error ? (
                    <p className="i-error" role="alert">
                        {error}
                    </p>
                ) : null}
                <div className="i-actions">
                    {editing ? (
                        <button
                            type="button"
                            onClick={() => {
                                onRemove();
                                onClose();
                            }}
                        >
                            {t('editor.styles.fields.actions.remove')}
                        </button>
                    ) : null}
                    <button type="button" onClick={onClose}>
                        {t('editor.styles.fields.actions.cancel')}
                    </button>
                    <button type="submit" className="is-primary">
                        {editing
                            ? t('editor.styles.fields.actions.update')
                            : t('editor.styles.fields.actions.insert')}
                    </button>
                </div>
            </form>
        </DirPopover>
    );
}

function ColorPopover({
    editor,
    anchor,
    onClose,
}: {
    editor: Editor;
    anchor: PopoverAnchor;
    onClose: () => void;
}) {
    const open = !!anchor;
    return (
        <DirPopover portal anchor={anchor} open={open} onClose={onClose}>
            {open ? <ColorPopoverContent editor={editor} onClose={onClose} /> : null}
        </DirPopover>
    );
}

function ColorPopoverContent({ editor, onClose }: { editor: Editor; onClose: () => void }) {
    const { t } = useI18n();
    // Which custom color picker is open under its swatches.
    const [custom, setCustom] = useState<'text' | 'highlight' | null>(null);
    const { color, backgroundColor } = useEditorState({
        editor,
        selector: ({ editor: e }) => {
            const attrs = e.getAttributes('textStyle') as {
                color?: string;
                backgroundColor?: string;
            };
            return {
                color: attrs.color ?? '',
                backgroundColor: attrs.backgroundColor ?? '',
            };
        },
    });

    return (
        <div className="tiptap-color-popover">
            <div className="i-color-section">
                <div className="i-color-heading">
                    <span>{t('editor.color.textColor')}</span>
                    <button
                        type="button"
                        onClick={() => {
                            editor.chain().focus().unsetColor().run();
                            onClose();
                        }}
                    >
                        {t('editor.color.clear')}
                    </button>
                </div>
                <div className="i-swatches">
                    {COLOR_PRESETS.map((hex) => (
                        <button
                            key={hex}
                            type="button"
                            className={'i-swatch' + (color === hex ? ' is-active' : '')}
                            style={{ backgroundColor: hex }}
                            aria-label={t('editor.color.textColorAria', { color: hex })}
                            title={hex}
                            onClick={() => {
                                editor.chain().focus().setColor(hex).run();
                                onClose();
                            }}
                        />
                    ))}
                    <button
                        type="button"
                        className="i-custom-color"
                        title={t('editor.color.customTextColor')}
                        aria-label={t('editor.color.customTextColor')}
                        aria-expanded={custom === 'text'}
                        onClick={() => setCustom(custom === 'text' ? null : 'text')}
                    >
                        +
                    </button>
                </div>
                {custom === 'text' ? (
                    <ColorPickerPanel
                        className="i-inline-picker"
                        value={/^#[0-9a-f]{6}$/i.test(color) ? color : '#870000'}
                        // Not focusing the editor, so the hex field keeps focus while typing.
                        onChange={(hex) => editor.chain().setColor(hex).run()}
                        onDone={onClose}
                    />
                ) : null}
            </div>

            <div className="i-color-section">
                <div className="i-color-heading">
                    <span>{t('editor.color.highlight')}</span>
                    <button
                        type="button"
                        onClick={() => {
                            editor.chain().focus().unsetBackgroundColor().run();
                            onClose();
                        }}
                    >
                        {t('editor.color.clear')}
                    </button>
                </div>
                <div className="i-swatches">
                    {HIGHLIGHT_PRESETS.map((hex) => (
                        <button
                            key={hex}
                            type="button"
                            className={'i-swatch' + (backgroundColor === hex ? ' is-active' : '')}
                            style={{ backgroundColor: hex }}
                            aria-label={t('editor.color.highlightColorAria', { color: hex })}
                            title={hex}
                            onClick={() => {
                                editor.chain().focus().setBackgroundColor(hex).run();
                                onClose();
                            }}
                        />
                    ))}
                    <button
                        type="button"
                        className="i-custom-color"
                        title={t('editor.color.customHighlightColor')}
                        aria-label={t('editor.color.customHighlightColor')}
                        aria-expanded={custom === 'highlight'}
                        onClick={() => setCustom(custom === 'highlight' ? null : 'highlight')}
                    >
                        +
                    </button>
                </div>
                {custom === 'highlight' ? (
                    <ColorPickerPanel
                        className="i-inline-picker"
                        value={
                            /^#[0-9a-f]{6}$/i.test(backgroundColor) ? backgroundColor : '#fff59d'
                        }
                        onChange={(hex) => editor.chain().setBackgroundColor(hex).run()}
                        onDone={onClose}
                    />
                ) : null}
            </div>
        </div>
    );
}

const INLINE_PIECES = CSS_PIECES.filter((p) => p.kind === 'inline');
const BLOCK_PIECES = CSS_PIECES.filter((p) => p.kind === 'block');
const TEMPLATE_PIECES = CSS_PIECES.filter((p) => p.kind === 'template');

function pieceCredit(piece: CssPiece, authorCredit: string): string {
    if (!piece.custom) return '';
    return [piece.pack, authorCredit].filter(Boolean).join(' · ');
}

function StylesPopover({
    editor,
    anchor,
    workClasses,
    customPieces,
    onApplyPiece,
    onApplyCustomClass,
    onOpenFields,
    onOpenStyleManager,
    onClose,
}: {
    editor: Editor;
    anchor: PopoverAnchor;
    workClasses: readonly string[];
    customPieces: readonly CssPiece[];
    onApplyPiece: (piece: CssPiece) => void;
    onApplyCustomClass: (className: string, target: 'inline' | 'block') => void;
    onOpenFields: (piece: CssPiece) => void;
    onOpenStyleManager: (tab: StyleLibraryTab, editId?: string | null) => void;
    onClose: () => void;
}) {
    const open = !!anchor;

    const { t } = useI18n();

    const pieceTranslations: Record<string, { label: string; description: string }> = {
        redacted: {
            label: 'editor.styles.pieces.redacted.label',
            description: 'editor.styles.pieces.redacted.description',
        },
        translate: {
            label: 'editor.styles.pieces.translate.label',
            description: 'editor.styles.pieces.translate.description',
        },
        smallcaps: {
            label: 'editor.styles.pieces.smallcaps.label',
            description: 'editor.styles.pieces.smallcaps.description',
        },
        whisper: {
            label: 'editor.styles.pieces.whisper.label',
            description: 'editor.styles.pieces.whisper.description',
        },
        highlight: {
            label: 'editor.styles.pieces.highlight.label',
            description: 'editor.styles.pieces.highlight.description',
        },
        pill: {
            label: 'editor.styles.pieces.pill.label',
            description: 'editor.styles.pieces.pill.description',
        },
        callout: {
            label: 'editor.styles.pieces.callout.label',
            description: 'editor.styles.pieces.callout.description',
        },
        letter: {
            label: 'editor.styles.pieces.letter.label',
            description: 'editor.styles.pieces.letter.description',
        },
        terminal: {
            label: 'editor.styles.pieces.terminal.label',
            description: 'editor.styles.pieces.terminal.description',
        },
        epigraph: {
            label: 'editor.styles.pieces.epigraph.label',
            description: 'editor.styles.pieces.epigraph.description',
        },
        journal: {
            label: 'editor.styles.pieces.journal.label',
            description: 'editor.styles.pieces.journal.description',
        },
        chat: {
            label: 'editor.styles.pieces.chat.label',
            description: 'editor.styles.pieces.chat.description',
        },
        spoiler: {
            label: 'editor.styles.pieces.spoiler.label',
            description: 'editor.styles.pieces.spoiler.description',
        },
    };

    const [customClass, setCustomClass] = useState('');
    const [filter, setFilter] = useState('');
    const searchRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        if (!open) return;
        setFilter('');
        setCustomClass('');
    }, [open]);

    useFocusWhenShown(open, () => searchRef.current);

    const activeBlockClass = open
        ? (editor.getAttributes('styledBlock').class as string | null) ?? ''
        : '';
    const activeSpanClass = open
        ? (editor.getAttributes('styledSpan').class as string | null) ?? ''
        : '';
    const selectedTemplateId = open ? getSelectedInlineTemplate(editor)?.piece.id ?? null : null;
    const hasSelection = open && !editor.state.selection.empty;

    const getPieceText = (piece: CssPiece) => {
        const translation = !piece.custom ? pieceTranslations[piece.id] : undefined;

        return {
            label: translation ? t(translation.label) : piece.label,
            description: translation ? t(translation.description) : piece.description,
        };
    };

    const query = filter.trim().toLowerCase();
    const matches = (piece: CssPiece) => {
        const { label, description } = getPieceText(piece);

        return (
            !query ||
            label.toLowerCase().includes(query) ||
            description.toLowerCase().includes(query) ||
            piece.label.toLowerCase().includes(query) ||
            piece.description.toLowerCase().includes(query) ||
            piece.className.toLowerCase().includes(query) ||
            (piece.pack?.toLowerCase().includes(query) ?? false) ||
            (piece.author?.toLowerCase().includes(query) ?? false)
        );
    };
    const inlineItems = [
        ...INLINE_PIECES,
        ...customPieces.filter((p) => p.kind === 'inline'),
    ].filter(matches);
    const blockItems = [...BLOCK_PIECES, ...customPieces.filter((p) => p.kind === 'block')].filter(
        matches
    );
    const templateItems = [
        ...TEMPLATE_PIECES,
        ...customPieces.filter((p) => p.kind === 'template'),
    ].filter(matches);
    const matchingWorkClasses = workClasses.filter(
        (cls) => !query || cls.toLowerCase().includes(query)
    );

    const pickPiece = (piece: CssPiece) => {
        if (pieceNeedsForm(piece)) {
            onOpenFields(piece);
            return;
        }
        onApplyPiece(piece);
        onClose();
    };

    const submitCustom = (target: 'inline' | 'block') => {
        const clean = customClass.replace(/^\.+/, '').trim();
        if (!clean) return;
        onApplyCustomClass(clean, target);
        onClose();
    };

    const renderPieceButton = (piece: CssPiece, active = false) => {
        const credit = pieceCredit(
            piece,
            piece.author ? t('editor.styles.byAuthor', { author: piece.author }) : ''
        );
        const { label, description } = getPieceText(piece);
        return (
            <button
                key={piece.id}
                type="button"
                className={'i-piece-btn' + (active ? ' is-active' : '')}
                title={description}
                onClick={() => pickPiece(piece)}
            >
                <StyleSwatch piece={piece} mode="compact" />
                <span className="i-piece-meta">
                    <span className="i-piece-name">{label}</span>
                    <span className="i-piece-desc">{description}</span>
                    {credit ? <span className="i-piece-credit">{credit}</span> : null}
                </span>
            </button>
        );
    };

    return (
        <DirPopover portal anchor={anchor} open={open} onClose={onClose}>
            <div
                className="tiptap-styles-popover"
                role="dialog"
                aria-label={t('editor.styles.dialogLabel')}
            >
                <div className="i-styles-search">
                    <input
                        ref={searchRef}
                        type="search"
                        placeholder={t('editor.styles.filter')}
                        aria-label={t('editor.styles.filter')}
                        value={filter}
                        onChange={(e) => setFilter(e.target.value)}
                    />
                    <div className="i-styles-actions">
                        <button
                            type="button"
                            onClick={() => onOpenStyleManager('import')}
                            title={t('editor.styles.importTitle')}
                        >
                            {t('editor.styles.import')}
                        </button>
                        <button
                            type="button"
                            onClick={() => onOpenStyleManager('create')}
                            title={t('editor.styles.createTitle')}
                        >
                            {t('editor.styles.createExport')}
                        </button>
                        {customPieces.length ? (
                            <button
                                type="button"
                                onClick={() => onOpenStyleManager('library')}
                                title={t('editor.styles.manageTitle')}
                            >
                                {t('editor.styles.manage')} ({customPieces.length})
                            </button>
                        ) : null}
                    </div>
                </div>

                <div className="i-styles-scroll">
                    {inlineItems.length ? (
                        <section className="i-styles-group">
                            <h4>{t('editor.styles.inline')}</h4>
                            <div className="i-piece-grid">
                                {inlineItems.map((piece) => {
                                    const active = isInlineTemplatePiece(piece)
                                        ? selectedTemplateId === piece.id
                                        : activeSpanClass.split(/\s+/).includes(piece.className);
                                    return renderPieceButton(piece, active);
                                })}
                            </div>
                        </section>
                    ) : null}

                    {blockItems.length ? (
                        <section className="i-styles-group">
                            <h4>{t('editor.styles.block')}</h4>
                            <div className="i-piece-grid">
                                {blockItems.map((piece) => {
                                    const active = activeBlockClass
                                        .split(/\s+/)
                                        .includes(piece.className);
                                    return renderPieceButton(piece, active);
                                })}
                            </div>
                        </section>
                    ) : null}

                    {templateItems.length ? (
                        <section className="i-styles-group">
                            <h4>
                                {t('editor.styles.templates')}
                                {hasSelection ? (
                                    <span className="i-hint">
                                        {t('editor.styles.usesSelection')}
                                    </span>
                                ) : null}
                            </h4>
                            <div className="i-piece-grid">
                                {templateItems.map((piece) => renderPieceButton(piece))}
                            </div>
                        </section>
                    ) : null}

                    {matchingWorkClasses.length ? (
                        <section className="i-styles-group">
                            <h4>{t('editor.styles.workCss')}</h4>
                            <div className="i-work-classes">
                                {matchingWorkClasses.map((cls) => (
                                    <div key={cls} className="i-work-class-row">
                                        <code>.{cls}</code>
                                        <span className="i-work-class-actions">
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    onApplyCustomClass(cls, 'inline');
                                                    onClose();
                                                }}
                                            >
                                                {t('editor.styles.inlineClass')}
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    onApplyCustomClass(cls, 'block');
                                                    onClose();
                                                }}
                                            >
                                                {t('editor.styles.blockClass')}
                                            </button>
                                        </span>
                                    </div>
                                ))}
                            </div>
                        </section>
                    ) : null}

                    {!inlineItems.length &&
                    !blockItems.length &&
                    !templateItems.length &&
                    !matchingWorkClasses.length ? (
                        <p className="i-styles-empty">{t('editor.styles.noMatches')}</p>
                    ) : null}
                </div>

                <form
                    className="i-custom-class-bar"
                    onSubmit={(e) => {
                        e.preventDefault();
                        submitCustom(hasSelection ? 'inline' : 'block');
                    }}
                >
                    <input
                        type="text"
                        placeholder={t('editor.styles.customClassPlaceholder')}
                        aria-label={t('editor.styles.customClassLabel')}
                        value={customClass}
                        onChange={(e) => setCustomClass(e.target.value)}
                    />
                    <button
                        type="button"
                        disabled={!customClass.trim()}
                        onClick={() => submitCustom('inline')}
                        title={t('editor.styles.applySpanTitle')}
                    >
                        {t('editor.styles.span')}
                    </button>
                    <button
                        type="button"
                        disabled={!customClass.trim()}
                        onClick={() => submitCustom('block')}
                        title={t('editor.styles.applyBoxTitle')}
                    >
                        {t('editor.styles.box')}
                    </button>
                </form>
            </div>
        </DirPopover>
    );
}
