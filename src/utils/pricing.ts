// src/utils/pricing.ts

export interface ModelPricing {
    input1M: number;
    input1M_above200k?: number;
    output1M: number;
    output1M_above200k?: number;
    cache1M: number;
    cache1M_above200k?: number;
}

export interface CostBreakdown {
    total: number;
    input: number;
    cache: number; // Отдельное поле для стоимости кэша
    output: number;
    requests?: number;
    inputTokens?: number;
    outputTokens?: number;
    cachedTokens?: number;
}

// Хелпер для получения кастомных цен из LocalStorage (динамическое ценообразование без хардкода)
export function getCustomPricing(): Record<string, ModelPricing> {
    if (typeof window === 'undefined') return {};
    const saved = localStorage.getItem('gemini_custom_model_pricing');
    if (!saved) return {};
    try {
        return JSON.parse(saved);
    } catch (e) {
        console.error("Failed to parse custom pricing", e);
        return {};
    }
}

export function calculateCost(
    modelId: string,
    billedInputTokens: number, // promptTokenCount от API
    outputTokens: number,      // candidatesTokenCount от API
    cachedTokens: number       // cachedContentTokenCount от API
): CostBreakdown {
    const normalizedId = modelId.replace('models/', '').toLowerCase();

    // Ищем тариф в пользовательских ценах из localStorage
    const customPricing = getCustomPricing();
    let pricing: ModelPricing | undefined = undefined;
    
    for (const key in customPricing) {
        if (normalizedId.includes(key.toLowerCase())) {
            pricing = customPricing[key];
            break;
        }
    }

    const uncachedTokens = Math.max(0, billedInputTokens - cachedTokens);

    // Если стоимость модели не задана пользователем, деньги НЕ считаем (возвращаем 0), но токены сохраняем
    if (!pricing) {
        return {
            total: 0,
            input: 0,
            cache: 0,
            output: 0,
            inputTokens: uncachedTokens,
            outputTokens: outputTokens,
            cachedTokens: cachedTokens
        };
    }

    const isOver200k = billedInputTokens > 200000;

    const rateInput = (isOver200k && pricing.input1M_above200k) ? pricing.input1M_above200k : pricing.input1M;
    const rateOutput = (isOver200k && pricing.output1M_above200k) ? pricing.output1M_above200k : pricing.output1M;
    const rateCache = (isOver200k && pricing.cache1M_above200k) ? pricing.cache1M_above200k : pricing.cache1M;

    const costInput = (uncachedTokens / 1_000_000) * rateInput;
    const costCache = (cachedTokens / 1_000_000) * rateCache;
    const costOutput = (outputTokens / 1_000_000) * rateOutput;

    return {
        total: costInput + costCache + costOutput,
        input: costInput,
        cache: costCache,
        output: costOutput,
        inputTokens: uncachedTokens,
        outputTokens: outputTokens,
        cachedTokens: cachedTokens
    };
}