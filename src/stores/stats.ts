// src/stores/stats.ts
//
// Stats store — aggregates API spend and token usage into a running global total and
// per-day, per-model breakdowns, persisted as one JSON blob in localStorage. The
// `chat` store calls `addCost` after each generation. Because raw token counts are
// stored alongside the computed USD, totals can be recomputed when the user edits
// pricing (`recalculateAllStats`).
import { defineStore } from 'pinia';
import { ref, watch } from 'vue';
import { calculateCost } from '../utils/pricing';

/** USD cost + token counts for one bucket (global, a day, or a model within a day). */
export interface CostBreakdown {
    total: number;
    input: number;
    cache: number; // separate field for the cache cost
    output: number;
    requests?: number; // request counter
    inputTokens?: number;
    outputTokens?: number;
    cachedTokens?: number;
}

export interface DailyStat extends CostBreakdown {
    models: Record<string, CostBreakdown>;
}

export const useStatsStore = defineStore('stats', () => {
    const LS_KEY = 'gemini_global_cost_stats';

    const totalSaved = ref<CostBreakdown>({ 
        total: 0, 
        input: 0, 
        cache: 0,
        output: 0, 
        requests: 0,
        inputTokens: 0,
        outputTokens: 0,
        cachedTokens: 0
    });
    const dailyStats = ref<Record<string, DailyStat>>({});

    // Load from localStorage
    const saved = localStorage.getItem(LS_KEY);
    if (saved) {
        try {
            const parsed = JSON.parse(saved);
            if (parsed.totalSaved) totalSaved.value = parsed.totalSaved;
            if (parsed.dailyStats) dailyStats.value = parsed.dailyStats;
        } catch (e) {
            console.error("Failed to parse stats", e);
        }
    }

    // Auto-save on any change
    watch([totalSaved, dailyStats], () => {
        localStorage.setItem(LS_KEY, JSON.stringify({
            totalSaved: totalSaved.value,
            dailyStats: dailyStats.value
        }));
    }, { deep: true });

    /** Record the cost of one call into three buckets at once: the global total,
     *  today's bucket (keyed by *local* YYYY-MM-DD), and that day's per-model entry.
     *  Increments the request counter on each call. */
    function addCost(modelId: string, cost: CostBreakdown) {
        // 1. Add to the global counters
        totalSaved.value.total += cost.total;
        totalSaved.value.input += cost.input;
        totalSaved.value.cache = (totalSaved.value.cache || 0) + (cost.cache || 0);
        totalSaved.value.output += cost.output;
        totalSaved.value.requests = (totalSaved.value.requests || 0) + 1; // request counter
        totalSaved.value.inputTokens = (totalSaved.value.inputTokens || 0) + (cost.inputTokens || 0);
        totalSaved.value.outputTokens = (totalSaved.value.outputTokens || 0) + (cost.outputTokens || 0);
        totalSaved.value.cachedTokens = (totalSaved.value.cachedTokens || 0) + (cost.cachedTokens || 0);

        // 2. Get the local date as YYYY-MM-DD
        const date = new Date();
        const offset = date.getTimezoneOffset() * 60000;
        const today = (new Date(date.getTime() - offset)).toISOString().split('T')[0];

        // 3. Initialize today's bucket if it doesn't exist yet
        if (!dailyStats.value[today]) {
            dailyStats.value[today] = { 
                total: 0, 
                input: 0, 
                cache: 0,
                output: 0, 
                requests: 0, 
                inputTokens: 0,
                outputTokens: 0,
                cachedTokens: 0,
                models: {} 
            };
        }

        const dayObj = dailyStats.value[today];
        dayObj.total += cost.total;
        dayObj.input += cost.input;
        dayObj.cache = (dayObj.cache || 0) + (cost.cache || 0);
        dayObj.output += cost.output;
        dayObj.requests = (dayObj.requests || 0) + 1; // per-day request counter
        dayObj.inputTokens = (dayObj.inputTokens || 0) + (cost.inputTokens || 0);
        dayObj.outputTokens = (dayObj.outputTokens || 0) + (cost.outputTokens || 0);
        dayObj.cachedTokens = (dayObj.cachedTokens || 0) + (cost.cachedTokens || 0);

        // 4. Add to the specific model's bucket within this day
        const cleanModelId = (modelId.includes('::') ? modelId.split('::')[1] : modelId).replace('models/', '');
        if (!dayObj.models[cleanModelId]) {
            dayObj.models[cleanModelId] = { 
                total: 0, 
                input: 0, 
                cache: 0,
                output: 0, 
                requests: 0,
                inputTokens: 0,
                outputTokens: 0,
                cachedTokens: 0
            };
        }

        const modelObj = dayObj.models[cleanModelId];
        modelObj.total += cost.total;
        modelObj.input += cost.input;
        modelObj.cache = (modelObj.cache || 0) + (cost.cache || 0);
        modelObj.output += cost.output;
        modelObj.requests = (modelObj.requests || 0) + 1;
        modelObj.inputTokens = (modelObj.inputTokens || 0) + (cost.inputTokens || 0);
        modelObj.outputTokens = (modelObj.outputTokens || 0) + (cost.outputTokens || 0);
        modelObj.cachedTokens = (modelObj.cachedTokens || 0) + (cost.cachedTokens || 0);
    }

    /** Recompute every day/model USD figure from the stored token counts using the
     *  current pricing table (call after the user edits pricing). Legacy entries that
     *  have a cost but no token counts keep their original hard-coded USD value. */
    function recalculateAllStats() {
        // 1. Reset the global cost totals to zero
        totalSaved.value = {
            total: 0,
            input: 0,
            cache: 0,
            output: 0,
            requests: 0,
            inputTokens: 0,
            outputTokens: 0,
            cachedTokens: 0
        };

        // 2. Recompute every day
        for (const today in dailyStats.value) {
            const dayObj = dailyStats.value[today];
            
            dayObj.total = 0;
            dayObj.input = 0;
            dayObj.cache = 0;
            dayObj.output = 0;

            for (const cleanModelId in dayObj.models) {
                const modelObj = dayObj.models[cleanModelId];
                
                // Detect a legacy entry: token counts were never stored but a cost > 0 was
                const isLegacy = (modelObj.total > 0) && (modelObj.inputTokens === undefined || modelObj.inputTokens === 0) && (modelObj.outputTokens === undefined || modelObj.outputTokens === 0);

                if (isLegacy) {
                    // For legacy entries, keep their original hard-coded USD cost as-is
                    dayObj.total += modelObj.total;
                    dayObj.input += modelObj.input;
                    dayObj.cache = (dayObj.cache || 0) + (modelObj.cache || 0);
                    dayObj.output += modelObj.output;
                    continue; // skip the token-based recalculation!
                }

                // Reconstruct the original token volumes
                const cachedTokens = modelObj.cachedTokens || 0;
                const billedInput = (modelObj.inputTokens || 0) + cachedTokens;
                const outputTokens = modelObj.outputTokens || 0;

                const cost = calculateCost(cleanModelId, billedInput, outputTokens, cachedTokens);

                // Write back the newly recalculated costs
                modelObj.total = cost.total;
                modelObj.input = cost.input;
                modelObj.cache = cost.cache;
                modelObj.output = cost.output;

                // Accumulate into the day's total
                dayObj.total += cost.total;
                dayObj.input += cost.input;
                dayObj.cache = (dayObj.cache || 0) + cost.cache;
                dayObj.output += cost.output;
            }

            // Accumulate into the global total
            totalSaved.value.total += dayObj.total;
            totalSaved.value.input += dayObj.input;
            totalSaved.value.cache = (totalSaved.value.cache || 0) + (dayObj.cache || 0);
            totalSaved.value.output += dayObj.output;
            totalSaved.value.requests = (totalSaved.value.requests || 0) + (dayObj.requests || 0);
            totalSaved.value.inputTokens = (totalSaved.value.inputTokens || 0) + (dayObj.inputTokens || 0);
            totalSaved.value.outputTokens = (totalSaved.value.outputTokens || 0) + (dayObj.outputTokens || 0);
            totalSaved.value.cachedTokens = (totalSaved.value.cachedTokens || 0) + (dayObj.cachedTokens || 0);
        }
    }

    /** Remove a model entirely: drop its custom pricing, delete its entries from
     *  every day (and empty days), then recompute totals. */
    function deleteModelStats(modelId: string) {
        const cleanId = (modelId.includes('::') ? modelId.split('::')[1] : modelId).replace('models/', '');

        // 1. Remove from custom pricing, if present
        const saved = localStorage.getItem('gemini_custom_model_pricing');
        if (saved) {
            try {
                const custom = JSON.parse(saved);
                delete custom[modelId];
                delete custom[cleanId];
                localStorage.setItem('gemini_custom_model_pricing', JSON.stringify(custom));
            } catch (e) {}
        }

        // 2. Remove the model from every day in dailyStats
        for (const today in dailyStats.value) {
            const dayObj = dailyStats.value[today];
            if (dayObj.models) {
                delete dayObj.models[cleanId];
                delete dayObj.models[modelId];
            }
            // If no models remain for this day, drop the whole day
            if (Object.keys(dayObj.models || {}).length === 0) {
                delete dailyStats.value[today];
            }
        }

        // 3. Fully recompute the global totals
        recalculateAllStats();
    }

    const createEmptyCostBreakdown = (): CostBreakdown => ({
        total: 0,
        input: 0,
        cache: 0,
        output: 0,
        requests: 0,
        inputTokens: 0,
        outputTokens: 0,
        cachedTokens: 0
    });

    /** Flush current cost statistics to localStorage before export. */
    function syncToLocalStorage() {
        if (totalSaved.value.requests || Object.keys(dailyStats.value).length > 0) {
            localStorage.setItem(LS_KEY, JSON.stringify({
                totalSaved: totalSaved.value,
                dailyStats: dailyStats.value
            }));
        }
    }

    /** Re-read cost statistics from localStorage (called after backup import). */
    function reloadFromLocalStorage() {
        const raw = localStorage.getItem(LS_KEY);
        if (!raw) {
            totalSaved.value = createEmptyCostBreakdown();
            dailyStats.value = {};
            return;
        }
        try {
            const parsed = JSON.parse(raw);
            totalSaved.value = parsed.totalSaved
                ? { ...createEmptyCostBreakdown(), ...parsed.totalSaved }
                : createEmptyCostBreakdown();
            dailyStats.value = parsed.dailyStats && typeof parsed.dailyStats === 'object'
                ? parsed.dailyStats
                : {};
        } catch (e) {
            console.error('Failed to reload stats from localStorage', e);
            totalSaved.value = createEmptyCostBreakdown();
            dailyStats.value = {};
        }
    }

    return {
        totalSaved,
        dailyStats,
        addCost,
        recalculateAllStats,
        deleteModelStats,
        syncToLocalStorage,
        reloadFromLocalStorage
    };
});