import { EyeIcon } from '../icons';

/** The eye on the node whose output the preview is showing; click it to go back to the page. */
export function ExaminedMark({ title, onStop }: { title: string; onStop: () => void }) {
    return (
        <button
            type="button"
            className="i-examined nodrag"
            aria-label={`Stop examining the output of ${title}`}
            title="The preview shows this node’s output. Click to stop."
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
