import type { Document, Part } from '../../document';
import { lowerLabel, useI18n } from '../../i18n';
import type { Locale } from '../../i18n';
import type { Translate } from '../../i18n/messages';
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
    label: string,
    t: Translate,
    locale: Locale
): readonly MenuEntry[] {
    return [
        ...document.parts.map((part, index) => ({
            label: partName(label, part, index),
            checked: part.id === selected.id,
            run: () => onSelectPart(part.id),
        })),
        '-',
        {
            label: t('chapterList.addPart', { label: lowerLabel(label, locale) }),
            run: () => void addPart(document, label, onSelectPart, t),
        },
    ];
}

/**
 * The open chapter in a pane's header, and a menu of the others, so changing chapter doesn't
 * need the sidebar. Phones have the same in their title bar.
 */
export function PartPicker(props: Props) {
    const { t, locale } = useI18n();
    const target = useSiteTarget();
    const label = target.plugin?.partLabelKey
        ? t(target.plugin.partLabelKey)
        : target.plugin?.partLabel ?? t('partsList.partFallback');
    const compact = useCompact();
    if (compact) return null;
    const { document, selected } = props;
    const name = partName(label, selected, document.parts.indexOf(selected));
    return (
        <ActionMenu
            portal
            className="part-picker"
            label={t('partPicker.goToAnotherNow', {
                label: lowerLabel(label, locale),
                name,
            })}
            text={
                <>
                    <span className="i-name">{name}</span>
                    <LineIcon name="down" />
                </>
            }
            actions={() => partChoices(props, label, t, locale)}
        />
    );
}

/** The same menu, opened from the chapter's heading on the page. */
export function PartMenu({
    anchor,
    onClose,
    ...props
}: Props & { anchor: HTMLElement | null; onClose: () => void }) {
    const { t, locale } = useI18n();
    const target = useSiteTarget();
    const label = target.plugin?.partLabelKey
        ? t(target.plugin.partLabelKey)
        : target.plugin?.partLabel ?? t('partsList.partFallback');
    return (
        <ContextMenu
            request={
                anchor && {
                    at: anchor,
                    label: t('partPicker.goToAnother', { label: lowerLabel(label, locale) }),
                    actions: partChoices(props, label, t, locale),
                }
            }
            onClose={onClose}
        />
    );
}
