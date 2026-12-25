import {
    ModulePlugin,
    ModulePluginProps,
    HtmlData,
    CssData,
    Data,
    NamedInputData,
    EvalOptions,
} from '../../document';
import { Form, FormItem } from '../../uikit/form';
import Checkbox from '../../uikit/checkbox';
import { useId } from 'react';
import { ModuleStatus } from '../../ui/components/module-status';
import {
    StyleInlinerMode,
    StyleInlinerStats,
    stylesToAttrs,
    stylesToBody,
} from './inline-styles-core';
import { Select } from '../../uikit/select';

import { useI18n } from '../../i18n';

export type StyleInlinerData = {
    mode: StyleInlinerMode;
    keepClasses?: boolean;
};

function StyleInliner({ data, onChange, userData }: ModulePluginProps<StyleInlinerData>) {
    const { t, locale } = useI18n();
    const id1 = useId();
    const id2 = useId();

    const stats = userData.stats as StyleInlinerStats | undefined;

    return (
        <Form>
            <FormItem label={t('styleInliner.mode')} itemId={id1}>
                <Select
                    id={id1}
                    value={data.mode}
                    onChange={(e) => {
                        onChange({
                            ...data,
                            mode: e.target.value as StyleInlinerMode,
                        });
                    }}
                >
                    <option value="attr">{t('styleInliner.asAttributes')}</option>
                    <option value="element">{t('styleInliner.asStyleElement')}</option>
                </Select>
            </FormItem>
            {data.mode === 'attr' ? (
                <FormItem
                    label={t('styleInliner.stripClasses')}
                    description={t('styleInliner.stripClasses.description')}
                    itemId={id2}
                >
                    <Checkbox
                        id={id2}
                        checked={!data.keepClasses}
                        onChange={(strip) => {
                            const newData = { ...data };
                            if (strip) delete newData.keepClasses;
                            else newData.keepClasses = true;
                            onChange(newData);
                        }}
                    />
                </FormItem>
            ) : null}
            <ModuleStatus>
                {stats?.mode === 'attr' ? (
                    <div>
                        {t('styleInliner.status.affected')}{' '}
                        {stats.inlinedToNodes.toLocaleString(locale)}{' '}
                        {t(
                            stats.inlinedToNodes === 1
                                ? 'styleInliner.status.node'
                                : 'styleInliner.status.nodes'
                        )}
                    </div>
                ) : stats?.mode === 'element' ? (
                    <div>
                        {t('styleInliner.status.inlined')}{' '}
                        {stats.styleTagBytes.toLocaleString(locale)}{' '}
                        {t(
                            stats.styleTagBytes === 1
                                ? 'styleInliner.status.byte'
                                : 'styleInliner.status.bytes'
                        )}
                    </div>
                ) : null}
            </ModuleStatus>
        </Form>
    );
}

export default {
    id: 'transform.style-inliner',
    acceptsInputs: true,
    acceptsNamedInputs: false,
    component: StyleInliner as unknown,
    initialData() {
        return { mode: 'attr' };
    },
    description() {
        return 'Style Inliner';
    },
    async eval(
        data: StyleInlinerData,
        inputs: Data[],
        _named: NamedInputData,
        { userData }: EvalOptions
    ) {
        let htmlInput = '';
        let cssInput = '';
        for (const input of inputs) {
            let data;
            if ((data = input.into(HtmlData))) {
                htmlInput += data.contents;
                cssInput += data.css;
            } else if ((data = input.into(CssData))) {
                cssInput += data.contents;
            } else {
                throw new Error('style inliner received input that is neither html nor css');
            }
        }

        const htmlSource = [
            '<!doctype html><html><head><style>',
            cssInput,
            '</style></head><body>',
            htmlInput,
            '</body></html>',
        ].join('');
        const doc = new DOMParser().parseFromString(htmlSource, 'text/html');

        const stats: StyleInlinerStats = {
            mode: data.mode,
            inlinedToNodes: 0,
            styleTagBytes: 0,
        };

        if (data.mode === 'attr') {
            stylesToAttrs(doc, stats);

            // cleanup for cohost
            if (!data.keepClasses) {
                for (const node of doc.querySelectorAll('[class]')) {
                    node.removeAttribute('class');
                }
            }
        } else if (data.mode === 'element') {
            stylesToBody(doc, stats);
        }

        userData.stats = stats;

        return new HtmlData(doc.body.innerHTML);
    },
} as ModulePlugin<StyleInlinerData>;
