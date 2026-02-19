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
    const activeGenerationId = ref<string | null>(null);
    const totalSessionTokens = ref(0);
    const promptTokens = ref(0);

    const generationElapsedTime = ref(0);
    let generationTimer: ReturnType<typeof setInterval> | null = null;

    // --- Геттеры ---
    const currentSession = computed(() => sessionStore.currentSession);
    const messages = computed(() => currentSession.value?.messages || []);
    const isGenerating = computed(() =>
        generatingSessionId.value !== null && generatingSessionId.value === sessionStore.currentSessionId
    );

    // --- Логика токенов ---
    async function updateSessionTokens(force = false) {
        if (!currentSession.value || !auth.apiKey || !config.selectedModelId) {
            totalSessionTokens.value = 0; return;
        }

        // Если сообщений нет — токенов 0, запрос не делаем
        if (currentSession.value.messages.length === 0) {
            totalSessionTokens.value = 0;
            sessionStore.updateSessionTokenCount(currentSession.value.id, 0);
            return;
        }

        try {
            const tokens = await countTokens(
                auth.apiKey, auth.baseUrl, config.selectedModelId, currentSession.value.messages
            );
            totalSessionTokens.value = tokens;
            // Сохраняем в сессию
            sessionStore.updateSessionTokenCount(currentSession.value.id, tokens);
        } catch (e) {
            // При ошибке не сбрасываем в 0, оставляем старое значение
            console.warn('Token count failed', e);
        }
    }

    function branchChat(messageId: string) {
        if (!currentSession.value) return;

        // 1. СОХРАНЯЕМ данные СТАРОГО чата до того, как создадим новый!
        const oldSessionId = currentSession.value.id;
        const oldSessionTitle = currentSession.value.title;
        const oldModel = currentSession.value.model || config.selectedModelId;
        const oldSystem = currentSession.value.systemInstruction || config.systemPrompt;

        const currentIndex = currentSession.value.messages.findIndex(m => m.id === messageId);
        if (currentIndex === -1) return;

        // 2. Копируем историю ДО этого сообщения включительно
        const historyToCopy = JSON.parse(JSON.stringify(currentSession.value.messages.slice(0, currentIndex + 1)));

        // Очищаем поле branchedTo у скопированного сообщения в НОВОМ чате
        // (чтобы новый чат не наследовал чужие ветки, если они уже были)
        delete historyToCopy[historyToCopy.length - 1].branchedTo;

        // 3. Создаем новую сессию (ВНИМАНИЕ: здесь currentSession переключится на новую!)
        const newSessionId = sessionStore.createSession(oldModel, oldSystem);

        const newSession = sessionStore.sessions.find(s => s.id === newSessionId);
        if (!newSession) return;

        // 4. Настраиваем новую сессию
        newSession.messages = historyToCopy;
        newSession.title = oldSessionTitle + ' (Branch)';
        newSession.branchedFrom = {
            sessionId: oldSessionId, // Используем сохраненный ID старого чата
            messageId: messageId
        };

        // 5. В СТАРОМ чате помечаем, что от этого сообщения создана ветка
        // Ищем старую сессию напрямую через массив, так как currentSession уже указывает на новую
        const oldSession = sessionStore.sessions.find(s => s.id === oldSessionId);
        if (oldSession) {
            const oldMessage = oldSession.messages.find(m => m.id === messageId);
            if (oldMessage) {
                if (!oldMessage.branchedTo) {
                    oldMessage.branchedTo = [];
                }
                oldMessage.branchedTo.push(newSessionId);
            }
        }

        // 6. Пересчитываем токены для новой сессии
        updateSessionTokens();
    }

    function retryLastMessage() {
        if (!currentSession.value || isGenerating.value || currentSession.value.messages.length === 0) return;

        // Берем самое последнее сообщение в текущем чате (неважно, от юзера, модели или ошибка)
        const lastMsg = currentSession.value.messages[currentSession.value.messages.length - 1];

        // Вызываем стандартную перегенерацию для этого сообщения
        retry(lastMsg.id);
    }

    async function updatePromptTokens(text: string, attachments: Attachment[]) {
        if (!auth.apiKey || !config.selectedModelId) return;
        if (!text.trim() && attachments.length === 0) {
            promptTokens.value = 0; return;
        }
        // Защита: если чат новый и пустой, токенов истории 0, считаем только инпут
        // Сам countTokens внутри api/gemini.ts теперь защищен от пустого массива.
        promptTokens.value = await countTokens(
            auth.apiKey, auth.baseUrl, config.selectedModelId, [], text, attachments
        );
    }

    // --- Методы AI ---
    async function sendMessage(text: string, attachments?: Attachment[]) {
        if ((!text.trim() && (!attachments || attachments.length === 0)) || isGenerating.value) return;

        let targetSessionId = sessionStore.currentSessionId;

        // 1. ЯВНО создаем сессию, если её нет (на главной странице)
        if (!targetSessionId) {
            targetSessionId = sessionStore.createSession(config.selectedModelId, config.systemPrompt);
        }

        // 2. Получаем сессию по ID (гарантировано существует)
        const session = sessionStore.sessions.find(s => s.id === targetSessionId);
        if (!session) return; // Should not happen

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

        const currentRunId = crypto.randomUUID();
        generatingSessionId.value = targetSessionId;
        activeGenerationId.value = currentRunId;

        // 1. Засекаем время и запускаем живой таймер
        const startTime = Date.now();
        generationElapsedTime.value = 0;
        if (generationTimer) clearInterval(generationTimer);
        generationTimer = setInterval(() => {
            generationElapsedTime.value = Date.now() - startTime;
        }, 100);

        try {
            const result = await generateResponse(
                auth.apiKey, auth.baseUrl, session.messages,
                session.model || config.selectedModelId, session.systemInstruction || ''
            );

            if (activeGenerationId.value !== currentRunId) return;

            const endTime = Date.now();
            const generationDuration = endTime - startTime;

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
                totalSessionTokens.value = result.usage.totalTokens;
                sessionStore.updateSessionTokenCount(targetSessionId, result.usage.totalTokens);
            } else {
                updateSessionTokens();
            }

        } catch (error: any) {
            if (activeGenerationId.value !== currentRunId) return;
            session.messages.push({
                id: crypto.randomUUID(), role: 'error',
                text: `⚠️ Error: ${error.message}`, timestamp: Date.now()
            });
        } finally {
            if (activeGenerationId.value === currentRunId) {
                generatingSessionId.value = null;
                activeGenerationId.value = null;
                // Очищаем таймер при завершении
                if (generationTimer) {
                    clearInterval(generationTimer);
                    generationTimer = null;
                }
            }
        }
    }

    function stopGeneration() {
        activeGenerationId.value = null;
        generatingSessionId.value = null;
        if (generationTimer) {
            clearInterval(generationTimer);
            generationTimer = null;
        }
    }


    async function retry(messageId: string) {
        if (!currentSession.value || isGenerating.value) return;
        const idx = currentSession.value.messages.findIndex(m => m.id === messageId);
        if (idx === -1) return;

        const message = currentSession.value.messages[idx];
        currentSession.value.messages.splice(message.role === 'user' ? idx + 1 : idx);

        config.recordModelUsage(currentSession.value.model || config.selectedModelId);
        sessionStore.touchSession(currentSession.value.id);

        await _executeAI(currentSession.value.id);
    }

    function editMessage(messageId: string, newText: string, clearAttachments = false) {
        if (!currentSession.value) return;
        const msg = currentSession.value.messages.find(m => m.id === messageId);
        if (msg) {
            msg.text = newText;
            if (clearAttachments) msg.attachments = [];
            if (msg.role === 'model') msg.html = renderMarkdown(newText);
            // При ручном редактировании придется пересчитать
            updateSessionTokens();
        }
    }

    function deleteMessage(messageId: string) {
        if (!currentSession.value) return;
        const idx = currentSession.value.messages.findIndex(m => m.id === messageId);
        if (idx !== -1) {
            currentSession.value.messages.splice(idx, 1);
            // При удалении пересчитываем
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

    // ... (методы attachment update/delete такие же, вызывают updateSessionTokens) ...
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


    // --- Синхронизация ---
    watch([() => sessionStore.currentSessionId, () => sessionStore.isLoaded], ([newId, isLoaded]) => {

        // Ждем, пока огромная база IndexedDB полностью прочитается с диска
        if (!isLoaded) return;

        if (newId && currentSession.value) {
            config.selectedModelId = currentSession.value.model || '';
            config.systemPrompt = currentSession.value.systemInstruction || '';

            // Теперь чат гарантированно существует в ОЗУ, безопасно берем токены
            totalSessionTokens.value = currentSession.value.tokenCount || 0;
        } else {
            totalSessionTokens.value = 0;
        }
    }, { immediate: true });

    // (Остальные вотчеры config... без изменений)
    watch(() => config.selectedModelId, (newModel) => {
        if (currentSession.value && newModel && currentSession.value.model !== newModel) {
            currentSession.value.model = newModel;
            // Тут можно не пересчитывать токены сразу, они обновятся при следующем сообщении
            // Или можно оставить updateSessionTokens() если очень нужна точность (разные модели по разному считают)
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
        generatingSessionId, promptTokens, messages, currentSession, isGenerating, totalSessionTokens,
        sendMessage, stopGeneration, retry,
        retryLastMessage,
        updatePromptTokens,  updateSessionTokens,
        editMessage, deleteMessage, clearChat, updateAttachment, deleteAttachment,
        branchChat, generationElapsedTime,
        createNewChat: () => sessionStore.createSession(config.selectedModelId, config.systemPrompt),
        saveDraft: sessionStore.saveDraft,
        switchSession: sessionStore.switchSession,
        deleteSession: sessionStore.deleteSession,
        nextSession: sessionStore.nextSession,
        prevSession: sessionStore.prevSession,
        saveSessionScroll: sessionStore.saveSessionScroll
    };
});