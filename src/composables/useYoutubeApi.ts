// src/composables/useYoutubeApi.ts
import { ref } from 'vue';
import { useAuthStore } from '../stores/auth';

export interface YoutubeLanguage {
    code: string;
    name: string;
    description: string;
}

export function useYoutubeApi() {
    const auth = useAuthStore();

    // Берем URL из .env. Если вдруг забыли добавить, пробуем сгенерировать из Proxy URL
    const API_BASE = import.meta.env.VITE_YT_API_BASE_URL ||
        import.meta.env.VITE_PROXY_API_BASE_URL?.replace('/api', '/api-yt');

    const getHeaders = () => ({
        'X-API-Key': auth.apiKey // Берем ваш основной ключ из хранилища
    });

    const isLoadingLangs = ref(false);
    const isFetchingText = ref(false);
    const isUpdating = ref(false);
    const errorMsg = ref('');

    // Получить список доступных языков
    const fetchLanguages = async (url: string): Promise<YoutubeLanguage[]> => {
        if (!API_BASE || !auth.apiKey) {
            errorMsg.value = 'API configuration is missing';
            return [];
        }

        isLoadingLangs.value = true;
        errorMsg.value = '';

        try {
            const res = await fetch(`${API_BASE}/list-subtitles?url=${encodeURIComponent(url)}`, {
                headers: getHeaders()
            });

            if (!res.ok) {
                const errData = await res.json().catch(() => ({}));
                throw new Error(errData.detail || `HTTP Error ${res.status}`);
            }

            const data = await res.json();

            const langs: YoutubeLanguage[] = [];

            // Ручные сабы
            if (data.manual_subtitles) {
                data.manual_subtitles.forEach((s: any) => {
                    langs.push({ code: s.code, name: s.name, description: 'Manual (Creator)' });
                });
            }

            // Автоматические сабы
            if (data.automatic_captions) {
                data.automatic_captions.forEach((s: any) => {
                    langs.push({ code: s.code, name: s.name, description: 'Auto-generated' });
                });
            }

            return langs;
        } catch (e: any) {
            errorMsg.value = e.message;
            return [];
        } finally {
            isLoadingLangs.value = false;
        }
    };

    // Скачать сам текст
    const getSubtitlesText = async (url: string, langCode: string) => {
        isFetchingText.value = true;
        errorMsg.value = '';

        try {
            const res = await fetch(`${API_BASE}/get-subtitles?url=${encodeURIComponent(url)}&lang=${langCode}`, {
                headers: getHeaders()
            });

            if (!res.ok) {
                const errData = await res.json().catch(() => ({}));
                throw new Error(errData.detail || 'Failed to download subtitles');
            }

            const text = await res.text();

            // Пытаемся вытащить имя файла, которое прислал бэк
            const contentDisposition = res.headers.get('Content-Disposition');
            let filename = 'youtube_subs';
            if (contentDisposition) {
                const match = contentDisposition.match(/filename="(.+)"/);
                if (match && match.length === 2) {
                    filename = match[1].replace('.txt', '');
                }
            }

            return { text, filename };
        } catch (e: any) {
            errorMsg.value = e.message;
            return null;
        } finally {
            isFetchingText.value = false;
        }
    };

    // Обновить библиотеку на сервере
    const updateServerLib = async () => {
        isUpdating.value = true;
        errorMsg.value = '';

        try {
            const res = await fetch(`${API_BASE}/update`, {
                method: 'POST',
                headers: getHeaders()
            });

            if (!res.ok) throw new Error('Update failed');
            return true;
        } catch (e: any) {
            errorMsg.value = e.message;
            return false;
        } finally {
            isUpdating.value = false;
        }
    };

    const checkMimeType = async (url: string): Promise<string | null> => {
        if (!API_BASE) throw new Error('API configuration is missing');
        try {
            // Указываем правильный путь /get-mime-type
            const res = await fetch(`${API_BASE}/get-mime-type?url=${encodeURIComponent(url)}`, {
                headers: getHeaders() // Функция getHeaders уже передает X-API-Key, который ждет ваш verify_api_key
            });

            if (!res.ok) {
                const errData = await res.json().catch(() => ({}));
                throw new Error(errData.detail || errData.error || `HTTP Error ${res.status}`);
            }

            const data = await res.json();
            // Возвращаем именно поле mime_type из вашего JSON-ответа
            return data.mime_type;
        } catch (e: any) {
            throw e;
        }
    };

    return {
        isLoadingLangs,
        isFetchingText,
        isUpdating,
        errorMsg,
        fetchLanguages,
        getSubtitlesText,
        updateServerLib,
        checkMimeType
    };
}