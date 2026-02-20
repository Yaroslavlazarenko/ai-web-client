import { defineStore } from 'pinia';
import { ref, computed, watch, toRaw } from 'vue';
import { useAuthStore } from './auth';
import { useConfigStore } from './config';
import { useSessionStore } from './sessions';
import { generateResponse, countTokens } from '../api/gemini';
import type { Message, Attachment } from '../types/chat';
import { renderMarkdown } from "../utils/markdown";
import * as db from '../utils/db'; // Импортируем IndexedDB для фоновых сохранений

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

    // БЕРЕМ СООБЩЕНИЯ НАПРЯМУЮ ИЗ ВЫДЕЛЕННОГО СТЕЙТА (Оптимизация памяти)
    const messages = computed(() => sessionStore.currentMessages);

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

    function isSessionGenerating(sessionId: string): boolean {
        return !!activeGenerations.value[sessionId];
    }

    // --- Управление таймерами ---
    function _startGlobalTimer() {
        if (!globalTimer) {
            globalTimer = setInterval(() => {
                const now = Date.now();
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

    // Обновление токенов ВСЕЙ истории (Оставляем запрос к API, т.к. это происходит редко)
    async function updateSessionTokens(force = false) {
        if (!currentSession.value || !auth.apiKey || !config.selectedModelId) {
            totalSessionTokens.value = 0; return;
        }

        if (sessionStore.currentMessages.length === 0) {
            totalSessionTokens.value = 0;
            sessionStore.updateSessionTokenCount(currentSession.value.id, 0);
            return;
        }

        isCountingTokens.value = true;
        try {
            const tokens = await countTokens(
                auth.apiKey, auth.baseUrl, config.selectedModelId, sessionStore.currentMessages
            );
            totalSessionTokens.value = tokens;
            sessionStore.updateSessionTokenCount(currentSession.value.id, tokens);
        } catch (e) {
            console.warn('Token count failed', e);
        } finally {
            isCountingTokens.value = false;
        }
    }

    // ЛОКАЛЬНЫЙ подсчет токенов инпута (Без спама API!)
    async function updatePromptTokens(text: string, attachments: Attachment[]) {
        if (!auth.apiKey || !config.selectedModelId) return;
        if (!text.trim() && attachments.length === 0) {
            promptTokens.value = 0;
            return;
        }

        let charsCount = text.length;
        let imageTokens = 0;

        attachments.forEach(att => {
            if (att.type === 'text-file') {
                charsCount += att.content.length;
            } else if (att.type === 'image') {
                imageTokens += 258; // У Gemini картинка фиксированно 258 токенов
            }
        });

        // Математическая аппроксимация (1 токен ≈ 4 символа текста)
        promptTokens.value = Math.ceil(charsCount / 4) + imageTokens;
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

        if (sessionStore.currentMessages.length === 0) {
            const titleText = text || (attachments ? attachments[0].name : 'New Chat');
            session.title = titleText.length > 30 ? titleText.substring(0, 30) + '...' : titleText;
        }

        // ВАЖНО: Используем spread-оператор, так как стейт сообщений теперь shallowRef
        sessionStore.currentMessages = [
            ...sessionStore.currentMessages,
            { id: crypto.randomUUID(), role: 'user', text, attachments, timestamp: Date.now() }
        ];

        config.recordModelUsage(session.model || config.selectedModelId);
        sessionStore.touchSession(session.id); // Триггерит автосохранение
        promptTokens.value = 0;

        _executeAI(session.id);
    }

    async function _executeAI(targetSessionId: string) {
        const session = sessionStore.sessions.find(s => s.id === targetSessionId);
        if (!session) return;

        const currentRunId = crypto.randomUUID();

        activeGenerations.value[targetSessionId] = {
            runId: currentRunId,
            startTime: Date.now(),
            elapsedTime: 0
        };
        _startGlobalTimer();

        await new Promise(resolve => setTimeout(resolve, 10));

        try {
            // Если юзер быстро переключил чат, берем сообщения нужного чата напрямую из БД
            const targetMessages = sessionStore.currentSessionId === targetSessionId
                ? sessionStore.currentMessages
                : await db.get<Message[]>(`messages_${targetSessionId}`) || [];

            const result = await generateResponse(
                auth.apiKey, auth.baseUrl, targetMessages,
                session.model || config.selectedModelId, session.systemInstruction || ''
            );

            if (activeGenerations.value[targetSessionId]?.runId !== currentRunId) return;

            const generationDuration = Date.now() - activeGenerations.value[targetSessionId].startTime;

            const newMsg: Message = {
                id: crypto.randomUUID(), role: 'model',
                text: result.text, thought: result.thought, thoughtSignature: result.thoughtSignature,
                html: renderMarkdown(result.text),
                thoughtHtml: result.thought ? renderMarkdown(result.thought) : undefined,
                timestamp: Date.now(),
                generationTime: generationDuration
            };

            // Если юзер все еще в этом чате - обновляем UI, иначе пишем тихо в БД
            if (sessionStore.currentSessionId === targetSessionId) {
                sessionStore.currentMessages = [...sessionStore.currentMessages, newMsg];
            } else {
                targetMessages.push(newMsg);
                await db.set(`messages_${targetSessionId}`, toRaw(targetMessages));
            }

            sessionStore.touchSession(targetSessionId);

            if (result.usage) {
                if (sessionStore.currentSessionId === targetSessionId) {
                    totalSessionTokens.value = result.usage.totalTokens;
                }
                sessionStore.updateSessionTokenCount(targetSessionId, result.usage.totalTokens);
            } else {
                if (sessionStore.currentSessionId === targetSessionId) updateSessionTokens();
            }

        } catch (error: any) {
            if (activeGenerations.value[targetSessionId]?.runId !== currentRunId) return;

            const errMsg: Message = {
                id: crypto.randomUUID(), role: 'error',
                text: `⚠️ Error: ${error.message}`, timestamp: Date.now()
            };

            if (sessionStore.currentSessionId === targetSessionId) {
                sessionStore.currentMessages = [...sessionStore.currentMessages, errMsg];
            } else {
                const targetMessages = await db.get<Message[]>(`messages_${targetSessionId}`) || [];
                targetMessages.push(errMsg);
                await db.set(`messages_${targetSessionId}`, toRaw(targetMessages));
            }
            sessionStore.touchSession(targetSessionId);
        } finally {
            if (activeGenerations.value[targetSessionId]?.runId === currentRunId) {
                delete activeGenerations.value[targetSessionId];
                _stopGlobalTimerIfEmpty();
            }
        }
    }

    function stopGeneration() {
        const targetId = sessionStore.currentSessionId;
        if (targetId && activeGenerations.value[targetId]) {
            delete activeGenerations.value[targetId];
            _stopGlobalTimerIfEmpty();
        }
    }

    async function retry(messageId: string) {
        if (!currentSession.value || activeGenerations.value[currentSession.value.id]) return;

        const idx = sessionStore.currentMessages.findIndex(m => m.id === messageId);
        if (idx === -1) return;

        const message = sessionStore.currentMessages[idx];

        // Обрезаем массив безопасно для shallowRef
        const newMsgs = [...sessionStore.currentMessages];
        newMsgs.splice(message.role === 'user' ? idx + 1 : idx);
        sessionStore.currentMessages = newMsgs;

        config.recordModelUsage(currentSession.value.model || config.selectedModelId);
        sessionStore.touchSession(currentSession.value.id);

        _executeAI(currentSession.value.id);
    }

    function retryLastMessage() {
        if (!currentSession.value || isGenerating.value || sessionStore.currentMessages.length === 0) return;
        const lastMsg = sessionStore.currentMessages[sessionStore.currentMessages.length - 1];
        retry(lastMsg.id);
    }

    // --- Управление сообщениями ---
    function editMessage(messageId: string, newText: string, clearAttachments = false) {
        if (!currentSession.value) return;

        const newMsgs = [...sessionStore.currentMessages];
        const msg = newMsgs.find(m => m.id === messageId);

        if (msg) {
            msg.text = newText;
            if (clearAttachments) msg.attachments = [];
            if (msg.role === 'model') msg.html = renderMarkdown(newText);
            sessionStore.currentMessages = newMsgs; // Триггер UI

            sessionStore.touchSession(currentSession.value.id);
            updateSessionTokens();
        }
    }

    function deleteMessage(messageId: string) {
        if (!currentSession.value) return;

        const newMsgs = [...sessionStore.currentMessages];
        const idx = newMsgs.findIndex(m => m.id === messageId);
        if (idx !== -1) {
            newMsgs.splice(idx, 1);
            sessionStore.currentMessages = newMsgs;

            sessionStore.touchSession(currentSession.value.id);
            updateSessionTokens();
        }
    }

    function clearChat() {
        if (currentSession.value) {
            sessionStore.currentMessages = [];
            currentSession.value.title = 'New Chat';
            totalSessionTokens.value = 0;
            sessionStore.updateSessionTokenCount(currentSession.value.id, 0);
            sessionStore.touchSession(currentSession.value.id);
        }
    }

    function updateAttachment(messageId: string, attachmentId: string, newContent: string) {
        const newMsgs = [...sessionStore.currentMessages];
        const msg = newMsgs.find(m => m.id === messageId);
        const att = msg?.attachments?.find(a => a.id === attachmentId);

        if (att) {
            att.content = newContent;
            sessionStore.currentMessages = newMsgs;
            sessionStore.touchSession(currentSession.value!.id);
            updateSessionTokens();
        }
    }

    function deleteAttachment(messageId: string, attachmentId: string) {
        const newMsgs = [...sessionStore.currentMessages];
        const msg = newMsgs.find(m => m.id === messageId);

        if (msg?.attachments) {
            msg.attachments = msg.attachments.filter(a => a.id !== attachmentId);
            sessionStore.currentMessages = newMsgs;
            sessionStore.touchSession(currentSession.value!.id);
            updateSessionTokens();
        }
    }

    // --- Ветвление (Branch) ---
    function branchChat(messageId: string) {
        if (!currentSession.value) return;

        const oldSessionId = currentSession.value.id;
        const oldSessionTitle = currentSession.value.title;
        const oldModel = currentSession.value.model || config.selectedModelId;
        const oldSystem = currentSession.value.systemInstruction || config.systemPrompt;

        const currentIndex = sessionStore.currentMessages.findIndex(m => m.id === messageId);
        if (currentIndex === -1) return;

        // Копируем историю
        const historyToCopy = JSON.parse(JSON.stringify(sessionStore.currentMessages.slice(0, currentIndex + 1)));
        delete historyToCopy[historyToCopy.length - 1].branchedTo;

        // Создаем и переключаемся на новую сессию
        const newSessionId = sessionStore.createSession(oldModel, oldSystem);
        const newSession = sessionStore.sessions.find(s => s.id === newSessionId);
        if (!newSession) return;

        // ВАЖНО: При создании сессии произошел switchSession, currentMessages уже пуст и принадлежит новому чату
        sessionStore.currentMessages = historyToCopy;

        newSession.title = oldSessionTitle + ' (Branch)';
        newSession.branchedFrom = {
            sessionId: oldSessionId,
            messageId: messageId
        };

        // Так как старый чат теперь в фоне, обновляем связи о ветвлении напрямую в БД
        db.get<Message[]>(`messages_${oldSessionId}`).then(oldMessages => {
            if (oldMessages) {
                const oldMsg = oldMessages.find(m => m.id === messageId);
                if (oldMsg) {
                    if (!oldMsg.branchedTo) oldMsg.branchedTo = [];
                    oldMsg.branchedTo.push(newSessionId);
                    db.set(`messages_${oldSessionId}`, oldMessages);
                }
            }
        });

        sessionStore.touchSession(newSessionId);
        updateSessionTokens();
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