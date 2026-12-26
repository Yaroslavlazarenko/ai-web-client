// src/stores/auth.ts
//
// Auth store — the credential root of the store graph. Holds the Gemini API key and
// base URL, the Google Drive OAuth token/email/expiry, and a stable per-browser
// `clientId`. All fields are mirrored to localStorage via watchers. Google login uses
// a popup + backend-polling flow (the backend completes OAuth and hands back the
// token), which also works in iOS PWAs where popup signals are unreliable.
import { defineStore } from 'pinia';
import { ref, watch, computed } from 'vue';
import { useConfigStore } from './config';

const DEFAULT_BASE_URL = (import.meta.env.VITE_GEMINI_API_BASE_URL || '').trim();
const LS_KEY = 'gemini_api_key';
const LS_BASE_URL = 'gemini_base_url';

const LS_GOOGLE_TOKEN = 'google_drive_token';
const LS_GOOGLE_EMAIL = 'google_user_email';
const LS_GOOGLE_EXPIRY = 'google_token_expiry';
const LS_CLIENT_ID = 'gemini_client_id'; // new

const hasConfiguredProvider = () => {
    if (localStorage.getItem(LS_KEY)) return true;
    try {
        const raw = localStorage.getItem('gemini_custom_providers');
        if (!raw) return false;
        const list = JSON.parse(raw);
        return Array.isArray(list) && list.length > 0;
    } catch {
        return false;
    }
};

export const useAuthStore = defineStore('auth', () => {
    const apiKey = computed(() => {
        const config = useConfigStore();
        if (config.customProviders && config.customProviders.length > 0) {
            return config.customProviders[0].apiKey || '';
        }
        return '';
    });
    
    const baseUrl = computed(() => {
        const config = useConfigStore();
        if (config.customProviders && config.customProviders.length > 0) {
            return config.customProviders[0].baseUrl || DEFAULT_BASE_URL;
        }
        return DEFAULT_BASE_URL;
    });
    const showAuthModal = ref(!hasConfiguredProvider());

    const googleToken = ref(localStorage.getItem(LS_GOOGLE_TOKEN) || '');
    const googleEmail = ref(localStorage.getItem(LS_GOOGLE_EMAIL) || '');
    const tokenExpiry = ref(Number(localStorage.getItem(LS_GOOGLE_EXPIRY)) || 0);
    const isGoogleSyncing = ref(false);
    let refreshPromise: Promise<string> | null = null;

    // --- Generate a stable per-browser id if one doesn't exist yet ---
    const clientId = ref(localStorage.getItem(LS_CLIENT_ID) || crypto.randomUUID());
    if (!localStorage.getItem(LS_CLIENT_ID)) {
        localStorage.setItem(LS_CLIENT_ID, clientId.value);
    }

    watch(googleEmail, (newVal) => {
        if (newVal) localStorage.setItem(LS_GOOGLE_EMAIL, newVal);
        else localStorage.removeItem(LS_GOOGLE_EMAIL);
    });

    // The base URL/key watchers are removed because they are now strictly computed from customProviders

    watch(googleToken, (newVal) => {
        if (newVal) localStorage.setItem(LS_GOOGLE_TOKEN, newVal);
        else localStorage.removeItem(LS_GOOGLE_TOKEN);
    });

    watch(tokenExpiry, (newVal) => {
        if (newVal) localStorage.setItem(LS_GOOGLE_EXPIRY, newVal.toString());
        else localStorage.removeItem(LS_GOOGLE_EXPIRY);
    });

    /** Store the API key + base URL (falling back to the default).
     *  The watcher persists both to localStorage. */
    function setCredentials(key: string, url: string) {
        const config = useConfigStore();
        // 1. Ensure a primary custom provider exists with these credentials
        const existingIdx = config.customProviders.findIndex(p => p.type === 'gemini');
        if (existingIdx !== -1) {
            config.customProviders[existingIdx].apiKey = key;
            config.customProviders[existingIdx].baseUrl = url.trim() || DEFAULT_BASE_URL;
        } else {
            config.customProviders.unshift({
                id: crypto.randomUUID(),
                name: url.includes('google') ? 'Google Gemini' : 'Universal Gateway',
                type: 'gemini',
                baseUrl: url.trim() || DEFAULT_BASE_URL,
                apiKey: key,
                models: ''
            });
        }
    }

    /** Resolve the helper-backend base URL, respecting user-configured Tools Server URL */
    function getBackendUrl() {
        const custom = localStorage.getItem('gemini_tools_backend_url');
        if (custom && custom.trim()) {
            return custom.trim().replace(/\/+$/, '').replace('0.0.0.0', 'localhost');
        }
        let base = (import.meta.env.VITE_UTILS_API_BASE_URL || '').trim();
        return base.replace(/\/$/, '').replace('0.0.0.0', 'localhost');
    }

    function getToolsApiKey() {
        const custom = localStorage.getItem('gemini_tools_api_key');
        if (custom && custom.trim()) {
            return custom.trim();
        }
        const configStore = useConfigStore();
        if (configStore.customProviders && configStore.customProviders.length > 0) {
            return configStore.customProviders[0].apiKey || '';
        }
        return localStorage.getItem('gemini_api_key') || '';
    }

    /**
     * Start the Google Drive OAuth flow: open the backend login popup and poll
     * `/auth/google/token` every 3 s (up to ~3 min) for the issued token. Resolves
     * once the token arrives, times out after `maxAttempts`, and falls back to a
     * forced refresh if the popup is detected closed (desktop). Network errors during
     * polling are swallowed so the popup window can keep working.
     */
    function loginWithGoogle(): Promise<void> {
        return new Promise((resolve, reject) => {
            const backendUrl = getBackendUrl();
            if (!backendUrl) {
                reject(new Error('Utils backend URL is not configured. Set VITE_UTILS_API_BASE_URL or Tools Server URL in settings.'));
                return;
            }
            if (isGoogleSyncing.value) return;
            isGoogleSyncing.value = true;

            const authUrl = `${backendUrl}/auth/google/login?client_id=${clientId.value}`;

            // In an iOS PWA, window.open may return null or behave unusually
            const popup = window.open(authUrl, '_blank', 'width=500,height=600');

            let attempts = 0;
            const maxAttempts = 60; // 3 minutes (60 attempts of 3 s each)

            const timer = setInterval(async () => {
                attempts++;

                try {
                    // Poll the backend quietly (without ensureValidToken, to avoid spamming errors)
                    const res = await fetch(`${getBackendUrl()}/auth/google/token`, {
                        headers: {
                            'X-API-Key': getToolsApiKey(),
                            'X-Client-ID': clientId.value
                        }
                    });

                    if (res.ok) {
                        const data = await res.json();
                        if (data.access_token) {
                            clearInterval(timer);
                            
                            googleToken.value = data.access_token;
                            googleEmail.value = data.email;
                            tokenExpiry.value = Date.now() + (50 * 60 * 1000);
                            
                            isGoogleSyncing.value = false;
                            
                            if (popup && !popup.closed) {
                                try { popup.close(); } catch(e) {}
                            }
                            
                            resolve();
                            return;
                        }
                    }
                } catch(e) {
                    // Ignore network errors while polling
                }

                if (attempts >= maxAttempts) {
                    clearInterval(timer);
                    isGoogleSyncing.value = false;
                    reject(new Error("Auth timeout. Please try again."));
                    return;
                }

                // Desktop fallback: if we know for sure the popup is closed
                if (popup && popup.closed && attempts > 1) {
                    clearInterval(timer);
                    isGoogleSyncing.value = false;
                    ensureValidToken(true).then(() => resolve()).catch(() => reject(new Error("Auth cancelled")));
                }
            }, 3000);
        });
    }

    /**
     * Return a valid Drive access token, refreshing silently from the backend if it
     * expires within 5 minutes or `forceRefresh` is set. Concurrent callers share a
     * single in-flight refresh. Only a hard 401 from the auth backend disconnects Drive;
     * network/5xx errors preserve the session so background sync retries seamlessly.
     */
    async function ensureValidToken(forceRefresh = false): Promise<string> {
        if (!forceRefresh && googleToken.value && Date.now() < tokenExpiry.value - 300000) {
            return googleToken.value;
        }

        if (refreshPromise) {
            return refreshPromise;
        }

        refreshPromise = (async () => {
            const backendUrl = getBackendUrl();
            if (!backendUrl) {
                refreshPromise = null;
                throw new Error('TRANSIENT_AUTH_ERROR:not_configured');
            }
            try {
                const res = await fetch(`${backendUrl}/auth/google/token`, {
                    headers: {
                        'X-API-Key': getToolsApiKey(),
                        'X-Client-ID': clientId.value // pass the browser id in the header
                    }
                });

                if (res.status === 401) {
                    logoutGoogle(false);
                    throw new Error('401_UNAUTHORIZED');
                }

                if (!res.ok) {
                    throw new Error(`TRANSIENT_AUTH_ERROR:${res.status}`);
                }

                const data = await res.json();
                if (!data?.access_token) {
                    throw new Error('TRANSIENT_AUTH_ERROR:missing_token');
                }

                googleToken.value = data.access_token;
                if (data.email) googleEmail.value = data.email;
                tokenExpiry.value = Date.now() + (50 * 60 * 1000);

                return data.access_token as string;
            } catch (err: any) {
                if (err?.message === '401_UNAUTHORIZED') {
                    throw err;
                }
                throw new Error(err?.message?.startsWith('TRANSIENT_AUTH_ERROR') ? err.message : 'TRANSIENT_AUTH_ERROR:network');
            } finally {
                refreshPromise = null;
            }
        })();

        return refreshPromise;
    }

    /** Clear the Drive token/email/expiry. By default also tells the backend to
     *  drop its stored token for this client. */
    async function logoutGoogle(notifyBackend = true) {
        googleToken.value = '';
        googleEmail.value = '';
        tokenExpiry.value = 0;

        const backendUrl = getBackendUrl();
        if (notifyBackend && backendUrl) {
            try {
                await fetch(`${backendUrl}/auth/google/disconnect`, {
                    method: 'POST',
                    headers: {
                        'X-API-Key': getToolsApiKey(),
                        'X-Client-ID': clientId.value // pass the id so the backend can clean up
                    }
                });
            } catch (e) {}
        }
    }

    /** Full sign-out: clear the API key, Google session, and all localStorage, then
     *  hard-reload the page to reset every store to a clean state. */
    function logout() {
        const config = useConfigStore();
        config.customProviders = [];
        logoutGoogle();
        localStorage.clear();
        showAuthModal.value = true;
        window.location.reload();
    }

    /** Re-read Google Drive auth, clientId, and provider-gate state from localStorage. */
    function reloadFromLocalStorage() {
        googleToken.value = localStorage.getItem(LS_GOOGLE_TOKEN) || '';
        googleEmail.value = localStorage.getItem(LS_GOOGLE_EMAIL) || '';
        tokenExpiry.value = Number(localStorage.getItem(LS_GOOGLE_EXPIRY)) || 0;

        const savedClientId = localStorage.getItem(LS_CLIENT_ID);
        if (savedClientId) {
            clientId.value = savedClientId;
        } else {
            localStorage.setItem(LS_CLIENT_ID, clientId.value);
        }

        const config = useConfigStore();
        if (config.customProviders.length > 0 || hasConfiguredProvider()) {
            showAuthModal.value = false;
        }
    }

    return {
        apiKey, baseUrl, showAuthModal, setCredentials, logout,
        googleToken, googleEmail, isGoogleSyncing,
        loginWithGoogle, logoutGoogle, ensureValidToken, getToolsApiKey,
        reloadFromLocalStorage
    };
});