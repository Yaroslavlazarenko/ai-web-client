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
    output: number;
}

// Данные из официальных прайс-листов (за 1 млн токенов)
export const MODEL_PRICING: Record<string, ModelPricing> = {
    'gemini-2.5-flash': {
        input1M: 0.30, output1M: 2.50, cache1M: 0.03
    },
    'gemini-2.5-pro': {
        input1M: 1.25, input1M_above200k: 2.50,
        output1M: 10.00, output1M_above200k: 15.00,
        cache1M: 0.125, cache1M_above200k: 0.25
    },
    'gemini-3.1-flash-lite-preview': {
        input1M: 0.25, output1M: 1.50, cache1M: 0.025
    },
    'gemini-3.1-pro-preview': {
        input1M: 2.00, input1M_above200k: 4.00,
        output1M: 12.00, output1M_above200k: 18.00,
        cache1M: 0.20, cache1M_above200k: 0.40
    },
    'gemini-3-flash-preview': {
        input1M: 0.50, output1M: 3.00, cache1M: 0.05
    }
};

export function calculateCost(
    modelId: string,
    billedInputTokens: number,
    newUserTokens: number, // <--- Теперь мы принимаем размер НОВОГО куска текста
    outputTokens: number
): CostBreakdown {
    if (modelId.startsWith('grok-')) {
        return { total: 0, input: 0, output: 0 };
    }

    const normalizedId = modelId.replace('models/', '').toLowerCase();

    let pricing = MODEL_PRICING['gemini-2.5-flash'];
    for (const key in MODEL_PRICING) {
        if (normalizedId.includes(key)) {
            pricing = MODEL_PRICING[key];
            break;
        }
    }

    const isOver200k = billedInputTokens > 200000;

    const rateInput = (isOver200k && pricing.input1M_above200k) ? pricing.input1M_above200k : pricing.input1M;
    const rateOutput = (isOver200k && pricing.output1M_above200k) ? pricing.output1M_above200k : pricing.output1M;
    const rateCache = (isOver200k && pricing.cache1M_above200k) ? pricing.cache1M_above200k : pricing.cache1M;

    // --- НОВАЯ СУПЕР-ТОЧНАЯ ЛОГИКА ---
    // Новые токены = То, что юзер только что написал + результаты поиска (если есть)
    // Важно: мы не можем иметь "новых" токенов больше, чем весь инпут в принципе.
    let uncachedTokens = Math.min(newUserTokens, billedInputTokens);

    // Всё остальное (предыдущая история) считается закэшированным
    let cachedTokens = Math.max(0, billedInputTokens - uncachedTokens);

    // Но кэш у Гугла работает только если токенов больше 32k.
    // Если история меньше 32k, она тарифицируется по полному тарифу Input.
    if (cachedTokens < 32768) {
        uncachedTokens += cachedTokens;
        cachedTokens = 0;
    }

    const costInput = (uncachedTokens / 1_000_000) * rateInput;
    const costCache = (cachedTokens / 1_000_000) * rateCache;
    const costOutput = (outputTokens / 1_000_000) * rateOutput;

    return {
        total: costInput + costCache + costOutput,
        input: costInput + costCache,
        output: costOutput
    };
}