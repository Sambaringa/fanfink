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

interface TokenRequest {
    prompt: '' | 'select_account';
    login_hint?: string;
}

interface GoogleOauth {
    initTokenClient(
        config: TokenRequest & {
            client_id: string;
            scope: string;
            include_granted_scopes: boolean;
            callback: (result: TokenResult) => void;
            error_callback: (result: { type: string }) => void;
        }
    ): { requestAccessToken(config: TokenRequest): void };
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
export function requestDriveToken(options: TokenRequest): Promise<DriveToken> {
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
                    ...options,
                    client_id: DRIVE_CLIENT_ID,
                    scope: DRIVE_SCOPE,
                    include_granted_scopes: false,
                    callback(result) {
                        clearTimeout(timer);
                        if (
                            result.error === 'login_required' ||
                            result.error === 'interaction_required' ||
                            result.error === 'account_selection_required' ||
                            result.error === 'consent_required'
                        ) {
                            reject(
                                new Error(
                                    'Google needs you to sign in or confirm access. Choose your Google account to continue.'
                                )
                            );
                            return;
                        }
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
                    error_callback({ type }) {
                        clearTimeout(timer);
                        reject(
                            new Error(
                                type === 'popup_failed_to_open'
                                    ? 'Your browser blocked the Google sign-in popup. Allow popups for fanf.ink, then try again.'
                                    : type === 'popup_closed'
                                    ? 'The Google sign-in popup was closed. You can try again.'
                                    : 'Google sign-in could not open. Try again or choose your Google account.'
                            )
                        );
                    },
                })
                .requestAccessToken(options);
        } catch (error) {
            clearTimeout(timer);
            reject(error);
        }
    });
}
