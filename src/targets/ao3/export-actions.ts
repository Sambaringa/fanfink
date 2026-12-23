import { SiteTargetExportAction } from '../types';
import { getExportWarnings } from './diagnostics';

export const EXPORT_ACTIONS: SiteTargetExportAction[] = [
    {
        id: 'copy-html',
        label: 'Copy HTML',
        labelKey: 'exportActions.copyHtml',
        outputId: 'html',
        getWarnings: getExportWarnings,
    },
    {
        id: 'copy-workskin',
        label: 'Copy Workskin CSS',
        labelKey: 'exportActions.copyWorkskinCss',
        outputId: 'css',
    },
];
