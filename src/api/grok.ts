// src/api/grok.ts

export async function fetchGrokResponse(
    query: string,
    model: string,
    apiKey: string,
    signal?: AbortSignal
) {
    const url = import.meta.env.VITE_GROK_API_URL;
    if (!url) throw new Error("VITE_GROK_API_URL is not defined in .env");

    const res = await fetch(url, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${apiKey}`
        },
        body: JSON.stringify({
            message: query, // Отправляем просто сам поисковый запрос
            model: model || 'grok-3-fast',
            proxy: null,
            extra_data: null // СТРОГО NULL для поиска, чтобы не тащить мусор и не ловить лимиты
        }),
        signal
    });

    if (!res.ok) {
        const err = await res.text();
        throw new Error(`HTTP ${res.status}: ${err}`);
    }

    const data = await res.json();

    // 1. Проверяем явный статус "error" на уровне враппера
    if (data.status === 'error') {
        throw new Error(data.response || data.message || data.error || 'Unknown Grok Error');
    }

    // 2. Проверяем вложенную ошибку от самого xAI ({"status":"success","error":"..."})
    if (data.error) {
        let errorMessage = data.error;

        if (typeof data.error === 'string' && data.error.trim().startsWith('{')) {
            try {
                const parsedError = JSON.parse(data.error);
                if (parsedError.error && parsedError.error.message) {
                    errorMessage = parsedError.error.message;
                }
            } catch (e) {}
        }
        throw new Error(`Grok API: ${errorMessage}`);
    }

    return data;
}