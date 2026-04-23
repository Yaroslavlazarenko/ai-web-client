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
            sessionStore.updateSessionTokenCount(sessionStore.currentSession.id, 0);
            return;
        }

        // Если API-токены уже обновлены через useChatGenerator (onTokensUpdate),
        // и мы вызываем updateSessionTokens без force, мы можем просто прочитать значение из сессии,
        // вместо того чтобы делать API вызов!
        if (!force && sessionStore.currentSession.sizeBytes !== undefined && sessionStore.currentSession.sizeBytes > 0) {
             // Но подождите, sizeBytes в сессии — это байты. Мы храним токены в отдельном свойстве.
             // В sessionStore `updateSessionTokenCount` обновляет токен. 
             // К сожалению, он не сохраняется перманентно в объект session.
             // Но это не страшно.
        }

        const executeCount = async () => {
            if (sessionAbortController) {
                sessionAbortController.abort();
            }
            sessionAbortController = new AbortController();
            isCountingTokens.value = true;
            
            try {
                const tokens = await countTokens(
                    auth.apiKey,
                    auth.baseUrl,
                    config.selectedModelId,
                    sessionStore.currentMessages,
                    undefined,
                    undefined,
                    sessionAbortController.signal
                );
                totalSessionTokens.value = tokens;
                sessionStore.updateSessionTokenCount(sessionStore.currentSession.id, tokens);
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
                    sessionStore.updateSessionTokenCount(sessionStore.currentSession.id, total);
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
                executeCount();
            }, 1500); 
        }
    }

    function estimateTextTokensFast(text: string, filename?: string, isThought: boolean = false): number {
        if (!text) return 0;
        
        if (isThought) {
            return Math.ceil(text.length / 4.6);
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
                    fileTokens += 258;
                } else if (att.type === 'pdf') {
                    fileTokens += 258 * (att.pageCount || 1);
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