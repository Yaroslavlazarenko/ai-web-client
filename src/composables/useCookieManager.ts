// src/composables/useCookieManager.ts
import { ref, onMounted } from 'vue';
import { useAuthStore } from '../stores/auth';

export enum BuildStatus {
    Pending = 1,
    Building = 2,
    Ready = 3,
    Error = 4
}

export interface AccountItem {
    id: number;
    email: string;
    isActive: boolean;
    buildStatus: BuildStatus;
}

export interface AddAccountPayload {
    email: string;
    papisid: string;
    psid: string;
    isActivated: boolean;
}

export interface UpdateAccountPayload {
    papisid: string;
    psid: string;
    softUpdate: boolean;
}

export function useCookieManager() {
    const auth = useAuthStore();

    const accounts = ref<AccountItem[]>([]);
    const isLoading = ref(false);
    const isSubmitting = ref(false);
    const errorMsg = ref('');

    // Заголовки с ключом: apiv3_ + ключ
    const getHeaders = () => {
        const token = auth.apiKey;
        return {
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json'
        };
    };

    // Надежная генерация Endpoint (гарантирует наличие /api перед путем)
    const getEndpoint = (path: string) => {
        let base = import.meta.env.VITE_PROXY_API_BASE_URL || '';

        if (!base && auth.baseUrl) {
            try {
                base = new URL(auth.baseUrl).origin;
            } catch (e) {
                base = '';
            }
        }

        // Убираем слеш на конце
        base = base.replace(/\/$/, '');

        // Если base уже содержит /api на конце, убираем его, чтобы не было дублей
        if (base.endsWith('/api')) {
            base = base.substring(0, base.length - 4);
        }

        // Возвращаем base + path (path уже должен начинаться с /api)
        return `${base}${path}`;
    };

    async function fetchAccounts() {
        isLoading.value = true;
        errorMsg.value = '';

        try {
            // Строго по Swagger: /api/GoogleAccounts
            const res = await fetch(getEndpoint('/api/GoogleAccounts'), {
                method: 'GET',
                headers: getHeaders()
            });

            if (!res.ok) {
                const text = await res.text();
                throw new Error(`HTTP ${res.status}: ${text}`);
            }

            const data = await res.json();
            accounts.value = data.map((item: any) => ({
                id: item.id,
                email: item.email,
                isActive: item.isActive,
                buildStatus: item.buildStatus ?? item.buildstatus ?? item.status ?? BuildStatus.Pending
            }));
        } catch (e: any) {
            errorMsg.value = 'Fetch failed: ' + e.message;
        } finally {
            isLoading.value = false;
        }
    }

    async function addAccount(payload: AddAccountPayload, onSuccess: () => void) {
        isSubmitting.value = true;
        errorMsg.value = '';

        try {
            const res = await fetch(getEndpoint('/api/GoogleAccounts'), {
                method: 'POST',
                headers: getHeaders(),
                body: JSON.stringify(payload)
            });

            if (!res.ok) {
                const text = await res.text();
                throw new Error(`Failed to add account: ${text}`);
            }

            await fetchAccounts();
            onSuccess();
        } catch (e: any) {
            errorMsg.value = e.message;
        } finally {
            isSubmitting.value = false;
        }
    }

    async function updateCookies(id: number, payload: UpdateAccountPayload, onSuccess: () => void) {
        isSubmitting.value = true;
        errorMsg.value = '';

        try {
            const res = await fetch(getEndpoint(`/api/GoogleAccounts/${id}/cookies`), {
                method: 'PUT',
                headers: getHeaders(),
                body: JSON.stringify(payload)
            });

            if (!res.ok) {
                const text = await res.text();
                throw new Error(`Failed to update cookies: ${text}`);
            }

            await fetchAccounts();
            onSuccess();
        } catch (e: any) {
            errorMsg.value = e.message;
        } finally {
            isSubmitting.value = false;
        }
    }

    async function toggleActive(account: AccountItem) {
        const originalState = account.isActive;
        const newState = !originalState;

        account.isActive = newState;
        const action = newState ? 'activate' : 'deactivate';

        try {
            const res = await fetch(getEndpoint(`/api/GoogleAccounts/${account.id}/${action}`), {
                method: 'POST',
                headers: getHeaders()
            });
            if (!res.ok) throw new Error();
        } catch (e) {
            account.isActive = originalState;
            errorMsg.value = `Failed to ${action} account`;
        }
    }

    async function deleteAccount(id: number) {
        try {
            const res = await fetch(getEndpoint(`/api/GoogleAccounts/${id}`), {
                method: 'DELETE',
                headers: getHeaders()
            });
            if (!res.ok) throw new Error('Delete failed');
            accounts.value = accounts.value.filter(c => c.id !== id);
        } catch (e: any) {
            errorMsg.value = e.message;
        }
    }

    onMounted(() => {
        if (auth.apiKey) {
            fetchAccounts();
        } else {
            errorMsg.value = 'API key is missing. Please configure it in the main settings.';
        }
    });

    return {
        accounts,
        isLoading,
        isSubmitting,
        errorMsg,
        fetchAccounts,
        addAccount,
        updateCookies,
        toggleActive,
        deleteAccount
    };
}