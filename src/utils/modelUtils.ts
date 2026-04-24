// src/utils/modelUtils.ts

export type ThinkingType = 'level' | 'budget' | 'none';

export interface ModelCapabilities {
    supportsThinking: boolean;
    thinkingType: ThinkingType;
}

export interface ThinkingLevelOption {
    value: 'minimal' | 'low' | 'medium' | 'high';
    label: string;
}

// Константа с полным списком уровней, чтобы не дублировать текст в компонентах
export const ALL_THINKING_LEVELS: ThinkingLevelOption[] = [
    { value: 'minimal', label: 'Minimal (Fastest)' },
    { value: 'low', label: 'Low' },
    { value: 'medium', label: 'Medium' },
    { value: 'high', label: 'High (Dynamic, Default)' }
];

/**
 * Возвращает список доступных Thinking Levels для конкретной модели
 * на основе официальной таблицы совместимости.
 */
export function getAllowedThinkingLevels(modelName: string): ThinkingLevelOption[] {
    const model = (modelName || '').toLowerCase();

    // 1. Gemini 3 Flash (Поддерживает ВСЁ)
    if (model.includes('flash')) {
        return ALL_THINKING_LEVELS;
    }

    // 2. Gemini 3.1 Pro (Поддерживает Low, Medium, High)
    // Исключаем 'minimal'
    if (model.includes('3.1') && model.includes('pro')) {
        return ALL_THINKING_LEVELS.filter(l => l.value !== 'minimal');
    }

    // 3. Gemini 3.0 Pro (Поддерживает только Low и High)
    // Исключаем 'minimal' и 'medium'
    if (model.includes('pro')) {
        return ALL_THINKING_LEVELS.filter(l => ['low', 'high'].includes(l.value));
    }

    // Фолбек для неизвестных моделей (на всякий случай даем только High, так как это дефолт)
    return ALL_THINKING_LEVELS.filter(l => l.value === 'high');
}

/**
 * Анализирует название модели и определяет ее возможности.
 */
export function getModelCapabilities(modelName: string): ModelCapabilities {
    if (!modelName) return { supportsThinking: false, thinkingType: 'none' };

    // 1. ЧЁРНЫЙ СПИСОК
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

    // 2. Парсинг версии
    const match = modelName.match(/gemini-(\d+)(?:\.(\d+))?/i);

    if (!match) {
        return { supportsThinking: false, thinkingType: 'none' };
    }

    const major = parseInt(match[1], 10);
    const minor = match[2] ? parseInt(match[2], 10) : 0;

    // 3. ПРАВИЛА ВЕРСИЙ
    // Gemini 3.0 и новее используют thinkingLevel
    if (major >= 3) {
        return { supportsThinking: true, thinkingType: 'level' };
    }
    // Gemini 2.5 использует thinkingBudget
    else if (major === 2 && minor >= 5) {
        return { supportsThinking: true, thinkingType: 'budget' };
    }

    return { supportsThinking: false, thinkingType: 'none' };
}

/**
 * Определяет стоимость страницы PDF в токенах в зависимости от версии модели.
 */
export function getPdfTokensPerPage(modelName: string | undefined): number {
    if (!modelName) return 258; // По умолчанию для старых моделей
    
    const match = modelName.match(/gemini-(\d+)(?:\.(\d+))?/i);
    if (!match) return 258;
    
    const major = parseInt(match[1], 10);
    
    // Для Gemini 3.0+ стоимость 560 токенов
    if (major >= 3) {
        return 560;
    }
    
    // Для 1.5, 2.0, 2.5 стоимость 258 токенов
    return 258;
}

/**
 * Определяет стоимость изображения в токенах в зависимости от версии модели.
 */
export function getImageTokens(modelName: string | undefined): number {
    if (!modelName) return 258; // По умолчанию для старых моделей
    
    const match = modelName.match(/gemini-(\d+)(?:\.(\d+))?/i);
    if (!match) return 258;
    
    const major = parseInt(match[1], 10);
    
    // Для Gemini 3.0+ стоимость 1075 токенов
    if (major >= 3) {
        return 1075;
    }
    
    // Для 1.5, 2.0, 2.5 стоимость 258 токенов
    return 258;
}