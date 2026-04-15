// src/stores/chat.ts
import { defineStore } from 'pinia';
import {computed, ref, watch} from 'vue';
import { useConfigStore } from './config';
import { useSessionStore } from './sessions';
import { useStatsStore } from './stats';
import { useAuthStore } from './auth';
import { generateResponseStream } from '../api/gemini';
import type { Message } from '../types/chat';
import * as db from '../utils/db';

import { useTokenCounter } from '../composables/chat/useTokenCounter';
import { useMessageManager } from '../composables/chat/useMessageManager';
import { useChatGenerator } from '../composables/chat/useChatGenerator';
import {calculateCost} from "../utils/pricing";

export const useChatStore = defineStore('chat', () => {
    const config = useConfigStore();
    const sessionStore = useSessionStore();
    const statsStore = useStatsStore();

    // 1. Токены
    const tokenCounter = useTokenCounter();

    // 2. Управление сообщениями (CRUD)
    const messageManager = useMessageManager(tokenCounter.updateSessionTokens);

    const targetScrollMessageId = ref<string | null>(null);
    const searchPreviewMessageId = ref<string | null>(null);
    const searchPreviewSessionId = ref<string | null>(null);

    function triggerScrollToMessage(messageId: string) {
        targetScrollMessageId.value = messageId;
        // Сбрасываем через секунду, чтобы можно было кликнуть повторно
        setTimeout(() => { targetScrollMessageId.value = null; }, 1000);
    }

    function setPreviewContext(sessionId: string | null, messageId: string | null) {
        searchPreviewSessionId.value = sessionId;
        searchPreviewMessageId.value = messageId;
    }

    // 3. Генерация AI
    const chatGenerator = useChatGenerator({
        // --- ПРОКИДЫВАЕМ НАШ МЕТОД ЛОКАЛЬНОГО ПОДСЧЕТА ---
        estimateMessageTokens: (text, attachments) => {
            return tokenCounter.updatePromptTokens(text, attachments || []);
        },

        onTokensUpdate: (sessionId, historyTokens, billedInput, billedOutput, newUserTokens) => {
            if (sessionStore.currentSessionId === sessionId) {
                tokenCounter.totalSessionTokens.value = historyTokens;
            }

            const session = sessionStore.sessions.find(s => s.id === sessionId);
            if (session) {
                const modelUsed = session.model || config.selectedModelId;

                // newUserTokens — это локально рассчитанное число, которое мы прокинули!
                const cost = calculateCost(modelUsed, billedInput, newUserTokens, billedOutput);

                sessionStore.addSessionCost(sessionId, cost, historyTokens);
                statsStore.addCost(modelUsed, cost);
            }

            sessionStore.updateSessionTokenCount(sessionId, historyTokens);
        },
        onPromptReset: () => {
            if (sessionStore.currentSessionId) {
                const optimisticTotal = tokenCounter.totalSessionTokens.value + tokenCounter.promptTokens.value;
                tokenCounter.totalSessionTokens.value = optimisticTotal;
                sessionStore.updateSessionTokenCount(sessionStore.currentSessionId, optimisticTotal);
            }
            tokenCounter.promptTokens.value = 0;
        },
        onTokensRefresh: () => {
            tokenCounter.updateSessionTokens();
        }
    });

    // --- Синхронизация при смене чата ---
    watch([() => sessionStore.currentSessionId, () => sessionStore.isLoaded], ([newId, isLoaded]) => {
        if (!isLoaded) return;
        if (newId && sessionStore.currentSession) {
            // Игнорируем обновление настроек, если это системная сессия "Заметки"
            if (!sessionStore.currentSession.isNotes) {
                config.selectedModelId = sessionStore.currentSession.model || '';
                config.systemPrompt = sessionStore.currentSession.systemInstruction || '';
                config.useGoogleSearch = sessionStore.currentSession.useGoogleSearch ?? false;

                config.useGrokSearch = sessionStore.currentSession.useGrokSearch ?? false;
                config.grokModel = sessionStore.currentSession.grokModel || 'grok-3-auto';

                config.thinkingLevel = sessionStore.currentSession.thinkingLevel || 'high';
                config.thinkingBudget = sessionStore.currentSession.thinkingBudget ?? -1;
            }
            tokenCounter.totalSessionTokens.value = sessionStore.currentSession.tokenCount || 0;
        } else {
            tokenCounter.totalSessionTokens.value = 0;
        }
    }, { immediate: true });

    watch(() => config.thinkingLevel, (newVal) => {
        if (sessionStore.currentSession && !sessionStore.currentSession.isNotes && sessionStore.currentSession.thinkingLevel !== newVal) {
            sessionStore.currentSession.thinkingLevel = newVal;
            sessionStore.triggerSave(sessionStore.currentSession.id);
            sessionStore.triggerCloudSync(sessionStore.currentSession.id);
        }
    });

    watch(() => config.thinkingBudget, (newVal) => {
        if (sessionStore.currentSession && !sessionStore.currentSession.isNotes && sessionStore.currentSession.thinkingBudget !== newVal) {
            sessionStore.currentSession.thinkingBudget = newVal;
            sessionStore.triggerSave(sessionStore.currentSession.id);
            sessionStore.triggerCloudSync(sessionStore.currentSession.id);
        }
    });

    // Автосохранение модели
    watch(() => config.selectedModelId, (newModel) => {
        if (sessionStore.currentSession && !sessionStore.currentSession.isNotes && newModel && sessionStore.currentSession.model !== newModel) {
            sessionStore.currentSession.model = newModel;
            sessionStore.triggerSave(sessionStore.currentSession.id);
            sessionStore.triggerCloudSync(sessionStore.currentSession.id);
        }
    });

    watch(() => config.useGoogleSearch, (newVal) => {
        if (sessionStore.currentSession && !sessionStore.currentSession.isNotes && sessionStore.currentSession.useGoogleSearch !== newVal) {
            sessionStore.currentSession.useGoogleSearch = newVal;
            sessionStore.triggerSave(sessionStore.currentSession.id);
            sessionStore.triggerCloudSync(sessionStore.currentSession.id);
        }
    });

    // Автосохранение системного промпта
    watch(() => config.systemPrompt, (newPrompt) => {
        if (sessionStore.currentSession && !sessionStore.currentSession.isNotes && sessionStore.currentSession.systemInstruction !== newPrompt) {
            sessionStore.currentSession.systemInstruction = newPrompt;
            sessionStore.triggerSave(sessionStore.currentSession.id);
            sessionStore.triggerCloudSync(sessionStore.currentSession.id);
        }
    });

    watch(() => config.useGrokSearch, (newVal) => {
        if (sessionStore.currentSession && !sessionStore.currentSession.isNotes && sessionStore.currentSession.useGrokSearch !== newVal) {
            sessionStore.currentSession.useGrokSearch = newVal;
            sessionStore.triggerSave(sessionStore.currentSession.id);
            sessionStore.triggerCloudSync(sessionStore.currentSession.id);
        }
    });

    watch(() => config.grokModel, (newVal) => {
        if (sessionStore.currentSession && !sessionStore.currentSession.isNotes && sessionStore.currentSession.grokModel !== newVal) {
            sessionStore.currentSession.grokModel = newVal;
            sessionStore.triggerSave(sessionStore.currentSession.id);
            sessionStore.triggerCloudSync(sessionStore.currentSession.id);
        }
    });

    const isNotesSession = computed(() => sessionStore.currentSession?.isNotes || false);

    async function openNotes() {
        const id = sessionStore.getOrCreateNotesSession();
        await sessionStore.switchSession(id);
    }

    async function copyToNotes(originalMsg: Message) {
        const notesId = sessionStore.getOrCreateNotesSession();

        // Создаем полную независимую копию оригинального сообщения
        const newMsg: Message = JSON.parse(JSON.stringify(originalMsg));

        // Меняем системные поля для новой сессии
        newMsg.id = crypto.randomUUID();
        newMsg.sessionId = notesId;
        newMsg.timestamp = Date.now(); // Ставим свежее время добавления

        // Очищаем лишние связи (например, ветвления), они в заметках не нужны
        delete newMsg.branchedTo;

        // Сохраняем в БД и обновляем счетчики
        await db.putMessage(newMsg);
        sessionStore.incrementUnreadCount(notesId, 1);
        sessionStore.touchSession(notesId);

        // Если чат заметок сейчас открыт у пользователя, сразу показываем сообщение
        if (sessionStore.currentSessionId === notesId) {
            sessionStore.currentMessages = [...sessionStore.currentMessages, newMsg];
        }
    }

    const isGeneratingTitle = ref(false);

    async function generateChatTitle(sessionId: string) {
        const session = sessionStore.sessions.find(s => s.id === sessionId);
        if (!session) return;

        // Явно указываем TypeScript, что мы получаем массив сообщений
        const msgs = (await db.getMessagesBySession(sessionId)) as Message[];
        if (!msgs || msgs.length === 0) return;

        isGeneratingTitle.value = true;
        const auth = useAuthStore();

        try {
            // Берем 3 первых и 3 последних сообщения, чтобы не тратить лишние токены
            let contextMsgs: Message[] = msgs;
            if (msgs.length > 6) {
                contextMsgs = [
                    ...msgs.slice(0, 3),
                    { id: '...', sessionId, role: 'user', text: '[...пропущена середина диалога...]', timestamp: 0 } as Message,
                    ...msgs.slice(-3)
                ];
            }

            // Явно указываем тип (m: Message) для решения ошибки TS7006
            const textContext = contextMsgs.map((m: Message) => `${m.role === 'user' ? 'User' : 'AI'}: ${m.text}`).join('\n').substring(0, 8000);

            const prompt = `Provide a short, concise, and descriptive title for this conversation (maximum 3-5 words). Respond ONLY with the title. Do NOT wrap the title in quotes.\n\nConversation:\n${textContext}`;

            const dummyHistory: Message[] = [{
                id: 'dummy',
                sessionId: 'dummy',
                role: 'user',
                text: prompt,
                timestamp: Date.now()
            }];

            const modelId = config.titleModelId || 'models/gemini-2.5-flash';

            const stream = generateResponseStream(
                auth.apiKey,
                auth.baseUrl,
                dummyHistory,
                modelId,
                "You are an assistant that generates extremely concise chat titles.",
                false,
                undefined,
                0
            );

            let generatedTitle = '';
            for await (const chunk of stream) {
                if (chunk.text) generatedTitle += chunk.text;
            }

            let cleanTitle = generatedTitle.replace(/^["']|["']$/g, '').trim();
            cleanTitle = cleanTitle.replace(/\.$/, ''); // убираем точку в конце

            if (cleanTitle) {
                if (cleanTitle.length > 50) cleanTitle = cleanTitle.substring(0, 50) + '...';
                session.title = cleanTitle;
                sessionStore.triggerSave(sessionId);
                sessionStore.triggerCloudSync(sessionId);
            }

        } catch (e) {
            console.error("Failed to generate chat title", e);
        } finally {
            isGeneratingTitle.value = false;
        }
    }

    return {
        // Sessions
        sessions: computed(() => sessionStore.sessions),
        currentSessionId: computed(() => sessionStore.currentSessionId),
        currentSession: computed(() => sessionStore.currentSession),
        messages: computed(() => sessionStore.currentMessages),
        isGrokSearching: chatGenerator.isGrokSearching,
        createNewChat: () => {
            // Безопасный fallback модели, если мы создаем чат из Заметок
            let modelId = config.selectedModelId;
            if (!modelId || modelId === 'notes') {
                const flashModel = config.models.find(m => m.name.includes('flash'))?.name;
                modelId = flashModel || config.models[0]?.name || 'models/gemini-2.5-flash';
            }

            return sessionStore.createSession(
                modelId, config.systemPrompt, config.useGoogleSearch,
                config.thinkingLevel, config.thinkingBudget,
                config.cloudSyncMode === 'auto', false,
                config.useGrokSearch, config.grokModel
            );
        },
        switchSession: sessionStore.switchSession,
        deleteSession: sessionStore.deleteSession,
        nextSession: sessionStore.nextSession,
        prevSession: sessionStore.prevSession,
        toggleCloudSync: sessionStore.toggleCloudSync,
        saveDraft: sessionStore.saveDraft,
        saveSessionScroll: sessionStore.saveSessionScroll,
        setCloudSync: sessionStore.setCloudSync,

        // Tokens
        totalSessionTokens: tokenCounter.totalSessionTokens,
        promptTokens: tokenCounter.promptTokens,
        isCountingTokens: tokenCounter.isCountingTokens,
        updateSessionTokens: tokenCounter.updateSessionTokens,
        updatePromptTokens: tokenCounter.updatePromptTokens,

        // Message Manager
        editMessage: messageManager.editMessage,
        deleteMessage: messageManager.deleteMessage,
        updateAttachment: messageManager.updateAttachment,
        deleteAttachment: messageManager.deleteAttachment,
        clearChat: messageManager.clearChat,
        branchChat: messageManager.branchChat,
        clearDriveFileId: sessionStore.clearDriveFileId,
        clearUnreadCount: sessionStore.clearUnreadCount,
        incrementUnreadCount: sessionStore.incrementUnreadCount,
        isSessionSaving: sessionStore.isSessionSaving,

        // Generator
        isGenerating: chatGenerator.isGenerating,
        generationStartTime: chatGenerator.generationStartTime,
        isSessionGenerating: chatGenerator.isSessionGenerating,
        sendMessage: chatGenerator.sendMessage,
        stopGeneration: chatGenerator.stopGeneration,
        retry: chatGenerator.retry,
        retryLastMessage: chatGenerator.retryLastMessage,

        targetScrollMessageId,
        searchPreviewMessageId,
        searchPreviewSessionId,
        triggerScrollToMessage,
        setPreviewContext,
        isGeneratingTitle,
        generateChatTitle,
        isNotesSession,
        openNotes,
        copyToNotes,
        toggleFavorite: sessionStore.toggleFavorite
    };
});