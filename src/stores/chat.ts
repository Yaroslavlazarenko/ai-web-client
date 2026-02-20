import { defineStore } from 'pinia';
import { ref, computed, watch } from 'vue';
import { useAuthStore } from './auth';
import { useConfigStore } from './config';
import { useSessionStore } from './sessions';
import { generateResponse, countTokens } from '../api/gemini';
import type { Message, Attachment } from '../types/chat';
import { renderMarkdown } from "../utils/markdown";

// Описываем состояние генерации для конкретного чата
interface GenerationState {
    runId: string;
    startTime: number;
    elapsedTime: number;
}

export const useChatStore = defineStore('chat', () => {
    const auth = useAuthStore();
    const config = useConfigStore();
    const sessionStore = useSessionStore();

    // --- Состояние ---
    const totalSessionTokens = ref(0);
    const promptTokens = ref(0);
    const isCountingTokens = ref(false);

    // СЛОВАРЬ АКТИВНЫХ ГЕНЕРАЦИЙ: { [sessionId]: GenerationState }
    const activeGenerations = ref<Record<string, GenerationState>>({});
    let globalTimer: ReturnType<typeof setInterval> | null = null;

    // --- Геттеры ---
    const currentSession = computed(() => sessionStore.currentSession);
    const messages = computed(() => currentSession.value?.messages || []);

    // Генерирует ли текущий открытый чат?
    const isGenerating = computed(() => {
        if (!sessionStore.currentSessionId) return false;
        return !!activeGenerations.value[sessionStore.currentSessionId];
    });

    // Время генерации текущего открытого чата
    const generationElapsedTime = computed(() => {
        if (!sessionStore.currentSessionId) return 0;
        return activeGenerations.value[sessionStore.currentSessionId]?.elapsedTime || 0;
    });

    // Метод для проверки генерации ЛЮБОГО чата (нужно для сайдбара)
    function isSessionGenerating(sessionId: string): boolean {
        return !!activeGenerations.value[sessionId];
    }

    // --- Управление таймерами ---
    function _startGlobalTimer() {
        if (!globalTimer) {
            globalTimer = setInterval(() => {
                const now = Date.now();
                // Обновляем время для ВСЕХ чатов, которые сейчас генерируют
                for (const sessionId in activeGenerations.value) {
                    activeGenerations.value[sessionId].elapsedTime = now - activeGenerations.value[sessionId].startTime;
                }
            }, 100);
        }
    }

    function _stopGlobalTimerIfEmpty() {
        if (Object.keys(activeGenerations.value).length === 0 && globalTimer) {
            clearInterval(globalTimer);
            globalTimer = null;
        }
    }

    // --- Логика токенов ---
    async function updateSessionTokens(force = false) {
        if (!currentSession.value || !auth.apiKey || !config.selectedModelId) {
            totalSessionTokens.value = 0; return;
        }

        if (currentSession.value.messages.length === 0) {
            totalSessionTokens.value = 0;
            sessionStore.updateSessionTokenCount(currentSession.value.id, 0);
            return;
        }

        isCountingTokens.value = true; // <--- ВКЛЮЧАЕМ СПИННЕР
        try {
            const tokens = await countTokens(
                auth.apiKey, auth.baseUrl, config.selectedModelId, currentSession.value.messages
            );
            totalSessionTokens.value = tokens;
            sessionStore.updateSessionTokenCount(currentSession.value.id, tokens);
        } catch (e) {
            console.warn('Token count failed', e);
        } finally {
            isCountingTokens.value = false; // <--- ВЫКЛЮЧАЕМ СПИННЕР
        }
    }

    function branchChat(messageId: string) {
        if (!currentSession.value) return;

        const oldSessionId = currentSession.value.id;
        const oldSessionTitle = currentSession.value.title;
        const oldModel = currentSession.value.model || config.selectedModelId;
        const oldSystem = currentSession.value.systemInstruction || config.systemPrompt;

        const currentIndex = currentSession.value.messages.findIndex(m => m.id === messageId);
        if (currentIndex === -1) return;

        const historyToCopy = JSON.parse(JSON.stringify(currentSession.value.messages.slice(0, currentIndex + 1)));
        delete historyToCopy[historyToCopy.length - 1].branchedTo;

        const newSessionId = sessionStore.createSession(oldModel, oldSystem);
        const newSession = sessionStore.sessions.find(s => s.id === newSessionId);
        if (!newSession) return;

        newSession.messages = historyToCopy;
        newSession.title = oldSessionTitle + ' (Branch)';
        newSession.branchedFrom = {
            sessionId: oldSessionId,
            messageId: messageId
        };

        const oldSession = sessionStore.sessions.find(s => s.id === oldSessionId);
        if (oldSession) {
            const oldMessage = oldSession.messages.find(m => m.id === messageId);
            if (oldMessage) {
                if (!oldMessage.branchedTo) oldMessage.branchedTo = [];
                oldMessage.branchedTo.push(newSessionId);
            }
        }

        updateSessionTokens();
    }

    function retryLastMessage() {
        if (!currentSession.value || isGenerating.value || currentSession.value.messages.length === 0) return;
        const lastMsg = currentSession.value.messages[currentSession.value.messages.length - 1];
        retry(lastMsg.id);
    }

    async function updatePromptTokens(text: string, attachments: Attachment[]) {
        if (!auth.apiKey || !config.selectedModelId) return;
        if (!text.trim() && attachments.length === 0) {
            promptTokens.value = 0; return;
        }

        isCountingTokens.value = true; // <--- ВКЛЮЧАЕМ СПИННЕР
        try {
            promptTokens.value = await countTokens(
                auth.apiKey, auth.baseUrl, config.selectedModelId, [], text, attachments
            );
        } finally {
            isCountingTokens.value = false; // <--- ВЫКЛЮЧАЕМ СПИННЕР
        }
    }


    // --- Методы AI ---
    async function sendMessage(text: string, attachments?: Attachment[]) {
        let targetSessionId = sessionStore.currentSessionId;

        // Надежно блокируем, если именно этот чат уже генерирует
        if (targetSessionId && activeGenerations.value[targetSessionId]) return;

        if ((!text.trim() && (!attachments || attachments.length === 0))) return;

        if (!targetSessionId) {
            targetSessionId = sessionStore.createSession(config.selectedModelId, config.systemPrompt);
        }

        const session = sessionStore.sessions.find(s => s.id === targetSessionId);
        if (!session) return;

        if (session.messages.length === 0) {
            const titleText = text || (attachments ? attachments[0].name : 'New Chat');
            session.title = titleText.length > 30 ? titleText.substring(0, 30) + '...' : titleText;
        }

        session.messages.push({
            id: crypto.randomUUID(), role: 'user', text, attachments, timestamp: Date.now()
        });

        config.recordModelUsage(session.model || config.selectedModelId);
        sessionStore.touchSession(session.id);
        promptTokens.value = 0;

        // Не ждем `await`, чтобы пользователь мог сразу переключиться на другой чат
        _executeAI(session.id);
    }

    async function _executeAI(targetSessionId: string) {
        const session = sessionStore.sessions.find(s => s.id === targetSessionId);
        if (!session) return;

        const currentRunId = crypto.randomUUID();

        // РЕГИСТРИРУЕМ ГЕНЕРАЦИЮ ДЛЯ ЭТОГО ЧАТА
        activeGenerations.value[targetSessionId] = {
            runId: currentRunId,
            startTime: Date.now(),
            elapsedTime: 0
        };
        _startGlobalTimer();

        // Форсируем браузер отрисовать интерфейс (крутилки и блокировку кнопок)
        await new Promise(resolve => setTimeout(resolve, 10));

        try {
            const result = await generateResponse(
                auth.apiKey, auth.baseUrl, session.messages,
                session.model || config.selectedModelId, session.systemInstruction || ''
            );

            // ПРОВЕРЯЕМ, НЕ БЫЛА ЛИ ОСТАНОВЛЕНА ИМЕННО ЭТА ГЕНЕРАЦИЯ
            if (activeGenerations.value[targetSessionId]?.runId !== currentRunId) return;

            const generationDuration = Date.now() - activeGenerations.value[targetSessionId].startTime;

            session.messages.push({
                id: crypto.randomUUID(), role: 'model',
                text: result.text, thought: result.thought, thoughtSignature: result.thoughtSignature,
                html: renderMarkdown(result.text),
                thoughtHtml: result.thought ? renderMarkdown(result.thought) : undefined,
                timestamp: Date.now(),
                generationTime: generationDuration
            });

            sessionStore.touchSession(targetSessionId);

            if (result.usage) {
                // Обновляем общие токены только если юзер СЕЙЧАС смотрит этот чат
                if (sessionStore.currentSessionId === targetSessionId) {
                    totalSessionTokens.value = result.usage.totalTokens;
                }
                sessionStore.updateSessionTokenCount(targetSessionId, result.usage.totalTokens);
            } else {
                if (sessionStore.currentSessionId === targetSessionId) updateSessionTokens();
            }

        } catch (error: any) {
            if (activeGenerations.value[targetSessionId]?.runId !== currentRunId) return;
            session.messages.push({
                id: crypto.randomUUID(), role: 'error',
                text: `⚠️ Error: ${error.message}`, timestamp: Date.now()
            });
        } finally {
            // ОЧИЩАЕМ СОСТОЯНИЕ ИМЕННО ЭТОГО ЧАТА
            if (activeGenerations.value[targetSessionId]?.runId === currentRunId) {
                delete activeGenerations.value[targetSessionId];
                _stopGlobalTimerIfEmpty();
            }
        }
    }

    // Остановка (Escape / Кнопка Stop). Останавливает генерацию в ТЕКУЩЕМ чате
    function stopGeneration() {
        const targetId = sessionStore.currentSessionId;
        if (targetId && activeGenerations.value[targetId]) {
            delete activeGenerations.value[targetId];
            _stopGlobalTimerIfEmpty();
        }
    }

    async function retry(messageId: string) {
        if (!currentSession.value || activeGenerations.value[currentSession.value.id]) return;

        const idx = currentSession.value.messages.findIndex(m => m.id === messageId);
        if (idx === -1) return;

        const message = currentSession.value.messages[idx];
        currentSession.value.messages.splice(message.role === 'user' ? idx + 1 : idx);

        config.recordModelUsage(currentSession.value.model || config.selectedModelId);
        sessionStore.touchSession(currentSession.value.id);

        _executeAI(currentSession.value.id);
    }

    function editMessage(messageId: string, newText: string, clearAttachments = false) {
        if (!currentSession.value) return;
        const msg = currentSession.value.messages.find(m => m.id === messageId);
        if (msg) {
            msg.text = newText;
            if (clearAttachments) msg.attachments = [];
            if (msg.role === 'model') msg.html = renderMarkdown(newText);
            updateSessionTokens();
        }
    }

    function deleteMessage(messageId: string) {
        if (!currentSession.value) return;
        const idx = currentSession.value.messages.findIndex(m => m.id === messageId);
        if (idx !== -1) {
            currentSession.value.messages.splice(idx, 1);
            updateSessionTokens();
        }
    }

    function clearChat() {
        if (currentSession.value) {
            currentSession.value.messages = [];
            currentSession.value.title = 'New Chat';
            totalSessionTokens.value = 0;
            sessionStore.updateSessionTokenCount(currentSession.value.id, 0);
        }
    }

    function updateAttachment(messageId: string, attachmentId: string, newContent: string) {
        const msg = currentSession.value?.messages.find(m => m.id === messageId);
        const att = msg?.attachments?.find(a => a.id === attachmentId);
        if (att) {
            att.content = newContent;
            updateSessionTokens(); // Без await! Подсчет пойдет в фоне.
        }
    }

    function deleteAttachment(messageId: string, attachmentId: string) {
        const msg = currentSession.value?.messages.find(m => m.id === messageId);
        if (msg?.attachments) {
            msg.attachments = msg.attachments.filter(a => a.id !== attachmentId);
            updateSessionTokens(); // Без await!
        }
    }

    // --- Синхронизация ---
    watch([() => sessionStore.currentSessionId, () => sessionStore.isLoaded], ([newId, isLoaded]) => {
        if (!isLoaded) return;
        if (newId && currentSession.value) {
            config.selectedModelId = currentSession.value.model || '';
            config.systemPrompt = currentSession.value.systemInstruction || '';
            totalSessionTokens.value = currentSession.value.tokenCount || 0;
        } else {
            totalSessionTokens.value = 0;
        }
    }, { immediate: true });

    watch(() => config.selectedModelId, (newModel) => {
        if (currentSession.value && newModel && currentSession.value.model !== newModel) {
            currentSession.value.model = newModel;
        }
    });

    watch(() => config.systemPrompt, (newPrompt) => {
        if (currentSession.value && currentSession.value.systemInstruction !== newPrompt) {
            currentSession.value.systemInstruction = newPrompt;
        }
    });

    return {
        sessions: computed(() => sessionStore.sessions),
        currentSessionId: computed(() => sessionStore.currentSessionId),

        promptTokens, messages, currentSession, isGenerating, totalSessionTokens,
        generationElapsedTime,

        sendMessage, stopGeneration, retry, retryLastMessage,
        updatePromptTokens, updateSessionTokens,
        editMessage, deleteMessage, clearChat, updateAttachment, deleteAttachment,
        branchChat, isSessionGenerating, isCountingTokens,

        createNewChat: () => sessionStore.createSession(config.selectedModelId, config.systemPrompt),
        saveDraft: sessionStore.saveDraft,
        switchSession: sessionStore.switchSession,
        deleteSession: sessionStore.deleteSession,
        nextSession: sessionStore.nextSession,
        prevSession: sessionStore.prevSession,
        saveSessionScroll: sessionStore.saveSessionScroll
    };
});