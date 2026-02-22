import { ref, computed, reactive, watch } from 'vue';
import { useAuthStore } from '../../stores/auth';
import { useConfigStore } from '../../stores/config';
import { useSessionStore } from '../../stores/sessions';
import { generateResponseStream } from '../../api/gemini';
import { renderMarkdown } from '../../utils/markdown';
import * as db from '../../utils/db';
import type { Message, Attachment } from '../../types/chat';

// --- УМНАЯ ПАУЗА ДЛЯ КНОПОК КОПИРОВАНИЯ ---
let pauseUntil = 0;
if (typeof window !== 'undefined') {
    window.addEventListener('pause-typewriter', (e: Event) => {
        const customEvent = e as CustomEvent;
        pauseUntil = Date.now() + (customEvent.detail || 1500);
    });
}

interface GenerationState {
    runId: string;
    startTime: number;
    generatingMessage: Message;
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

    // Умное восстановление сообщения при возврате в чат
    watch(() => sessionStore.currentMessages, (newMsgs) => {
        const currentId = sessionStore.currentSessionId;
        if (!currentId) return;

        const genState = activeGenerations.value[currentId];
        if (genState) {
            const hasMsg = newMsgs.some(m => m.id === genState.generatingMessage.id);
            if (!hasMsg) {
                // Возвращаем реактивное сообщение обратно в UI
                sessionStore.currentMessages = [...newMsgs, genState.generatingMessage];
            }
        }
    });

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

        // Создаем сообщение заранее
        const newMsg = reactive<Message>({
            id: crypto.randomUUID(),
            sessionId: targetSessionId,
            role: 'model',
            text: '',
            thought: '',
            thoughtSignature: '',
            html: '',
            thoughtHtml: '',
            timestamp: Date.now(),
            generationTime: 0
        });

        // Сохраняем состояние И ссылку на сообщение
        activeGenerations.value[targetSessionId] = {
            runId: currentRunId,
            startTime: Date.now(),
            generatingMessage: newMsg
        };

        const messagesForGeneration = sessionStore.currentSessionId === targetSessionId
            ? [...sessionStore.currentMessages]
            : await db.getMessagesBySession(targetSessionId);

        await new Promise(resolve => setTimeout(resolve, 10));

        // Добавляем сообщение в UI, если мы находимся в этом чате
        if (sessionStore.currentSessionId === targetSessionId) {
            sessionStore.currentMessages = [...sessionStore.currentMessages, newMsg as Message];
        }

        // === ПЕРЕМЕННЫЕ ДЛЯ ЭФФЕКТА ПЕЧАТНОЙ МАШИНКИ ===
        let targetText = '';
        let targetThought = '';
        let isAnimating = false;
        let animationFrameId: number = 0;

        const typewriterLoop = () => {
            // --- УМНАЯ ПАУЗА ПРИ ВЫДЕЛЕНИИ ТЕКСТА И КОПИРОВАНИИ ---
            const selection = window.getSelection();
            const hasSelection = selection && selection.toString().trim().length > 0;
            const isForcedPause = Date.now() < pauseUntil;

            // Если юзер выделяет текст или нажал Copy, мы крутим цикл вхолостую.
            // DOM не обновляется, но targetText в фоне продолжает наполняться.
            if (hasSelection || isForcedPause) {
                animationFrameId = requestAnimationFrame(typewriterLoop);
                return;
            }

            let changed = false;

            if (newMsg.text.length < targetText.length) {
                const diff = targetText.length - newMsg.text.length;
                // Когда снимаем с паузы, он ускорится и быстро выведет всё накопившееся
                const charsToAdd = Math.max(1, Math.ceil(diff / 4));
                newMsg.text += targetText.substring(newMsg.text.length, newMsg.text.length + charsToAdd);
                newMsg.html = renderMarkdown(newMsg.text);
                changed = true;
            }

            const currentThoughtLen = newMsg.thought?.length || 0;
            if (currentThoughtLen < targetThought.length) {
                const diff = targetThought.length - currentThoughtLen;
                const charsToAdd = Math.max(1, Math.ceil(diff / 4));
                newMsg.thought = (newMsg.thought || '') + targetThought.substring(currentThoughtLen, currentThoughtLen + charsToAdd);
                newMsg.thoughtHtml = renderMarkdown(newMsg.thought);
                changed = true;
            }

            if (newMsg.text.length < targetText.length || currentThoughtLen < targetThought.length) {
                animationFrameId = requestAnimationFrame(typewriterLoop);
            } else {
                isAnimating = false;
            }
        };

        try {
            const stream = generateResponseStream(
                auth.apiKey,
                auth.baseUrl,
                messagesForGeneration,
                session.model || config.selectedModelId,
                session.systemInstruction || ''
            );

            let finalUsage: any = undefined;

            for await (const chunk of stream) {
                if (activeGenerations.value[targetSessionId]?.runId !== currentRunId) {
                    break;
                }

                if (chunk.text) targetText += chunk.text;
                if (chunk.thought) targetThought += chunk.thought;
                if (chunk.thoughtSignature) newMsg.thoughtSignature = chunk.thoughtSignature;
                if (chunk.usage) finalUsage = chunk.usage;

                if (!isAnimating) {
                    isAnimating = true;
                    typewriterLoop();
                }
            }

            while (isAnimating && activeGenerations.value[targetSessionId]?.runId === currentRunId) {
                await new Promise(resolve => setTimeout(resolve, 50));
            }

            cancelAnimationFrame(animationFrameId);

            newMsg.text = targetText;
            newMsg.html = renderMarkdown(targetText);
            if (targetThought) {
                newMsg.thought = targetThought;
                newMsg.thoughtHtml = renderMarkdown(targetThought);
            }

            if (activeGenerations.value[targetSessionId]?.runId === currentRunId) {
                const generationDuration = Date.now() - activeGenerations.value[targetSessionId].startTime;
                newMsg.generationTime = generationDuration;

                await db.putMessage(newMsg);
                sessionStore.touchSession(targetSessionId);

                if (finalUsage) {
                    const pureTokens = finalUsage.promptTokens + finalUsage.responseTokens + 1;
                    callbacks.onTokensUpdate(targetSessionId, pureTokens);
                } else {
                    if (sessionStore.currentSessionId === targetSessionId) {
                        callbacks.onTokensRefresh();
                    }
                }
            } else {
                await db.putMessage(newMsg);
                sessionStore.touchSession(targetSessionId);
            }

        } catch (error: any) {
            cancelAnimationFrame(animationFrameId);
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