import { useLayoutEffect, useRef, useState } from 'react';
import type { Document, ModuleId, Part } from '../../document';
import { TextField } from '../../uikit/text-field';
import { CompactChoice, CompactPopover, EllipsisIcon } from '../compact-popover';
import { showAlert } from '../dialogs';
import { addPart, partActions } from './part-actions';
import { useSiteTarget } from '../../targets/context';
import { useShell } from '../shell';

interface PickerProps {
    document: Document;
    label: string;
    selected: Part;
    onSelect(id: string): void;
    onPartChange(id: string): void;
    onOpenModule(id: ModuleId): void;
    removesContent: boolean;
}

const partName = (label: string, part: Part, index: number) =>
    label + ' ' + (index + 1) + (part.title ? ': ' + part.title : '');

/** The phone's title bar: the open chapter, where it is in the work, and a way to the others. */
export function PhoneChapterTitle(props: Omit<PickerProps, 'label'>) {
    const { document, selected } = props;
    const label = useSiteTarget().plugin?.partLabel ?? 'Part';
    const shell = useShell();
    const position = document.parts.indexOf(selected) + 1;
    const pickerProps = { ...props, label };
    return (
        <CompactPopover
            label={label}
            value={partName(label, selected, position - 1)}
            buttonText={selected.title || `${label} ${position}`}
            caption={
                <>
                    {label} {position} of {document.parts.length}
                    {shell?.saveCaption && <>, {shell.saveCaption}</>}
                </>
            }
            create={{
                name: label.toLowerCase(),
                run: () => void addPart(document, label, props.onSelect),
            }}
        >
            {(close) => <PickerContents {...pickerProps} close={close} />}
        </CompactPopover>
    );
}

function PickerContents({
    document,
    label,
    selected,
    onSelect,
    onPartChange,
    onOpenModule,
    removesContent,
    close,
}: PickerProps & { close(afterClose?: () => void): void }) {
    const [actionId, setActionId] = useState<string | null>(null);
    const returningTo = useRef<string | null>(null);
    const backButton = useRef<HTMLButtonElement>(null);
    const rowActions = useRef(new Map<string, HTMLButtonElement>());
    const actionPart = actionId ? document.findPart(actionId) : undefined;

    useLayoutEffect(() => {
        if (actionPart) {
            backButton.current?.focus({ preventScroll: true });
            backButton.current?.closest('.compact-popup')?.scrollTo({ top: 0 });
        } else if (returningTo.current) {
            rowActions.current.get(returningTo.current)?.focus();
            returningTo.current = null;
        }
    }, [actionPart?.id]);

    if (actionPart) {
        const index = document.parts.indexOf(actionPart);
        return (
            <div className="i-part-action-items" aria-label={label + ' actions'} role="group">
                <button
                    ref={backButton}
                    type="button"
                    className="compact-choice i-part-actions-back"
                    onClick={() => setActionId(null)}
                >
                    <svg
                        viewBox="0 0 20 20"
                        aria-hidden="true"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.6"
                    >
                        <path d="M16 10H4m5-5-5 5 5 5" />
                    </svg>
                    Back to {label.toLowerCase()}s
                </button>
                <h3>{partName(label, actionPart, index)}</h3>
                <label>
                    <span>{label} title</span>
                    <TextField
                        value={actionPart.title}
                        onChange={(title) => document.updatePart(actionPart.id, { title })}
                    />
                </label>
                {partActions({
                    document,
                    part: actionPart,
                    index,
                    label,
                    removesContent,
                    onSelectPart: (id) => {
                        // Splitting a different chapter must not take the active chapter away.
                        if (actionPart.id === selected.id) onPartChange(id);
                    },
                    onOpenModule,
                }).map((action) => (
                    <CompactChoice
                        key={action.label}
                        className={action.danger ? 'compact-choice is-danger' : undefined}
                        disabled={action.disabled}
                        onClick={() =>
                            close(() => {
                                // Remember the active chapter ID before a change to the chapter order.
                                onPartChange(selected.id);
                                Promise.resolve()
                                    .then(action.run)
                                    .catch((error) =>
                                        showAlert(String(error), {
                                            title: "Couldn't complete the action",
                                        })
                                    );
                            })
                        }
                    >
                        {action.label}
                    </CompactChoice>
                ))}
            </div>
        );
    }

    return (
        <>
            {document.parts.map((part, index) => (
                <div className="i-action-row" key={part.id}>
                    <CompactChoice
                        current={part.id === selected.id}
                        onClick={() => close(() => onSelect(part.id))}
                    >
                        {partName(label, part, index)}
                    </CompactChoice>
                    <button
                        type="button"
                        ref={(node) => {
                            if (node) rowActions.current.set(part.id, node);
                            else rowActions.current.delete(part.id);
                        }}
                        className="compact-choice is-ellipsis"
                        aria-label={
                            label +
                            ' ' +
                            (index + 1) +
                            ' actions' +
                            (part.title ? ': ' + part.title : '')
                        }
                        onClick={() => {
                            returningTo.current = part.id;
                            setActionId(part.id);
                        }}
                    >
                        <EllipsisIcon />
                    </button>
                </div>
            ))}
        </>
    );
}
