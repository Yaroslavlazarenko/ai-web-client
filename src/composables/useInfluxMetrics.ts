// useInfluxMetrics — query proxy telemetry from the metrics backend: aggregate
// success/error rates and status codes, per-account error logs, and bucketed time series.
// Parses CSV responses (handling quoted fields with embedded commas), zero-pads missing
// time buckets so graphs stay continuous, and supports a special 'reset' range (the last
// 24h measured from Pacific midnight, i.e. the rate-limit reset).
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
    lastRequestTime: string;
    lastErrorType: string;
    lastErrorTime: string;
}

export interface ErrorLog {
    time: string;
    statusCode: string;
    errorType: string;
    errorMessage: string;
}

export interface TimeSeriesPoint {
    time: string;
    successCount: number;
    errorCount: number;
    errorTypes: Record<string, number>;
}

export function useInfluxMetrics() {
    const auth = useAuthStore();

    // State for the main table
    const metrics = ref<AccountMetric[]>([]);
    const isLoading = ref(false);
    const errorMsg = ref('');

    // State for the error-logs modal
    const errorLogs = ref<ErrorLog[]>([]);
    const isLogsLoading = ref(false);

    // State for the chart
    const timeSeries = ref<TimeSeriesPoint[]>([]);
    const isTimeSeriesLoading = ref(false);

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
            const values = line.split(/,(?=(?:(?:[^"]*"){2})*[^"]*$)/);
            const obj: any = {};
            headers.forEach((h, i) => {
                obj[h] = values[i] ? values[i].trim().replace(/^"|"$/g, '') : '';
            });
            return obj;
        });
    };

    // Helper that returns the timestamp of the last rate-limit reset (midnight Pacific Time)
    const getLastLimitResetTimestamp = () => {
        const now = new Date();
        const str = now.toLocaleString("en-US", { timeZone: "America/Los_Angeles", timeZoneName: "shortOffset", hour12: false });
        const match = str.match(/GMT([+-]\d+)/);
        let offset = -8; 
        if (match) {
            offset = parseInt(match[1], 10);
        }
        const resetUTCHour = -offset;
        let resetTime = new Date(now);
        resetTime.setUTCHours(resetUTCHour, 0, 0, 0);
        if (resetTime > now) {
            resetTime.setUTCDate(resetTime.getUTCDate() - 1);
        }
        return resetTime.toISOString();
    };

    // --- MAIN QUERY (AGGREGATION + TIME) ---
    const fetchMetrics = async (timeRangeSql: string = "interval '24 hours'", targetAccountId?: string) => {
        if (!auth.apiKey) {
            errorMsg.value = "Missing API Key. Please configure it in settings.";
            return;
        }

        isLoading.value = true;
        errorMsg.value = '';

        try {
            const accountFilter = targetAccountId ? `AND account_id = '${targetAccountId}'` : '';
            
            let timeCondition = `now() - ${timeRangeSql}`;
            if (timeRangeSql === 'reset') {
                timeCondition = `'${getLastLimitResetTimestamp()}'`;
            }

            // ADDED: MAX(time) as last_request
            const sqlQuery = `
                SELECT 
                    account_id, 
                    status_code, 
                    error_type, 
                    success, 
                    COUNT(*) as cnt,
                    MAX(time) as last_request
                FROM proxy_requests
                WHERE time >= ${timeCondition}
                ${accountFilter}
                GROUP BY account_id, status_code, error_type, success
            `;

            const res = await fetch(getEndpoint(), {
                method: 'POST',
                headers: getHeaders(),
                body: JSON.stringify({ query: sqlQuery })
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
                        errorTypes: {},
                        lastRequestTime: '',
                        lastErrorType: '',
                        lastErrorTime: ''
                    };
                }

                const count = parseInt(row.cnt || '0', 10);
                accMap[accId].total += count;

                if (String(row.success).toLowerCase() === 'true') {
                    accMap[accId].success += count;
                } else {
                    accMap[accId].errors += count;
                }

                if (row.status_code && row.status_code !== 'null' && row.status_code !== '') {
                    accMap[accId].statusCodes[row.status_code] = (accMap[accId].statusCodes[row.status_code] || 0) + count;
                }

                if (row.error_type && row.error_type !== 'null' && row.error_type !== '') {
                    accMap[accId].errorTypes[row.error_type] = (accMap[accId].errorTypes[row.error_type] || 0) + count;
                    
                    if (row.last_request) {
                        if (!accMap[accId].lastErrorTime || new Date(row.last_request) > new Date(accMap[accId].lastErrorTime)) {
                            accMap[accId].lastErrorTime = row.last_request;
                            accMap[accId].lastErrorType = row.error_type;
                        }
                    }
                }

                // ADDED: track the most recent date across all grouped rows for this account
                if (row.last_request) {
                    if (!accMap[accId].lastRequestTime || new Date(row.last_request) > new Date(accMap[accId].lastRequestTime)) {
                        accMap[accId].lastRequestTime = row.last_request;
                    }
                }
            });

            metrics.value = Object.values(accMap);

        } catch (e: any) {
            console.error("Metrics fetch error:", e);
            errorMsg.value = e.message;
        } finally {
            isLoading.value = false;
        }
    };

    // --- NEW QUERY (ERROR DETAILS BROKEN DOWN BY TIME) ---
    const fetchErrorDetails = async (accountId: string, timeRangeSql: string = "interval '24 hours'") => {
        isLogsLoading.value = true;
        errorLogs.value = [];

        try {
            let timeCondition = `now() - ${timeRangeSql}`;
            if (timeRangeSql === 'reset') {
                timeCondition = `'${getLastLimitResetTimestamp()}'`;
            }

            const query = `
                SELECT time, status_code, error_type, error_message
                FROM proxy_requests
                WHERE account_id = '${accountId}'
                  AND error_type IS NOT NULL
                  AND time >= ${timeCondition}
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

    // --- QUERY FOR TIME-SERIES CHART DATA ---
    const fetchTimeSeries = async (timeRangeSql: string = "interval '24 hours'", targetAccountId?: string) => {
        isTimeSeriesLoading.value = true;
        try {
            const accountFilter = targetAccountId ? `AND account_id = '${targetAccountId}'` : '';
            
            let timeCondition = `now() - ${timeRangeSql}`;
            if (timeRangeSql === 'reset') {
                timeCondition = `'${getLastLimitResetTimestamp()}'`;
            }

            let truncUnit = 'hour';
            if (timeRangeSql === "interval '1 hour'") {
                truncUnit = 'minute';
            } else if (timeRangeSql === "interval '7 days'") {
                truncUnit = 'hour'; // We can use hour or day. Hour gives better detail for 7 days.
            }

            const sqlQuery = `
                SELECT 
                    date_trunc('${truncUnit}', time) as time_bucket,
                    success,
                    error_type,
                    COUNT(*) as cnt
                FROM proxy_requests
                WHERE time >= ${timeCondition}
                ${accountFilter}
                GROUP BY time_bucket, success, error_type
                ORDER BY time_bucket ASC
            `;

            const res = await fetch(getEndpoint(), {
                method: 'POST',
                headers: getHeaders(),
                body: JSON.stringify({ query: sqlQuery })
            });

            if (!res.ok) throw new Error(`Time Series API Error`);

            const csvData = await res.text();
            const rows = parseCsv(csvData);
            
            // Generate empty buckets (zero-padding) so the chart is evenly spaced and reaches the current time
            const map: Record<string, TimeSeriesPoint> = {};
            const now = new Date();
            let startTime = new Date();
            if (timeRangeSql === 'reset') {
                startTime = new Date(getLastLimitResetTimestamp());
            } else if (timeRangeSql === "interval '1 hour'") {
                startTime = new Date(now.getTime() - 60 * 60 * 1000);
            } else if (timeRangeSql === "interval '24 hours'") {
                startTime = new Date(now.getTime() - 24 * 60 * 60 * 1000);
            } else if (timeRangeSql === "interval '7 days'") {
                startTime = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
            }

            const floorTime = (d: Date, unit: string) => {
                const res = new Date(d);
                res.setUTCSeconds(0, 0);
                if (unit === 'hour') res.setUTCMinutes(0);
                return res;
            };

            const startBucket = floorTime(startTime, truncUnit);
            const endBucket = floorTime(now, truncUnit);

            let curr = startBucket.getTime();
            const endMs = endBucket.getTime();
            const step = truncUnit === 'minute' ? 60000 : 3600000;

            while (curr <= endMs) {
                const tStr = new Date(curr).toISOString();
                map[curr.toString()] = { time: tStr, successCount: 0, errorCount: 0, errorTypes: {} };
                curr += step;
            }

            rows.forEach(row => {
                const t = row.time_bucket;
                if (!t) return;
                
                let safeTime = t;
                if (safeTime.includes(' ') && !safeTime.includes('T')) {
                    safeTime = safeTime.replace(' ', 'T');
                }
                if (!safeTime.endsWith('Z') && !safeTime.match(/[+-]\d{2}:?\d{2}$/)) {
                    safeTime += 'Z';
                }

                const ts = new Date(safeTime).getTime().toString();
                if (!map[ts]) {
                    map[ts] = { time: safeTime, successCount: 0, errorCount: 0, errorTypes: {} };
                }

                const count = parseInt(row.cnt || '0', 10);
                if (String(row.success).toLowerCase() === 'true') {
                    map[ts].successCount += count;
                } else {
                    map[ts].errorCount += count;
                    if (row.error_type && row.error_type !== 'null' && row.error_type !== '') {
                        map[ts].errorTypes[row.error_type] = (map[ts].errorTypes[row.error_type] || 0) + count;
                    }
                }
            });

            timeSeries.value = Object.values(map).sort((a, b) => new Date(a.time).getTime() - new Date(b.time).getTime());
        } catch (e: any) {
            console.error("Time series fetch error:", e);
        } finally {
            isTimeSeriesLoading.value = false;
        }
    };

    return {
        metrics,
        isLoading,
        errorMsg,
        fetchMetrics,
        errorLogs,
        isLogsLoading,
        fetchErrorDetails,
        timeSeries,
        isTimeSeriesLoading,
        fetchTimeSeries
    };
}