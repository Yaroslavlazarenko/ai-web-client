// src/stores/stats.ts
import { defineStore } from 'pinia';
import { ref, watch } from 'vue';

export interface CostBreakdown {
    total: number;
    input: number;
    output: number;
    requests?: number; // <--- ДОБАВЛЕНО ПОЛЕ ДЛЯ ЗАПРОСОВ
}

export interface DailyStat extends CostBreakdown {
    models: Record<string, CostBreakdown>;
}

export const useStatsStore = defineStore('stats', () => {
    const LS_KEY = 'gemini_global_cost_stats';

    const totalSaved = ref<CostBreakdown>({ total: 0, input: 0, output: 0, requests: 0 });
    const dailyStats = ref<Record<string, DailyStat>>({});

    // Загружаем из LocalStorage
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

    // Автосохранение при любых изменениях
    watch([totalSaved, dailyStats], () => {
        localStorage.setItem(LS_KEY, JSON.stringify({
            totalSaved: totalSaved.value,
            dailyStats: dailyStats.value
        }));
    }, { deep: true });

    function addCost(modelId: string, cost: CostBreakdown) {
        // 1. Плюсуем в глобальный счетчик
        totalSaved.value.total += cost.total;
        totalSaved.value.input += cost.input;
        totalSaved.value.output += cost.output;
        totalSaved.value.requests = (totalSaved.value.requests || 0) + 1; // <--- СЧЕТЧИК ЗАПРОСОВ

        // 2. Получаем локальную дату в формате YYYY-MM-DD
        const date = new Date();
        const offset = date.getTimezoneOffset() * 60000;
        const today = (new Date(date.getTime() - offset)).toISOString().split('T')[0];

        // 3. Инициализируем день, если его еще нет
        if (!dailyStats.value[today]) {
            dailyStats.value[today] = { total: 0, input: 0, output: 0, requests: 0, models: {} };
        }

        const dayObj = dailyStats.value[today];
        dayObj.total += cost.total;
        dayObj.input += cost.input;
        dayObj.output += cost.output;
        dayObj.requests = (dayObj.requests || 0) + 1; // <--- СЧЕТЧИК ЗАПРОСОВ ЗА ДЕНЬ

        // 4. Плюсуем в конкретную модель внутри этого дня
        const cleanModelId = modelId.replace('models/', '');
        if (!dayObj.models[cleanModelId]) {
            dayObj.models[cleanModelId] = { total: 0, input: 0, output: 0, requests: 0 };
        }

        dayObj.models[cleanModelId].total += cost.total;
        dayObj.models[cleanModelId].input += cost.input;
        dayObj.models[cleanModelId].output += cost.output;
        dayObj.models[cleanModelId].requests = (dayObj.models[cleanModelId].requests || 0) + 1;
    }

    return { totalSaved, dailyStats, addCost };
});