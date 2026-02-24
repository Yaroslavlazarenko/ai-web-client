// src/utils/modelUtils.ts

export type ThinkingType = 'level' | 'budget' | 'none';

export interface ModelCapabilities {
    supportsThinking: boolean;
    thinkingType: ThinkingType;
}

/**
 * Анализирует название модели и определяет ее возможности.
 * Учитывает поколение модели и отфильтровывает специализированные версии.
 */
export function getModelCapabilities(modelName: string): ModelCapabilities {
    if (!modelName) return { supportsThinking: false, thinkingType: 'none' };

    // 1. ЧЁРНЫЙ СПИСОК: Модели, которые гарантированно не поддерживают мышление
    const unsupportedKeywords = [
        '-image',      // gemini-3-pro-image-preview, gemini-2.5-flash-image
        'vision',      // старые vision модели
        'embedding',   // модели векторизации
        'aqa',         // Attributed Question Answering
        'audio'        // на случай появления gemini-3-audio и т.д.
    ];

    // Если в названии есть хоть одно слово из списка — отключаем мышление
    if (unsupportedKeywords.some(keyword => modelName.includes(keyword))) {
        return { supportsThinking: false, thinkingType: 'none' };
    }

    // 2. Ищем мажорную и минорную версию: gemini-X.Y
    const match = modelName.match(/gemini-(\d+)(?:\.(\d+))?/i);

    if (!match) {
        // Если это нестандартная модель без номера версии
        return { supportsThinking: false, thinkingType: 'none' };
    }

    const major = parseInt(match[1], 10);
    const minor = match[2] ? parseInt(match[2], 10) : 0;

    // 3. ПРАВИЛА ВЕРСИЙ:
    // Gemini 3.0 и новее используют thinkingLevel
    if (major >= 3) {
        return { supportsThinking: true, thinkingType: 'level' };
    }
    // Gemini 2.5 использует thinkingBudget
    else if (major === 2 && minor >= 5) {
        return { supportsThinking: true, thinkingType: 'budget' };
    }

    // Все что ниже (1.5, 1.0) не поддерживает thinking
    return { supportsThinking: false, thinkingType: 'none' };
}