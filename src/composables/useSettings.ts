import { ref, onMounted, watch } from 'vue';
import { fetchAvailableModels } from '../api/gemini';
import type { GeminiModel } from '../types/chat';

const LS_KEY = 'gemini_api_key';
const LS_BASE_URL = 'gemini_base_url';
const LS_MODELS = 'gemini_cached_models';
const LS_SELECTED_MODEL = 'gemini_selected_model';
const LS_LAST_FETCH = 'gemini_models_last_fetch';

export function useSettings() {
    const apiKey = ref(localStorage.getItem(LS_KEY) || '');
    const baseUrl = ref(localStorage.getItem(LS_BASE_URL) || 'https://generativelanguage.googleapis.com');
    const availableModels = ref<GeminiModel[]>([]);
    const currentModel = ref(localStorage.getItem(LS_SELECTED_MODEL) || '');
    const isModelsLoading = ref(false);
    const showAuthModal = ref(!apiKey.value);

    const saveSettings = (key: string, url: string) => {
        apiKey.value = key;
        baseUrl.value = url;
        localStorage.setItem(LS_KEY, key);
        localStorage.setItem(LS_BASE_URL, url);
        refreshModels(true);
    };

    const refreshModels = async (force = false) => {
        if (!apiKey.value) return;

        const now = Date.now();
        const lastFetch = Number(localStorage.getItem(LS_LAST_FETCH)) || 0;
        const oneDay = 24 * 60 * 60 * 1000;

        if (!force && now - lastFetch < oneDay && availableModels.value.length > 0) {
            return;
        }

        isModelsLoading.value = true;
        try {
            const models = await fetchAvailableModels(apiKey.value, baseUrl.value);
            availableModels.value = models;
            localStorage.setItem(LS_MODELS, JSON.stringify(models));
            localStorage.setItem(LS_LAST_FETCH, now.toString());

            if (!currentModel.value && models.length > 0) {
                currentModel.value = models.find(m => m.name.includes('flash'))?.name || models[0].name;
            }
            showAuthModal.value = false;
        } catch (e) {
            console.error('Fetch error', e);
            if (availableModels.value.length === 0) showAuthModal.value = true;
        } finally {
            isModelsLoading.value = false;
        }
    };

    const resetAll = () => {
        localStorage.clear();
        window.location.reload();
    };

    // Инициализация кэша
    onMounted(() => {
        const cached = localStorage.getItem(LS_MODELS);
        if (cached) {
            try {
                availableModels.value = JSON.parse(cached);
            } catch (e) { /* ignore */ }
        }
        refreshModels();
    });

    // Авто-сохранение выбранной модели
    watch(currentModel, (val) => localStorage.setItem(LS_SELECTED_MODEL, val));

    return {
        apiKey, baseUrl, availableModels, currentModel,
        isModelsLoading, showAuthModal,
        saveSettings, resetAll
    };
}