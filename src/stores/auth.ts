import { defineStore } from 'pinia';
import { ref, watch } from 'vue';

// Используем значение из окружения
const DEFAULT_BASE_URL = import.meta.env.VITE_GEMINI_API_BASE_URL;
const LS_KEY = 'gemini_api_key';
const LS_BASE_URL = 'gemini_base_url';

export const useAuthStore = defineStore('auth', () => {
    const apiKey = ref(localStorage.getItem(LS_KEY) || '');
    const baseUrl = ref(localStorage.getItem(LS_BASE_URL) || DEFAULT_BASE_URL);
    const showAuthModal = ref(!apiKey.value);

    watch([apiKey, baseUrl], () => {
        localStorage.setItem(LS_KEY, apiKey.value);
        localStorage.setItem(LS_BASE_URL, baseUrl.value);
    });

    function setCredentials(key: string, url: string) {
        apiKey.value = key;
        // Если URL пустой, ставим дефолтный из .env
        baseUrl.value = url.trim() || DEFAULT_BASE_URL;
        showAuthModal.value = false;
    }

    function logout() {
        apiKey.value = '';
        baseUrl.value = DEFAULT_BASE_URL;
        localStorage.clear();
        showAuthModal.value = true;
        window.location.reload();
    }

    return { apiKey, baseUrl, showAuthModal, setCredentials, logout };
});