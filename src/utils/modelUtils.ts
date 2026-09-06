// src/utils/modelUtils.ts
//
// Model-name inference helpers. Gemini exposes capabilities only through the model
// id string, so these functions parse `gemini-MAJOR(.MINOR)` and apply the official
// compatibility tables to derive: whether the model supports extended thinking and
// in which form (`level` for 3.x+, `budget` for 2.5), which thinking levels are
// allowed, and the documented per-image / per-PDF-page token costs.
// (Existing function docstrings below are in Russian; kept as-is per project policy.)

export type ThinkingType = 'level' | 'budget' | 'none';

export interface ModelCapabilities {
    supportsThinking: boolean;
    thinkingType: ThinkingType;
}

export interface ThinkingLevelOption {
    value: 'minimal' | 'low' | 'medium' | 'high';
    label: string;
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
    const model = (modelName || '').toLowerCase();

    // 1. Gemini 3 Flash (supports EVERYTHING)
    if (model.includes('flash')) {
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
 * Analyzes the model name and determines its capabilities.
 */
export function getModelCapabilities(modelName: string): ModelCapabilities {
    if (!modelName) return { supportsThinking: false, thinkingType: 'none' };

    // 1. BLACKLIST
    const unsupportedKeywords = [
        '-image',      // gemini-3-pro-image-preview
        'vision',
        'embedding',
        'aqa',
        'audio'
    ];

    if (unsupportedKeywords.some(keyword => modelName.includes(keyword))) {
        return { supportsThinking: false, thinkingType: 'none' };
    }

    // 2. Version parsing
    const match = modelName.match(/gemini-(\d+)(?:\.(\d+))?/i);

    if (!match) {
        return { supportsThinking: false, thinkingType: 'none' };
    }

    const major = parseInt(match[1], 10);
    const minor = match[2] ? parseInt(match[2], 10) : 0;

    // 3. VERSION RULES
    // Gemini 3.0 and newer use thinkingLevel
    if (major >= 3) {
        return { supportsThinking: true, thinkingType: 'level' };
    }
    // Gemini 2.5 uses thinkingBudget
    else if (major === 2 && minor >= 5) {
        return { supportsThinking: true, thinkingType: 'budget' };
    }

    return { supportsThinking: false, thinkingType: 'none' };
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