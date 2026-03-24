import { defineStore } from 'pinia';
import { ref, watch } from 'vue';

const DEFAULT_BASE_URL = import.meta.env.VITE_GEMINI_API_BASE_URL;
const LS_KEY = 'gemini_api_key';
const LS_BASE_URL = 'gemini_base_url';

const LS_GOOGLE_TOKEN = 'google_drive_token';
const LS_GOOGLE_EMAIL = 'google_user_email';
const LS_GOOGLE_EXPIRY = 'google_token_expiry';
const LS_CLIENT_ID = 'gemini_client_id'; // <--- НОВОЕ

export const useAuthStore = defineStore('auth', () => {
    const apiKey = ref(localStorage.getItem(LS_KEY) || '');
    const baseUrl = ref(localStorage.getItem(LS_BASE_URL) || DEFAULT_BASE_URL);
    const showAuthModal = ref(!apiKey.value);

    const googleToken = ref(localStorage.getItem(LS_GOOGLE_TOKEN) || '');
    const googleEmail = ref(localStorage.getItem(LS_GOOGLE_EMAIL) || '');
    const tokenExpiry = ref(Number(localStorage.getItem(LS_GOOGLE_EXPIRY)) || 0);
    const isGoogleSyncing = ref(false);

    // --- НОВОЕ: Генерируем уникальный ID браузера, если его нет ---
    const clientId = ref(localStorage.getItem(LS_CLIENT_ID) || crypto.randomUUID());
    if (!localStorage.getItem(LS_CLIENT_ID)) {
        localStorage.setItem(LS_CLIENT_ID, clientId.value);
    }

    watch(googleEmail, (newVal) => {
        if (newVal) localStorage.setItem(LS_GOOGLE_EMAIL, newVal);
        else localStorage.removeItem(LS_GOOGLE_EMAIL);
    });

    watch([apiKey, baseUrl], () => {
        localStorage.setItem(LS_KEY, apiKey.value);
        localStorage.setItem(LS_BASE_URL, baseUrl.value);
    });

    watch(googleToken, (newVal) => {
        if (newVal) localStorage.setItem(LS_GOOGLE_TOKEN, newVal);
        else localStorage.removeItem(LS_GOOGLE_TOKEN);
    });

    watch(tokenExpiry, (newVal) => {
        if (newVal) localStorage.setItem(LS_GOOGLE_EXPIRY, newVal.toString());
        else localStorage.removeItem(LS_GOOGLE_EXPIRY);
    });

    function setCredentials(key: string, url: string) {
        apiKey.value = key;
        baseUrl.value = url.trim() || DEFAULT_BASE_URL;
        showAuthModal.value = false;
    }

    function getBackendUrl() {
        let base = import.meta.env.VITE_YT_API_BASE_URL || 'http://localhost:8000';
        return base.replace(/\/$/, '').replace('0.0.0.0', 'localhost');
    }

    function loginWithGoogle(): Promise<void> {
        return new Promise((resolve, reject) => {
            isGoogleSyncing.value = true;

            // --- ДОБАВЛЯЕМ client_id В URL ---
            const authUrl = `${getBackendUrl()}/auth/google/login?client_id=${clientId.value}`;

            const popup = window.open(authUrl, 'Google Auth', 'width=500,height=600');

            const timer = setInterval(async () => {
                if (popup?.closed) {
                    clearInterval(timer);
                    isGoogleSyncing.value = false;
                    try {
                        await ensureValidToken(true);
                        resolve();
                    } catch(e) {
                        reject(new Error("Auth cancelled or failed"));
                    }
                }
            }, 1000);
        });
    }

    async function ensureValidToken(forceRefresh = false): Promise<string> {
        if (!forceRefresh && googleToken.value && Date.now() < tokenExpiry.value - 300000) {
            return googleToken.value;
        }

        isGoogleSyncing.value = true;
        try {
            const res = await fetch(`${getBackendUrl()}/auth/google/token`, {
                headers: {
                    'X-API-Key': apiKey.value,
                    'X-Client-ID': clientId.value // <--- ПЕРЕДАЕМ ID БРАУЗЕРА В ЗАГОЛОВКЕ
                }
            });

            if (!res.ok) throw new Error('Not connected to Google Drive');

            const data = await res.json();
            googleToken.value = data.access_token;
            googleEmail.value = data.email;
            tokenExpiry.value = Date.now() + (50 * 60 * 1000);

            return data.access_token;
        } catch (err) {
            logoutGoogle(false);
            throw err;
        } finally {
            isGoogleSyncing.value = false;
        }
    }

    async function logoutGoogle(notifyBackend = true) {
        googleToken.value = '';
        googleEmail.value = '';
        tokenExpiry.value = 0;

        if (notifyBackend) {
            try {
                await fetch(`${getBackendUrl()}/auth/google/disconnect`, {
                    method: 'POST',
                    headers: {
                        'X-API-Key': apiKey.value,
                        'X-Client-ID': clientId.value // <--- ПЕРЕДАЕМ ID ДЛЯ УДАЛЕНИЯ
                    }
                });
            } catch (e) {}
        }
    }

    function logout() {
        apiKey.value = '';
        baseUrl.value = DEFAULT_BASE_URL;
        logoutGoogle();
        localStorage.clear();
        showAuthModal.value = true;
        window.location.reload();
    }

    return {
        apiKey, baseUrl, showAuthModal, setCredentials, logout,
        googleToken, googleEmail, isGoogleSyncing,
        loginWithGoogle, logoutGoogle, ensureValidToken
    };
});