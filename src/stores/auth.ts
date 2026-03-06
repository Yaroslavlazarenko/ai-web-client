import { defineStore } from 'pinia';
import { ref, watch } from 'vue';
import { getUserEmail } from '../utils/drive';

const DEFAULT_BASE_URL = import.meta.env.VITE_GEMINI_API_BASE_URL;
const LS_KEY = 'gemini_api_key';
const LS_BASE_URL = 'gemini_base_url';
const LS_GOOGLE_TOKEN = 'google_drive_token'; // <--- НОВОЕ

// Глобальная декларация для библиотеки Google
declare var google: any;

export const useAuthStore = defineStore('auth', () => {
    const apiKey = ref(localStorage.getItem(LS_KEY) || '');
    const baseUrl = ref(localStorage.getItem(LS_BASE_URL) || DEFAULT_BASE_URL);
    const showAuthModal = ref(!apiKey.value);

    const LS_GOOGLE_EMAIL = 'google_user_email'; // <--- НОВОЕ

    // --- GOOGLE DRIVE СОСТОЯНИЕ ---
    const googleToken = ref(localStorage.getItem(LS_GOOGLE_TOKEN) || '');
    const googleEmail = ref(localStorage.getItem(LS_GOOGLE_EMAIL) || '');
    const isGoogleSyncing = ref(false); // Состояние загрузки для UI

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

    function setCredentials(key: string, url: string) {
        apiKey.value = key;
        baseUrl.value = url.trim() || DEFAULT_BASE_URL;
        showAuthModal.value = false;
    }

    // --- GOOGLE DRIVE МЕТОДЫ ---
    function loginWithGoogle(): Promise<void> {
        return new Promise((resolve, reject) => {
            isGoogleSyncing.value = true;
            try {
                const client = google.accounts.oauth2.initTokenClient({
                    client_id: import.meta.env.VITE_GOOGLE_CLIENT_ID,
                    scope: 'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/userinfo.email', // <-- ДОБАВЛЕН СКОУП EMAIL

                    callback: async (response: any) => { // <-- ДОБАВЛЕНО ASYNC
                        if (response.error) {
                            isGoogleSyncing.value = false;
                            reject(response.error);
                        } else {
                            googleToken.value = response.access_token;

                            // Запрашиваем почту сразу после входа
                            const email = await getUserEmail(response.access_token);
                            if (email) googleEmail.value = email;

                            isGoogleSyncing.value = false;
                            resolve();
                        }
                    },
                    error_callback: (error: any) => {
                        isGoogleSyncing.value = false;
                        console.warn('Google Auth interrupted:', error.type);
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

    function logoutGoogle() {
        googleToken.value = '';
        googleEmail.value = ''; // <--- НОВОЕ
    }

    function logout() {
        apiKey.value = '';
        baseUrl.value = DEFAULT_BASE_URL;
        googleToken.value = '';
        googleEmail.value = ''; // <--- НОВОЕ
        localStorage.clear();
        showAuthModal.value = true;
        window.location.reload();
    }

    return {
        apiKey, baseUrl, showAuthModal, setCredentials, logout,
        // Экспорты Гугла
        googleToken, googleEmail, isGoogleSyncing, loginWithGoogle, logoutGoogle
    };
});