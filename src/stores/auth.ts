import { defineStore } from 'pinia';
import { ref, watch } from 'vue';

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

    // --- GOOGLE DRIVE СОСТОЯНИЕ ---
    const googleToken = ref(localStorage.getItem(LS_GOOGLE_TOKEN) || '');
    const isGoogleSyncing = ref(false); // Состояние загрузки для UI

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
                    scope: 'https://www.googleapis.com/auth/drive.file',

                    // Успех или ошибка от самого API
                    callback: (response: any) => {
                        isGoogleSyncing.value = false; // Сбрасываем флаг
                        if (response.error) {
                            reject(response.error);
                        } else {
                            googleToken.value = response.access_token;
                            resolve();
                        }
                    },

                    // НОВОЕ: Перехват закрытия окна пользователем
                    error_callback: (error: any) => {
                        isGoogleSyncing.value = false; // Сбрасываем флаг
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
    }

    function logout() {
        apiKey.value = '';
        baseUrl.value = DEFAULT_BASE_URL;
        googleToken.value = ''; // Сбрасываем и гугл тоже
        localStorage.clear();
        showAuthModal.value = true;
        window.location.reload();
    }

    return {
        apiKey, baseUrl, showAuthModal, setCredentials, logout,
        // Экспорты Гугла
        googleToken, isGoogleSyncing, loginWithGoogle, logoutGoogle
    };
});