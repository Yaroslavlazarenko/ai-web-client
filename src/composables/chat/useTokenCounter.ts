import { ref } from 'vue';
import { useAuthStore } from '../../stores/auth';
import { useConfigStore } from '../../stores/config';
import { useSessionStore } from '../../stores/sessions';
import { countTokens } from '../../api/gemini';
import type { Attachment } from '../../types/chat';

export function useTokenCounter() {
    const auth = useAuthStore();
    const config = useConfigStore();
    const sessionStore = useSessionStore();

    const totalSessionTokens = ref(0);
    const promptTokens = ref(0);
    const isCountingTokens = ref(false);
    let abortController: AbortController | null = null;

    async function updateSessionTokens(force = false) {
        // Если уже считаем и нажали опять — отменяем подсчет
        if (isCountingTokens.value && force) {
            if (abortController) {
                abortController.abort();
                abortController = null;
                isCountingTokens.value = false;
                console.log('Token counting aborted by user');
                return;
            }
        }

        // Если нет сессии или ключа — сбрасываем
        if (!sessionStore.currentSession || !auth.apiKey || !config.selectedModelId) {
            totalSessionTokens.value = 0;
            return;
        }

        // Если сообщений 0
        if (sessionStore.currentMessages.length === 0) {
            totalSessionTokens.value = 0;
            sessionStore.updateSessionTokenCount(sessionStore.currentSession.id, 0);
            return;
        }

        if (force) {
            isCountingTokens.value = true;
            abortController = new AbortController();
            
            try {
                const tokens = await countTokens(
                    auth.apiKey,
                    auth.baseUrl,
                    config.selectedModelId,
                    sessionStore.currentMessages,
                    undefined,
                    undefined,
                    abortController.signal
                );
                totalSessionTokens.value = tokens;
                sessionStore.updateSessionTokenCount(sessionStore.currentSession.id, tokens);
            } catch (e: any) {
                if (e.name === 'AbortError' || (e.message && e.message.includes('aborted'))) {
                    console.log('Token count fetch was aborted.');
                } else {
                    console.warn('Token count failed', e);
                }
            } finally {
                // Сбрасываем флаг только если это текущий активный контроллер
                if (abortController?.signal.aborted || abortController) {
                    isCountingTokens.value = false;
                    abortController = null;
                }
            }
        } else {
            // Ручной подсчет токенов без вызова API
            let total = 0;
            sessionStore.currentMessages.forEach(msg => {
                total += estimateTokensForMessage(msg.text, msg.attachments);
                if (msg.role === 'model') {
                    // Для ответов модели добавляем мысли, если они есть, так как это тоже токены
                    if (msg.thought) total += Math.ceil(msg.thought.length / 4);
                }
            });
            totalSessionTokens.value = total;
            sessionStore.updateSessionTokenCount(sessionStore.currentSession.id, total);
        }
    }

    function estimateTextTokensFast(text: string, filename?: string): number {
        if (!text) return 0;
        let charsPerToken = 4.0; // Базовый английский
        
        const isTableOrCode = filename && /\.(xlsx|xlsm|csv|json|md|html|xml|yaml|yml|js|ts|py|go|rs|java|cpp|c|h|css|scss)$/i.test(filename);
        
        if (isTableOrCode) {
            // Для таблиц и кода проверяем на наличие кириллицы
            const sample = text.slice(0, 1000);
            if (/[а-яА-Я]/.test(sample)) {
                charsPerToken = 2.95; // Точный коэффициент для кириллических таблиц с цифрами
            } else {
                charsPerToken = 3.2; // Обычные таблицы и код
            }
        } else {
            // Обычный текст
            const sample = text.slice(0, 1000);
            if (/[а-яА-Я]/.test(sample)) {
                charsPerToken = 3.3; // Обычный русский текст
            }
        }
        
        return Math.ceil(text.length / charsPerToken);
    }

    function estimateTokensForMessage(text: string, attachments?: Attachment[]) {
        let textTokens = estimateTextTokensFast(text);
        let fileTokens = 0;

        if (attachments) {
            attachments.forEach(att => {
                if (att.type === 'text-file') {
                    fileTokens += estimateTextTokensFast(att.content, att.name);
                } else if (att.type === 'image') {
                    fileTokens += 258;
                } else if (att.type === 'pdf') {
                    // PDF в Gemini API обрабатывается как картинки (одна страница = 258 токенов).
                    // Теперь мы получаем точное количество страниц через pdf-lib при загрузке
                    fileTokens += 258 * (att.pageCount || 1);
                } else if (att.mimeType?.startsWith('video/')) {
                    fileTokens += 263 * (att.durationSeconds || 0); // Видео: 263 токена в секунду
                } else if (att.mimeType?.startsWith('audio/')) {
                    fileTokens += 32 * (att.durationSeconds || 0); // Аудио: 32 токена в секунду
                }
            });
        }

        return textTokens + fileTokens;
    }

    function updatePromptTokens(text: string, attachments: Attachment[]) {
        if (!auth.apiKey || !config.selectedModelId) {
            promptTokens.value = 0;
            return 0;
        }
        if (!text.trim() && attachments.length === 0) {
            promptTokens.value = 0;
            return 0;
        }

        const calculated = estimateTokensForMessage(text, attachments);
        promptTokens.value = calculated;

        return calculated;
    }

    return {
        totalSessionTokens,
        promptTokens,
        isCountingTokens,
        updateSessionTokens,
        updatePromptTokens
    };
}