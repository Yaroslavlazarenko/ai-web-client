// useYoutubeApi — fetch YouTube subtitles through the utils backend: list available
// caption languages (both manual and auto-generated), download a track as text (deriving
// the filename from the Content-Disposition header), check a URL's MIME type, and trigger
// a server-side library refresh. The endpoint comes from VITE_UTILS_API_BASE_URL.
// src/composables/useYoutubeApi.ts
import { ref } from 'vue';
import { useAuthStore } from '../stores/auth';
import { useConfigStore } from '../stores/config';

export interface YoutubeLanguage {
    code: string;
    name: string;
    description: string;
}

export function useYoutubeApi() {
    const auth = useAuthStore();
    const config = useConfigStore();

    const getApiBase = () => config.getEffectiveToolsUrl();
    const getHeaders = () => ({
        'X-API-Key': config.getEffectiveToolsApiKey()
    });

    const isLoadingLangs = ref(false);
    const isFetchingText = ref(false);
    const isUpdating = ref(false);
    const errorMsg = ref('');

    // Fetch the list of available languages
    const fetchLanguages = async (url: string): Promise<YoutubeLanguage[]> => {
        const API_BASE = getApiBase();
        const apiKey = config.getEffectiveToolsApiKey();
        if (!API_BASE || !apiKey) {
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

            // Manual subtitles
            if (data.manual_subtitles) {
                data.manual_subtitles.forEach((s: any) => {
                    langs.push({ code: s.code, name: s.name, description: 'Manual (Creator)' });
                });
            }

            // Auto-generated subtitles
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

    // Download the subtitle text itself
    const getSubtitlesText = async (url: string, langCode: string) => {
        const API_BASE = getApiBase();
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

            // Try to extract the filename sent by the backend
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

    // Trigger a server-side library update
    const updateServerLib = async () => {
        const API_BASE = getApiBase();
        if (!API_BASE) {
            errorMsg.value = 'API configuration is missing';
            return false;
        }
        isUpdating.value = true;
        errorMsg.value = '';

        try {
            const res = await fetch(`${API_BASE}/update`, {
                method: 'POST',
                headers: getHeaders()
            });

            if (!res.ok) {
                const errData = await res.json().catch(() => ({}));
                throw new Error(errData.detail || 'Update failed');
            }
            return true;
        } catch (e: any) {
            errorMsg.value = e.message;
            return false;
        } finally {
            isUpdating.value = false;
        }
    };

    const checkMimeType = async (url: string): Promise<string | null> => {
        const API_BASE = getApiBase();
        if (!API_BASE) throw new Error('API configuration is missing');
        try {
            // Use the correct /get-mime-type path
            const res = await fetch(`${API_BASE}/get-mime-type?url=${encodeURIComponent(url)}`, {
                headers: getHeaders() // getHeaders already sends X-API-Key, which the backend's verify_api_key expects
            });

            if (!res.ok) {
                const errData = await res.json().catch(() => ({}));
                throw new Error(errData.detail || errData.error || `HTTP Error ${res.status}`);
            }

            const data = await res.json();
            // Return the mime_type field from the JSON response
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