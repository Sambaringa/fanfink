import { SiteTargetPlugin } from '../types';
import { RenderConfig, DEFAULT_RENDER_CONFIG } from './config';
import { ERRORS, handleAsyncErrors, AO3_APPROX_MAX_PAYLOAD_SIZE } from './diagnostics';
import { renderAo3Content } from './render';
import { Ao3PreviewHeader } from './preview-chrome';
import { EXPORT_ACTIONS } from './export-actions';
import { exportWork } from './export';
import './styles.scss';
// @ts-ignore
import mascot from '../../../assets/eo3-logo.svg?raw';

const plugin: SiteTargetPlugin<RenderConfig> = {
    id: 'ao3',
    title: 'Archive of Our Own',
    shortTitle: 'AO3',

    initialConfig: () => DEFAULT_RENDER_CONFIG,

    // No live renderer: AO3 processes posts server-side, and ./render is a verified port of that.
    // export() runs the same pipeline, so the preview is what gets posted.
    renderFallback: (content, _config, pushError) =>
        renderAo3Content(content, (d) => pushError(d.kind, d)).html,

    scanForAsyncErrors: handleAsyncErrors,
    errorRegistry: ERRORS,

    PreviewHeader: Ao3PreviewHeader,
    pageHasPartMenu: true,

    disableProseInteraction: true,

    outputs: [
        { id: 'html', label: 'HTML', typeId: 'text/html', scope: 'part' },
        {
            id: 'css',
            label: 'Work Skin',
            labelKey: 'inlineChapter.tool.workSkin',
            typeId: 'text/css',
            scope: 'work',
        },
    ],

    previewCssScope: '#workskin',

    partLabel: 'Chapter',
    partLabelKey: 'preview.part.chapter',
    partLabelPluralKey: 'partsList.chapters',
    partMaxChars: AO3_APPROX_MAX_PAYLOAD_SIZE,

    export: exportWork,

    exportActions: EXPORT_ACTIONS,

    // eo3's own logo, not AO3's; it has one pose, so it serves for both states.
    outputMascot: { awake: mascot, asleep: mascot },
};

export default plugin;
