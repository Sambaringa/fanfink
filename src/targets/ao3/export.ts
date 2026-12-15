import { WorkExportInput, WorkExportOutput, PushError } from '../types';
import { exportSharedStylesheet } from '../delivery/shared-stylesheet';
import { RenderConfig } from './config';
import { renderAo3Content, cleanWorkskinCss, CssDiagnostic } from './render';

const MAX_CACHED_SKINS = 64;
const recentSkins = new Map<string, { css: string; diagnostics: CssDiagnostic[] }>();

function cleanWorkskinCssCached(css: string, report: PushError): string {
    let run = recentSkins.get(css);
    if (run) {
        recentSkins.delete(css);
    } else {
        const diagnostics: CssDiagnostic[] = [];
        const cleaned = cleanWorkskinCss(css, {
            prefix: '#workskin',
            onDiagnostic: (d) => diagnostics.push(d),
        });
        run = { css: cleaned, diagnostics };
        if (recentSkins.size >= MAX_CACHED_SKINS) {
            recentSkins.delete(recentSkins.keys().next().value!);
        }
    }
    recentSkins.set(css, run);
    for (const d of run.diagnostics) report(`css-${d.kind}`, d);
    return run.css;
}

/** Export chapter HTML and one canonical AO3 Work Skin for the whole work. */
export function exportWork(
    input: WorkExportInput<RenderConfig>,
    pushError: PushError
): WorkExportOutput {
    return exportSharedStylesheet(
        input,
        pushError,
        renderAo3Content,
        cleanWorkskinCssCached,
        '#workskin'
    );
}
