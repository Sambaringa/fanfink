import { useEffect } from 'react';
import { Position, Handle, useUpdateNodeInternals } from 'reactflow';
import { AnyModule, Data, Document, dataTypeName, moduleDescription } from '../../../document';
import { useSiteTarget } from '../../../targets/context';
import { useI18n } from '../../../i18n';
import {
    MOD_BASE_WIDTH,
    MOD_HEADER_HEIGHT,
    MOD_INPUT_HEIGHT,
    MOD_OUTPUT_HEIGHT,
    MOD_NAMED_INPUT_HEIGHT,
} from './consts';
import { ExaminedMark } from './examined-mark';
const HEIGHT_PROP = '--height' as any;

export function ModuleNode({ data }: { data: ModuleNode.NodeData }) {
    const { document, index, module, selected, namedInputs, currentOutput, currentError } = data;
    const partLabel = useSiteTarget().plugin?.partLabel ?? 'Part';
    const updateNodeInternals = useUpdateNodeInternals();
    const { t } = useI18n();

    useEffect(() => {
        // need to inform reactflow that inputs have changed
        updateNodeInternals(module.id);
    }, [namedInputs]);

    const modDesc = module.title || moduleDescription(document, module, partLabel, t);
    let label = t('moduleGraph.node.ariaLabel', { title: `${index + 1} ${modDesc}` });
    if (selected) label = t('moduleGraph.group.selectedAriaLabel', { label });
    if (currentError) label = t('moduleGraph.node.errorAriaLabel', { label });

    return (
        <div
            className={
                'i-module-item' +
                (selected ? ' is-selected' : '') +
                (currentError ? ' is-error' : '')
            }
            aria-label={label}
            data-id={module.id}
            style={{
                width: MOD_BASE_WIDTH,
            }}
        >
            <div className="i-header" style={{ [HEIGHT_PROP]: MOD_HEADER_HEIGHT }}>
                <span className="i-index">{index + 1}</span>
                <span className="i-label">{modDesc}</span>
                {data.examined && <ExaminedMark title={modDesc} onStop={data.onStopExamining} />}
            </div>
            {module.plugin.acceptsInputs ? (
                <div className="i-input" style={{ [HEIGHT_PROP]: MOD_INPUT_HEIGHT }}>
                    <span className="i-label">{t('moduleGraph.node.input')}</span>
                    <Handle id="in" type="target" position={Position.Left} />
                </div>
            ) : null}
            <ModuleOutput data={currentOutput} />
            <div className="i-named-inputs">
                {[...namedInputs].map((name, i) => (
                    <div
                        key={i}
                        className="i-named-input"
                        style={{
                            [HEIGHT_PROP]: MOD_NAMED_INPUT_HEIGHT,
                        }}
                    >
                        <span className="i-label">{name}</span>
                        <Handle id={`named-in-${name}`} type="target" position={Position.Left} />
                    </div>
                ))}
                {module.plugin.acceptsNamedInputs ? (
                    <div
                        key="new"
                        className="i-named-input"
                        style={{
                            [HEIGHT_PROP]: MOD_NAMED_INPUT_HEIGHT,
                        }}
                    >
                        <span className="i-label">+</span>
                        <Handle id={`named-new`} type="target" position={Position.Left} />
                    </div>
                ) : null}
            </div>
        </div>
    );
}
export namespace ModuleNode {
    export interface NodeData {
        document: Document;
        index: number;
        module: AnyModule;
        namedInputs: Set<string>;
        selected?: boolean;
        currentOutput: Data | null;
        currentError: unknown | null;
        /** The preview is showing this module's output. */
        examined: boolean;
        onStopExamining(): void;
    }
}

function ModuleOutput({ data }: { data: Data | null }) {
    const { t } = useI18n();
    const contents = data ? dataTypeName(data, t) : t('moduleGraph.node.output');

    return (
        <div className="i-output" style={{ [HEIGHT_PROP]: MOD_OUTPUT_HEIGHT }}>
            <span className="i-label">{contents}</span>
            <Handle id="out" type="source" position={Position.Right} />
        </div>
    );
}
