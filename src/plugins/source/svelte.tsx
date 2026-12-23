import { PureComponent } from 'react';
import {
    ModulePlugin,
    ModulePluginProps,
    Data,
    NamedInputData,
    PlainTextData,
    HtmlData,
    JavascriptData,
    EvalOptions,
} from '../../document';
import { CodeEditor } from '../../ui/components/code-editor';
import { SvelteComponentData } from './svelte-component';
import { EditorView } from '@codemirror/view';
import { html } from '@codemirror/lang-html';
import { SvelteBundler, SvelteModules, SvelteVersion } from './svelte-bundler';
import { useI18n } from '../../i18n';
import { Select } from '../../uikit/select';
export type { SvelteVersion } from './svelte-bundler';

const SVELTE_VERSION_LABELS: Record<SvelteVersion, string> = {
    legacy: 'Svelte 3.55.1 (Legacy)',
    v4: 'Svelte 4',
    v5: 'Svelte 5',
};

const bundler = new SvelteBundler(
    () =>
        new Worker(new URL('./svelte-worker.js', import.meta.url), {
            name: 'svelte-worker',
            type: 'module',
        })
);

export type SveltePluginData = {
    contents: string;
    svelteVersion?: SvelteVersion;
};

function svelteVersionOf(data: SveltePluginData): SvelteVersion {
    return data.svelteVersion ?? 'legacy';
}

type AvailableImports = Set<string>;

class SvelteEditor extends PureComponent<
    ModulePluginProps<SveltePluginData> & {
        t: ReturnType<typeof useI18n>['t'];
    }
> {
    extensions = [html(), EditorView.lineWrapping];
    versionSelectId = Math.random().toString(36);

    render() {
        const { data, onChange, userData, t } = this.props;

        const imports = userData.imports as AvailableImports | undefined;

        const footer = (
            <div className="i-footer">
                <span>
                    <label htmlFor={this.versionSelectId}>{t('svelte.version')}: </label>
                    <Select
                        narrow
                        id={this.versionSelectId}
                        value={svelteVersionOf(data)}
                        onChange={(e) =>
                            onChange({
                                ...data,
                                svelteVersion: (e.target as HTMLSelectElement)
                                    .value as SvelteVersion,
                            })
                        }
                    >
                        {(Object.keys(SVELTE_VERSION_LABELS) as SvelteVersion[]).map((v) => (
                            <option key={v} value={v}>
                                {SVELTE_VERSION_LABELS[v]}
                            </option>
                        ))}
                    </Select>
                </span>
            </div>
        );

        return (
            <div className="plugin-svelte-editor">
                <CodeEditor
                    value={data.contents}
                    onChange={(contents) => onChange({ ...data, contents })}
                    extensions={this.extensions}
                    footer={footer}
                />

                <details>
                    <summary>{t('svelte.availableImports')}</summary>
                    {imports?.size ? (
                        <>
                            <p>
                                {t('svelte.availableImports.description')}
                            </p>
                            <ul>
                                {[...imports].map((item, i) => (
                                    <li key={i}>
                                        <code>{JSON.stringify('./' + item)}</code>
                                    </li>
                                ))}
                            </ul>
                        </>
                    ) : imports ? (
                        <p>{t('svelte.nothingAvailable')}</p>
                    ) : (
                        <p>{t('svelte.notRendered')}</p>
                    )}
                </details>
            </div>
        );
    }
}

function SvelteEditorWithI18n(props: ModulePluginProps<SveltePluginData>) {
    const { t } = useI18n();
    return <SvelteEditor {...props} t={t} />;
}

const SANDBOX_SRCDOC = `<!doctype html>
<html>
    <head>
        <meta charset="utf-8" />
        <script>
window.addEventListener('message', e => {
    if (!e.data || e.data.type !== 'eval') return;
    const { messageId, svelteScript, componentName, isV5 } = e.data;
    window.process = { env: { NODE_ENV: "production" } };
    window.addEventListener('error', err => {
        const errorText = [
            err.message,
            '',
            err.error?.stack?.toString() || err.error?.toString(),
        ].filter(x => x).join('\\n');

        window.parent.postMessage({
            id: messageId,
            error: errorText,
        }, '*');
    });
    window.addEventListener('unhandledrejection', err => {
        window.parent.postMessage({
            id: messageId,
            error: err.reason || 'Unhandled promise rejection',
        }, '*');
    });

    const blobUrl = URL.createObjectURL(
        new Blob([svelteScript], { type: 'application/javascript' })
    );
    const svelteScriptEl = document.createElement('script');
    svelteScriptEl.onload = () => URL.revokeObjectURL(blobUrl);
    svelteScriptEl.onerror = () => URL.revokeObjectURL(blobUrl);
    svelteScriptEl.src = blobUrl;

    window[componentName + '_init'] = function(component) {
        if (isV5) {
            component.mount(component.default, { target: document.body, props: {} });
        } else {
            new component.default({ target: document.body, props: {} });
        }

        // send rendered HTML back to parent
        setTimeout(() => {
            window.parent.postMessage({
                id: messageId,
                html: document.body.innerHTML,
                styles: [...document.head.querySelectorAll('style')].map(s => s.innerHTML),
            }, '*');
        }, 16);
    };

    document.head.append(svelteScriptEl);
});
        </script>
    </head>
    <body></body>
</html>`;

/**
 * Runs a bundled Svelte script inside its own short-lived sandboxed iframe so concurrent Svelte
 * modules across multiple chapters execute in parallel without clobbering each other's frame.
 */
async function runSvelteInSandbox(
    script: string,
    componentName: string,
    version: SvelteVersion
): Promise<{ html: string; styles: string[] }> {
    const iframe = document.createElement('iframe');
    iframe.setAttribute('sandbox', 'allow-scripts allow-popups allow-modals');
    iframe.className = 'svelte-execution-sandbox';
    iframe.setAttribute('aria-hidden', 'true');
    iframe.setAttribute('tabindex', '-1');
    iframe.addEventListener('focus', () => {
        document.body.focus();
    });
    Object.assign(iframe.style, {
        position: 'fixed',
        top: '0',
        left: '-1000px',
    });

    try {
        await new Promise<void>((resolve) => {
            iframe.onload = () => resolve();
            iframe.srcdoc = SANDBOX_SRCDOC;
            document.body.append(iframe);
        });

        return await new Promise<{ html: string; styles: string[] }>((resolve, reject) => {
            const messageId = Math.random().toString(36);
            let settled = false;

            const cleanup = () => {
                settled = true;
                clearTimeout(timeoutId);
                window.removeEventListener('message', onMessage);
            };

            const onMessage = (e: MessageEvent) => {
                if (e.source !== iframe.contentWindow || e.data?.id !== messageId) return;
                cleanup();
                if (e.data.error) {
                    const error = new Error(e.data.error);
                    (error as any).sourceJavascript = script;

                    const lineMatch = e.data.error.match(/@blob:[0-9a-z\-\/]+:(\d+)/i);
                    if (lineMatch) {
                        (error as any).sourceJavascriptLine = +lineMatch[1];
                    }

                    reject(error);
                } else {
                    resolve({ html: e.data.html, styles: e.data.styles });
                }
            };
            window.addEventListener('message', onMessage);

            const timeoutId = setTimeout(() => {
                if (!settled) {
                    cleanup();
                    reject(new Error('Svelte execution timed out'));
                }
            }, 5000);

            iframe.contentWindow!.postMessage(
                {
                    type: 'eval',
                    messageId,
                    svelteScript: script,
                    componentName,
                    isV5: version === 'v5',
                },
                '*'
            );
        });
    } finally {
        iframe.remove();
    }
}

export default {
    id: 'source.svelte',
    acceptsInputs: true,
    acceptsNamedInputs: true,
    wantsDebounce: true,
    component: SvelteEditorWithI18n as unknown, // typescript cant figure it out
    initialData(): SveltePluginData {
        return { contents: '', svelteVersion: 'legacy' };
    },
    description() {
        return 'Svelte';
    },
    async eval(
        data: SveltePluginData,
        inputs: Data[],
        namedInputs: NamedInputData,
        { userData }: EvalOptions
    ) {
        const modules: SvelteModules = new Map();

        for (const value of inputs) {
            const component = value.into(SvelteComponentData);
            if (!component) {
                throw new Error(`could not convert input to svelte component`);
            }
            const fileName = `${component.name}.svelte`;
            if (modules.has(fileName))
                throw new Error(`duplicate component name ${component.name}`);
            modules.set(fileName, component);
        }
        for (const [name, value] of namedInputs) {
            let data;
            if ((data = value.into(SvelteComponentData))) {
                const fileName = `${data.name}.svelte`;
                if (modules.has(fileName)) throw new Error(`duplicate component name ${data.name}`);
                modules.set(fileName, data);
            } else if ((data = value.into(JavascriptData))) {
                modules.set(name, data);
            } else if ((data = value.into(PlainTextData))) {
                modules.set(name, { contents: `export default ${JSON.stringify(data.contents)};` });
            } else {
                throw new Error(
                    `don’t know how to deal with input ${name} of type ${value.typeId}`
                );
            }
        }

        const imports = new Set(modules.keys());
        userData.imports = imports;

        // Deterministic entry name that cannot collide with user components, so Rollup's
        // module AST cache can reuse the entry component across edits to its data inputs.
        let componentName = '__eo3_svelte_main__';
        while (modules.has(`${componentName}.svelte`)) {
            componentName += '_';
        }
        modules.set(`${componentName}.svelte`, data);
        const version = svelteVersionOf(data);
        let script = await bundler.bundle(
            modules,
            componentName + '.svelte',
            componentName,
            version
        );
        script += `window.${componentName}_init(${componentName});`;

        const result = await runSvelteInSandbox(script, componentName, version);
        // The component's styles travel beside the HTML rather than as a <style> tag in it:
        // sites like AO3 delete <style> from posts, so they have to reach the site the way
        // CSS modules do (the Work Skin, inline styles, …).
        // Components compile in dev mode, which appends a base64 source map to their CSS.
        const css = result.styles
            .map((style) => style.replace(/\/\*# sourceMappingURL=[^*]*\*\//g, '').trim())
            .filter(Boolean)
            .join('\n');
        return new HtmlData(result.html, css);
    },
} as ModulePlugin<SveltePluginData>;
