// src/stores/config.ts
//
// Config store — model selection, system prompt, extended-thinking settings, the
// alternate ("alt") model, custom providers, and assorted global toggles (time
// injection, GCS bucket, raw-document mode, cloud-sync mode). Every field auto-saves
// to localStorage via watchers. The model list is cached for 24h. The `chat` store
// watches several of these and mirrors them onto the active session.
import { defineStore } from 'pinia';
import { ref, watch, computed } from 'vue';
import { useAuthStore } from './auth';
import { useMcpStore } from './mcp';
import { fetchAvailableModels } from '../api/gemini';
import { fetchOpenAIModels } from '../api/openai';
import { fetchHermesModels } from '../api/hermes';
import type { GeminiModel } from '../types/chat';

import builtinArtifactsSkill from '../skills/artifacts.md?raw';

// localStorage keys
const LS_SKILLS = 'gemini_skills';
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

// Edge TTS settings
const LS_TTS_VOICE = 'app_tts_voice';
const LS_TTS_LANGUAGE = 'app_tts_language';
const LS_TTS_RATE = 'app_tts_rate';
const LS_TTS_PITCH = 'app_tts_pitch';

/** A skill is a markdown instruction set injected into the system prompt when enabled. */
export interface Skill {
    id: string;
    name: string;
    content: string;
    enabled: boolean;
    builtin?: boolean;
}

/** A user-defined API provider. `models` is a comma-separated list and
 *  `customHeaders` is a JSON string — both are parsed at use sites. Providers are
 *  addressed in model ids as `${id}::${modelName}`. */
export interface CustomProvider {
    id: string;
    name: string;
    type: 'gemini' | 'openai' | 'hermes';
    baseUrl: string;
    apiKey: string;
    models: string; // comma separated list
    customHeaders?: string; // JSON string for additional headers
}

/**
 * Safely parse a custom-headers JSON string into an object.
 */
export function parseCustomHeaders(headersStr?: string): Record<string, string> | undefined {
    if (!headersStr || !headersStr.trim()) return undefined;
    try {
        const parsed = JSON.parse(headersStr);
        if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return undefined;
        return parsed as Record<string, string>;
    } catch {
        return undefined;
    }
}

/**
 * Fetch available model names for a custom provider by dispatching to OpenAI, Gemini, or Hermes API.
 */
export async function fetchModelsForProvider(
    providerType: CustomProvider['type'],
    apiKey: string,
    baseUrl: string,
    headers?: Record<string, string>
): Promise<string[]> {
    if (providerType === 'openai') {
        const models = await fetchOpenAIModels(apiKey, baseUrl, headers);
        return (models || []).filter(Boolean);
    } else if (providerType === 'hermes') {
        const models = await fetchHermesModels(apiKey, baseUrl, headers);
        return (models || []).filter(Boolean);
    } else {
        const models = await fetchAvailableModels(apiKey, baseUrl, headers);
        return (models || [])
            .filter(m => m && m.name)
            .map(m => m.name.replace(/^models\//, ''))
            .filter(Boolean);
    }
}

export const useConfigStore = defineStore('config', () => {
    const auth = useAuthStore();

    // --- STATE ---
    const customProviders = ref<CustomProvider[]>(
        JSON.parse(localStorage.getItem('gemini_custom_providers') || '[]')
    );

    // Auto-sync base Gemini credentials to customProviders so it always displays
    const savedGeminiKey = localStorage.getItem('gemini_api_key');
    if (savedGeminiKey && !customProviders.value.some(p => p.type === 'gemini')) {
        const savedBaseUrl = localStorage.getItem('gemini_base_url') || import.meta.env.VITE_GEMINI_API_BASE_URL || '';
        customProviders.value.unshift({
            id: crypto.randomUUID(),
            name: savedBaseUrl.includes('google') ? 'Google Gemini' : 'Gemini Proxy',
            type: 'gemini',
            baseUrl: savedBaseUrl,
            apiKey: savedGeminiKey,
            models: ''
        });
    }

    watch(customProviders, (val) => {
        localStorage.setItem('gemini_custom_providers', JSON.stringify(val));
    }, { deep: true });

    // --- Skills: markdown instruction sets injected into system prompt ---
    const BUILTIN_ARTIFACTS_SKILL: Skill = {
        id: 'builtin-artifacts',
        name: 'Rich HTML & Artifacts',
        content: builtinArtifactsSkill,
        enabled: true,
        builtin: true,
    };

    const loadSkills = (): Skill[] => {
        try {
            const saved: Skill[] = JSON.parse(localStorage.getItem(LS_SKILLS) || '[]');
            const hasBuiltin = saved.some(s => s.id === BUILTIN_ARTIFACTS_SKILL.id);
            if (!hasBuiltin) saved.unshift({ ...BUILTIN_ARTIFACTS_SKILL });
            return saved.map(s => s.id === BUILTIN_ARTIFACTS_SKILL.id
                ? { ...s, content: builtinArtifactsSkill, builtin: true }
                : s
            );
        } catch { return [{ ...BUILTIN_ARTIFACTS_SKILL }]; }
    };

    const skills = ref<Skill[]>(loadSkills());
    watch(skills, (val) => {
        const toSave = val.map(s => s.builtin ? { id: s.id, name: s.name, enabled: s.enabled, builtin: true, content: '' } : s);
        localStorage.setItem(LS_SKILLS, JSON.stringify(toSave));
    }, { deep: true });

    const enabledSkillsText = computed(() =>
        skills.value
            .filter(s => s.enabled && s.content)
            .map(s => s.content)
            .join('\n\n---\n\n')
    );

    const models = ref<GeminiModel[]>([]);
    const isLoading = ref(false);

    // Load basic settings from localStorage
    const selectedModelId = ref(localStorage.getItem(LS_SELECTED_MODEL) || '');
    const systemPrompt = ref(localStorage.getItem(LS_SYSTEM_PROMPT) || '');
    const includeCurrentTime = ref(localStorage.getItem(LS_INCLUDE_CURRENT_TIME) !== 'false');
    const includeMessageTime = ref(localStorage.getItem(LS_INCLUDE_MESSAGE_TIME) === 'true');

    const cloudSyncMode = ref<'auto'|'manual'>((localStorage.getItem(LS_CLOUD_SYNC_MODE) as any) || 'manual');

    const savedGcs = localStorage.getItem('gemini_use_gcs_bucket');
    const useGcsBucket = ref(savedGcs === null ? false : savedGcs === 'true');
    watch(useGcsBucket, (val) => {
        localStorage.setItem('gemini_use_gcs_bucket', String(val));
        if (!val) rawDocumentMode.value = false;
    });

    const savedRawDoc = localStorage.getItem('gemini_raw_document_mode');
    const rawDocumentMode = ref((savedRawDoc === null ? false : savedRawDoc === 'true') && useGcsBucket.value);
    watch(rawDocumentMode, (val) => localStorage.setItem('gemini_raw_document_mode', String(val)));

    // Model usage statistics: { 'models/gemini-1.5-flash': 12, ... }
    const modelUsageStats = ref<Record<string, number>>(
        JSON.parse(localStorage.getItem(LS_MODEL_USAGE) || '{}')
    );

    watch(cloudSyncMode, (val) =>
        localStorage.setItem(LS_CLOUD_SYNC_MODE, val));

    // Pick a Flash model id from the cache for cheap defaults (title/alt model).
    // Falls back to a hard-coded Flash id if the cache is empty/unparseable.
    const getDynamicFlashFallback = () => {
        const cached = localStorage.getItem('gemini_cached_models');
        if (cached) {
            try {
                const list = JSON.parse(cached);
                const found = list.find((m: any) => m.name.toLowerCase().includes('flash'));
                if (found) return found.name;
            } catch {}
        }
        return 'models/gemini-2.5-flash';
    };

    const titleModelId = ref(localStorage.getItem(LS_TITLE_MODEL) || getDynamicFlashFallback());
    watch(titleModelId, (val) => localStorage.setItem(LS_TITLE_MODEL, val));

    // Alternative model settings
    const LS_ALT_MODEL = 'gemini_alt_model';
    const altModelId = ref(localStorage.getItem(LS_ALT_MODEL) || getDynamicFlashFallback());
    watch(altModelId, (val) => localStorage.setItem(LS_ALT_MODEL, val));

    const LS_ALT_THINKING_LEVEL = 'gemini_alt_thinking_level';
    const altThinkingLevel = ref<'minimal'|'low'|'medium'|'high'>((localStorage.getItem(LS_ALT_THINKING_LEVEL) as any) || 'minimal');
    watch(altThinkingLevel, (val) => localStorage.setItem(LS_ALT_THINKING_LEVEL, val));

    const LS_ALT_THINKING_BUDGET = 'gemini_alt_thinking_budget';
    const altThinkingBudget = ref<number>(Number(localStorage.getItem(LS_ALT_THINKING_BUDGET) || '-1'));
    watch(altThinkingBudget, (val) => localStorage.setItem(LS_ALT_THINKING_BUDGET, String(val)));

    const thinkingLevel = ref<'minimal'|'low'|'medium'|'high'>((localStorage.getItem(LS_THINKING_LEVEL) as any) || 'high');
    const thinkingBudget = ref<number>(Number(localStorage.getItem(LS_THINKING_BUDGET) || '-1'));

    // Edge TTS settings (voice, language, rate/speed, pitch)
    const ttsLanguage = ref(localStorage.getItem(LS_TTS_LANGUAGE) || 'auto');
    const ttsVoice = ref(localStorage.getItem(LS_TTS_VOICE) || 'auto');
    const ttsRate = ref(localStorage.getItem(LS_TTS_RATE) || '+0%');
    const ttsPitch = ref(localStorage.getItem(LS_TTS_PITCH) || '+0Hz');

    watch(ttsLanguage, (val) => localStorage.setItem(LS_TTS_LANGUAGE, val));
    watch(ttsVoice, (val) => localStorage.setItem(LS_TTS_VOICE, val));
    watch(ttsRate, (val) => localStorage.setItem(LS_TTS_RATE, val));
    watch(ttsPitch, (val) => localStorage.setItem(LS_TTS_PITCH, val));

    // Dedicated Tools Server configuration (Tools Backend URL & API Key)
    const LS_TOOLS_BACKEND_URL = 'gemini_tools_backend_url';
    const LS_TOOLS_API_KEY = 'gemini_tools_api_key';

    const toolsBackendUrl = ref(localStorage.getItem(LS_TOOLS_BACKEND_URL) || '');
    const toolsApiKey = ref(localStorage.getItem(LS_TOOLS_API_KEY) || '');

    watch(toolsBackendUrl, (val) => {
        const trimmed = val.trim();
        if (trimmed) localStorage.setItem(LS_TOOLS_BACKEND_URL, trimmed);
        else localStorage.removeItem(LS_TOOLS_BACKEND_URL);
    });

    watch(toolsApiKey, (val) => {
        const trimmed = val.trim();
        if (trimmed) localStorage.setItem(LS_TOOLS_API_KEY, trimmed);
        else localStorage.removeItem(LS_TOOLS_API_KEY);
    });

    const getEffectiveToolsUrl = () => {
        const explicit = toolsBackendUrl.value.trim().replace(/\/+$/, '');
        if (explicit) return explicit;
        const envBase = (import.meta.env.VITE_UTILS_API_BASE_URL || import.meta.env.VITE_YT_API_BASE_URL || '').trim().replace(/\/+$/, '');
        return envBase.replace('0.0.0.0', 'localhost');
    };

    const getEffectiveToolsApiKey = () => {
        const explicit = toolsApiKey.value.trim();
        if (explicit) return explicit;
        return localStorage.getItem('gemini_api_key') || '';
    };

    // Watchers for auto-saving thinking settings
    watch(thinkingLevel, (val) => {
        localStorage.setItem(LS_THINKING_LEVEL, val);
    });

    watch(thinkingBudget, (val) => {
        localStorage.setItem(LS_THINKING_BUDGET, String(val));
    });

    // Initialize the models list from cache
    const cachedModels = localStorage.getItem(LS_MODELS);
    if (cachedModels) {
        try {
            models.value = JSON.parse(cachedModels);
        } catch {
            models.value = [];
        }
    }

    // --- GETTERS (COMPUTED) ---

    /**
     * Returns the list of models sorted by usage frequency.
     * The more frequently used models appear at the top of the list.
     */
    const sortedModels = computed(() => {
        if (models.value.length === 0) return [];

        return [...models.value].sort((a, b) => {
            const usageA = modelUsageStats.value[a.name] || 0;
            const usageB = modelUsageStats.value[b.name] || 0;

            if (usageB !== usageA) {
                return usageB - usageA; // More frequently used ones first
            }
            // If usage is equal, sort by display name (alphabetically)
            return a.displayName.localeCompare(b.displayName);
        });
    });

    // Auto-select the most used/first model if none is selected
    if (!selectedModelId.value && sortedModels.value.length > 0) {
        selectedModelId.value = sortedModels.value[0].name;
    }

    // --- ACTIONS ---

    /**
     * Records a usage of the model (called when sending messages)
     */
    function recordModelUsage(modelId: string) {
        if (!modelId) return;
        modelUsageStats.value[modelId] = (modelUsageStats.value[modelId] || 0) + 1;
    }

    /**
     * Loads the list of available models from the server.
     * @param force if true, ignores the daily cache and forces a request
     */
    async function refreshModels(force = false) {
        if (!auth.apiKey) return;

        const now = Date.now();
        const lastFetch = Number(localStorage.getItem(LS_LAST_FETCH)) || 0;
        const oneDay = 24 * 60 * 60 * 1000;

        // If not forced and less than a day has passed, use the cache
        if (!force && models.value.length > 0 && (now - lastFetch < oneDay)) {
            return;
        }

        isLoading.value = true;
        try {
            // Models list should always be fetched from the normal Google API / configured Base URL,
            // without MCP headers — the /models endpoint is not MCP-aware
            const activeBaseUrl = auth.baseUrl;

            const fetchedModels = await fetchAvailableModels(
                auth.apiKey, 
                activeBaseUrl
            );

            models.value = fetchedModels;

            localStorage.setItem(LS_MODELS, JSON.stringify(fetchedModels));
            localStorage.setItem(LS_LAST_FETCH, String(now));

            // Sync model list into gemini custom provider so card subtitle displays model count
            const geminiProvider = customProviders.value.find(p => p.type === 'gemini');
            if (geminiProvider) {
                geminiProvider.models = fetchedModels
                    .map(m => m?.name?.replace(/^models\//, ''))
                    .filter(Boolean)
                    .join(',');
            }

            if (!selectedModelId.value && fetchedModels.length > 0) {
                const flashModel = fetchedModels.find(m => m?.name?.includes('flash'))?.name;
                selectedModelId.value = flashModel || fetchedModels[0]?.name || '';
            }
        } catch (e) {
            console.error('ConfigStore: Failed to load models', e);
            throw e;
        } finally {
            isLoading.value = false;
        }
    }

    const isRefreshingCustomProviders = ref(false);

    /**
     * Re-fetches available models for a specific custom provider and updates it in place.
     */
    async function refreshCustomProvider(providerId: string): Promise<string[] | undefined> {
        const provider = customProviders.value.find(p => p.id === providerId);
        if (!provider || !provider.baseUrl) return;

        try {
            const headers = parseCustomHeaders(provider.customHeaders);
            const fetchedModels = await fetchModelsForProvider(
                provider.type,
                provider.apiKey,
                provider.baseUrl,
                headers
            );

            if (fetchedModels && fetchedModels.length > 0) {
                provider.models = fetchedModels.join(',');
            }
            return fetchedModels;
        } catch (err) {
            console.warn(`ConfigStore: Failed to refresh models for custom provider "${provider.name}":`, err);
            throw err;
        }
    }

    /**
     * Re-fetches available models for all custom providers in parallel.
     */
    async function refreshCustomProviders(): Promise<void> {
        if (!customProviders.value.length) return;
        isRefreshingCustomProviders.value = true;
        try {
            await Promise.allSettled(
                customProviders.value.map(p => refreshCustomProvider(p.id))
            );
        } finally {
            isRefreshingCustomProviders.value = false;
        }
    }

    /**
     * Re-fetches models for all providers (Gemini + all custom providers).
     */
    async function refreshAllProviders(force = true): Promise<void> {
        await Promise.allSettled([
            refreshModels(force),
            refreshCustomProviders()
        ]);
    }

    // --- WATCHERS (Auto-save) ---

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

    // True when the selected model is an image-generation model (id contains
    // "-image"), which the UI uses to switch into image-output mode.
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
        thinkingLevel,
        thinkingBudget,
        useGcsBucket,
        rawDocumentMode,
        ttsLanguage,
        ttsVoice,
        ttsRate,
        ttsPitch,

        // Tools Server settings
        toolsBackendUrl,
        toolsApiKey,
        getEffectiveToolsUrl,
        getEffectiveToolsApiKey,

        // Skills
        skills,
        enabledSkillsText,

        // Getters
        sortedModels,
        cloudSyncMode,

        // Actions
        refreshModels,
        refreshCustomProvider,
        refreshCustomProviders,
        refreshAllProviders,
        isRefreshingCustomProviders,
        recordModelUsage
    };
});