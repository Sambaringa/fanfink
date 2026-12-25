import { useState } from 'react';
import { Document } from '../document';
import { deserialize } from '../storage';
import { localizeVersionError } from '../storage/versions/localize-error';
import { useI18n } from '../i18n';
import type { Translate } from '../i18n/messages';
import { showAlert } from './dialogs';

type OnLoad = (doc: Document) => void;

async function loadFile(file: File, onLoad: OnLoad, t?: Translate) {
    let source: string;
    try {
        source = await file.text();
    } catch (err) {
        throw new Error(`${t ? t('load.error.couldNotReadFile') : 'could not read file'}\n\n${err}`);
    }
    try {
        onLoad(deserialize(source));
    } catch (err) {
        const localized = t ? localizeVersionError(err, t) : null;
        throw new Error(
            `${t ? t('load.error.couldNotLoadFile') : 'could not load file'}\n\n${localized ?? err}`
        );
    }
}

/** Asks for a work file and opens it. */
export function pickWorkFile(onLoad: OnLoad, t?: Translate) {
    const input = window.document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json,.pchost,.toml';
    input.addEventListener('change', () => {
        const file = input.files![0];
        if (!file) return;
        loadFile(file, onLoad, t).catch((err) => {
            showAlert(String(err), {
                title: t ? t('load.error.fileTitle') : 'Couldn’t load the file',
            });
        });
    });
    input.click();
}

/** Opens a work file: click to choose one, or drop a file or its text on it. */
export function LoadButton({
    onLoad,
    label,
    className = '',
}: {
    onLoad: OnLoad;
    label: string;
    className?: string;
}) {
    const { t } = useI18n();
    const [hoveringWithFile, setHoveringWithFile] = useState(false);

    const onDrop = async (e: React.DragEvent) => {
        setHoveringWithFile(false);
        e.preventDefault();

        let didRead = false;
        const errors: unknown[] = [];
        for (const item of e.dataTransfer!.items) {
            try {
                if (item.kind === 'file') {
                    await loadFile(item.getAsFile()!, onLoad, t);
                } else if (item.kind === 'string') {
                    const source = await new Promise<string>((resolve) =>
                        item.getAsString(resolve)
                    );
                    try {
                        onLoad(deserialize(source));
                    } catch (err) {
                        const localized = localizeVersionError(err, t);
                        throw new Error(
                            `${t('load.error.couldNotLoadData')}\n\n${localized ?? err}`
                        );
                    }
                } else continue;
                didRead = true;
                break;
            } catch (err) {
                errors.push(err);
            }
        }
        if (!didRead) showAlert(errors.join('\n\n'), { title: t('load.error.dropTitle') });
    };

    return (
        <button
            type="button"
            className={className + (hoveringWithFile ? ' is-drop-highlighted' : '')}
            onDragEnter={() => setHoveringWithFile(true)}
            onDragLeave={() => setHoveringWithFile(false)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={onDrop}
            onClick={() => pickWorkFile(onLoad, t)}
        >
            {label}
        </button>
    );
}
