import { defineStore } from 'pinia';
import { ref, watch } from 'vue';
import { getUserEmail } from '../utils/drive';

const DEFAULT_BASE_URL = import.meta.env.VITE_GEMINI_API_BASE_URL;
const LS_KEY = 'gemini_api_key';
const LS_BASE_URL = 'gemini_base_url';
const LS_GOOGLE_TOKEN = 'google_drive_token';
const LS_GOOGLE_EMAIL = 'google_user_email';
const LS_GOOGLE_EXPIRY = 'google_token_expiry';
const LS_GROQ_KEY = 'groq_api_key';

declare var google: any;

export const useAuthStore = defineStore('auth', () => {
    const apiKey = ref(localStorage.getItem(LS_KEY) || '');
    const groqApiKey = ref(localStorage.getItem(LS_GROQ_KEY) || import.meta.env.VITE_GROQ_API_KEY || '');
    const baseUrl = ref(localStorage.getItem(LS_BASE_URL) || DEFAULT_BASE_URL);
    const showAuthModal = ref(!apiKey.value);

    const googleToken = ref(localStorage.getItem(LS_GOOGLE_TOKEN) || '');
    const googleEmail = ref(localStorage.getItem(LS_GOOGLE_EMAIL) || '');
    const tokenExpiry = ref(Number(localStorage.getItem(LS_GOOGLE_EXPIRY)) || 0);
    const isGoogleSyncing = ref(false);

    watch(googleEmail, (newVal) => {
        if (newVal) localStorage.setItem(LS_GOOGLE_EMAIL, newVal);
        else localStorage.removeItem(LS_GOOGLE_EMAIL);
    });

    watch([apiKey, baseUrl, groqApiKey], () => { // <--- Добавили groqApiKey в watch
        localStorage.setItem(LS_KEY, apiKey.value);
        localStorage.setItem(LS_BASE_URL, baseUrl.value);
        // Сохраняем кастомный ключ Groq в LS
        if (groqApiKey.value) localStorage.setItem(LS_GROQ_KEY, groqApiKey.value);
    });

    watch(googleToken, (newVal) => {
        if (newVal) localStorage.setItem(LS_GOOGLE_TOKEN, newVal);
        else localStorage.removeItem(LS_GOOGLE_TOKEN);
    });

    watch(tokenExpiry, (newVal) => {
        if (newVal) localStorage.setItem(LS_GOOGLE_EXPIRY, newVal.toString());
        else localStorage.removeItem(LS_GOOGLE_EXPIRY);
    });

    function setCredentials(key: string, url: string, groqKey: string) {
        apiKey.value = key;
        baseUrl.value = url.trim() || DEFAULT_BASE_URL;
        if (groqKey !== undefined) groqApiKey.value = groqKey.trim();
        showAuthModal.value = false;
    }

    // --- ПЕРВИЧНЫЙ ВХОД (С ОКНОМ) ---
    function loginWithGoogle(): Promise<void> {
        return new Promise((resolve, reject) => {
            isGoogleSyncing.value = true;
            try {
                const client = google.accounts.oauth2.initTokenClient({
                    client_id: import.meta.env.VITE_GOOGLE_CLIENT_ID,
                    scope: 'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/userinfo.email',
                    callback: async (response: any) => {
                        if (response.error) {
                            isGoogleSyncing.value = false;
                            reject(response.error);
                        } else {
                            googleToken.value = response.access_token;
                            tokenExpiry.value = Date.now() + (response.expires_in * 1000);

                            if (!googleEmail.value) {
                                const email = await getUserEmail(response.access_token);
                                if (email) googleEmail.value = email;
                            }
                            isGoogleSyncing.value = false;
                            resolve();
                        }
                    },
                    error_callback: (error: any) => {
                        isGoogleSyncing.value = false;
                        reject(error);
                    }
                });
                client.requestAccessToken();
            } catch (err) {
                isGoogleSyncing.value = false;
                reject(err);
            }
        });
    }

    // --- АВТОМАТИЧЕСКОЕ ОБНОВЛЕНИЕ ТОКЕНА (БЕЗ ОКОН) ---
    async function ensureValidToken(): Promise<string> {
        if (!googleToken.value) throw new Error('Not connected to Google Drive');

        // Оставляем запас в 2 минуты (120 000 мс). Если токен еще жив - просто отдаем его.
        if (Date.now() < tokenExpiry.value - 120000) {
            return googleToken.value;
        }

        console.log('Google token expired. Refreshing silently...');
        isGoogleSyncing.value = true;

        return new Promise((resolve, reject) => {
            try {
                const client = google.accounts.oauth2.initTokenClient({
                    client_id: import.meta.env.VITE_GOOGLE_CLIENT_ID,
                    scope: 'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/userinfo.email',
                    hint: googleEmail.value, // КРИТИЧНО ВАЖНО: передаем email, чтобы Гугл не спрашивал "Какой аккаунт?"
                    prompt: '', // КРИТИЧНО ВАЖНО: пустая строка означает "не показывать окно подтверждения"
                    callback: (response: any) => {
                        isGoogleSyncing.value = false;
                        if (response.error) {
                            reject(response.error);
                        } else {
                            googleToken.value = response.access_token;
                            tokenExpiry.value = Date.now() + (response.expires_in * 1000);
                            resolve(response.access_token);
                        }
                    },
                    error_callback: (err: any) => {
                        isGoogleSyncing.value = false;
                        // Если Гугл жестко отклонил тихий запрос (например, юзер отозвал права)
                        if (err.type === 'token_failed') {
                            logoutGoogle();
                        }
                        reject(err);
                    }
                });
                client.requestAccessToken({ prompt: '' });
            } catch (err) {
                isGoogleSyncing.value = false;
                reject(err);
            }
        });
    }

    function logoutGoogle() {
        googleToken.value = '';
        googleEmail.value = '';
        tokenExpiry.value = 0;
    }

    function logout() {
        apiKey.value = '';
        groqApiKey.value = import.meta.env.VITE_GROQ_API_KEY || ''; // Сброс к дефолту
        baseUrl.value = DEFAULT_BASE_URL;
        logoutGoogle();
        localStorage.clear();
        showAuthModal.value = true;
        window.location.reload();
    }

    return {
        apiKey, groqApiKey, baseUrl, showAuthModal, setCredentials, logout,
        googleToken, googleEmail, isGoogleSyncing,
        loginWithGoogle, logoutGoogle, ensureValidToken
    };
});