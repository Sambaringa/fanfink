import { foregroundNetwork } from '../offline/network';

export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
export const DRIVE_CLIENT_ID =
    (
        import.meta as ImportMeta & { env?: Record<string, string> }
    ).env?.VITE_GOOGLE_DRIVE_CLIENT_ID?.trim() || '';

interface TokenResult {
    access_token?: string;
    expires_in?: number | string;
    scope?: string;
    error?: string;
}

interface GoogleOauth {
    initTokenClient(config: {
        client_id: string;
        scope: string;
        include_granted_scopes: boolean;
        callback: (result: TokenResult) => void;
        error_callback: (result: { type: string }) => void;
    }): { requestAccessToken(config: { prompt: string }): void };
}

function oauth() {
    return (window as Window & { google?: { accounts?: { oauth2?: GoogleOauth } } }).google
        ?.accounts?.oauth2;
}

let pending: Promise<void> | undefined;

export const prepareDriveLogin = () => {
    if (oauth()) return Promise.resolve();
    if (!pending) {
        pending = foregroundNetwork(
            () =>
                new Promise<void>((resolve, reject) => {
                    const script = document.createElement('script');
                    const fail = () => {
                        clearTimeout(timeout);
                        script.remove();
                        reject(
                            new Error(
                                'Could not load Google sign-in. Check your connection and try again.'
                            )
                        );
                    };
                    const timeout = window.setTimeout(fail, 15000);
                    script.src = 'https://accounts.google.com/gsi/client';
                    script.async = true;
                    script.onload = () => {
                        if (!oauth()) return fail();
                        clearTimeout(timeout);
                        resolve();
                    };
                    script.onerror = fail;
                    document.head.append(script);
                })
        ).catch((error) => {
            pending = undefined;
            throw error;
        });
    }
    return pending;
};

export interface DriveToken {
    value: string;
    expiresAt: number;
}

// Call synchronously from a user click, before any await, so GIS can open the popup.
export function requestDriveToken(): Promise<DriveToken> {
    return new Promise((resolve, reject) => {
        const client = oauth();
        if (!client || !DRIVE_CLIENT_ID) {
            reject(new Error('Google sign-in is not ready.'));
            return;
        }
        const timer = window.setTimeout(
            () => reject(new Error('Google sign-in timed out.')),
            180000
        );
        try {
            client
                .initTokenClient({
                    client_id: DRIVE_CLIENT_ID,
                    scope: DRIVE_SCOPE,
                    include_granted_scopes: false,
                    callback(result) {
                        clearTimeout(timer);
                        if (
                            result.error ||
                            !result.access_token ||
                            !result.scope?.split(/\s+/).includes(DRIVE_SCOPE) ||
                            !(Number(result.expires_in) > 0)
                        ) {
                            reject(
                                new Error(
                                    'Google did not grant access to Drive files created by fanf.ink.'
                                )
                            );
                            return;
                        }
                        resolve({
                            value: result.access_token,
                            expiresAt: Date.now() + Number(result.expires_in) * 1000,
                        });
                    },
                    error_callback() {
                        clearTimeout(timer);
                        reject(
                            new Error(
                                'Google sign-in was closed or blocked. Allow the popup and try again.'
                            )
                        );
                    },
                })
                .requestAccessToken({ prompt: 'select_account' });
        } catch (error) {
            clearTimeout(timer);
            reject(error);
        }
    });
}
