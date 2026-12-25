import React, { createRef, lazy, PureComponent, Suspense } from 'react';
import type { ReactCodeMirrorRef } from '@uiw/react-codemirror';
import './code-editor.css';

const CodeView = lazy(() => import('./code-view'));

export type CodeLanguage = 'text' | 'html' | 'css' | 'javascript' | 'typescript';

export class CodeEditor extends PureComponent<CodeEditor.Props> {
    themeQuery = window.matchMedia('(prefers-color-scheme: light)');
    /** Null until CodeMirror has loaded. */
    editor = createRef<ReactCodeMirrorRef>();

    componentDidMount() {
        this.themeQuery.addEventListener('change', this.onThemeChange);
    }

    componentWillUnmount() {
        this.themeQuery.removeEventListener('change', this.onThemeChange);
    }

    onThemeChange = () => {
        this.forceUpdate();
    };

    onValueChange = (newValue: string) => {
        if (newValue === this.props.value) return;
        this.props.onChange(newValue);
    };

    render() {
        const { value, language = 'text', extensions, footer, readOnly } = this.props;

        return (
            <div className="code-editor">
                <Suspense fallback={<pre className="i-loading">{value}</pre>}>
                    <CodeView
                        ref={this.editor}
                        readOnly={readOnly}
                        value={value}
                        onChange={this.onValueChange}
                        light={this.themeQuery.matches}
                        language={language}
                        extensions={extensions}
                    />
                </Suspense>
                <footer className="editor-footer">{footer}</footer>
            </div>
        );
    }
}
namespace CodeEditor {
    export interface Props {
        value: string;
        /** What it's written in; plain text by default. */
        language?: CodeLanguage;
        /** CodeMirror extensions to use instead, for other languages. */
        extensions?: any[];
        footer?: React.ReactNode;
        onChange: (v: string) => void;
        readOnly?: boolean;
    }
}
