// src/composables/useCookieManager.ts
import { ref, watch } from 'vue';
import { useAuthStore } from '../stores/auth';

export interface WorkerStats {
    success: number;
    tech_error: number;
    rate_limit: number;
    auth_error: number;
    gemini_error: number;
}

export interface CookieItem {
    id: number;
    name: string;
    is_active: boolean;
    is_connected: boolean;
    stats?: WorkerStats;
}

export interface NewCookiePayload {
    name: string;
    google_papisid: string;
    google_psid: string;
    is_active: boolean;
}

export function useCookieManager() {
    const auth = useAuthStore();
    const API_BASE = import.meta.env.VITE_PROXY_API_BASE_URL;

    const cookies = ref<CookieItem[]>([]);
    const isLoading = ref(false);
    const isSubmitting = ref(false);
    const errorMsg = ref('');

    const getHeaders = () => ({
        'Authorization': `Bearer ${auth.apiKey}`,
        'Content-Type': 'application/json'
    });

    async function fetchCookies() {
        if (!API_BASE || !auth.apiKey) return;
        isLoading.value = true;
        errorMsg.value = '';

        try {
            const res = await fetch(`${API_BASE}/cookies/`, { method: 'GET', headers: getHeaders() });
            if (!res.ok) throw new Error(`Status: ${res.status}`);
            cookies.value = await res.json();
        } catch (e: any) {
            errorMsg.value = 'Fetch failed: ' + e.message;
        } finally {
            isLoading.value = false;
        }
    }

    async function addCookie(payload: NewCookiePayload, onSuccess: () => void) {
        if (!API_BASE || !auth.apiKey) return;
        isSubmitting.value = true;
        errorMsg.value = '';

        try {
            const res = await fetch(`${API_BASE}/cookies/`, {
                method: 'POST',
                headers: getHeaders(),
                body: JSON.stringify([payload])
            });

            if (!res.ok) throw new Error('Failed to add account');

            await fetchCookies();
            onSuccess(); // Очищаем форму только в случае успеха
        } catch (e: any) {
            errorMsg.value = e.message;
        } finally {
            isSubmitting.value = false;
        }
    }

    async function toggleActive(cookie: CookieItem) {
        const originalState = cookie.is_active;
        cookie.is_active = !originalState; // Оптимистичный UI-апдейт

        try {
            const res = await fetch(`${API_BASE}/cookies/${cookie.id}`, {
                method: 'PUT',
                headers: getHeaders(),
                body: JSON.stringify({ is_active: cookie.is_active })
            });
            if (!res.ok) throw new Error();
        } catch (e) {
            cookie.is_active = originalState; // Откат при ошибке
            errorMsg.value = 'Failed to update status';
        }
    }

    async function deleteCookie(id: number) {
        try {
            const res = await fetch(`${API_BASE}/cookies/${id}`, { method: 'DELETE', headers: getHeaders() });
            if (!res.ok) throw new Error('Delete failed');
            cookies.value = cookies.value.filter(c => c.id !== id);
        } catch (e: any) {
            errorMsg.value = e.message;
        }
    }

    // Авто-загрузка при появлении ключа
    watch(() => auth.apiKey, (val) => {
        if (val) fetchCookies();
        else cookies.value = [];
    }, { immediate: true });

    return {
        cookies,
        isLoading,
        isSubmitting,
        errorMsg,
        fetchCookies,
        addCookie,
        toggleActive,
        deleteCookie
    };
}