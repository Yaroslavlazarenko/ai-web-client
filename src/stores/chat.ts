import { defineStore } from 'pinia';
import {computed, ref, watch} from 'vue';
import { useConfigStore } from './config';
import { useSessionStore } from './sessions';
import { useStatsStore } from './stats';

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
        onTokensUpdate: (sessionId, historyTokens, billedInput, billedOutput) => {

            // 1. ОБНОВЛЯЕМ UI (Здесь только чистая история, без мыслей!)
            if (sessionStore.currentSessionId === sessionId) {
                tokenCounter.totalSessionTokens.value = historyTokens;
            }

            // 2. СЧИТАЕМ ДЕНЬГИ (Здесь учитываем всё: и мысли, и инструменты)
            const session = sessionStore.sessions.find(s => s.id === sessionId);
            if (session) {
                // Берем размер предыдущей чистой истории для расчета кэша
                const prevHistoryTokens = session.lastPromptTokens || 0;
                const modelUsed = session.model || config.selectedModelId;

                // Передаем платные токены в калькулятор
                const cost = calculateCost(modelUsed, billedInput, prevHistoryTokens, billedOutput);

                // ЗАПОМИНАЕМ historyTokens как базу для следующего хода
                sessionStore.addSessionCost(sessionId, cost, historyTokens);
                statsStore.addCost(modelUsed, cost);
            }

            // Сохраняем токены UI в БД
            sessionStore.updateSessionTokenCount(sessionId, historyTokens);
        },
        onPromptReset: () => {
            // ОПТИМИСТИЧНОЕ ОБНОВЛЕНИЕ:
            // Прибавляем токены ввода к общему счетчику сразу после нажатия "Отправить"
            if (sessionStore.currentSessionId) {
                const optimisticTotal = tokenCounter.totalSessionTokens.value + tokenCounter.promptTokens.value;
                tokenCounter.totalSessionTokens.value = optimisticTotal;
                sessionStore.updateSessionTokenCount(sessionStore.currentSessionId, optimisticTotal);
            }
            // Сбрасываем токены текущего ввода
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
            config.selectedModelId = sessionStore.currentSession.model || '';
            config.systemPrompt = sessionStore.currentSession.systemInstruction || '';
            config.useGoogleSearch = sessionStore.currentSession.useGoogleSearch ?? false;

            config.thinkingLevel = sessionStore.currentSession.thinkingLevel || 'high';
            config.thinkingBudget = sessionStore.currentSession.thinkingBudget ?? -1;

            tokenCounter.totalSessionTokens.value = sessionStore.currentSession.tokenCount || 0;
        } else {
            tokenCounter.totalSessionTokens.value = 0;
        }
    }, { immediate: true });

    watch(() => config.thinkingLevel, (newVal) => {
        if (sessionStore.currentSession && sessionStore.currentSession.thinkingLevel !== newVal) {
            sessionStore.currentSession.thinkingLevel = newVal;
            sessionStore.triggerSave(sessionStore.currentSession.id);
            sessionStore.triggerCloudSync(sessionStore.currentSession.id);
        }
    });

    watch(() => config.thinkingBudget, (newVal) => {
        if (sessionStore.currentSession && sessionStore.currentSession.thinkingBudget !== newVal) {
            sessionStore.currentSession.thinkingBudget = newVal;
            sessionStore.triggerSave(sessionStore.currentSession.id);
            sessionStore.triggerCloudSync(sessionStore.currentSession.id);
        }
    });

    // Автосохранение модели
    watch(() => config.selectedModelId, (newModel) => {
        if (sessionStore.currentSession && newModel && sessionStore.currentSession.model !== newModel) {
            sessionStore.currentSession.model = newModel;
            sessionStore.triggerSave(sessionStore.currentSession.id);
            sessionStore.triggerCloudSync(sessionStore.currentSession.id);
        }
    });

    watch(() => config.useGoogleSearch, (newVal) => {
        if (sessionStore.currentSession && sessionStore.currentSession.useGoogleSearch !== newVal) {
            sessionStore.currentSession.useGoogleSearch = newVal;
            sessionStore.triggerSave(sessionStore.currentSession.id);
            sessionStore.triggerCloudSync(sessionStore.currentSession.id);
        }
    });

    // Автосохранение системного промпта
    watch(() => config.systemPrompt, (newPrompt) => {
        if (sessionStore.currentSession && sessionStore.currentSession.systemInstruction !== newPrompt) {
            sessionStore.currentSession.systemInstruction = newPrompt;
            sessionStore.triggerSave(sessionStore.currentSession.id);
            sessionStore.triggerCloudSync(sessionStore.currentSession.id);
        }
    });

    return {
        // Sessions
        sessions: computed(() => sessionStore.sessions),
        currentSessionId: computed(() => sessionStore.currentSessionId),
        currentSession: computed(() => sessionStore.currentSession),
        messages: computed(() => sessionStore.currentMessages),
        createNewChat: () => sessionStore.createSession(
            config.selectedModelId,
            config.systemPrompt,
            config.useGoogleSearch,
            config.thinkingLevel,
            config.thinkingBudget,
            config.cloudSyncMode === 'auto'
        ),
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
        setPreviewContext
    };
});