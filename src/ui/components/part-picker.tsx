import type { Document, Part } from '../../document';
import { useSiteTarget } from '../../targets/context';
import { useCompact } from '../shell';
import { ActionMenu, ContextMenu, MenuEntry } from './action-menu';
import { LineIcon } from './icons';
import { addPart } from './part-actions';
import './part-picker.css';

interface Props {
    document: Document;
    /** The part on screen. */
    selected: Part;
    onSelectPart: (partId: string) => void;
}

const partName = (label: string, part: Part, index: number) =>
    `${label} ${index + 1}${part.title ? `: ${part.title}` : ''}`;

/** The work's parts to go to, and a way to add one. */
function partChoices(
    { document, selected, onSelectPart }: Props,
    label: string
): readonly MenuEntry[] {
    return [
        ...document.parts.map((part, index) => ({
            label: partName(label, part, index),
            checked: part.id === selected.id,
            run: () => onSelectPart(part.id),
        })),
        '-',
        {
            label: `Add ${label.toLowerCase()}`,
            run: () => void addPart(document, label, onSelectPart),
        },
    ];
}

/**
 * The open chapter in a pane's header, and a menu of the others, so changing chapter doesn't
 * need the sidebar. Phones have the same in their title bar.
 */
export function PartPicker(props: Props) {
    const label = useSiteTarget().plugin?.partLabel ?? 'Part';
    const compact = useCompact();
    if (compact) return null;
    const { document, selected } = props;
    const name = partName(label, selected, document.parts.indexOf(selected));
    return (
        <ActionMenu
            portal
            className="part-picker"
            label={`Go to another ${label.toLowerCase()} (now ${name})`}
            text={
                <>
                    <span className="i-name">{name}</span>
                    <LineIcon name="down" />
                </>
            }
            actions={() => partChoices(props, label)}
        />
    );
}

/** The same menu, opened from the chapter's heading on the page. */
export function PartMenu({
    anchor,
    onClose,
    ...props
}: Props & { anchor: HTMLElement | null; onClose: () => void }) {
    const label = useSiteTarget().plugin?.partLabel ?? 'Part';
    return (
        <ContextMenu
            request={
                anchor && {
                    at: anchor,
                    label: `Go to another ${label.toLowerCase()}`,
                    actions: partChoices(props, label),
                }
            }
            onClose={onClose}
        />
    );
}
