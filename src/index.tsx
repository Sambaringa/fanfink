import { createRoot } from 'react-dom/client';
import { initStorage, MemoryStorage } from './storage';
import ApplicationFrame from './ui';
import { trackViewport } from './ui/viewport';
import { DialogHost } from './ui/dialogs';
import { HelpHost } from './ui/help';
import { UpdateNotice } from './ui/update-notice';
import { I18nProvider, preloadInitialLocale } from './i18n';
import { startOffline } from './offline/client';
import { startFirstPage, warmUp } from './ui/warm-up';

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
    startFirstPage();
    const reactRoot = createRoot(container);

    startOffline();
    warmUp();
    const localeReady = preloadInitialLocale();
    initStorage()
        .then(async (storage) => {
            await localeReady;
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
        .catch(async (err) => {
            console.error(err);
            await localeReady;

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
