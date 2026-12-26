// src/utils/modelUtils.ts
//
// Model-name inference helpers. Gemini exposes capabilities only through the model
// id string, so these functions parse `gemini-MAJOR(.MINOR)` and apply the official
// compatibility tables to derive: whether the model supports extended thinking and
// in which form (`level` for 3.x+, `budget` for 2.5), which thinking levels are
// allowed, and the documented per-image / per-PDF-page token costs.
// (Existing function docstrings below are in Russian; kept as-is per project policy.)
import type { CustomProvider } from '../stores/config';
import { isAdaptiveClaudeModel, isBudgetThinkingClaudeModel } from '../api/anthropic';

export type ThinkingType = 'level' | 'budget' | 'none';

export interface ModelCapabilities {
    supportsThinking: boolean;
    thinkingType: ThinkingType;
    isAudioOutput?: boolean;
    isLiveBidi?: boolean;
    isEmbedOnly?: boolean;
}

export interface ThinkingLevelOption {
    value: 'minimal' | 'low' | 'medium' | 'high';
    label: string;
}

export interface ResolvedProviderInfo {
    isCustom: boolean;
    provider: CustomProvider | null;
    providerId: string;
    providerType: 'gemini' | 'openai' | 'hermes' | 'anthropic';
    providerName: string;
    apiKey: string;
    baseUrl: string;
    modelName: string;
    customHeaders: Record<string, string>;
}

/**
 * Resolves the owner provider and connection details for a given model ID.
 * If modelId contains `::` (e.g. `providerId::modelName`), resolves from customProviders.
 * Otherwise, resolves to the default Gemini provider using default credentials.
 */
export function resolveProviderForModel(
    modelId: string | undefined,
    customProviders: CustomProvider[],
    defaultApiKey: string,
    defaultBaseUrl: string
): ResolvedProviderInfo | null {
    if (!modelId) return null;

    if (modelId.includes('::')) {
        const [providerId, rawModelName] = modelId.split('::');
        const provider = customProviders.find(p => p.id === providerId);
        if (!provider) return null;

        let customHeaders: Record<string, string> = {};
        if (provider.customHeaders) {
            try {
                const parsed = JSON.parse(provider.customHeaders);
                if (parsed && typeof parsed === 'object') {
                    customHeaders = parsed;
                }
            } catch (e) {
                console.error("Failed to parse provider custom headers:", e);
            }
        }

        return {
            isCustom: true,
            provider,
            providerId: provider.id,
            providerType: provider.type,
            providerName: provider.name,
            apiKey: provider.apiKey || defaultApiKey || '',
            baseUrl: provider.baseUrl || defaultBaseUrl || '',
            modelName: rawModelName || modelId,
            customHeaders
        };
    }

    // Default built-in Gemini provider
    return {
        isCustom: false,
        provider: null,
        providerId: 'default',
        providerType: 'gemini',
        providerName: 'Google Gemini',
        apiKey: defaultApiKey || '',
        baseUrl: defaultBaseUrl || '',
        modelName: modelId,
        customHeaders: {}
    };
}

// Constant with the full list of levels, to avoid duplicating the text across components
export const ALL_THINKING_LEVELS: ThinkingLevelOption[] = [
    { value: 'minimal', label: 'Minimal (Fastest)' },
    { value: 'low', label: 'Low' },
    { value: 'medium', label: 'Medium' },
    { value: 'high', label: 'High (Dynamic, Default)' }
];

/**
 * Strips provider GUID prefix (e.g. `uuid::modelName` -> `modelName`)
 * and Google `models/` prefix for clean UI display.
 */
export function formatModelDisplayName(modelId?: string): string {
    if (!modelId) return '';
    let clean = modelId;
    if (clean.includes('::')) {
        clean = clean.split('::')[1] || clean;
    }
    return clean.replace(/^models\//, '');
}

/**
 * Returns the list of available Thinking Levels for a specific model
 * based on the official compatibility table.
 */
export function getAllowedThinkingLevels(modelName: string): ThinkingLevelOption[] {
    const cleanName = formatModelDisplayName(modelName);
    const model = (cleanName || '').toLowerCase();

    // Anthropic adaptive Claude models (4.6+ / 5.x) support low, medium, high effort
    if (isAdaptiveClaudeModel(model)) {
        return ALL_THINKING_LEVELS.filter(l => l.value !== 'minimal');
    }

    // 1. Gemini 3 Flash and smart/smartest/fast/fastest/tiered (supports EVERYTHING)
    if (model.includes('flash') || model.includes('smart') || model.includes('fast') || model.includes('tiered')) {
        return ALL_THINKING_LEVELS;
    }

    // 2. Gemini 3.1 Pro (supports Low, Medium, High)
    // Exclude 'minimal'
    if (model.includes('3.1') && model.includes('pro')) {
        return ALL_THINKING_LEVELS.filter(l => l.value !== 'minimal');
    }

    // 3. Gemini 3.0 Pro (supports only Low and High)
    // Exclude 'minimal' and 'medium'
    if (model.includes('pro')) {
        return ALL_THINKING_LEVELS.filter(l => ['low', 'high'].includes(l.value));
    }

    // Fallback for unknown models (to be safe, allow only High, since it's the default)
    return ALL_THINKING_LEVELS.filter(l => l.value === 'high');
}

/**
 * Analyzes the model name and its supported actions to determine its capabilities.
 */
export function getModelCapabilities(modelName: string, supportedActions?: string[]): ModelCapabilities {
    if (!modelName) return { supportsThinking: false, thinkingType: 'none' };

    const cleanName = formatModelDisplayName(modelName);
    const actions = supportedActions || [];
    const isLiveBidi = actions.includes('bidiGenerateContent');
    const isEmbedOnly = actions.length > 0 && actions.every(a => a.includes('embed'));
    const isAudioOutput = actions.some(a => a.includes('speech')) || cleanName.includes('-tts') || cleanName.includes('audio');

    // Models with audio output or embeddings do not support extended thinking
    if (isAudioOutput || isEmbedOnly || isLiveBidi) {
        return {
            supportsThinking: false,
            thinkingType: 'none',
            isAudioOutput,
            isLiveBidi,
            isEmbedOnly
        };
    }

    // Anthropic Claude thinking capabilities
    if (isAdaptiveClaudeModel(cleanName)) {
        return { supportsThinking: true, thinkingType: 'level', isAudioOutput, isLiveBidi, isEmbedOnly };
    }
    if (isBudgetThinkingClaudeModel(cleanName)) {
        return { supportsThinking: true, thinkingType: 'budget', isAudioOutput, isLiveBidi, isEmbedOnly };
    }

    // 1. BLACKLIST
    const unsupportedKeywords = [
        '-image',      // gemini-3-pro-image-preview
        'vision',
        'embedding',
        'aqa',
        'audio'
    ];

    if (unsupportedKeywords.some(keyword => cleanName.includes(keyword))) {
        return { supportsThinking: false, thinkingType: 'none', isAudioOutput, isLiveBidi, isEmbedOnly };
    }

    // 2. Version parsing & virtual tiered models
    const lowerModel = cleanName.toLowerCase();
    if (
        lowerModel.includes('smartest') ||
        lowerModel.includes('smart') ||
        lowerModel.includes('fastest') ||
        lowerModel.includes('fast') ||
        lowerModel.includes('tiered')
    ) {
        return { supportsThinking: true, thinkingType: 'level', isAudioOutput, isLiveBidi, isEmbedOnly };
    }

    const match = cleanName.match(/gemini-(\d+)(?:\.(\d+))?/i);

    if (!match) {
        return { supportsThinking: false, thinkingType: 'none', isAudioOutput, isLiveBidi, isEmbedOnly };
    }

    const major = parseInt(match[1], 10);
    const minor = match[2] ? parseInt(match[2], 10) : 0;

    // 3. VERSION RULES
    // Gemini 3.0 and newer use thinkingLevel
    if (major >= 3) {
        return { supportsThinking: true, thinkingType: 'level', isAudioOutput, isLiveBidi, isEmbedOnly };
    }
    // Gemini 2.5 uses thinkingBudget
    else if (major === 2 && minor >= 5) {
        return { supportsThinking: true, thinkingType: 'budget', isAudioOutput, isLiveBidi, isEmbedOnly };
    }

    return { supportsThinking: false, thinkingType: 'none', isAudioOutput, isLiveBidi, isEmbedOnly };
}

/**
 * Determines the token cost of a PDF page depending on the model version.
 */
export function getPdfTokensPerPage(modelName: string | undefined): number {
    if (!modelName) return 258; // Default for older models
    
    const match = modelName.match(/gemini-(\d+)(?:\.(\d+))?/i);
    if (!match) return 258;
    
    const major = parseInt(match[1], 10);
    
    // For Gemini 3.0+ the cost is 560 tokens
    if (major >= 3) {
        return 560;
    }

    // For 1.5, 2.0, 2.5 the cost is 258 tokens
    return 258;
}

/**
 * Determines the token cost of an image depending on the model version.
 */
export function getImageTokens(modelName: string | undefined): number {
    if (!modelName) return 258; // Default for older models
    
    const match = modelName.match(/gemini-(\d+)(?:\.(\d+))?/i);
    if (!match) return 258;
    
    const major = parseInt(match[1], 10);
    
    // For Gemini 3.0+ the cost is 1075 tokens
    if (major >= 3) {
        return 1075;
    }

    // For 1.5, 2.0, 2.5 the cost is 258 tokens
    return 258;
}