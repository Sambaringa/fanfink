import { Handle, Position } from 'reactflow';
import { useSiteTarget } from '../../../targets/context';
import { MOD_BASE_WIDTH, MOD_HEADER_HEIGHT, MOD_OUTPUT_HEIGHT } from './consts';
import { useI18n } from '../../../i18n';
import { ExaminedMark } from './examined-mark';
const HEIGHT_PROP = '--height' as any;

/**
 * A part's own styles, docked to the right of its output and feeding its CSS input from there.
 * Until the part has styles it is a "+ styles" placeholder that creates them.
 */
export function PartStylesNode({ data }: { data: PartStylesNode.NodeData }) {
    const { partIndex, partCount, selected, hasModule, onCreate } = data;
    const target = useSiteTarget();
    const { t } = useI18n();
    const partLabel = target.plugin?.partLabel ?? 'Part';
    const displayPartLabel = target.plugin?.partLabelKey
        ? t(target.plugin.partLabelKey)
        : partLabel;
    const genitivePartLabel = target.plugin?.partLabelGenitiveKey
        ? t(target.plugin.partLabelGenitiveKey)
        : displayPartLabel;

    const partName =
        partCount > 1
            ? t('partStyles.partName.multiple', {
                  partLabel: displayPartLabel,
                  index: partIndex + 1,
              })
            : t('partStyles.partName.single', { partLabel: displayPartLabel });

    const title =
        partCount > 1
            ? t('partStyles.title.multiple', { partName })
            : t('partStyles.title.single', { partLabel: genitivePartLabel });

    if (!hasModule) {
        return (
            <button
                className="i-docked-styles-placeholder nodrag"
                style={{ width: MOD_BASE_WIDTH }}
                title={t('partStyles.addCssTitle', { partName })}
                onClick={(event) => {
                    event.stopPropagation();
                    onCreate(t('partStyles.createTitle', { partLabel: displayPartLabel }));
                }}
            >
                + {t('partStyles.styles')}
            </button>
        );
    }

    const label = t('moduleGraph.node.ariaLabel', { title });
    return (
        <div
            className={'i-module-item is-docked-styles' + (selected ? ' is-selected' : '')}
            aria-label={selected ? t('moduleGraph.group.selectedAriaLabel', { label }) : label}
            style={{ width: MOD_BASE_WIDTH }}
        >
            <div className="i-header" style={{ [HEIGHT_PROP]: MOD_HEADER_HEIGHT }}>
                <span className="i-label">{title}</span>
                {data.examined && <ExaminedMark title={title} onStop={data.onStopExamining} />}
            </div>
            <div className="i-output is-docked" style={{ [HEIGHT_PROP]: MOD_OUTPUT_HEIGHT }}>
                <span className="i-label">CSS</span>
                <Handle id="out" type="source" position={Position.Left} isConnectable={false} />
            </div>
        </div>
    );
}
export namespace PartStylesNode {
    export interface NodeData {
        partIndex: number;
        partCount: number;
        selected: boolean;
        hasModule: boolean;
        examined: boolean;
        onStopExamining(): void;
        onCreate(title: string): void;
    }
}
