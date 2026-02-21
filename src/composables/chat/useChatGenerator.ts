import { ref, computed } from 'vue';
import { useAuthStore } from '../../stores/auth';
import { useConfigStore } from '../../stores/config';
import { useSessionStore } from '../../stores/sessions';
import { generateResponse } from '../../api/gemini';
import { renderMarkdown } from '../../utils/markdown';
import * as db from '../../utils/db';
import type { Message, Attachment } from '../../types/chat';

interface GenerationState {
    runId: string;
    startTime: number;
}

export function useChatGenerator(
    callbacks: {
        onTokensUpdate: (sessionId: string, tokens: number) => void;
        onPromptReset: () => void;
        onTokensRefresh: () => void;
    }
) {
    const auth = useAuthStore();
    const config = useConfigStore();
    const sessionStore = useSessionStore();

    const activeGenerations = ref<Record<string, GenerationState>>({});

    const isGenerating = computed(() => {
        if (!sessionStore.currentSessionId) return false;
        return !!activeGenerations.value[sessionStore.currentSessionId];
    });

    const generationStartTime = computed(() => {
        if (!sessionStore.currentSessionId) return 0;
        return activeGenerations.value[sessionStore.currentSessionId]?.startTime || 0;
    });

    function isSessionGenerating(sessionId: string): boolean {
        return !!activeGenerations.value[sessionId];
    }

    async function _executeAI(targetSessionId: string) {
        const session = sessionStore.sessions.find(s => s.id === targetSessionId);
        if (!session) return;

        const currentRunId = crypto.randomUUID();
        activeGenerations.value[targetSessionId] = {
            runId: currentRunId,
            startTime: Date.now()
        };

        const messagesForGeneration = sessionStore.currentSessionId === targetSessionId
            ? [...sessionStore.currentMessages]
            : await db.getMessagesBySession(targetSessionId);

        // UI hack для плавности
        await new Promise(resolve => setTimeout(resolve, 10));

        try {
            const result = await generateResponse(
                auth.apiKey,
                auth.baseUrl,
                messagesForGeneration,
                session.model || config.selectedModelId,
                session.systemInstruction || ''
            );

            // Проверка на отмену
            if (activeGenerations.value[targetSessionId]?.runId !== currentRunId) return;

            const generationDuration = Date.now() - activeGenerations.value[targetSessionId].startTime;

            const newMsg: Message = {
                id: crypto.randomUUID(),
                sessionId: targetSessionId,
                role: 'model',
                text: result.text,
                thought: result.thought,
                thoughtSignature: result.thoughtSignature,
                html: renderMarkdown(result.text),
                thoughtHtml: result.thought ? renderMarkdown(result.thought) : undefined,
                timestamp: Date.now(),
                generationTime: generationDuration
            };

            if (sessionStore.currentSessionId === targetSessionId) {
                sessionStore.currentMessages = [...sessionStore.currentMessages, newMsg];
            }

            await db.putMessage(newMsg);
            sessionStore.touchSession(targetSessionId);

            if (result.usage) {
                const pureTokens = result.usage.promptTokens + result.usage.responseTokens + 1;
                callbacks.onTokensUpdate(targetSessionId, pureTokens);
            } else {
                if (sessionStore.currentSessionId === targetSessionId) {
                    callbacks.onTokensRefresh();
                }
            }

        } catch (error: any) {
            if (activeGenerations.value[targetSessionId]?.runId !== currentRunId) return;

            const errMsg: Message = {
                id: crypto.randomUUID(),
                sessionId: targetSessionId,
                role: 'error',
                text: `⚠️ Error: ${error.message}`,
                timestamp: Date.now()
            };

            if (sessionStore.currentSessionId === targetSessionId) {
                sessionStore.currentMessages = [...sessionStore.currentMessages, errMsg];
            }

            await db.putMessage(errMsg);
            sessionStore.touchSession(targetSessionId);
        } finally {
            if (activeGenerations.value[targetSessionId]?.runId === currentRunId) {
                delete activeGenerations.value[targetSessionId];
            }
        }
    }

    async function sendMessage(text: string, attachments?: Attachment[]) {
        let targetSessionId = sessionStore.currentSessionId;

        // Блокируем двойную отправку
        if (targetSessionId && activeGenerations.value[targetSessionId]) return;
        if ((!text.trim() && (!attachments || attachments.length === 0))) return;

        if (!targetSessionId) {
            targetSessionId = sessionStore.createSession(config.selectedModelId, config.systemPrompt);
        }

        const session = sessionStore.sessions.find(s => s.id === targetSessionId);
        if (!session) return;

        if (sessionStore.currentMessages.length === 0) {
            const titleText = text || (attachments ? attachments[0].name : 'New Chat');
            session.title = titleText.length > 30 ? titleText.substring(0, 30) + '...' : titleText;
        }

        const cleanAttachments = attachments ? JSON.parse(JSON.stringify(attachments)) : undefined;

        const newMsg: Message = {
            id: crypto.randomUUID(),
            sessionId: session.id,
            role: 'user',
            text,
            attachments: cleanAttachments,
            timestamp: Date.now()
        };

        sessionStore.currentMessages = [...sessionStore.currentMessages, newMsg];
        await db.putMessage(newMsg);

        config.recordModelUsage(session.model || config.selectedModelId);
        sessionStore.touchSession(session.id);

        callbacks.onPromptReset();

        _executeAI(session.id);
    }

    async function retry(messageId: string) {
        if (!sessionStore.currentSession || activeGenerations.value[sessionStore.currentSession.id]) return;

        const idx = sessionStore.currentMessages.findIndex(m => m.id === messageId);
        if (idx === -1) return;

        const message = sessionStore.currentMessages[idx];
        const messagesToDelete = sessionStore.currentMessages.slice(message.role === 'user' ? idx + 1 : idx);

        const newMsgs = [...sessionStore.currentMessages];
        newMsgs.splice(message.role === 'user' ? idx + 1 : idx);
        sessionStore.currentMessages = newMsgs;

        const idsToDelete = messagesToDelete.map(m => m.id);
        await db.deleteMessagesBulk(idsToDelete);

        config.recordModelUsage(sessionStore.currentSession.model || config.selectedModelId);
        sessionStore.touchSession(sessionStore.currentSession.id);

        _executeAI(sessionStore.currentSession.id);
    }

    function retryLastMessage() {
        if (!sessionStore.currentSession || isGenerating.value || sessionStore.currentMessages.length === 0) return;
        const lastMsg = sessionStore.currentMessages[sessionStore.currentMessages.length - 1];
        retry(lastMsg.id);
    }

    function stopGeneration() {
        const targetId = sessionStore.currentSessionId;
        if (targetId && activeGenerations.value[targetId]) {
            delete activeGenerations.value[targetId];
        }
    }

    return {
        isGenerating,
        generationStartTime,
        isSessionGenerating,
        sendMessage,
        retry,
        retryLastMessage,
        stopGeneration
    };
}