import { defineStore } from 'pinia';
import { ref, watch, computed } from 'vue';
import { useAuthStore } from './auth';
import { useMcpStore } from './mcp';
import { fetchAvailableModels } from '../api/gemini';
import type { GeminiModel } from '../types/chat';

// Ключи для localStorage
const LS_MODELS = 'gemini_cached_models';
const LS_SELECTED_MODEL = 'gemini_selected_model';
const LS_LAST_FETCH = 'gemini_models_last_fetch';
const LS_SYSTEM_PROMPT = 'gemini_system_prompt';
const LS_INCLUDE_CURRENT_TIME = 'gemini_include_current_time';
const LS_INCLUDE_MESSAGE_TIME = 'gemini_include_message_time';
const LS_MODEL_USAGE = 'gemini_model_usage_stats';
const LS_THINKING_LEVEL = 'gemini_thinking_level';
const LS_THINKING_BUDGET = 'gemini_thinking_budget';
const LS_CLOUD_SYNC_MODE = 'gemini_cloud_sync_mode';
const LS_TITLE_MODEL = 'gemini_title_model';

const GROK_MODELS: GeminiModel[] = [
    { name: 'grok-3-fast', displayName: 'Grok 3 (Fast)', description: 'xAI Grok Fast' }
];

export interface CustomProvider {
    id: string;
    name: string;
    type: 'gemini' | 'openai';
    baseUrl: string;
    apiKey: string;
    models: string; // comma separated list
    customHeaders?: string; // JSON string for additional headers
}

export const useConfigStore = defineStore('config', () => {
    const auth = useAuthStore();

    // --- СОСТОЯНИЕ (STATE) ---
    const customProviders = ref<CustomProvider[]>(
        JSON.parse(localStorage.getItem('gemini_custom_providers') || '[]')
    );
    watch(customProviders, (val) => {
        localStorage.setItem('gemini_custom_providers', JSON.stringify(val));
    }, { deep: true });

    const models = ref<GeminiModel[]>([]);
    const isLoading = ref(false);

    // Загрузка базовых настроек из LS
    const selectedModelId = ref(localStorage.getItem(LS_SELECTED_MODEL) || '');
    const systemPrompt = ref(localStorage.getItem(LS_SYSTEM_PROMPT) || '');
    const includeCurrentTime = ref(localStorage.getItem(LS_INCLUDE_CURRENT_TIME) !== 'false');
    const includeMessageTime = ref(localStorage.getItem(LS_INCLUDE_MESSAGE_TIME) === 'true');

    const cloudSyncMode = ref<'auto'|'manual'>((localStorage.getItem(LS_CLOUD_SYNC_MODE) as any) || 'manual');

    const savedGcs = localStorage.getItem('gemini_use_gcs_bucket');
    const useGcsBucket = ref(savedGcs === null ? true : savedGcs === 'true');
    watch(useGcsBucket, (val) => {
        localStorage.setItem('gemini_use_gcs_bucket', String(val));
        if (!val) rawDocumentMode.value = false;
    });

    const savedRawDoc = localStorage.getItem('gemini_raw_document_mode');
    const rawDocumentMode = ref((savedRawDoc === null ? false : savedRawDoc === 'true') && useGcsBucket.value);
    watch(rawDocumentMode, (val) => localStorage.setItem('gemini_raw_document_mode', String(val)));

    // Статистика использования моделей: { 'models/gemini-1.5-flash': 12, ... }
    const modelUsageStats = ref<Record<string, number>>(
        JSON.parse(localStorage.getItem(LS_MODEL_USAGE) || '{}')
    );

    watch(cloudSyncMode, (val) =>
        localStorage.setItem(LS_CLOUD_SYNC_MODE, val));

    const titleModelId = ref(localStorage.getItem(LS_TITLE_MODEL) || 'models/gemini-2.5-flash');
    watch(titleModelId, (val) => localStorage.setItem(LS_TITLE_MODEL, val));

    // Alternative model settings
    const LS_ALT_MODEL = 'gemini_alt_model';
    const altModelId = ref(localStorage.getItem(LS_ALT_MODEL) || 'models/gemini-3.1-flash-lite-preview');
    watch(altModelId, (val) => localStorage.setItem(LS_ALT_MODEL, val));

    const LS_ALT_THINKING_LEVEL = 'gemini_alt_thinking_level';
    const altThinkingLevel = ref<'minimal'|'low'|'medium'|'high'>((localStorage.getItem(LS_ALT_THINKING_LEVEL) as any) || 'minimal');
    watch(altThinkingLevel, (val) => localStorage.setItem(LS_ALT_THINKING_LEVEL, val));

    const LS_ALT_THINKING_BUDGET = 'gemini_alt_thinking_budget';
    const altThinkingBudget = ref<number>(Number(localStorage.getItem(LS_ALT_THINKING_BUDGET) || '-1'));
    watch(altThinkingBudget, (val) => localStorage.setItem(LS_ALT_THINKING_BUDGET, String(val)));

    const thinkingLevel = ref<'minimal'|'low'|'medium'|'high'>((localStorage.getItem(LS_THINKING_LEVEL) as any) || 'high');
    const thinkingBudget = ref<number>(Number(localStorage.getItem(LS_THINKING_BUDGET) || '-1'));

    // 3. Добавьте watchers для автосохранения:
    watch(thinkingLevel, (val) => {
        localStorage.setItem(LS_THINKING_LEVEL, val);
    });

    watch(thinkingBudget, (val) => {
        localStorage.setItem(LS_THINKING_BUDGET, String(val));
    });

    // Инициализация списка моделей из кэша
    const cachedModels = localStorage.getItem(LS_MODELS);
    if (cachedModels) {
        try {
            models.value = JSON.parse(cachedModels);
        } catch {
            models.value = [];
        }
    }

    // --- ГЕТТЕРЫ (COMPUTED) ---

    /**
     * Возвращает список моделей, отсортированный по частоте использования.
     * Модели, которые использовались чаще, будут вверху списка.
     */
    const sortedModels = computed(() => {
        if (models.value.length === 0) return [];

        return [...models.value].sort((a, b) => {
            const usageA = modelUsageStats.value[a.name] || 0;
            const usageB = modelUsageStats.value[b.name] || 0;

            if (usageB !== usageA) {
                return usageB - usageA; // Сначала те, что чаще используются
            }
            // Если частота равна, сортируем по отображаемому имени (алфавит)
            return a.displayName.localeCompare(b.displayName);
        });
    });

    // Auto-select the most used/first model if none is selected
    if (!selectedModelId.value && sortedModels.value.length > 0) {
        selectedModelId.value = sortedModels.value[0].name;
    }

    // --- МЕТОДЫ (ACTIONS) ---

    /**
     * Засчитывает использование модели (вызывается при отправке сообщений)
     */
    function recordModelUsage(modelId: string) {
        if (!modelId) return;
        modelUsageStats.value[modelId] = (modelUsageStats.value[modelId] || 0) + 1;
    }

    /**
     * Загрузка списка доступных моделей с сервера
     * @param force если true, игнорирует суточный кэш и делает запрос
     */
    async function refreshModels(force = false) {
        if (!auth.apiKey) return;

        const now = Date.now();
        const lastFetch = Number(localStorage.getItem(LS_LAST_FETCH)) || 0;
        const oneDay = 24 * 60 * 60 * 1000;

        // Если не форсировано и прошло меньше суток - используем кэш
        if (!force && models.value.length > 0 && (now - lastFetch < oneDay)) {
            return;
        }

        isLoading.value = true;
        try {
            // Models list should always be fetched from the normal Google API / configured Base URL, 
            // bypassing the MCP proxy since MCP doesn't implement /models
            const activeBaseUrl = auth.baseUrl;

            const fetchedModels = await fetchAvailableModels(
                auth.apiKey, 
                activeBaseUrl
            );

            // --- НОВОЕ: Подмешиваем Grok модели в конец списка ---
            const combinedModels = [...fetchedModels, ...GROK_MODELS];
            models.value = combinedModels;

            localStorage.setItem(LS_MODELS, JSON.stringify(combinedModels));
            localStorage.setItem(LS_LAST_FETCH, now.toString());

            if (!selectedModelId.value && fetchedModels.length > 0) {
                const flashModel = fetchedModels.find(m => m.name.includes('flash'))?.name;
                selectedModelId.value = flashModel || fetchedModels[0].name;
            }
        } catch (e) {
            console.error('ConfigStore: Failed to load models', e);
            throw e;
        } finally {
            isLoading.value = false;
        }
    }

    // --- WATCHERS (Автосохранение) ---

    watch(selectedModelId, (val) => {
        localStorage.setItem(LS_SELECTED_MODEL, val);
    });

    watch(systemPrompt, (val) => {
        localStorage.setItem(LS_SYSTEM_PROMPT, val);
    });

    watch(includeCurrentTime, (val) => {
        localStorage.setItem(LS_INCLUDE_CURRENT_TIME, String(val));
    });

    watch(includeMessageTime, (val) => {
        localStorage.setItem(LS_INCLUDE_MESSAGE_TIME, String(val));
    });

    watch(modelUsageStats, (val) => {
        localStorage.setItem(LS_MODEL_USAGE, JSON.stringify(val));
    }, { deep: true });

    const useGrokSearch = ref(localStorage.getItem('gemini_use_grok_search') === 'true');
    const grokModel = ref(localStorage.getItem('gemini_grok_model') || 'grok-3-fast');

    watch(useGrokSearch, (val) => localStorage.setItem('gemini_use_grok_search', String(val)));
    watch(grokModel, (val) => localStorage.setItem('gemini_grok_model', val));


    const isBanana = computed(() => {
        const id = selectedModelId.value.toLowerCase();
        return id.includes('-image');
    });

    return {
        // State
        models,
        customProviders,
        selectedModelId,
        isBanana,
        systemPrompt,
        includeCurrentTime,
        includeMessageTime,
        isLoading,
        titleModelId,
        altModelId,
        altThinkingLevel,
        altThinkingBudget,
        modelUsageStats,
        thinkingLevel,     // <--- ДОБАВИТЬ
        thinkingBudget,
        useGcsBucket,
        rawDocumentMode,

        useGrokSearch,
        grokModel,

        // Getters
        sortedModels,
        cloudSyncMode,

        // Actions
        refreshModels,
        recordModelUsage
    };
});