// src/utils/pricing.ts
//
// Cost calculation. Prices are not hard-coded — the user supplies per-model rates
// (USD per 1M tokens) via the Stats view, stored in localStorage. Input, output and
// cached tokens are billed separately, with an optional higher tier above 200k input
// tokens. The `stats` store consumes these CostBreakdown values.

/** Per-model rates in USD per 1,000,000 tokens. The `_above200k` variants apply the
 *  volume tier once billed input exceeds 200k tokens. */
export interface ModelPricing {
    input1M: number;
    input1M_above200k?: number;
    output1M: number;
    output1M_above200k?: number;
    cache1M: number;
    cache1M_above200k?: number;
}

/** The cost of a single call (USD), plus the raw token counts that produced it so
 *  totals can be recomputed if pricing changes. */
export interface CostBreakdown {
    total: number;
    input: number;
    cache: number; // separate cache-cost field (cached tokens are billed cheaper than fresh input)
    output: number;
    requests?: number;
    inputTokens?: number;
    outputTokens?: number;
    cachedTokens?: number;
}

/** Read user-defined per-model pricing from localStorage. Returns `{}` if unset or
 *  unparseable (and outside a browser context). */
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

/**
 * Compute the USD cost of one API call. The model is matched against custom-pricing
 * keys by substring on the normalized id. If no rate is configured the cost is `0`
 * but the token counts are still returned (so the call is logged and can be priced
 * later via `stats.recalculateAllStats()`). Cached tokens are billed at the cache
 * rate and excluded from the fresh-input count.
 *
 * @param billedInputTokens API `promptTokenCount` (includes cached).
 * @param outputTokens      API `candidatesTokenCount`.
 * @param cachedTokens      API `cachedContentTokenCount`.
 */
export function calculateCost(
    modelId: string,
    billedInputTokens: number, // promptTokenCount from the API
    outputTokens: number,      // candidatesTokenCount from the API
    cachedTokens: number       // cachedContentTokenCount from the API
): CostBreakdown {
    const rawModelId = modelId.includes('::') ? (modelId.split('::')[1] || modelId) : modelId;
    const normalizedId = rawModelId.replace('models/', '').toLowerCase();

    // Look up the rate in the user-defined prices from localStorage
    const customPricing = getCustomPricing();
    let pricing: ModelPricing | undefined = undefined;
    
    for (const key in customPricing) {
        if (normalizedId.includes(key.toLowerCase())) {
            pricing = customPricing[key];
            break;
        }
    }

    const uncachedTokens = Math.max(0, billedInputTokens - cachedTokens);

    // If the user hasn't set a price for this model, don't compute cost (return 0) but still keep the token counts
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