import { ReactNode, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { LineIcon } from '../ui/components/icons';
import { useI18n } from '../i18n';
import { LayoutRootContext } from './layout-root-context';
import './modal.css';

/**
 * A panel over the page with a title and a close button. `sheet` rises from the bottom edge, for
 * phones. Escape and a click outside close it. Its contents are mounted only while it is open.
 */
export function Modal({
    open,
    title,
    onClose,
    sheet,
    children,
}: {
    open: boolean;
    title: string;
    onClose: () => void;
    sheet?: boolean;
    children: ReactNode;
}) {
    const { t } = useI18n();
    const dialog = useRef<HTMLDialogElement>(null);
    useEffect(() => {
        const node = dialog.current;
        if (open && node && !node.open) node.showModal();
        if (!open && node?.open) node.close();
    }, [open]);

    return createPortal(
        <dialog
            ref={dialog}
            className={'uikit-modal' + (sheet ? ' is-sheet' : '')}
            aria-label={title}
            onCancel={(event) => {
                event.preventDefault();
                onClose();
            }}
            onClick={(event) => {
                if (event.target === event.currentTarget) onClose();
            }}
        >
            {open && (
                <LayoutRootContext.Provider value={dialog}>
                    <div className="i-frame">
                        <header className="i-heading">
                            <h2>{title}</h2>
                            <button
                                type="button"
                                className="icon-button"
                                aria-label={t('history.close')}
                                onClick={onClose}
                            >
                                <LineIcon name="close" />
                            </button>
                        </header>
                        <div className="i-body">{children}</div>
                    </div>
                </LayoutRootContext.Provider>
            )}
        </dialog>,
        document.body
    );
}
