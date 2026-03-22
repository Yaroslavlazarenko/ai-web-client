// src/composables/useInfluxMetrics.ts
import { ref } from 'vue';
import { useAuthStore } from '../stores/auth';

export interface AccountMetric {
    accountId: string;
    total: number;
    success: number;
    errors: number;
    statusCodes: Record<string, number>;
    errorTypes: Record<string, number>;
}

export interface ErrorLog {
    time: string;
    statusCode: string;
    errorType: string;
    errorMessage: string;
}

export function useInfluxMetrics() {
    const auth = useAuthStore();

    // State для главной таблицы
    const metrics = ref<AccountMetric[]>([]);
    const isLoading = ref(false);
    const errorMsg = ref('');

    // State для модалки с логами ошибок
    const errorLogs = ref<ErrorLog[]>([]);
    const isLogsLoading = ref(false);

    const getHeaders = () => {
        const token = auth.apiKey || '';
        return {
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json'
        };
    };

    const getEndpoint = () => {
        return import.meta.env.VITE_METRICS_API_BASE_URL || 'https://metrics.example.com/api/metrics/query/';
    };

    const parseCsv = (csv: string) => {
        const lines = csv.trim().split('\n');
        if (lines.length < 2) return [];

        const headers = lines[0].split(',').map(h => h.trim().replace(/^"|"$/g, ''));

        return lines.slice(1).map(line => {
            // Регулярка для безопасного сплита CSV (игнорирует запятые внутри кавычек)
            const values = line.split(/,(?=(?:(?:[^"]*"){2})*[^"]*$)/);
            const obj: any = {};
            headers.forEach((h, i) => {
                obj[h] = values[i] ? values[i].trim().replace(/^"|"$/g, '') : '';
            });
            return obj;
        });
    };

    // --- ОСНОВНОЙ ЗАПРОС (АГРЕГАЦИЯ) ---
    const fetchMetrics = async (timeRangeSql: string = "interval '24 hours'", targetAccountId?: string) => {
        if (!auth.apiKey) {
            errorMsg.value = "Missing API Key. Please configure it in settings.";
            return;
        }

        isLoading.value = true;
        errorMsg.value = '';

        try {
            // Динамически добавляем фильтр по аккаунту, если он передан
            const accountFilter = targetAccountId ? `AND account_id = '${targetAccountId}'` : '';

            // Строгий стандартный SQL (DataFusion) для InfluxDB v3
            const sqlQuery = `
                SELECT 
                    account_id, 
                    status_code, 
                    error_type, 
                    success, 
                    COUNT(*) as cnt
                FROM proxy_requests
                WHERE time >= now() - ${timeRangeSql}
                ${accountFilter}
                GROUP BY account_id, status_code, error_type, success
            `;

            // Делаем прямой запрос на отдельный сервис метрик
            const res = await fetch(getEndpoint(), {
                method: 'POST',
                headers: getHeaders(),
                body: JSON.stringify({
                    query: sqlQuery
                })
            });

            if (!res.ok) {
                const text = await res.text();
                throw new Error(`Metrics API Error (${res.status}): ${text}`);
            }

            const csvData = await res.text();
            const rows = parseCsv(csvData);

            const accMap: Record<string, AccountMetric> = {};

            rows.forEach(row => {
                const accId = row.account_id;
                if (!accId) return;

                if (!accMap[accId]) {
                    accMap[accId] = {
                        accountId: accId,
                        total: 0,
                        success: 0,
                        errors: 0,
                        statusCodes: {},
                        errorTypes: {}
                    };
                }

                // Парсим количество запросов
                const count = parseInt(row.cnt || '0', 10);
                accMap[accId].total += count;

                // DataFusion может вернуть 'true' / 'false' строкой в CSV
                if (String(row.success).toLowerCase() === 'true') {
                    accMap[accId].success += count;
                } else {
                    accMap[accId].errors += count;
                }

                // Группируем статус-коды (игнорируем null)
                if (row.status_code && row.status_code !== 'null' && row.status_code !== '') {
                    accMap[accId].statusCodes[row.status_code] = (accMap[accId].statusCodes[row.status_code] || 0) + count;
                }

                // Группируем типы ошибок (игнорируем null)
                if (row.error_type && row.error_type !== 'null' && row.error_type !== '') {
                    accMap[accId].errorTypes[row.error_type] = (accMap[accId].errorTypes[row.error_type] || 0) + count;
                }
            });

            // Сортируем: сверху самые нагруженные аккаунты
            metrics.value = Object.values(accMap).sort((a, b) => b.total - a.total);

        } catch (e: any) {
            console.error("Metrics fetch error:", e);
            errorMsg.value = e.message;
        } finally {
            isLoading.value = false;
        }
    };

    // --- НОВЫЙ ЗАПРОС (ДЕТАЛИЗАЦИЯ ОШИБОК ПО ВРЕМЕНИ) ---
    const fetchErrorDetails = async (accountId: string, timeRangeSql: string = "interval '24 hours'") => {
        isLogsLoading.value = true;
        errorLogs.value = [];

        try {
            // ИСПРАВЛЕНИЕ: Ищем по наличию error_type, так как поле success при ошибке равно NULL
            const query = `
                SELECT
                    time,
                    status_code,
                    error_type,
                    error_message
                FROM proxy_requests
                WHERE account_id = '${accountId}'
                  AND error_type IS NOT NULL
                  AND time >= now() - ${timeRangeSql}
                ORDER BY time DESC
                    LIMIT 100
            `;

            const res = await fetch(getEndpoint(), {
                method: 'POST',
                headers: getHeaders(),
                body: JSON.stringify({ query })
            });

            if (!res.ok) throw new Error(`Logs API Error: ${await res.text()}`);

            const csvData = await res.text();
            const rows = parseCsv(csvData);

            errorLogs.value = rows.map(row => ({
                time: row.time,
                statusCode: !row.status_code || row.status_code === 'null' ? 'N/A' : row.status_code,
                errorType: !row.error_type || row.error_type === 'null' ? 'Unknown' : row.error_type,
                errorMessage: !row.error_message || row.error_message === 'null' ? '' : row.error_message
            }));

        } catch (e: any) {
            console.error("Error fetching logs:", e);
            alert("Failed to load error details: " + e.message);
        } finally {
            isLogsLoading.value = false;
        }
    };


    return {
        metrics,
        isLoading,
        errorMsg,
        fetchMetrics,
        errorLogs,         // <--- НОВОЕ
        isLogsLoading,     // <--- НОВОЕ
        fetchErrorDetails  // <--- НОВОЕ
    };
}