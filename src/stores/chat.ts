import { defineStore } from 'pinia';
import { ref, computed, watch } from 'vue';
import { useAuthStore } from './auth';
import { useConfigStore } from './config';
import { useSessionStore } from './sessions';
import { generateResponse, countTokens } from '../api/gemini';
import type { Message, Attachment } from '../types/chat';
import { renderMarkdown } from "../utils/markdown";

export const useChatStore = defineStore('chat', () => {
    const auth = useAuthStore();
    const config = useConfigStore();
    const sessionStore = useSessionStore();

    // --- Состояние ---
    const generatingSessionId = ref<string | null>(null);
    const isStopRequested = ref(false);
    const totalSessionTokens = ref(0);
    const promptTokens = ref(0);

    // --- Геттеры (проксируем из sessionStore) ---
    const currentSession = computed(() => sessionStore.currentSession);
    const messages = computed(() => currentSession.value?.messages || []);
    const isGenerating = computed(() =>
        generatingSessionId.value !== null && generatingSessionId.value === sessionStore.currentSessionId
    );

    // --- Логика токенов ---
    async function updateSessionTokens() {
        if (!currentSession.value || !auth.apiKey || !config.selectedModelId) {
            totalSessionTokens.value = 0; return;
        }
        try {
            totalSessionTokens.value = await countTokens(
                auth.apiKey, auth.baseUrl, config.selectedModelId, currentSession.value.messages
            );
        } catch (e) {
            totalSessionTokens.value = 0;
        }
    }

    async function updatePromptTokens(text: string, attachments: Attachment[]) {
        if (!auth.apiKey || !config.selectedModelId) return;
        if (!text.trim() && attachments.length === 0) {
            promptTokens.value = 0; return;
        }
        promptTokens.value = await countTokens(
            auth.apiKey, auth.baseUrl, config.selectedModelId, [], text, attachments
        );
    }

    // --- Методы AI ---
    async function sendMessage(text: string, attachments?: Attachment[]) {
        if ((!text.trim() && (!attachments || attachments.length === 0)) || isGenerating.value) return;

        if (!sessionStore.currentSessionId) {
            sessionStore.createSession(config.selectedModelId, config.systemPrompt);
        }

        const session = currentSession.value!;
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

        await _executeAI(session.id);
    }

    async function _executeAI(targetSessionId: string) {
        const session = sessionStore.sessions.find(s => s.id === targetSessionId);
        if (!session) return;

        generatingSessionId.value = targetSessionId;
        isStopRequested.value = false;

        try {
            const result = await generateResponse(
                auth.apiKey, auth.baseUrl, session.messages,
                session.model || config.selectedModelId, session.systemInstruction || ''
            );

            if (isStopRequested.value) return;

            session.messages.push({
                id: crypto.randomUUID(), role: 'model',
                text: result.text, thought: result.thought, thoughtSignature: result.thoughtSignature,
                html: renderMarkdown(result.text),
                thoughtHtml: result.thought ? renderMarkdown(result.thought) : undefined,
                timestamp: Date.now()
            });

            sessionStore.touchSession(targetSessionId);
            generatingSessionId.value = null; // Выключаем индикатор
            updateSessionTokens(); // Обновляем токены в фоне
        } catch (error: any) {
            if (isStopRequested.value) return;
            session.messages.push({
                id: crypto.randomUUID(), role: 'error',
                text: `⚠️ Error: ${error.message}`, timestamp: Date.now()
            });
        } finally {
            generatingSessionId.value = null;
        }
    }

    function stopGeneration() {
        isStopRequested.value = true;
        generatingSessionId.value = null;
    }

    // --- Работа с сообщениями ---
    async function retry(messageId: string) {
        if (!currentSession.value || isGenerating.value) return;
        const idx = currentSession.value.messages.findIndex(m => m.id === messageId);
        if (idx === -1) return;

        const message = currentSession.value.messages[idx];
        currentSession.value.messages.splice(message.role === 'user' ? idx + 1 : idx);

        config.recordModelUsage(currentSession.value.model || config.selectedModelId);
        sessionStore.touchSession(currentSession.value.id);

        await updateSessionTokens();
        await _executeAI(currentSession.value.id);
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
            updateSessionTokens();
        }
    }

    // --- Вложения ---
    async function updateAttachment(messageId: string, attachmentId: string, newContent: string) {
        const msg = currentSession.value?.messages.find(m => m.id === messageId);
        const att = msg?.attachments?.find(a => a.id === attachmentId);
        if (att) {
            att.content = newContent;
            await updateSessionTokens();
        }
    }

    async function deleteAttachment(messageId: string, attachmentId: string) {
        const msg = currentSession.value?.messages.find(m => m.id === messageId);
        if (msg?.attachments) {
            msg.attachments = msg.attachments.filter(a => a.id !== attachmentId);
            await updateSessionTokens();
        }
    }

    // --- Синхронизация (Конфиг <-> Сессия) ---
    watch(() => sessionStore.currentSessionId, (newId) => {
        if (newId && currentSession.value) {
            config.selectedModelId = currentSession.value.model || '';
            config.systemPrompt = currentSession.value.systemInstruction || '';
            updateSessionTokens();
        } else {
            totalSessionTokens.value = 0;
        }
    }, { immediate: true });

    watch(() => config.selectedModelId, (newModel) => {
        if (currentSession.value && newModel && currentSession.value.model !== newModel) {
            currentSession.value.model = newModel;
            updateSessionTokens();
        }
    });

    watch(() => config.systemPrompt, (newPrompt) => {
        if (currentSession.value && currentSession.value.systemInstruction !== newPrompt) {
            currentSession.value.systemInstruction = newPrompt;
        }
    });

    return {
        // Состояние (проксируем реактивность)
        sessions: computed(() => sessionStore.sessions),
        currentSessionId: computed(() => sessionStore.currentSessionId),
        generatingSessionId, promptTokens, messages, currentSession, isGenerating, totalSessionTokens,

        // Actions (AI)
        sendMessage, stopGeneration, retry, updatePromptTokens, updateSessionTokens,

        // Actions (Messages)
        editMessage, deleteMessage, clearChat, updateAttachment, deleteAttachment,

        // Actions (Sessions - проксируем методы)
        createNewChat: () => sessionStore.createSession(config.selectedModelId, config.systemPrompt),
        switchSession: sessionStore.switchSession,
        deleteSession: sessionStore.deleteSession,
        nextSession: sessionStore.nextSession,
        prevSession: sessionStore.prevSession,
        saveSessionScroll: sessionStore.saveSessionScroll
    };
});