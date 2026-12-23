import { CopyToClipboardButton } from '../../ui/components/post-preview/copy-to-clipboard-button';
import { PostedStatus } from '../../ui/components/post-preview/posted-status';
import { SplitPrompt } from '../../ui/components/post-preview/split-prompt';
import { useI18n } from '../../i18n/context';
import { SiteTargetPreviewProps } from '../types';
import { RenderConfig } from './config';
import { COHOST_APPROX_MAX_PAYLOAD_SIZE } from './fallback-renderer';
import { EXPORT_ACTIONS } from './export-actions';

function PostSize({ size }: { size: number }) {
    const { t } = useI18n();
    const byteSize = size;

    let sizeLabel;
    if (size < 1000) {
        sizeLabel = size + ' ' + t(size === 1 ? 'styleInliner.status.byte' : 'styleInliner.status.bytes');
    } else {
        size = +(size / 1000).toFixed(2);
        if (size < 1000) {
            sizeLabel = size + ' kB';
        } else {
            size = +(size / 1000).toFixed(2);
            sizeLabel = size + ' MB';
        }
    }

    let sizeOfMax = byteSize / COHOST_APPROX_MAX_PAYLOAD_SIZE;

    return (
        <span
            className="post-size-meter"
            style={
                {
                    '--size-of-max': Math.min(1, sizeOfMax),
                } as any
            }
        >
            {sizeLabel}{' '}
            {sizeOfMax >= 1 ? (
                <span className="i-warning">{t('cohost.postSize.tooLarge')}</span>
            ) : sizeOfMax >= 0.95 ? (
                <span className="i-warning">{t('cohost.postSize.closeToLimit')}</span>
            ) : null}
        </span>
    );
}

export function CohostPreviewFooter({
    exportOutput,
    error,
    part,
    posting,
    sizing,
}: SiteTargetPreviewProps<RenderConfig>) {
    const { t } = useI18n();
    const html = exportOutput.get('html') ?? '';
    const postName = t('cohost.postName', { number: part.index + 1 });
    return (
        <>
            <hr />
            <div
                className="post-footer"
                data-export-actions
                role="region"
                aria-label="Export options"
                tabIndex={-1}
            >
                <PostSize size={html.length} />
                <SplitPrompt
                    sizing={sizing}
                    partName={postName}
                    siteName="cohost"
                />
                <PostedStatus posting={posting} partName={postName} />
                {EXPORT_ACTIONS.map((action) => (
                    <CopyToClipboardButton
                        key={action.id}
                        action={action}
                        exportOutput={exportOutput}
                        disabled={!!error}
                        onCopied={posting.onCopied}
                    />
                ))}
            </div>
        </>
    );
}
