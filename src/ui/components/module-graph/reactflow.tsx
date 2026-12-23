import { useEffect } from 'react';
import InnerReactFlow, { Controls, Background, ReactFlowProps } from 'reactflow';
import { useI18n } from '../../../i18n';
import { GRID_SIZE } from './consts';
import { ModuleNode } from './module-node';
import { OutputNode } from './output-node';
import { GroupFrame, GroupNode } from './group-node';
import { PartStylesNode } from './part-styles-node';

const nodeTypes = {
    module: ModuleNode,
    modOutput: OutputNode,
    groupCard: GroupNode,
    groupFrame: GroupFrame,
    partStyles: PartStylesNode,
};

export default function ReactFlow(props: ReactFlowProps) {
    const { t } = useI18n();
    const zoomInLabel = t('moduleGraph.controls.zoomIn');
    const zoomOutLabel = t('moduleGraph.controls.zoomOut');
    const fitViewLabel = t('moduleGraph.controls.fitView');
    const interactiveLabel = t('moduleGraph.controls.interactive');

    useEffect(() => {
        const applyLabels = () => {
            document.querySelectorAll('.i-module-graph-controls').forEach((control) => {
                const setButtonLabel = (selector: string, label: string) => {
                    const button = control.querySelector<HTMLButtonElement>(selector);
                    if (!button) return;

                    if (button.getAttribute("title") !== label) {
                        button.setAttribute("title", label);
                    }

                    if (button.getAttribute("aria-label") !== label) {
                        button.setAttribute("aria-label", label);
                    }
                };

                setButtonLabel('.react-flow__controls-zoomin', zoomInLabel);
                setButtonLabel('.react-flow__controls-zoomout', zoomOutLabel);
                setButtonLabel('.react-flow__controls-fitview', fitViewLabel);
                setButtonLabel('.react-flow__controls-interactive', interactiveLabel);
            });
        };

        applyLabels();

        const observer = new MutationObserver(applyLabels);
        observer.observe(document.body, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: ['title', 'aria-label'],
        });

        return () => observer.disconnect();
    }, [zoomInLabel, zoomOutLabel, fitViewLabel, interactiveLabel]);

    return (
        <InnerReactFlow nodeTypes={nodeTypes} {...props}>
            <Controls className="i-module-graph-controls" />
            <Background gap={GRID_SIZE} />
        </InnerReactFlow>
    );
}
