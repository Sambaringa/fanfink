import { SiteTargetExportAction } from '../types';
import { getExportWarnings } from './diagnostics';

export const EXPORT_ACTIONS: SiteTargetExportAction[] = [
    {
        id: 'copy-html',
        label: 'Copy HTML',
        outputId: 'html',
        getWarnings: getExportWarnings,
    },
    {
        id: 'copy-workskin',
        label: 'Copy CSS',
        outputId: 'css',
    },
];
