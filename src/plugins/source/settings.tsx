import { Fragment, useId, useState } from 'react';
import { JsonValue, ModulePlugin, ModulePluginProps } from '../../document';
import { TextField } from '../../uikit/text-field';
import Checkbox from '../../uikit/checkbox';
import { ColorPicker } from '../../uikit/color-picker';
import { CodeEditor } from '../../ui/components/code-editor';
import {
    SETTING_TYPES,
    ListItem,
    SettingDefault,
    SettingsData,
    SettingsField,
    SettingsModuleData,
    settingsValues,
    settingVisible,
    constrainNumber,
    settingType,
    settingValue,
    itemFields,
    listBounds,
    listItemValue,
    parseSettingsFields,
} from './settings-values';
import { buildScriptProgram } from './script-runtime';
import { runScript } from './script-sandbox';
import './settings.css';
import { useI18n } from '../../i18n';
import { Select } from '../../uikit/select';

function SettingInput({
    field,
    value,
    raw,
    id,
    onChange,
    describedBy,
}: {
    describedBy?: string;
    field: SettingsField;
    value: JsonValue;
    /** The saved value before it was normalized (numbers being typed, list entries). */
    raw?: JsonValue;
    id: string;
    onChange: (value: JsonValue) => void;
}) {
    const { t } = useI18n();

    const OPTION_LABELS: Record<string, string> = {
        Original: t('settings.option.original'),
        Larger: t('settings.option.larger'),
        Largest: t('settings.option.largest'),
        Narrow: t('settings.option.narrow'),
        Wide: t('settings.option.wide'),
        Serif: t('settings.option.serif'),
        'Sans serif': t('settings.option.sansSerif'),
        Monospace: t('settings.option.monospace'),
    };

    switch (settingType(field)) {
        case 'paragraph':
            return (
                <textarea
                    id={id}
                    aria-describedby={describedBy}
                    className="i-paragraph"
                    rows={3}
                    value={value as string}
                    onChange={(e) => onChange(e.target.value)}
                />
            );
        case 'color':
            return (
                <ColorPicker
                    id={id}
                    aria-describedby={describedBy}
                    label={field.label || field.key}
                    presets={field.options}
                    value={value as string}
                    onChange={onChange}
                />
            );
        case 'number': {
            const shown = typeof raw === 'number' && Number.isFinite(raw) ? raw : value;
            return (
                <TextField
                    id={id}
                    aria-describedby={describedBy}
                    type="number"
                    min={field.min}
                    max={field.max}
                    step={field.step ?? 'any'}
                    narrow
                    value={String(shown)}
                    onChange={(v) => {
                        const number = v === '' ? 0 : Number(v);
                        if (Number.isFinite(number)) onChange(number);
                    }}
                    onBlur={() => onChange(constrainNumber(field, shown as number))}
                />
            );
        }
        case 'toggle':
            return (
                <Checkbox
                    id={id}
                    aria-describedby={describedBy}
                    checked={value as boolean}
                    onChange={onChange}
                />
            );
        case 'choice':
            return (
                <Select
                    id={id}
                    aria-describedby={describedBy}
                    value={value as string}
                    onChange={(e) => onChange(e.target.value)}
                >
                    {(field.options ?? []).map((option) => (
                        <option key={option} value={option}>
                            {OPTION_LABELS[option] ?? option}
                        </option>
                    ))}
                </Select>
            );
        case 'list':
            return (
                <ListInput
                    id={id}
                    describedBy={describedBy}
                    field={field}
                    items={value as ListItem[]}
                    raw={raw}
                    onChange={onChange}
                />
            );
        default:
            return (
                <TextField
                    id={id}
                    aria-describedby={describedBy}
                    value={value as string}
                    onChange={onChange}
                />
            );
    }
}

/** A list the writer grows: one group of the item fields per entry, with add/move/remove. */
function ListInput({
    field,
    items,
    raw,
    id,
    describedBy,
    onChange,
}: {
    field: SettingsField;
    items: ListItem[];
    raw?: JsonValue;
    id: string;
    describedBy?: string;
    onChange: (items: ListItem[]) => void;
}) {
    const fields = itemFields(field);
    const { t } = useI18n();
    const { min, max } = listBounds(field);
    const label = field.itemLabelKey
        ? t(field.itemLabelKey)
        : field.itemLabel?.trim() || 'Item';
    const rawItems = Array.isArray(raw) ? raw : [];
    const move = (from: number, to: number) => {
        const next = items.slice();
        const [item] = next.splice(from, 1);
        next.splice(to, 0, item);
        onChange(next);
    };
    return (
        <div className="i-list" id={id} role="group" aria-describedby={describedBy}>
            {items.map((item, i) => {
                const rawItem = rawItems[i];
                const visible = fields.filter((f) => settingVisible(f, item));
                return (
                    <fieldset className="i-list-item" key={i}>
                        <legend>
                            {label} {i + 1}
                        </legend>
                        {visible.length ? (
                            visible.map((f) => {
                                const fieldId = `${id}-${i}-${fields.indexOf(f)}`;
                                return (
                                    <div className="i-setting" key={f.key}>
                                        <label htmlFor={fieldId}>
                                            {f.labelKey ? t(f.labelKey) : f.label || f.key}
                                        </label>
                                        <SettingInput
                                            id={fieldId}
                                            describedBy={f.hintKey || f.hint ? `${fieldId}-hint` : undefined}
                                            field={f}
                                            value={item[f.key]}
                                            raw={
                                                rawItem &&
                                                typeof rawItem === 'object' &&
                                                !Array.isArray(rawItem) &&
                                                Object.hasOwn(rawItem, f.key)
                                                    ? rawItem[f.key]
                                                    : undefined
                                            }
                                            onChange={(value) => {
                                                const next = items.slice();
                                                next[i] = { ...item, [f.key]: value };
                                                onChange(next);
                                            }}
                                        />
                                        {f.hintKey || f.hint ? (
                                            <div id={`${fieldId}-hint`} className="i-hint">
                                                {f.hintKey ? t(f.hintKey) : f.hint}
                                            </div>
                                        ) : null}
                                    </div>
                                );
                            })
                        ) : (
                            <div className="i-hint">{t('settings.list.noFields')}</div>
                        )}
                        <div className="i-list-item-actions">
                            <button
                                type="button"
                                className="uikit-action is-icon"
                                disabled={i === 0}
                                aria-label={t('settings.list.moveUp', { label, index: i + 1 })}
                                onClick={() => move(i, i - 1)}
                            >
                                ↑
                            </button>
                            <button
                                type="button"
                                className="uikit-action is-icon"
                                disabled={i === items.length - 1}
                                aria-label={t('settings.list.moveDown', { label, index: i + 1 })}
                                onClick={() => move(i, i + 1)}
                            >
                                ↓
                            </button>
                            <button
                                type="button"
                                className="uikit-action"
                                disabled={items.length <= min}
                                onClick={() => onChange(items.filter((_, j) => j !== i))}
                            >
                                {t('settings.editor.remove')}
                            </button>
                        </div>
                    </fieldset>
                );
            })}
            <button
                type="button"
                className="uikit-action i-list-add"
                disabled={items.length >= max}
                onClick={() => onChange([...items, listItemValue(fields, {})])}
            >
                {t('settings.list.addItem', { label: label.toLowerCase() })}
            </button>
        </div>
    );
}

/** The form a writer fills in. */
export function SettingsForm({
    data,
    onChange,
}: {
    data: SettingsData;
    onChange: (data: SettingsData) => void;
}) {
    const id = useId();
    const values = settingsValues(data);
    const seen = new Set<string>();
    const { t } = useI18n();
    const fields = data.fields.filter((field) => {
        if (!field.key || seen.has(field.key)) return false;
        seen.add(field.key);
        return settingVisible(field, values);
    });
    const renderFields = (advanced: boolean) => {
        const sections = new Map<string, SettingsField[]>();
        for (const field of fields.filter((f) => !!f.advanced === advanced)) {
            const section = field.sectionKey?.trim() || field.section?.trim() || '';
            sections.set(section, [...(sections.get(section) ?? []), field]);
        }
        return [...sections].map(([section, members]) => {
            const controls = members.map((field) => {
                const fieldId = `${id}-${data.fields.indexOf(field)}`;
                const isList = settingType(field) === 'list';
                return (
                    <div
                        className={isList ? 'i-setting i-setting-list' : 'i-setting'}
                        key={field.key}
                    >
                        <label htmlFor={fieldId}>
                            {field.labelKey ? t(field.labelKey) : field.label || field.key}
                        </label>
                        <SettingInput
                            id={fieldId}
                            describedBy={field.hintKey || field.hint ? `${fieldId}-hint` : undefined}
                            field={field}
                            value={values[field.key]}
                            raw={
                                Object.hasOwn(data.values, field.key)
                                    ? data.values[field.key]
                                    : undefined
                            }
                            onChange={(value) =>
                                onChange({
                                    ...data,
                                    values: { ...data.values, [field.key]: value },
                                })
                            }
                        />
                        {field.hintKey || field.hint ? (
                            <div id={`${fieldId}-hint`} className="i-hint">
                                {field.hintKey ? t(field.hintKey) : field.hint}
                            </div>
                        ) : null}
                    </div>
                );
            });
            return section ? (
                <fieldset className="i-settings-section" key={section}>
                    <legend>
                        {members[0]?.sectionKey ? t(members[0].sectionKey) : section}
                    </legend>
                    {controls}
                </fieldset>
            ) : (
                <Fragment key="">{controls}</Fragment>
            );
        });
    };
    if (!fields.length) return <div className="i-empty">{t('settings.empty')}</div>;
    return (
        <div className="i-settings-form">
            {renderFields(false)}
            {fields.some((field) => field.advanced) ? (
                <details className="i-settings-advanced">
                    <summary>{t('settings.advanced')}</summary>
                    <div className="i-settings-form">{renderFields(true)}</div>
                </details>
            ) : null}
        </div>
    );
}

/** Adding, renaming and removing fields: what someone building a block does. */
function FieldOptions({
    field,
    fields,
    onChange,
}: {
    field: SettingsField;
    fields: SettingsField[];
    onChange: (changes: Partial<SettingsField>) => void;
}) {
    const id = useId();
    const source = fields.find((f) => f.key === field.showWhen?.key);
    const { t } = useI18n();
    const isList = settingType(field) === 'list';
    return (
        <details className="i-field-options">
            <summary>
                {t('settings.field.options', {
                    field: field.label || field.key || 'field',
                })}
            </summary>
            <label>
                {t('settings.field.helpText')}
                <TextField value={field.hint ?? ''} onChange={(hint) => onChange({ hint })} />
            </label>
            <label>
                {t('settings.field.section')}
                <TextField
                    value={field.section ?? ''}
                    placeholder={t('settings.field.noSection')}
                    onChange={(section) => onChange({ section })}
                />
            </label>
            <label className="i-advanced-option">
                <Checkbox
                    checked={!!field.advanced}
                    onChange={(advanced) => onChange({ advanced })}
                />
                {t('settings.field.showAdvanced')}
            </label>
            {isList ? (
                <>
                    <label>
                        {t('settings.list.itemLabel')}
                        <TextField
                            value={field.itemLabel ?? ''}
                            placeholder={t('settings.list.itemPlaceholder')}
                            onChange={(itemLabel) => onChange({ itemLabel })}
                        />
                    </label>
                    {(['minItems', 'maxItems'] as const).map((key) => (
                        <label key={key}>
                            {t(key === 'minItems' ? 'settings.list.minItems' : 'settings.list.maxItems')}
                            <TextField
                                type="number"
                                min={0}
                                step={1}
                                value={field[key] === undefined ? '' : String(field[key])}
                                onChange={(v) => {
                                    if (!v || Number.isFinite(Number(v)))
                                        onChange({ [key]: v ? Number(v) : undefined });
                                }}
                            />
                        </label>
                    ))}
                    <div className="i-list-fields">
                        <div className="i-list-fields-title">{t('settings.list.eachEntryHas')}</div>
                        <FieldsTable
                            fields={field.fields ?? []}
                            onChange={(itemFields) => onChange({ fields: itemFields })}
                        />
                    </div>
                </>
            ) : null}
            <label htmlFor={`${id}-default`}>{isList ? t('settings.list.startingEntries') : t('settings.field.defaultValue')}</label>
            <SettingInput
                id={`${id}-default`}
                field={field}
                value={settingValue(field, {})}
                onChange={(value) => onChange({ default: value as SettingDefault })}
            />
            {settingType(field) === 'number'
                ? (['min', 'max', 'step'] as const).map((key) => (
                      <label key={key}>
                          {{ min: t('settings.field.minimum'), max: t('settings.field.maximum'), step: t('settings.field.step') }[key]}
                          <TextField
                              type="number"
                              value={field[key] === undefined ? '' : String(field[key])}
                              onChange={(v) => {
                                  if (!v || Number.isFinite(Number(v)))
                                      onChange({ [key]: v ? Number(v) : undefined });
                              }}
                          />
                      </label>
                  ))
                : null}
            <label>
                {t('settings.field.showWhen')}
                <Select
                    value={field.showWhen?.key ?? ''}
                    onChange={(e) => {
                        const control = fields.find((f) => f.key === e.target.value);
                        onChange({
                            showWhen: control
                                ? {
                                      key: control.key,
                                      equals: settingValue(control, {}) as
                                          | string
                                          | number
                                          | boolean,
                                  }
                                : undefined,
                        });
                    }}
                >
                    <option value="">{t('settings.field.always')}</option>
                    {fields
                        .filter((f) => f.key && f.key !== field.key && settingType(f) !== 'list')
                        .map((f, i) => (
                            <option key={i} value={f.key}>
                                {f.label || f.key}
                            </option>
                        ))}
                </Select>
            </label>
            {field.showWhen && source ? (
                <>
                    <label htmlFor={`${id}-equals`}>{t('settings.field.equals')}</label>
                    <SettingInput
                        id={`${id}-equals`}
                        field={source}
                        value={field.showWhen.equals}
                        onChange={(value) =>
                            onChange({
                                showWhen: {
                                    key: source.key,
                                    equals: value as string | number | boolean,
                                },
                            })
                        }
                    />
                </>
            ) : field.showWhen ? (
                <p>{t('settings.field.missingController')}</p>
            ) : null}
        </details>
    );
}

/**
 * The fields of a form (or of one entry of a list field): key, label, type, options. A rename
 * is reported so the caller can move saved values to the new key.
 */
function FieldsTable({
    fields,
    onChange,
}: {
    fields: SettingsField[];
    onChange: (fields: SettingsField[], rename?: { from: string; to: string }) => void;
}) {
    const { t } = useI18n();

    const TYPE_LABELS: Record<typeof SETTING_TYPES[number], string> = {
        text: t('settings.type.shortText'),
        paragraph: t('settings.type.paragraph'),
        color: t('settings.type.color'),
        number: t('settings.type.number'),
        toggle: t('settings.type.toggle'),
        choice: t('settings.type.choice'),
        list: t('settings.type.list'),
    };

    const setField = (i: number, changes: Partial<SettingsField>) => {
        const next = fields.slice();
        next[i] = { ...next[i], ...changes };
        onChange(next);
    };
    const keys = fields.map((field) => field.key);
    return (
        <>
            <table>
                <thead>
                    <tr>
                        <th>{t('settings.editor.nameInCode')}</th>
                        <th>{t('settings.editor.label')}</th>
                        <th>{t('settings.editor.type')}</th>
                        <th>
                            <span hidden>{t('settings.editor.remove')}</span>
                        </th>
                    </tr>
                </thead>
                <tbody>
                    {fields.map((field, i) => (
                        <Fragment key={i}>
                            <tr>
                                <td>
                                    <TextField
                                        aria-label={t('settings.editor.nameInCode')}
                                        narrow
                                        value={field.key}
                                        aria-invalid={!field.key || keys.indexOf(field.key) !== i}
                                        onChange={(key) => {
                                            if (!key || keys.includes(key)) {
                                                setField(i, { key });
                                                return;
                                            }
                                            onChange(
                                                fields.map((f, j) => ({
                                                    ...f,
                                                    ...(j === i ? { key } : {}),
                                                    ...(f.showWhen?.key === field.key
                                                        ? { showWhen: { ...f.showWhen, key } }
                                                        : {}),
                                                })),
                                                { from: field.key, to: key }
                                            );
                                        }}
                                    />
                                </td>
                                <td>
                                    <TextField
                                        aria-label={t('settings.editor.label')}
                                        narrow
                                        value={field.label ?? ''}
                                        placeholder={field.key}
                                        onChange={(label) => setField(i, { label })}
                                    />
                                    {settingType(field) === 'choice' ||
                                    settingType(field) === 'color' ? (
                                        <ChoicesField
                                            options={field.options ?? []}
                                            onChange={(options) => setField(i, { options })}
                                            kind={
                                                settingType(field) === 'color'
                                                    ? 'colors'
                                                    : 'choices'
                                            }
                                        />
                                    ) : null}
                                </td>
                                <td>
                                    <Select
                                        aria-label={t('settings.editor.type')}
                                        value={settingType(field)}
                                        onChange={(e) =>
                                            setField(i, {
                                                type: e.target.value as SettingsField['type'],
                                            })
                                        }
                                    >
                                        {SETTING_TYPES.map((type) => (
                                            <option key={type} value={type}>
                                                {TYPE_LABELS[type]}
                                            </option>
                                        ))}
                                    </Select>
                                </td>
                                <td>
                                    <button
                                        className="uikit-action is-icon i-remove-field"
                                        aria-label={t('settings.editor.removeField', {
                                            field: field.label || field.key || 'field',
                                        })}
                                        onClick={() => onChange(fields.filter((_, j) => j !== i))}
                                    >
                                        ×
                                    </button>
                                </td>
                            </tr>
                            <tr>
                                <td colSpan={4}>
                                    <FieldOptions
                                        field={field}
                                        fields={fields}
                                        onChange={(changes) => setField(i, changes)}
                                    />
                                </td>
                            </tr>
                        </Fragment>
                    ))}
                </tbody>
            </table>
            <button
                type="button"
                className="uikit-action i-add-field"
                onClick={() => {
                    let n = fields.length + 1;
                    while (keys.includes(`field${n}`)) n++;
                    onChange([...fields, { key: `field${n}` }]);
                }}
            >
                {t('settings.editor.addField')}
            </button>
        </>
    );
}

/** A choice field's options as one comma-separated line. */
export function parseChoices(text: string): string[] {
    return [
        ...new Set(
            text
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean)
        ),
    ];
}

/**
 * Choices typed as "a, b, c". What's typed is kept as typed while the field has focus, so a
 * trailing comma or space survives until the next choice is typed; on blur it is tidied.
 */
export function ChoicesField({
    options,
    onChange,
    kind = 'choices',
}: {
    options: string[];
    onChange: (options: string[]) => void;
    /** A choice field's choices, or a color field's suggested colors (hex codes). */
    kind?: 'choices' | 'colors';
}) {
    const [draft, setDraft] = useState<string | null>(null);
    const colors = kind === 'colors';
    return (
        <TextField
            aria-label={
                colors ? 'Suggested colors, separated by commas' : 'Choices, separated by commas'
            }
            narrow
            placeholder={colors ? 'suggested colors: #aa3355, #2277aa' : 'choices, comma separated'}
            value={draft ?? options.join(', ')}
            onChange={(text) => {
                setDraft(text);
                onChange(parseChoices(text));
            }}
            onBlur={() => setDraft(null)}
        />
    );
}

/** Moves a saved value to a renamed key. */
function renameValue(values: SettingsData['values'], from: string, to: string) {
    const next = { ...values };
    if (Object.hasOwn(next, from)) {
        Object.defineProperty(next, to, {
            value: next[from],
            enumerable: true,
            configurable: true,
            writable: true,
        });
        delete next[from];
    }
    return next;
}

function fieldsCodeTemplate(fields: SettingsField[]): string {
    return `// The form's fields. "Apply" runs this and replaces the fields above.
// Types: text, paragraph, color, number, toggle, choice, list.
// A list field has its own \`fields\`, which each entry a writer adds gets.
type Field = {
    key: string;
    label?: string;
    type?: 'text' | 'paragraph' | 'color' | 'number' | 'toggle' | 'choice' | 'list';
    [option: string]: unknown;
};

const fields: Field[] = ${JSON.stringify(fields, null, 4)};

export default fields;
`;
}

/** Fields written as TypeScript or JavaScript, run in the script sandbox on Apply. */
function FieldsCode({ data, onChange }: ModulePluginProps<SettingsData>) {
    const { t } = useI18n();
    const [code, setCode] = useState(() => data.fieldsCode ?? fieldsCodeTemplate(data.fields));
    const [status, setStatus] = useState<{ error?: string; applied?: boolean; running?: boolean }>(
        {}
    );
    const apply = async () => {
        setStatus({ running: true });
        try {
            const program = await buildScriptProgram({ code, language: 'typescript' }, new Map());
            const result = await runScript(program);
            if (!result.ok) throw new Error(result.error);
            if (result.kind !== 'json') {
                throw new Error(
                    t('settings.fieldsCode.invalidExport')
                );
            }
            const fields = parseSettingsFields(JSON.parse(result.value));
            onChange({ ...data, fields, fieldsCode: code });
            setStatus({ applied: true });
        } catch (err) {
            setStatus({ error: err instanceof Error ? err.message : String(err) });
        }
    };
    return (
        <details className="i-fields-code">
            <summary>{t('settings.fieldsCode.summary')}</summary>
            <p className="i-hint">
    {t('settings.fieldsCode.description.beforeApply')}{' '}
    <b>{t('settings.fieldsCode.apply')}</b>{' '}
    {t('settings.fieldsCode.description.afterApply')}
</p>
            <CodeEditor
                value={code}
                onChange={(next) => {
                    setCode(next);
                    if (status.applied || status.error) setStatus({});
                }}
                language="typescript"
            />
            <div className="i-fields-code-actions">
                <button
                    type="button"
                    className="uikit-action is-primary"
                    onClick={apply}
                    disabled={status.running}
                >
                    {status.running ? t('settings.fieldsCode.running') : t('settings.fieldsCode.apply')}
                </button>
                {status.applied ? <span role="status">{t('settings.fieldsCode.updated')}</span> : null}
            </div>
            {status.error ? (
                <pre className="i-fields-code-error" role="alert">
                    {status.error}
                </pre>
            ) : null}
        </details>
    );
}

function FieldsEditor(props: ModulePluginProps<SettingsData>) {
    const { t } = useI18n();
    const { data, onChange } = props;
    return (
        <details className="i-fields-editor">
            <summary>{t('settings.fields', { count: data.fields.length })}</summary>
            <FieldsTable
                fields={data.fields}
                onChange={(fields, rename) =>
                    onChange({
                        ...data,
                        fields,
                        values: rename
                            ? renameValue(data.values, rename.from, rename.to)
                            : data.values,
                    })
                }
            />
            <FieldsCode {...props} />
            <p className="i-hint">
                Send this module to a Svelte or Script module as a named input (say,{' '}
                <code>settings</code>), then read the values with{' '}
                <code>import settings from './settings'</code>.
            </p>
        </details>
    );
}

function SettingsEditor(props: ModulePluginProps<SettingsData>) {

    return (
        <div className="plugin-settings-editor">
            <SettingsForm data={props.data} onChange={props.onChange} />
            <FieldsEditor {...props} />
        </div>
    );
}

/**
 * A form of named values (text, colors, choices, lists…), passed on as a JavaScript module whose
 * default export holds them. Blocks in the simple editor show it as their settings.
 */
export default {
    id: 'source.settings',
    acceptsInputs: false,
    acceptsNamedInputs: false,
    component: SettingsEditor,
    initialData(): SettingsData {
        return { fields: [], values: {} };
    },
    description() {
        return 'Settings';
    },
    async eval(data) {
        return new SettingsModuleData(data);
    },
} as ModulePlugin<SettingsData>;
