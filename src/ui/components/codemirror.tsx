// from https://github.com/uiwjs/react-codemirror/blob/56fb55855a42888bf93d3d4dbe251cfc7c8e37ee/
// core/src/useCodeMirror.ts

import { forwardRef, useRef, useEffect, useState, useMemo, useImperativeHandle } from 'react';
import { EditorSelection, EditorState, StateEffect, type Extension } from '@codemirror/state';
import { EditorView, keymap, placeholder, type ViewUpdate } from '@codemirror/view';
import { basicSetup } from '@uiw/codemirror-extensions-basic-setup';
import type { ReactCodeMirrorRef, ReactCodeMirrorProps } from '@uiw/react-codemirror';
import { indentWithTab, history } from '@codemirror/commands';

const emptyExtensions: Extension[] = [];

export interface UseCodeMirror extends ReactCodeMirrorProps {
    container?: HTMLDivElement | null;
}

export function useCodeMirror(props: UseCodeMirror) {
    const {
        value,
        selection,
        onChange,
        onCreateEditor,
        onUpdate,
        extensions = emptyExtensions,
        autoFocus,
        theme = 'light',
        height = '',
        minHeight = '',
        maxHeight = '',
        placeholder: placeholderStr = '',
        width = '',
        minWidth = '',
        maxWidth = '',
        editable = true,
        readOnly = false,
        indentWithTab: defaultIndentWithTab = true,
        basicSetup: defaultBasicSetup = true,
        root,
    } = props;
    const [container, setContainer] = useState<HTMLDivElement>();
    const [view, setView] = useState<EditorView>();
    const [state, setState] = useState<EditorState>();
    const lastDocValue = useRef<string | undefined>(undefined);

    const getExtensions: Extension[] = useMemo(() => {
        const updateListener = EditorView.updateListener.of((vu: ViewUpdate) => {
            if (vu.docChanged) {
                const nextValue = vu.state.doc.toString();
                lastDocValue.current = nextValue;
                if (typeof onChange === 'function') {
                    onChange(nextValue, vu);
                }
            }
            // onStatistics && onStatistics(getStatistics(vu));
        });

        const defaultExtensions: Extension[] = [history()];

        if (defaultIndentWithTab) {
            defaultExtensions.unshift(keymap.of([indentWithTab]));
        }

        if (defaultBasicSetup) {
            const setupOptions =
                typeof defaultBasicSetup === 'boolean'
                    ? { history: false }
                    : { ...defaultBasicSetup, history: false };

            const setupExtensions = basicSetup(setupOptions);
            defaultExtensions.unshift(...setupExtensions);
        }

        if (placeholderStr) {
            defaultExtensions.unshift(placeholder(placeholderStr));
        }

        if (typeof theme !== 'string') {
            defaultExtensions.push(theme);
        }

        if (editable === false) {
            defaultExtensions.push(EditorView.editable.of(false));
        }

        if (readOnly) {
            defaultExtensions.push(EditorState.readOnly.of(true));
        }

        const result: Extension[] = [
            updateListener,
            ...defaultExtensions,
        ];

        if (onUpdate && typeof onUpdate === 'function') {
            result.push(EditorView.updateListener.of(onUpdate));
        }

        result.push(...extensions);
        return result;
    }, [
        theme,
        extensions,
        placeholderStr,
        editable,
        readOnly,
        defaultIndentWithTab,
        defaultBasicSetup,
        onChange,
        onUpdate,
    ]);

    useEffect(() => {
        if (container && !state) {
            lastDocValue.current = value || '';
            const stateCurrent = EditorState.create({
                doc: value,
                selection,
                extensions: getExtensions,
            });
            setState(stateCurrent);
            if (!view) {
                const viewCurrent = new EditorView({
                    state: stateCurrent,
                    parent: container,
                    root,
                });
                setView(viewCurrent);
                onCreateEditor && onCreateEditor(viewCurrent, stateCurrent);
            }
        }
        return () => {
            if (view) {
                setState(undefined);
                setView(undefined);
            }
        };
    }, [container, state]);

    useEffect(() => setContainer(props.container!), [props.container]);

    useEffect(
        () => () => {
            if (view) {
                view.destroy();
                setView(undefined);
            }
        },
        [view]
    );

    useEffect(() => {
        if (autoFocus && view) {
            view.focus();
        }
    }, [autoFocus, view]);

    useEffect(() => {
        if (view) {
            view.dispatch({ effects: StateEffect.reconfigure.of(getExtensions) });
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [getExtensions, height, minHeight, maxHeight, width, minWidth, maxWidth]);

    if (view && (value || '') !== lastDocValue.current) {
        const currentValue = view.state.doc.toString();
        lastDocValue.current = currentValue;

        if (value !== currentValue) {
            // Keep the selection, clamped: an outside change (e.g. undo) can shorten the text.
            const nextValue = value || '';
            const length = nextValue.length;
            const { ranges, mainIndex } = view.state.selection;
            lastDocValue.current = nextValue;

            view.dispatch({
                changes: { from: 0, to: currentValue.length, insert: nextValue },
                selection: EditorSelection.create(
                    ranges.map((r) =>
                        EditorSelection.range(Math.min(r.anchor, length), Math.min(r.head, length))
                    ),
                    mainIndex
                ),
            });
        }
    }

    return { state, setState, view, setView, container, setContainer };
}

// from core/src/index.tsx
export default forwardRef<ReactCodeMirrorRef, ReactCodeMirrorProps>((props, ref) => {
    const {
        className,
        value = '',
        selection,
        extensions = emptyExtensions,
        onChange,
        onStatistics,
        onCreateEditor,
        onUpdate,
        autoFocus,
        theme,
        height,
        minHeight,
        maxHeight,
        width,
        minWidth,
        maxWidth,
        basicSetup,
        placeholder,
        indentWithTab,
        editable,
        readOnly,
        root,
        ...other
    } = props;
    const editor = useRef<HTMLDivElement>(null);
    const { state, view, container } = useCodeMirror({
        container: editor.current,
        root,
        value,
        autoFocus,
        theme,
        height,
        minHeight,
        maxHeight,
        width,
        minWidth,
        maxWidth,
        basicSetup,
        placeholder,
        indentWithTab,
        editable,
        readOnly,
        selection,
        onChange,
        onStatistics,
        onCreateEditor,
        onUpdate,
        extensions,
    });

    useImperativeHandle(ref, () => ({ editor: editor.current, state, view }), [
        editor,
        container,
        state,
        view,
    ]);

    const defaultClassNames = typeof theme === 'string' ? `cm-theme-${theme}` : 'cm-theme';
    return <div ref={editor} className={`${defaultClassNames} ${className}`} {...(other as any)} />;
});
