import { ref } from 'vue';
import { useAuthStore } from '../../stores/auth';
import { useConfigStore } from '../../stores/config';
import { useSessionStore } from '../../stores/sessions';
import { useMcpStore } from '../../stores/mcp';
import { countTokens } from '../../api/gemini';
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

        // Показываем крутилку загрузки сразу, так как идет точный пересчет апишкой
        isCountingTokens.value = true;

        // Сбрасываем старый таймер дебаунса
        if (sessionDebounceTimer) {
            clearTimeout(sessionDebounceTimer);
        }

        const sysPrompt = sessionStore.currentSession?.systemInstruction || config.systemPrompt || '';

        // Определение функции точного подсчета через API в фоне
        const executeCount = async () => {
            if (sessionAbortController) {
                sessionAbortController.abort();
            }
            sessionAbortController = new AbortController();
            
            let finalApiKey = auth.apiKey;
            let finalBaseUrl = auth.baseUrl;
            let finalModelId = config.selectedModelId;
            let providerType = 'gemini';
            const customHeaders: Record<string, string> = {};

            if (config.selectedModelId && config.selectedModelId.includes('::')) {
                const [providerId, rawModelName] = config.selectedModelId.split('::');
                const provider = config.customProviders.find(p => p.id === providerId);
                if (provider) {
                    finalApiKey = provider.apiKey;
                    finalBaseUrl = provider.baseUrl;
                    finalModelId = rawModelName;
                    providerType = provider.type;
                    
                    if (provider.customHeaders) {
                        try {
                            const parsed = JSON.parse(provider.customHeaders);
                            Object.assign(customHeaders, parsed);
                        } catch (e) {
                            console.error("Failed to parse provider custom headers:", e);
                        }
                    }
                }
            }

            // Для OpenAI-совместимых моделей используем исключительно локальный подсчет без запросов к API
            if (providerType === 'openai') {
                let localTotal = 0;
                if (sysPrompt) {
                    localTotal += estimateTextTokensFast(sysPrompt);
                }
                sessionStore.currentMessages.forEach(msg => {
                    localTotal += estimateTokensForMessage(msg.text, msg.attachments);
                });
                totalSessionTokens.value = localTotal;
                sessionStore.updateSessionTokenCount(sessionStore.currentSession!.id, localTotal);
                isCountingTokens.value = false;
                return;
            }

            try {
                const tokens = await countTokens(
                    finalApiKey,
                    finalBaseUrl,
                    finalModelId,
                    sessionStore.currentMessages,
                    sysPrompt || undefined,
                    undefined,
                    sessionAbortController.signal,
                    Object.keys(customHeaders).length > 0 ? customHeaders : undefined
                );
                if (tokens > 0) {
                    totalSessionTokens.value = tokens;
                    sessionStore.updateSessionTokenCount(sessionStore.currentSession!.id, tokens);
                }
            } catch (e: any) {
                if (e.name !== 'AbortError' && !e.message?.includes('aborted')) {
                    console.warn('Session API token count failed, using local estimate as fallback', e);
                    
                    // Локальный эвристический подсчет используется только как фолбэк на случай сетевой ошибки
                    let localTotal = 0;
                    if (sysPrompt) {
                        localTotal += estimateTextTokensFast(sysPrompt);
                    }
                    sessionStore.currentMessages.forEach(msg => {
                        localTotal += estimateTokensForMessage(msg.text, msg.attachments);
                    });
                    totalSessionTokens.value = localTotal;
                    sessionStore.updateSessionTokenCount(sessionStore.currentSession!.id, localTotal);
                }
            } finally {
                isCountingTokens.value = false;
                if (sessionAbortController && !sessionAbortController.signal.aborted) {
                    sessionAbortController = null;
                }
            }
        };

        if (force) {
            await executeCount();
        } else {
            // Запускаем точный подсчет токенов всей истории через API с задержкой в 1 секунду (дебаунс),
            // чтобы сгруппировать частые удаления или изменения вложений в истории чата!
            sessionDebounceTimer = setTimeout(() => {
                executeCount();
            }, 1000);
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
                    if (att.tokenCount !== undefined) {
                        knownTokens += att.tokenCount;
                    } else if (att.type === 'text-file') {
                        totalUnknownChars += (att.content?.length || 0);
                        unknownAttachments.push(att);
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
                
                if (att.type === 'text-file') {
                    fileTokens += estimateTextTokensFast(att.content, att.name);
                }
                // Для картинок, PDF, видео, аудио локально возвращаем 0 токенов (так как у каждой модели свой подсчет).
                // Точное значение вернет асинхронный фоновый запрос к API!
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

        // Мы ВООБЩЕ не делаем сетевых запросов при вводе текста или перезагрузке страницы!
        // Подсчитываем сумму локально:
        // total = быстрая эвристика текста + точные сохраненные токены вложений (уже полученные от API при загрузке)
        const textTokens = estimateTextTokensFast(text);
        let fileTokens = 0;

        if (attachments) {
            attachments.forEach(att => {
                if (att.tokenCount !== undefined) {
                    fileTokens += att.tokenCount;
                    return;
                }
                
                if (att.type === 'text-file') {
                    fileTokens += estimateTextTokensFast(att.content, att.name);
                }
                // Для нетекстовых файлов без tokenCount временно считаем как 0 (пока они грузятся или считаются API в фоне)
            });
        }

        const calculated = textTokens + fileTokens;
        promptTokens.value = calculated;

        // Сбрасываем и очищаем старые неиспользуемые таймеры дебаунса
        if (promptDebounceTimer) {
            clearTimeout(promptDebounceTimer);
            promptDebounceTimer = null;
        }
        if (promptAbortController) {
            promptAbortController.abort();
            promptAbortController = null;
        }

        return calculated;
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