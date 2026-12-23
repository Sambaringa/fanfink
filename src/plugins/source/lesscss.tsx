import { PureComponent } from 'react';
import {
    ModulePlugin,
    ModulePluginProps,
    Data,
    NamedInputData,
    PlainTextData,
    CssData,
} from '../../document';
import { CodeEditor } from '../../ui/components/code-editor';
import { less as cmLess } from '@codemirror/lang-less';
import './lesscss.css';
import { useI18n } from '../../i18n';

// @ts-ignore
import Less from 'less/lib/less';
// @ts-ignore
import apl from 'less/lib/less/environment/abstract-plugin-loader';

// I have no idea what's going on here. sometimes rollup resolves it to default and sometimes it doesn’t
const AbstractPluginLoader = apl.default || apl;

const less = Less();

less.PluginLoader = function PluginLoader(less: any) {
    this.less = less;
};
less.PluginLoader.prototype = Object.assign(new AbstractPluginLoader(), {
    loadPlugin() {
        return Promise.reject('cannot load plugins!!');
    },
});

export type LessPluginData = {
    contents: string;
};

class LessEditor extends PureComponent<
    ModulePluginProps<LessPluginData> & {
        t: ReturnType<typeof useI18n>['t'];
    }
> {
    extensions = [cmLess()];

    render() {
        const { data, namedInputKeys, onChange, t } = this.props;
        return (
            <div className="plugin-less-editor">
                {namedInputKeys.size ? (
                    <div className="less-variables">
                        <label>{t('less.variables')}: </label>
                        {[...namedInputKeys].map((key) => (
                            <span className="less-variable" key={key}>
                                @{key}
                            </span>
                        ))}
                    </div>
                ) : null}
                <CodeEditor
                    value={data.contents}
                    onChange={(contents) => onChange({ ...data, contents })}
                    extensions={this.extensions}
                />
            </div>
        );
    }
}

function LessEditorWithI18n(props: ModulePluginProps<LessPluginData>) {
    const { t } = useI18n();
    return <LessEditor {...props} t={t} />;
}

export default {
    id: 'source.lesscss',
    acceptsInputs: false,
    acceptsNamedInputs: true,
    component: LessEditorWithI18n as unknown, // typescript cant figure it out
    initialData(): LessPluginData {
        return { contents: '' };
    },
    description() {
        return 'LessCSS';
    },
    async eval(data: LessPluginData, _inputs: Data[], namedInputs: NamedInputData) {
        const variables: { [k: string]: any } = {};
        for (const [k, v] of namedInputs) {
            const plain = v.into(PlainTextData);
            if (!plain) {
                throw new Error(`could not convert named input “${k}” to plain text`);
            }
            variables[k] = {
                eval: () => ({
                    value: plain.contents.trim(),
                    genCSS: (_context: any, output: any) => output.add(plain.contents.trim()),
                    toCSS: () => plain.contents.trim(),
                }),
            };
        }

        const result = await less.render(data.contents, { variables });
        return new CssData(result.css);
    },
} as ModulePlugin<LessPluginData>;
