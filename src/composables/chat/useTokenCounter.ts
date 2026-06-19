import { ref } from 'vue';
import { useAuthStore } from '../../stores/auth';
import { useConfigStore } from '../../stores/config';
import { useSessionStore } from '../../stores/sessions';
import { useMcpStore } from '../../stores/mcp';
import { countTokens } from '../../api/gemini';
import { getPdfTokensPerPage, getImageTokens } from '../../utils/modelUtils';
import type { Attachment } from '../../types/chat';

export function useTokenCounter() {
    const auth = useAuthStore();
    const config = useConfigStore();
    const sessionStore = useSessionStore();
    const mcp = useMcpStore();

    const totalSessionTokens = ref(0);
    const promptTokens = ref(0);
    const isCountingTokens = ref(false);
    
    let sessionAbortController: AbortController | null = null;
    let promptAbortController: AbortController | null = null;
    let sessionDebounceTimer: ReturnType<typeof setTimeout> | null = null;
    let promptDebounceTimer: ReturnType<typeof setTimeout> | null = null;

    async function updateSessionTokens(force = false) {
        if (!sessionStore.currentSession || !auth.apiKey || !config.selectedModelId) {
            totalSessionTokens.value = 0;
            return;
        }

        if (sessionStore.currentMessages.length === 0) {
            totalSessionTokens.value = 0;
            sessionStore.updateSessionTokenCount(sessionStore.currentSession!.id, 0);
            return;
        }

        const executeCount = async () => {
            if (sessionAbortController) {
                sessionAbortController.abort();
            }
            sessionAbortController = new AbortController();
            isCountingTokens.value = true;
            
            // Token counting should always use the direct configured API (auth.baseUrl),
            // because MCP proxies generally do not implement or proxy the countTokens endpoint properly.
            const activeBaseUrl = auth.baseUrl;

            try {
                const tokens = await countTokens(
                    auth.apiKey,
                    activeBaseUrl,
                    config.selectedModelId,
                    sessionStore.currentMessages,
                    undefined,
                    undefined,
                    sessionAbortController.signal
                );
                totalSessionTokens.value = tokens;
                sessionStore.updateSessionTokenCount(sessionStore.currentSession!.id, tokens);
            } catch (e: any) {
                if (e.name !== 'AbortError' && !e.message?.includes('aborted')) {
                    console.warn('Session token count failed', e);
                    // Фолбэк на старую локальную эвристику, если API запрос упал (например, CORS)
                    let total = 0;
                    sessionStore.currentMessages.forEach(msg => {
                        total += estimateTokensForMessage(msg.text, msg.attachments);
                        if (msg.role === 'model') {
                            if (msg.thought) total += estimateTextTokensFast(msg.thought, undefined, true);
                        }
                    });
                    totalSessionTokens.value = total;
                    sessionStore.updateSessionTokenCount(sessionStore.currentSession!.id, total);
                }
            } finally {
                if (sessionAbortController && !sessionAbortController.signal.aborted) {
                    isCountingTokens.value = false;
                    sessionAbortController = null;
                }
            }
        };

        if (force) {
            if (sessionDebounceTimer) clearTimeout(sessionDebounceTimer);
            if (isCountingTokens.value) {
                 if (sessionAbortController) {
                     sessionAbortController.abort();
                     sessionAbortController = null;
                     isCountingTokens.value = false;
                     console.log('Token counting aborted by user');
                 }
                 return;
            }
            await executeCount();
        } else {
            if (sessionDebounceTimer) clearTimeout(sessionDebounceTimer);
            sessionDebounceTimer = setTimeout(() => {
                let total = 0;
                
                // 1. Считаем System Prompt
                const sysPrompt = sessionStore.currentSession?.systemInstruction || config.systemPrompt || '';
                if (sysPrompt) {
                    total += estimateTextTokensFast(sysPrompt);
                }
                
                // 2. Считаем все сообщения
                sessionStore.currentMessages.forEach(msg => {
                    total += estimateTokensForMessage(msg.text, msg.attachments);
                });
                
                totalSessionTokens.value = total;
                sessionStore.updateSessionTokenCount(sessionStore.currentSession!.id, total);
            }, 300); // 300ms для локального пересчета вполне достаточно
        }
    }

    async function calibrateSessionTokens(exactPromptTokens: number) {
        if (!sessionStore.currentSession || sessionStore.currentMessages.length === 0) return;

        let knownTokens = 0;
        let totalUnknownChars = 0;
        let unknownAttachments: Attachment[] = [];

        // 1. Учитываем System Prompt как текст
        const sysPrompt = sessionStore.currentSession?.systemInstruction || config.systemPrompt || '';
        totalUnknownChars += sysPrompt.length;

        // 2. Проходим по ВСЕЙ истории и разделяем точные токены и неизвестный текст
        sessionStore.currentMessages.forEach(msg => {
            totalUnknownChars += msg.text.length;
            if (msg.role === 'model' && msg.thought) {
                totalUnknownChars += msg.thought.length;
            }

            if (msg.attachments) {
                msg.attachments.forEach(att => {
                    if (att.tokenCount !== undefined && att.type !== 'text-file') {
                        knownTokens += att.tokenCount;
                    } else if (att.type === 'image') {
                        knownTokens += getImageTokens(config.selectedModelId);
                    } else if (att.type === 'pdf') {
                        knownTokens += getPdfTokensPerPage(config.selectedModelId) * (att.pageCount || 1);
                    } else if (att.mimeType?.startsWith('video/')) {
                        knownTokens += 263 * (att.durationSeconds || 0);
                    } else if (att.mimeType?.startsWith('audio/')) {
                        knownTokens += 32 * (att.durationSeconds || 0);
                    } else if (att.type === 'text-file') {
                        if (att.tokenCount !== undefined && att.tokenCount > 0 && att.content === undefined) {
                            // Большой файл, который был откалиброван через API напрямую
                            knownTokens += att.tokenCount;
                        } else {
                            totalUnknownChars += (att.content?.length || 0);
                            unknownAttachments.push(att);
                        }
                    }
                });
            }
        });

        // 3. Вычисляем "остаток" токенов, который приходится на ВЕСЬ текст в чате
        const textTokens = Math.max(1, exactPromptTokens - knownTokens);

        // 4. Вычисляем ИДЕАЛЬНЫЙ коэффициент сжатия для данного конкретного чата
        const actualCharsPerToken = totalUnknownChars > 0 ? (totalUnknownChars / textTokens) : 4.0;

        let dbModified = false;

        // 5. Сохраняем коэффициент в саму сессию, чтобы использовать его для ввода нового текста!
        if (sessionStore.currentSession.charsPerToken !== actualCharsPerToken) {
            sessionStore.currentSession.charsPerToken = actualCharsPerToken;
            dbModified = true;
        }

        // 6. Ретроспективно обновляем размеры всех неизвестных текстовых вложений
        unknownAttachments.forEach(att => {
            if (att.content) {
                const calibratedTokens = Math.ceil(att.content.length / actualCharsPerToken);
                // Обновляем, только если разница существенная
                if (att.tokenCount === undefined || Math.abs(att.tokenCount - calibratedTokens) > 2) {
                    att.tokenCount = calibratedTokens;
                    dbModified = true;
                }
            }
        });

        if (dbModified) {
            const { putMessage, set } = await import('../../utils/db');
            for (const msg of sessionStore.currentMessages) {
                await putMessage(msg);
            }
            // Сохраняем сессию с новым коэффициентом
            const s = JSON.parse(JSON.stringify(sessionStore.currentSession));
            await set(`session_${s.id}`, s);
        }
    }

    function estimateTextTokensFast(text: string, filename?: string, isThought: boolean = false): number {
        if (!text) return 0;
        
        if (isThought) {
            return Math.ceil(text.length / 4.6);
        }

        // Если для этой сессии мы уже рассчитали идеальный коэффициент, используем его!
        if (sessionStore.currentSession?.charsPerToken) {
            return Math.ceil(text.length / sessionStore.currentSession.charsPerToken);
        }

        let charsPerToken = 4.0; 
        
        const isTableOrCode = filename && /\.(xlsx|xlsm|csv|json|md|html|xml|yaml|yml|js|ts|py|go|rs|java|cpp|c|h|css|scss)$/i.test(filename);
        
        if (isTableOrCode) {
            const sample = text.slice(0, 1000);
            if (/[а-яА-Я]/.test(sample)) {
                charsPerToken = 2.95; 
            } else {
                charsPerToken = 3.2; 
            }
        } else {
            const sample = text.slice(0, 1000);
            if (/[а-яА-Я]/.test(sample)) {
                charsPerToken = 4.85;
            }
        }
        
        return Math.ceil(text.length / charsPerToken);
    }

    function estimateTokensForMessage(text: string, attachments?: Attachment[]) {
        let textTokens = estimateTextTokensFast(text);
        let fileTokens = 0;

        if (attachments) {
            attachments.forEach(att => {
                if (att.tokenCount !== undefined) {
                    fileTokens += att.tokenCount;
                    return;
                }
                
                if (att.type === 'image') {
                    fileTokens += getImageTokens(config.selectedModelId);
                } else if (att.type === 'pdf') {
                    fileTokens += getPdfTokensPerPage(config.selectedModelId) * (att.pageCount || 1);
                } else if (att.mimeType?.startsWith('video/')) {
                    fileTokens += 263 * (att.durationSeconds || 0);
                } else if (att.mimeType?.startsWith('audio/')) {
                    fileTokens += 32 * (att.durationSeconds || 0);
                } else if (att.type === 'text-file') {
                    fileTokens += estimateTextTokensFast(att.content, att.name);
                }
            });
        }

        return textTokens + fileTokens;
    }

    function updatePromptTokens(text: string, attachments: Attachment[], force = false) {
        if (!auth.apiKey || !config.selectedModelId) {
            promptTokens.value = 0;
            return 0;
        }
        if (!text.trim() && attachments.length === 0) {
            promptTokens.value = 0;
            return 0;
        }

        // 1. Возвращаем быструю локальную оценку для мгновенной реакции UI (без лагов)
        const localEstimate = estimateTokensForMessage(text, attachments);
        
        if (promptTokens.value === 0) {
            promptTokens.value = localEstimate;
        }

        // Сбрасываем старый таймер дебаунса
        if (promptDebounceTimer) {
            clearTimeout(promptDebounceTimer);
        }

        // 2. Если есть вложения, которые еще грузятся в бакет GCS, ждем завершения загрузки
        const hasUploadingAttachments = attachments.some(att => att.uploadStatus === 'uploading');
        if (hasUploadingAttachments) {
            return localEstimate; // Не делаем API запрос, пока все вложения не будут загружены!
        }

        const executeCount = async () => {
            if (promptAbortController) {
                promptAbortController.abort();
            }
            promptAbortController = new AbortController();

            try {
                // Создаем временное сообщение для точного подсчета токенов апишкой
                const tempMessages = [{
                    id: 'draft',
                    role: 'user',
                    text: text,
                    attachments: attachments
                }];

                const tokens = await countTokens(
                    auth.apiKey,
                    auth.baseUrl,
                    config.selectedModelId,
                    tempMessages,
                    undefined,
                    undefined,
                    promptAbortController.signal
                );

                if (tokens > 0) {
                    promptTokens.value = tokens;
                } else {
                    promptTokens.value = localEstimate;
                }
            } catch (e: any) {
                if (e.name !== 'AbortError' && !e.message?.includes('aborted')) {
                    console.warn('API prompt token count failed, using local estimate', e);
                    promptTokens.value = localEstimate;
                }
            } finally {
                if (promptAbortController && !promptAbortController.signal.aborted) {
                    promptAbortController = null;
                }
            }
        };

        if (force) {
            executeCount();
        } else {
            // Выдерживаем паузу ожидания в 1000мс перед запросом к апи, чтобы не спамить при наборе текста
            promptDebounceTimer = setTimeout(() => {
                executeCount();
            }, 1000);
        }

        return localEstimate;
    }

    return {
        totalSessionTokens,
        promptTokens,
        isCountingTokens,
        updateSessionTokens,
        updatePromptTokens,
        calibrateSessionTokens
    };
}