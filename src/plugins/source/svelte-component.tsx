import { PureComponent } from 'react';
import {
    ModulePlugin,
    ModulePluginProps,
    Data,
    NamedInputData,
    PlainTextData,
} from '../../document';
import { CodeEditor } from '../../ui/components/code-editor';
import { TextField } from '../../uikit/text-field';
import { EditorView } from '@codemirror/view';
import { html } from '@codemirror/lang-html';
import { useI18n } from '../../i18n';

export class SvelteComponentData extends PlainTextData {
    typeId = 'svelte-component';
    name: string;

    constructor(name: string, contents: string) {
        super(contents);
        this.name = name;
    }

    typeDescription() {
        return 'Svelte';
    }
}

export type SvelteComponentPluginData = {
    name: string;
    contents: string;
};

class SvelteComponentEditor extends PureComponent<
    ModulePluginProps<SvelteComponentPluginData> & {
        t: ReturnType<typeof useI18n>['t'];
    }
> {
    extensions = [html(), EditorView.lineWrapping];

    render() {
        const { data, onChange, t } = this.props;
        return (
            <div className="plugin-svelte-component-editor">
                <label
                    className="i-name"
                    style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.4em',
                        marginBottom: '0.5em',
                    }}
                >
                    {t('svelteComponent.name')}:{' '}
                    <TextField
                        narrow
                        value={data.name}
                        onChange={(name) => onChange({ ...data, name })}
                    />
                </label>
                <CodeEditor
                    value={data.contents}
                    onChange={(contents) => onChange({ ...data, contents })}
                    extensions={this.extensions}
                />
            </div>
        );
    }
}

function SvelteComponentEditorWithI18n(
    props: ModulePluginProps<SvelteComponentPluginData>
) {
    const { t } = useI18n();
    return <SvelteComponentEditor {...props} t={t} />;
}

export default {
    id: 'source.svelte-component',
    acceptsInputs: false,
    acceptsNamedInputs: false,
    component: SvelteComponentEditorWithI18n as unknown, // typescript cant figure it out
    initialData(): SvelteComponentPluginData {
        return { name: 'Component', contents: '' };
    },
    description(data: SvelteComponentPluginData) {
        if (data.name) return `${data.name} (Svelte Component)`;
        return 'Svelte Component';
    },
    async eval(data: SvelteComponentPluginData, _inputs: Data[], _namedInputs: NamedInputData) {
        return new SvelteComponentData(data.name, data.contents);
    },
} as ModulePlugin<SvelteComponentPluginData>;
