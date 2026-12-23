import { useEffect } from 'react';
import { Handle, Position, useUpdateNodeInternals } from 'reactflow';
import { Data } from '../../../document';
import { MOD_BASE_WIDTH, MOD_HEADER_HEIGHT, MOD_INPUT_HEIGHT, MOD_OUTPUT_HEIGHT } from './consts';
import { GroupPort } from './group-cards';
import { ActionMenu } from '../action-menu';
import { useI18n } from '../../../i18n';
const HEIGHT_PROP = '--height' as any;

/** A collapsed group, drawn like a module: its rows are the links crossing the group's edge. */
export function GroupNode({ id, data }: { id: string; data: GroupNode.NodeData }) {
    const { title, memberCount, inputs, outputs, outputData, selected, actions, onToggle } = data;
    const updateNodeInternals = useUpdateNodeInternals();
    const handles = [...inputs, ...outputs].map((port) => port.handle).join(' ');
    useEffect(() => updateNodeInternals(id), [handles]);

    return (
        <div
            className={'i-module-item is-group' + (selected ? ' is-selected' : '')}
            aria-label={
                `${title}, group of ${memberCount} modules` + (selected ? ', selected' : '')
            }
            style={{ width: MOD_BASE_WIDTH }}
        >
            <div className="i-header" style={{ [HEIGHT_PROP]: MOD_HEADER_HEIGHT }}>
                <GroupToggle title={title} expanded={false} onToggle={onToggle} />
                <span className="i-label">{title}</span>
                <GroupMenu title={title} actions={actions} />
            </div>
            {inputs.map((port) => (
                <div
                    key={port.handle}
                    className="i-input"
                    style={{ [HEIGHT_PROP]: MOD_INPUT_HEIGHT }}
                    title={`Input to ${port.label}`}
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
                const type = outputData.get(port.memberId)?.typeDescription();
                const label =
                    type && type.toLowerCase() !== port.label.toLowerCase()
                        ? `${port.label} · ${type}`
                        : port.label;
                return (
                    <div
                        key={port.handle}
                        className="i-output"
                        style={{ [HEIGHT_PROP]: MOD_OUTPUT_HEIGHT }}
                        title={`Output of ${port.label}`}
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
                    <span className="i-label">not connected</span>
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

function GroupMenu({ title, actions }: { title: string; actions: GroupActions }) {
    const { t } = useI18n();
    return (
        <ActionMenu
            className="i-group-menu nodrag"
            label={t('modulePicker.groupOptions', { title })}
            actions={[
                { label: t('moduleGraph.naming.rename'), run: actions.rename },
                { label: t('moduleGraph.group.saveToMyGroups'), run: actions.save },
                { label: t('modulePicker.exportFile'), run: actions.export },
                { label: t('moduleGraph.group.duplicate'), run: actions.duplicate },
                { label: t('moduleGraph.group.ungroup'), run: actions.ungroup },
            ]}
        />
    );
}

/** An expanded group: a frame behind its members, with a header to collapse it again. */
export function GroupFrame({ data }: { data: GroupFrame.NodeData }) {
    const { title, width, height, actions, onToggle } = data;
    return (
        <div className="i-group-frame" style={{ width, height }}>
            <div className="i-group-header">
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
    return (
        <button
            className="i-group-toggle nodrag"
            aria-expanded={expanded}
            aria-label={expanded ? `Collapse ${title}` : `Show the modules in ${title}`}
            title={expanded ? 'Collapse into one card' : 'Show the modules inside'}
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
