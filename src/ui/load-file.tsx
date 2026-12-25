import { useState } from 'react';
import { Document } from '../document';
import { deserialize } from '../storage';
import { showAlert } from './dialogs';

type OnLoad = (doc: Document) => void;

async function loadFile(file: File, onLoad: OnLoad) {
    let source: string;
    try {
        source = await file.text();
    } catch (err) {
        throw new Error(`could not read file\n\n${err}`);
    }
    try {
        onLoad(deserialize(source));
    } catch (err) {
        throw new Error(`could not load file\n\n${err}`);
    }
}

/** Asks for a work file and opens it. */
export function pickWorkFile(onLoad: OnLoad) {
    const input = window.document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json,.pchost,.toml';
    input.addEventListener('change', () => {
        const file = input.files![0];
        if (!file) return;
        loadFile(file, onLoad).catch((err) => {
            showAlert(String(err), { title: 'Couldn’t load the file' });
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
    const [hoveringWithFile, setHoveringWithFile] = useState(false);

    const onDrop = async (e: React.DragEvent) => {
        setHoveringWithFile(false);
        e.preventDefault();

        let didRead = false;
        const errors: unknown[] = [];
        for (const item of e.dataTransfer!.items) {
            try {
                if (item.kind === 'file') {
                    await loadFile(item.getAsFile()!, onLoad);
                } else if (item.kind === 'string') {
                    const source = await new Promise<string>((resolve) =>
                        item.getAsString(resolve)
                    );
                    try {
                        onLoad(deserialize(source));
                    } catch (err) {
                        throw new Error(`could not load data\n\n${err}`);
                    }
                } else continue;
                didRead = true;
                break;
            } catch (err) {
                errors.push(err);
            }
        }
        if (!didRead) showAlert(errors.join('\n\n'), { title: 'Couldn’t load that' });
    };

    return (
        <button
            type="button"
            className={className + (hoveringWithFile ? ' is-drop-highlighted' : '')}
            onDragEnter={() => setHoveringWithFile(true)}
            onDragLeave={() => setHoveringWithFile(false)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={onDrop}
            onClick={() => pickWorkFile(onLoad)}
        >
            {label}
        </button>
    );
}
