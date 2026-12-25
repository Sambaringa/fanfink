// Track only network work fanf.ink starts, not unrelated tabs or connection traffic.
let pending = 0;
let lastActivity = 0;

export async function foregroundNetwork<T>(run: () => Promise<T>): Promise<T> {
    pending++;
    lastActivity = performance.now();
    try {
        return await run();
    } finally {
        pending--;
        lastActivity = performance.now();
    }
}

let observing = false;

export function observeOfflineNetwork() {
    if (observing || typeof PerformanceObserver === 'undefined') return;
    observing = true;
    try {
        // Dynamic imports and built tool assets don't pass through foregroundNetwork().
        const observer = new PerformanceObserver((list) => {
            for (const entry of list.getEntries()) {
                if (
                    entry.entryType === 'resource' &&
                    (entry as PerformanceResourceTiming).initiatorType !== 'fetch'
                ) {
                    lastActivity = Math.max(lastActivity, entry.startTime + entry.duration);
                }
            }
        });
        observer.observe({ type: 'resource', buffered: true });
    } catch {}
}

export function hasNetworkLull(milliseconds: number) {
    return pending === 0 && performance.now() - lastActivity >= milliseconds;
}

export async function fetchRemoteText(url: string, description: string) {
    return foregroundNetwork(async () => {
        let response: Response;
        try {
            response = await fetch(url);
        } catch {
            throw new Error(
                `${description} needs a connection to the source. Check your connection and try again.`
            );
        }
        if (!response.ok) throw new Error(`${description} failed (HTTP ${response.status}).`);
        return response.text();
    });
}
