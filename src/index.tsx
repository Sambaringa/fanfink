import { createRoot } from 'react-dom/client';
import { initStorage, MemoryStorage } from './storage';
import ApplicationFrame from './ui';
import { trackViewport } from './ui/viewport';
import { DialogHost } from './ui/dialogs';
import { HelpHost } from './ui/help';
import { UpdateNotice } from './ui/update-notice';
import { I18nProvider } from './i18n';
import { startOffline } from './offline/client';

let canInit = true;
{
    // check support for <dialog>
    if (!HTMLDialogElement.prototype.showModal) canInit = false;
}

if (canInit) {
    document.querySelector('#script-not-executed')?.remove();

    const container = document.createElement('div');
    container.id = 'eo3-root';
    document.body.appendChild(container);
    trackViewport();
    const reactRoot = createRoot(container);

    startOffline();
    initStorage()
        .then((storage) => {
            reactRoot.render(
                <I18nProvider>
                    <>
                        <ApplicationFrame storage={storage} />
                        <DialogHost />
                        <HelpHost />
                        <UpdateNotice />
                    </>
                </I18nProvider>
            );
        })
        .catch((err) => {
            console.error(err);

            const storage = new MemoryStorage();
            reactRoot.render(
                <I18nProvider>
                    <>
                        <ApplicationFrame storage={storage} isMemoryStorage storageError={err} />
                        <DialogHost />
                        <HelpHost />
                        <UpdateNotice />
                    </>
                </I18nProvider>
            );
        });
}
