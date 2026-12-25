import { forwardRef } from 'react';
import { EditorView } from '@codemirror/view';
import { css } from '@codemirror/lang-css';
import { html } from '@codemirror/lang-html';
import { javascript } from '@codemirror/lang-javascript';
import type { ReactCodeMirrorRef } from '@uiw/react-codemirror';
import { xcodeDark, xcodeLight } from '@uiw/codemirror-theme-xcode';
import CodeMirror from './codemirror';
import type { CodeLanguage } from './code-editor';

/** Made once each: a new list of extensions makes an editor set itself up again. */
const LANGUAGES: Record<CodeLanguage, any[]> = {
    text: [EditorView.lineWrapping],
    html: [html(), EditorView.lineWrapping],
    css: [css()],
    javascript: [javascript()],
    typescript: [javascript({ typescript: true })],
};

/** CodeMirror and its languages, which `CodeEditor` loads when one first shows. */
export default forwardRef<
    ReactCodeMirrorRef,
    {
        value: string;
        language: CodeLanguage;
        extensions?: any[];
        light: boolean;
        readOnly?: boolean;
        onChange: (value: string) => void;
    }
>(function CodeView({ language, extensions, light, ...props }, ref) {
    return (
        <CodeMirror
            ref={ref}
            theme={light ? xcodeLight : xcodeDark}
            extensions={extensions ?? LANGUAGES[language]}
            {...props}
        />
    );
});
