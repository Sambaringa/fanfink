import { type Document, type ModuleId, type Part } from '../../document';
import { SPLIT_MARKER, splitHtmlAtMarker } from '../../util/split-html';
import { showAlert, showConfirm } from '../dialogs';
import type { MenuAction } from './action-menu';

/** Adds an empty part with a text section to write in, and opens it. */
export async function addPart(
    document: Document,
    label: string,
    onSelectPart: (id: string) => void
) {
    try {
        const added = await document.addPartWithText(label);
        onSelectPart(added.id);
    } catch (error) {
        showAlert(String(error), { title: 'Could not add ' + label.toLowerCase() });
    }
}

/** The sidebar's chapter list and the phone's chapter picker expose the same operations. */
export function partActions({
    document,
    part,
    index,
    label,
    removesContent,
    onSelectPart,
    onOpenModule,
}: {
    document: Document;
    part: Part;
    index: number;
    label: string;
    removesContent: boolean;
    onSelectPart(id: string): void;
    onOpenModule(id: ModuleId): void;
}): MenuAction[] {
    const lower = label.toLowerCase();
    const actions: MenuAction[] = [
        {
            label: part.stylesModuleId ? 'Edit styles' : 'Add styles',
            run: async () => {
                const id = await document.partStyles(part.id, label + ' styles');
                if (id) onOpenModule(id);
            },
        },
    ];
    if (part.stylesModuleId) {
        actions.push({
            label: 'Detach styles',
            run: () => document.updatePart(part.id, { stylesModuleId: null }),
        });
    }
    const hasBreak = document.modules.some(
        (module) =>
            module.sends.includes(part.outputId) &&
            (module.data as { contents?: unknown } | null)?.contents
                ?.toString()
                .includes(SPLIT_MARKER)
    );
    if (hasBreak) {
        actions.push({
            label: 'Split at chapter break',
            run: () => {
                const found = document.splittableContent(part.id);
                if ('reason' in found) {
                    showAlert(found.reason, { title: "Can't split this automatically" });
                    return;
                }
                const split = splitHtmlAtMarker(
                    (found.module.data as { contents: string }).contents
                );
                if (!split) {
                    showAlert('Place the break between content on both sides.', {
                        title: "Can't split here",
                    });
                    return;
                }
                const added = document.splitPart(part.id, split.first, split.second);
                if (added) onSelectPart(added.id);
            },
        });
    }
    actions.push(
        {
            label: 'Move up',
            disabled: index === 0,
            run: () => document.movePart(part.id, index - 1),
        },
        {
            label: 'Move down',
            disabled: index === document.parts.length - 1,
            run: () => document.movePart(part.id, index + 1),
        },
        {
            label: 'Remove ' + lower,
            danger: true,
            disabled: document.parts.length === 1,
            run: async () => {
                const name = label + ' ' + (index + 1);
                const withContent = removesContent && 'layout' in document.linear;
                const message = withContent
                    ? 'Remove ' +
                      name +
                      " and what's in it? Mirrored items stay in their other " +
                      lower +
                      's.'
                    : 'Remove ' +
                      name +
                      '? Its managed styles are removed too; other modules stay, unwired from it.';
                if (!(await showConfirm(message, { confirmLabel: 'Remove', danger: true }))) return;
                if (withContent) document.removePartAndContent(part.id);
                else document.removePart(part.id);
            },
        }
    );
    return actions;
}
