import { useEffect } from 'react';
import { Handle, Position, useUpdateNodeInternals } from 'reactflow';
import { Data, dataTypeName } from '../../../document';
import { MOD_BASE_WIDTH, MOD_HEADER_HEIGHT, MOD_INPUT_HEIGHT, MOD_OUTPUT_HEIGHT } from './consts';
import { GroupPort } from './group-cards';
import { ActionMenu, MenuEntry, shortcutLabel } from '../action-menu';
import { ExaminedMark } from './examined-mark';
import { useI18n } from '../../../i18n';
import { translatePlural, type Translate } from '../../../i18n/messages';
const HEIGHT_PROP = '--height' as any;

/** A collapsed group, drawn like a module: its rows are the links crossing the group's edge. */
export function GroupNode({ id, data }: { id: string; data: GroupNode.NodeData }) {
    const { t, locale } = useI18n();
    const { title, memberCount, inputs, outputs, outputData, selected, actions, onToggle } = data;
    const { examinedTitle, onStopExamining } = data;
    const updateNodeInternals = useUpdateNodeInternals();
    const handles = [...inputs, ...outputs].map((port) => port.handle).join(' ');
    useEffect(() => updateNodeInternals(id), [handles]);

    const groupSummary = translatePlural(t, 'moduleGraph.group.ariaLabel', memberCount, locale, {
        title,
    });

    return (
        <div
            className={'i-module-item is-group' + (selected ? ' is-selected' : '')}
            aria-label={
                selected
                    ? t('moduleGraph.group.selectedAriaLabel', { label: groupSummary })
                    : groupSummary
            }
            style={{ width: MOD_BASE_WIDTH }}
        >
            <div className="i-header" style={{ [HEIGHT_PROP]: MOD_HEADER_HEIGHT }}>
                <GroupToggle title={title} expanded={false} onToggle={onToggle} />
                <span className="i-label">{title}</span>
                {examinedTitle && <ExaminedMark title={examinedTitle} onStop={onStopExamining} />}
                <GroupMenu title={title} actions={actions} />
            </div>
            {inputs.map((port) => (
                <div
                    key={port.handle}
                    className="i-input"
                    style={{ [HEIGHT_PROP]: MOD_INPUT_HEIGHT }}
                    title={t('moduleGraph.group.inputTo', { label: port.label })}
                >
                    <span className="i-label">{port.label}</span>
                    <Handle
                        id={port.handle}
                        type="target"
                        position={Position.Left}
                        isConnectable={false}
                    />
                </div>
            ))}
            {outputs.map((port) => {
                const output = outputData.get(port.memberId);
                const type = output && dataTypeName(output, t);
                const label =
                    type && type.toLowerCase() !== port.label.toLowerCase()
                        ? `${port.label} · ${type}`
                        : port.label;
                return (
                    <div
                        key={port.handle}
                        className="i-output"
                        style={{ [HEIGHT_PROP]: MOD_OUTPUT_HEIGHT }}
                        title={t('moduleGraph.group.outputOf', { label: port.label })}
                    >
                        <span className="i-label">{label}</span>
                        <Handle
                            id={port.handle}
                            type="source"
                            position={Position.Right}
                            isConnectable={false}
                        />
                    </div>
                );
            })}
            {!outputs.length && (
                <div className="i-output is-empty" style={{ [HEIGHT_PROP]: MOD_OUTPUT_HEIGHT }}>
                    <span className="i-label">{t('moduleGraph.group.notConnected')}</span>
                </div>
            )}
        </div>
    );
}
export namespace GroupNode {
    export interface NodeData {
        title: string;
        memberCount: number;
        inputs: GroupPort[];
        outputs: GroupPort[];
        outputData: Map<string, Data>;
        selected: boolean;
        /** The member whose output the preview is showing, if any. */
        examinedTitle: string | null;
        onStopExamining(): void;
        actions: GroupActions;
        onToggle(): void;
    }
}

/** What a group card's ⋯ menu does. */
export interface GroupActions {
    rename(): void;
    save(): void;
    export(): void;
    duplicate(): void;
    ungroup(): void;
}

export function groupMenuEntries(actions: GroupActions, t?: Translate): MenuEntry[] {
    const label = (key: string, fallback: string) => (t ? t(key) : fallback);
    return [
        { label: label('moduleGraph.naming.rename', 'Rename…'), run: actions.rename },
        {
            label: label('moduleGraph.group.saveToMyGroups', 'Save to my groups'),
            run: actions.save,
        },
        { label: label('modulePicker.exportFile', 'Export to file…'), run: actions.export },
        { label: label('moduleGraph.group.ungroup', 'Ungroup'), run: actions.ungroup },
        '-',
        {
            label: label('moduleGraph.group.duplicate', 'Duplicate'),
            shortcut: shortcutLabel('D'),
            run: actions.duplicate,
        },
    ];
}

function GroupMenu({ title, actions }: { title: string; actions: GroupActions }) {
    const { t } = useI18n();
    return (
        <ActionMenu
            className="i-group-menu nodrag"
            label={t('modulePicker.groupOptions', { title })}
            portal
            actions={groupMenuEntries(actions, t)}
        />
    );
}

/** An expanded group: a frame behind its members, with a header to move or collapse it. */
export function GroupFrame({ data }: { data: GroupFrame.NodeData }) {
    const { t } = useI18n();
    const { title, width, height, selected, actions, onToggle } = data;
    return (
        <div
            className={'i-group-frame' + (selected ? ' is-selected' : '')}
            style={{ width, height }}
        >
            <div className="i-group-header" title={t('moduleGraph.group.dragToMove')}>
                <GroupToggle title={title} expanded onToggle={onToggle} />
                <span className="i-label">{title}</span>
                <GroupMenu title={title} actions={actions} />
            </div>
        </div>
    );
}
export namespace GroupFrame {
    export interface NodeData {
        title: string;
        width: number;
        height: number;
        selected: boolean;
        actions: GroupActions;
        onToggle(): void;
    }
}

function GroupToggle({
    title,
    expanded,
    onToggle,
}: {
    title: string;
    expanded: boolean;
    onToggle(): void;
}) {
    const { t } = useI18n();
    return (
        <button
            className="i-group-toggle nodrag"
            aria-expanded={expanded}
            aria-label={t(expanded ? 'moduleGraph.group.collapse' : 'moduleGraph.group.expand', {
                title,
            })}
            title={t(
                expanded ? 'moduleGraph.group.collapseTitle' : 'moduleGraph.group.expandTitle'
            )}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => {
                event.stopPropagation();
                onToggle();
            }}
        >
            {expanded ? '▾' : '▸'}
        </button>
    );
}
