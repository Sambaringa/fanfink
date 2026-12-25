import { EyeIcon } from '../icons';
import { useI18n } from '../../../i18n';

/** The eye on the node whose output the preview is showing; click it to go back to the page. */
export function ExaminedMark({ title, onStop }: { title: string; onStop: () => void }) {
    const { t } = useI18n();
    return (
        <button
            type="button"
            className="i-examined nodrag"
            aria-label={t('moduleGraph.stopExaminingOutput', { title })}
            title={t('moduleList.stopExaminingTitle')}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => {
                event.stopPropagation();
                onStop();
            }}
        >
            <EyeIcon />
        </button>
    );
}
