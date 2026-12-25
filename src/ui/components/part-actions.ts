import type { Document, ModuleId, Part } from '../../document';
import type { Translate } from '../../targets/types';
import { SPLIT_MARKER, splitHtmlAtMarker } from '../../util/split-html';
import { showAlert, showConfirm } from '../dialogs';
import type { MenuAction } from './action-menu';

/** Adds an empty part with a text section to write in, and opens it. */
export async function addPart(
    document: Document,
    label: string,
    onSelectPart: (id: string) => void,
    t?: Translate
) {
    try {
        const added = await document.addPartWithText(label);
        onSelectPart(added.id);
    } catch (error) {
        showAlert(String(error), {
            title: t
                ? t('partActions.addFailed', { label: label.toLowerCase() })
                : 'Could not add ' + label.toLowerCase(),
        });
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
    t,
}: {
    document: Document;
    part: Part;
    index: number;
    label: string;
    removesContent: boolean;
    onSelectPart(id: string): void;
    onOpenModule(id: ModuleId): void;
    t: Translate;
}): MenuAction[] {
    const isChapter = label === t('preview.part.chapter');
    const actions: MenuAction[] = [
        {
            label: part.stylesModuleId
                ? t('partsList.menu.editStyles')
                : t('partsList.menu.addStyles'),
            run: async () => {
                const moduleId = await document.partStyles(
                    part.id,
                    t('partsList.defaultStylesTitle', { label })
                );
                if (moduleId) onOpenModule(moduleId);
            },
        },
    ];

    if (part.stylesModuleId) {
        actions.push({
            label: t('partsList.menu.detachStyles'),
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
            label: t('partsList.menu.split'),
            run: () => {
                const found = document.splittableContent(part.id);

                if ('reason' in found) {
                    showAlert(found.reason, {
                        title: t('partsList.split.cannotAutomatic.title'),
                    });
                    return;
                }

                const split = splitHtmlAtMarker(
                    (found.module.data as { contents: string }).contents
                );

                if (!split) {
                    showAlert(t('partsList.split.cannotHere.message'), {
                        title: t('partsList.split.cannotHere.title'),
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
            label: t('partsList.menu.moveUp'),
            disabled: index === 0,
            run: () => document.movePart(part.id, index - 1),
        },
        {
            label: t('partsList.menu.moveDown'),
            disabled: index === document.parts.length - 1,
            run: () => document.movePart(part.id, index + 1),
        },
        {
            label: isChapter
                ? t('partsList.menu.remove')
                : t('partsList.menu.removePart', { label: label.toLowerCase() }),
            danger: true,
            disabled: document.parts.length === 1,
            run: async () => {
                const withContent = removesContent && 'layout' in document.linear;

                const kind = withContent ? 'confirmWithContent' : 'confirm';
                const message = isChapter
                    ? t('partsList.remove.' + kind, { number: index + 1 })
                    : t('partsList.removePart.' + kind, { name: label + ' ' + (index + 1) });

                const confirmed = await showConfirm(message, {
                    confirmLabel: t('partsList.remove.confirmLabel'),
                    danger: true,
                });

                if (!confirmed) return;

                if (withContent) document.removePartAndContent(part.id);
                else document.removePart(part.id);
            },
        }
    );

    return actions;
}
