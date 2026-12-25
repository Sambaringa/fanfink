import { loadExamples } from '../groups/use-examples';
import { MODULES } from '../plugins';
import { DEFAULT_SITE_TARGET, SITE_TARGETS } from '../targets';
import { hasNetworkLull, observeOfflineNetwork } from '../offline/network';

/**
 * Asks for what nearly every visit needs (the default site's page, text sections and the writing
 * editor) while the saved works are still being read, rather than one after another once they are.
 */
export function startFirstPage() {
    // Failing is fine here and below: each is asked for again when it's needed.
    SITE_TARGETS[DEFAULT_SITE_TARGET].load().catch(() => {});
    MODULES['source.text'].load().catch(() => {});
    import('./components/tiptap-rich-editor').catch(() => {});
}

/**
 * Fetches what the other views and menus need once the open work is on screen and nothing has
 * been downloading for a moment, so neither the first visit nor going there later waits for it.
 */
export function warmUp() {
    const connection = (navigator as { connection?: { saveData?: boolean } }).connection;
    if (connection?.saveData) return;
    observeOfflineNetwork();
    const load = () => {
        import('./components/code-view').catch(() => {});
        import('./components/module-graph').catch(() => {});
        import('./components/module-graph/reactflow').catch(() => {});
        loadExamples().catch(() => {});
    };
    const timer = setInterval(() => {
        // The editor, the last thing the page needs, is there once it can be written in.
        if (!hasNetworkLull(1500) || document.querySelector('.is-loading')) return;
        clearInterval(timer);
        // Safari has no requestIdleCallback.
        if ('requestIdleCallback' in window) requestIdleCallback(load, { timeout: 3000 });
        else load();
    }, 1000);
}
