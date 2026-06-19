// src/stores/stats.ts
import { defineStore } from 'pinia';
import { ref, watch } from 'vue';
import { calculateCost } from '../utils/pricing';

export interface CostBreakdown {
    total: number;
    input: number;
    cache: number; // Отдельное поле для стоимости кэша
    output: number;
    requests?: number; // <--- СЧЕТЧИК ЗАПРОСОВ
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

    // Временная миграция старой долларовой статистики в токены (запускается один раз при инициализации)
    function migrateLegacyStats() {
        const MIGRATED_KEY = 'gemini_stats_migrated_v3';
        if (localStorage.getItem(MIGRATED_KEY) === 'true') return;

        // Историческая сетка тарифов для точной обратной калькуляции токенов
        const HISTORICAL_PRICING: Record<string, { input1M: number; output1M: number }> = {
            'pro-preview': { input1M: 2.00, output1M: 12.00 },
            'pro': { input1M: 1.25, output1M: 10.00 },
            'flash-lite': { input1M: 0.25, output1M: 1.50 },
            'flash': { input1M: 0.30, output1M: 2.50 } // fallback по умолчанию
        };

        let hasMigratedAny = false;

        for (const today in dailyStats.value) {
            const dayObj = dailyStats.value[today];
            if (!dayObj.models) continue;

            // Сбрасываем дневные суммы токенов перед накоплением из моделей
            dayObj.inputTokens = 0;
            dayObj.outputTokens = 0;
            dayObj.cachedTokens = 0;

            for (const cleanModelId in dayObj.models) {
                const modelObj = dayObj.models[cleanModelId];

                // Если стоимости есть, а токены пустые — это легаси-запись
                const isLegacy = (modelObj.total > 0) && 
                    (modelObj.inputTokens === undefined || modelObj.inputTokens === 0) && 
                    (modelObj.outputTokens === undefined || modelObj.outputTokens === 0);

                if (isLegacy) {
                    const normalizedId = cleanModelId.toLowerCase();
                    
                    // Ищем подходящий исторический тариф для обратного пересчета токенов
                    let pricing = HISTORICAL_PRICING['flash']; // Дефолтный fallback
                    for (const key in HISTORICAL_PRICING) {
                        if (normalizedId.includes(key)) {
                            pricing = HISTORICAL_PRICING[key];
                            break;
                        }
                    }

                    // Восстанавливаем объемы токенов на основе формулы: Tokens = (Cost / Rate) * 1,000,000
                    const inTokens = Math.round((modelObj.input / pricing.input1M) * 1_000_000);
                    const outTokens = Math.round((modelObj.output / pricing.output1M) * 1_000_000);

                    modelObj.inputTokens = inTokens;
                    modelObj.cachedTokens = 0;
                    modelObj.outputTokens = outTokens;
                    modelObj.cache = 0;

                    hasMigratedAny = true;
                }

                // Накапливаем токен-статистику в итоги дня
                dayObj.inputTokens = (dayObj.inputTokens || 0) + (modelObj.inputTokens || 0);
                dayObj.outputTokens = (dayObj.outputTokens || 0) + (modelObj.outputTokens || 0);
                dayObj.cachedTokens = (dayObj.cachedTokens || 0) + (modelObj.cachedTokens || 0);
            }
        }

        if (hasMigratedAny) {
            console.log("Legacy cost statistics successfully migrated to token metrics!");
            // Принудительно сохраняем мигрированные токены в localStorage
            localStorage.setItem(LS_KEY, JSON.stringify({
                totalSaved: totalSaved.value,
                dailyStats: dailyStats.value
            }));
            
            // Делаем полный пересчет сумм на основе новых тарифов
            recalculateAllStats();
        }

        // Помечаем миграцию как завершенную
        localStorage.setItem(MIGRATED_KEY, 'true');
    }

    // Загружаем из LocalStorage
    const saved = localStorage.getItem(LS_KEY);
    if (saved) {
        try {
            const parsed = JSON.parse(saved);
            if (parsed.totalSaved) totalSaved.value = parsed.totalSaved;
            if (parsed.dailyStats) dailyStats.value = parsed.dailyStats;
            
            // Запускаем миграцию легаси-данных перед началом работы
            migrateLegacyStats();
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
        totalSaved.value.cache = (totalSaved.value.cache || 0) + (cost.cache || 0);
        totalSaved.value.output += cost.output;
        totalSaved.value.requests = (totalSaved.value.requests || 0) + 1; // <--- СЧЕТЧИК ЗАПРОСОВ
        totalSaved.value.inputTokens = (totalSaved.value.inputTokens || 0) + (cost.inputTokens || 0);
        totalSaved.value.outputTokens = (totalSaved.value.outputTokens || 0) + (cost.outputTokens || 0);
        totalSaved.value.cachedTokens = (totalSaved.value.cachedTokens || 0) + (cost.cachedTokens || 0);

        // 2. Получаем локальную дату в формате YYYY-MM-DD
        const date = new Date();
        const offset = date.getTimezoneOffset() * 60000;
        const today = (new Date(date.getTime() - offset)).toISOString().split('T')[0];

        // 3. Инициализируем день, если его еще нет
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
        dayObj.requests = (dayObj.requests || 0) + 1; // <--- СЧЕТЧИК ЗАПРОСОВ ЗА ДЕНЬ
        dayObj.inputTokens = (dayObj.inputTokens || 0) + (cost.inputTokens || 0);
        dayObj.outputTokens = (dayObj.outputTokens || 0) + (cost.outputTokens || 0);
        dayObj.cachedTokens = (dayObj.cachedTokens || 0) + (cost.cachedTokens || 0);

        // 4. Плюсуем в конкретную модель внутри этого дня
        const cleanModelId = modelId.replace('models/', '');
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

    // Рекурсивный глобальный пересчет всей статистики на основе актуального прайс-листа
    function recalculateAllStats() {
        // 1. Сбрасываем глобальные показатели стоимости до нуля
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

        // 2. Пересчитываем каждый день
        for (const today in dailyStats.value) {
            const dayObj = dailyStats.value[today];
            
            dayObj.total = 0;
            dayObj.input = 0;
            dayObj.cache = 0;
            dayObj.output = 0;

            for (const cleanModelId in dayObj.models) {
                const modelObj = dayObj.models[cleanModelId];
                
                // Проверяем, является ли эта запись легаси-записью (токены не были записаны, но стоимость была > 0)
                const isLegacy = (modelObj.total > 0) && (modelObj.inputTokens === undefined || modelObj.inputTokens === 0) && (modelObj.outputTokens === undefined || modelObj.outputTokens === 0);

                if (isLegacy) {
                    // Для старых записей просто сохраняем их исходную захардкоженную стоимость в долларах
                    dayObj.total += modelObj.total;
                    dayObj.input += modelObj.input;
                    dayObj.cache = (dayObj.cache || 0) + (modelObj.cache || 0);
                    dayObj.output += modelObj.output;
                    continue; // Пропускаем пересчет по токенам!
                }

                // Восстанавливаем оригинальные объемы токенов
                const cachedTokens = modelObj.cachedTokens || 0;
                const billedInput = (modelObj.inputTokens || 0) + cachedTokens;
                const outputTokens = modelObj.outputTokens || 0;

                const cost = calculateCost(cleanModelId, billedInput, outputTokens, cachedTokens);

                // Записываем новые пересчитанные стоимости
                modelObj.total = cost.total;
                modelObj.input = cost.input;
                modelObj.cache = cost.cache;
                modelObj.output = cost.output;

                // Накапливаем сумму по дню
                dayObj.total += cost.total;
                dayObj.input += cost.input;
                dayObj.cache = (dayObj.cache || 0) + cost.cache;
                dayObj.output += cost.output;
            }

            // Накапливаем общую сумму по проекту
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

    // Полное удаление модели и всех её записей из статистики
    function deleteModelStats(modelId: string) {
        const cleanId = modelId.replace('models/', '');

        // 1. Удаляем из кастомных цен, если была
        const saved = localStorage.getItem('gemini_custom_model_pricing');
        if (saved) {
            try {
                const custom = JSON.parse(saved);
                if (custom[modelId]) {
                    delete custom[modelId];
                    localStorage.setItem('gemini_custom_model_pricing', JSON.stringify(custom));
                }
            } catch (e) {}
        }

        // 2. Удаляем упоминания модели из всех дней в dailyStats
        for (const today in dailyStats.value) {
            const dayObj = dailyStats.value[today];
            if (dayObj.models && dayObj.models[cleanId]) {
                delete dayObj.models[cleanId];
            }
            // Если в этот день больше не осталось моделей, удаляем весь день
            if (Object.keys(dayObj.models).length === 0) {
                delete dailyStats.value[today];
            }
        }

        // 3. Полностью пересчитываем глобальные итоги
        recalculateAllStats();
    }

    return { totalSaved, dailyStats, addCost, recalculateAllStats, deleteModelStats };
});