import { defineStore } from 'pinia';
import { ref, watch } from 'vue';
import { useAuthStore } from './auth';
import { fetchAvailableModels } from '../api/gemini';
import type { GeminiModel } from '../types/chat';

const LS_MODELS = 'gemini_cached_models';
const LS_SELECTED_MODEL = 'gemini_selected_model';
const LS_LAST_FETCH = 'gemini_models_last_fetch';
const LS_SYSTEM_PROMPT = 'gemini_system_prompt';

export const useConfigStore = defineStore('config', () => {
    const auth = useAuthStore();

    // Состояние
    const models = ref<GeminiModel[]>([]);
    const selectedModelId = ref(localStorage.getItem(LS_SELECTED_MODEL) || '');
    const systemPrompt = ref(localStorage.getItem(LS_SYSTEM_PROMPT) || '');
    const isLoading = ref(false);

    // Инициализация из кэша
    const cached = localStorage.getItem(LS_MODELS);
    if (cached) {
        try { models.value = JSON.parse(cached); } catch { models.value = []; }
    }

    /**
     * Загрузка моделей с проверкой времени последнего обновления
     * @param force если true, игнорирует кэш и делает запрос
     */
    async function refreshModels(force = false) {
        if (!auth.apiKey) return;

        const now = Date.now();
        const lastFetch = Number(localStorage.getItem(LS_LAST_FETCH)) || 0;
        const oneDay = 24 * 60 * 60 * 1000;

        // Если не форсировано и прошло меньше суток - не делаем запрос
        if (!force && models.value.length > 0 && (now - lastFetch < oneDay)) {
            return;
        }

        isLoading.value = true;
        try {
            const fetchedModels = await fetchAvailableModels(auth.apiKey, auth.baseUrl);
            models.value = fetchedModels;

            localStorage.setItem(LS_MODELS, JSON.stringify(fetchedModels));
            localStorage.setItem(LS_LAST_FETCH, now.toString());

            // Выбор модели по умолчанию (предпочитаем flash)
            if (!selectedModelId.value && fetchedModels.length > 0) {
                const defaultModel = fetchedModels.find(m => m.name.includes('flash'))?.name || fetchedModels[0].name;
                selectedModelId.value = defaultModel;
            }
        } catch (e) {
            console.error('ConfigStore: Failed to load models', e);
            throw e; // Пробрасываем для обработки в UI (например, в модалке)
        } finally {
            isLoading.value = false;
        }
    }

    // Авто-сохранение настроек
    watch(selectedModelId, (val) => localStorage.setItem(LS_SELECTED_MODEL, val));
    watch(systemPrompt, (val) => localStorage.setItem(LS_SYSTEM_PROMPT, val));

    return {
        models,
        selectedModelId,
        systemPrompt,
        isLoading,
        refreshModels
    };
});