import { defineStore } from 'pinia';
import { ref, computed, watch } from 'vue';
import { useAuthStore } from './auth';
import { useConfigStore } from './config';
import { generateResponse, countTokens } from '../api/gemini'; // <--- Импортируем countTokens
import type { Message, ChatSession, Attachment } from '../types/chat';
import { renderMarkdown } from "../utils/markdown";

const LS_SESSIONS_KEY = 'gemini_chat_sessions';
const LS_CURRENT_ID_KEY = 'gemini_current_session_id';

export const useChatStore = defineStore('chat', () => {
    const auth = useAuthStore();
    const config = useConfigStore();

    // --- СОСТОЯНИЕ (STATE) ---

    const sessions = ref<ChatSession[]>([]);
    const currentSessionId = ref<string | null>(null);
    const generatingSessionId = ref<string | null>(null);

    const isStopRequested = ref(false);

    // НОВОЕ СОСТОЯНИЕ: для хранения количества токенов
    const totalSessionTokens = ref(0);
    // Временный счетчик для инпута (сколько токенов в текущем вводе)
    const promptTokens = ref(0);


    function nextSession() {
        if (!currentSessionId.value || sessions.value.length <= 1) return;
        const currentIndex = sessions.value.findIndex(s => s.id === currentSessionId.value);
        if (currentIndex < sessions.value.length - 1) {
            switchSession(sessions.value[currentIndex + 1].id);
        }
    }

    function prevSession() {
        if (!currentSessionId.value || sessions.value.length <= 1) return;
        const currentIndex = sessions.value.findIndex(s => s.id === currentSessionId.value);
        if (currentIndex > 0) {
            switchSession(sessions.value[currentIndex - 1].id);
        }
    }

    // --- ИНИЦИАЛИЗАЦИЯ (Загрузка из LocalStorage) ---
    const savedSessions = localStorage.getItem(LS_SESSIONS_KEY);
    if (savedSessions) {
        try {
            const parsed = JSON.parse(savedSessions);
            sessions.value = Array.isArray(parsed) ? parsed : [];
        } catch {
            sessions.value = [];
        }
    }
    currentSessionId.value = localStorage.getItem(LS_CURRENT_ID_KEY);

    // --- ГЕТТЕРЫ (COMPUTED) ---

    const currentSession = computed(() =>
        sessions.value.find(s => s.id === currentSessionId.value) || null
    );

    const messages = computed(() => currentSession.value?.messages || []);

    const isGenerating = computed(() => {
        // Генерация идет только если ID сессии генерации НЕ null
        // И совпадает с текущим ID чата
        return generatingSessionId.value !== null &&
            generatingSessionId.value === currentSessionId.value;
    });
    // --- WATCHERS (Автосохранение и сброс) ---
    watch(sessions, (newSessions) => {
        localStorage.setItem(LS_SESSIONS_KEY, JSON.stringify(newSessions));
    }, { deep: true });

    watch(currentSessionId, (newId) => {
        if (newId) {
            localStorage.setItem(LS_CURRENT_ID_KEY, newId);

            const session = sessions.value.find(s => s.id === newId);
            if (session) {
                // А) Восстанавливаем МОДЕЛЬ
                if (session.model) {
                    config.selectedModelId = session.model;
                } else if (config.selectedModelId) {
                    session.model = config.selectedModelId;
                }

                // Б) Восстанавливаем СИСТЕМНУЮ ИНСТРУКЦИЮ
                // Если в сессии есть инструкция, ставим её в конфиг.
                // Если нет (undefined), ставим пустую строку.
                config.systemPrompt = session.systemInstruction || '';
            }

            updateSessionTokens();
        } else {
            localStorage.removeItem(LS_CURRENT_ID_KEY);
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
        if (currentSession.value) {
            // Если пользователь печатает в поле System Prompt, сохраняем это в текущую сессию
            if (currentSession.value.systemInstruction !== newPrompt) {
                currentSession.value.systemInstruction = newPrompt;
            }
        }
    });

    /**
     * НОВАЯ ФУНКЦИЯ: Пересчитывает общее количество токенов для всей текущей сессии.
     * Проходит по всем сообщениям и суммирует их "вес".
     */
    async function updateSessionTokens() {
        if (!currentSession.value || !auth.apiKey || !config.selectedModelId) {
            totalSessionTokens.value = 0;
            return;
        }

        try {
            // Отправляем всю историю сообщений в countTokens
            const total = await countTokens(
                auth.apiKey,
                auth.baseUrl,
                config.selectedModelId,
                currentSession.value.messages
            );
            totalSessionTokens.value = total;
        } catch (e) {
            console.error("Token counting failed", e);
            totalSessionTokens.value = 0;
        }
    }

    // --- МЕТОДЫ (ACTIONS) ---

    function createNewChat() {
        const initialModel = config.selectedModelId || 'models/gemini-1.5-flash';

        // При создании нового чата мы БЕРЕМ текущее значение из поля ввода,
        // чтобы пользователь мог настроить промпт ДО создания чата, и он применился.
        // Либо, если вы хотите, чтобы каждый новый чат был чистым — ставьте ''
        const initialSystemPrompt = config.systemPrompt || '';

        const newSession: ChatSession = {
            id: crypto.randomUUID(),
            title: 'New Chat',
            messages: [],
            model: initialModel,
            systemInstruction: initialSystemPrompt, // <--- Сохраняем
            createdAt: Date.now(),
            lastMessageAt: Date.now()
        };
        sessions.value.unshift(newSession);
        currentSessionId.value = newSession.id;
        return newSession.id;
    }

    function switchSession(id: string) {
        currentSessionId.value = id;
    }

    function deleteSession(id: string) {
        const index = sessions.value.findIndex(s => String(s.id) === String(id));
        if (index !== -1) {
            sessions.value.splice(index, 1);
            if (currentSessionId.value === id) {
                currentSessionId.value = sessions.value[0]?.id || null;
            }
        }
    }

    async function sendMessage(text: string, attachments?: Attachment[]) {
        if ((!text.trim() && (!attachments || attachments.length === 0)) || isGenerating.value) return;
        if (!currentSessionId.value) createNewChat();

        const sessionId = currentSessionId.value!;
        const session = sessions.value.find(s => s.id === sessionId);
        if (!session) return;

        if (session.messages.length === 0) {
            const titleText = text || (attachments ? attachments[0].name : 'New Chat');
            session.title = titleText.length > 30 ? titleText.substring(0, 30) + '...' : titleText;
        }

        session.messages.push({
            id: crypto.randomUUID(),
            role: 'user',
            text,
            attachments,
            timestamp: Date.now()
        });

        // Сразу после добавления сообщения пользователя, обновляем токен промпта
        promptTokens.value = 0;
        await updateSessionTokens();

        await _executeAI(session.id);
    }

    function stopGeneration() {
        isStopRequested.value = true;
        generatingSessionId.value = null; // Это переключит кнопку со Stop на Run
    }

    async function updatePromptTokens(text: string, attachments: Attachment[]) {
        if (!auth.apiKey || !config.selectedModelId) return;

        if (!text.trim() && attachments.length === 0) {
            promptTokens.value = 0;
            return;
        }
        // Этот счетчик теперь показывает только токены для *будущего* сообщения
        promptTokens.value = await countTokens(
            auth.apiKey, auth.baseUrl, config.selectedModelId, [], text, attachments
        );
    }

    async function _executeAI(targetSessionId: string) {
        const session = sessions.value.find(s => s.id === targetSessionId);
        if (!session) return;

        generatingSessionId.value = targetSessionId;
        isStopRequested.value = false;

        try {
            const result = await generateResponse(
                auth.apiKey,
                auth.baseUrl,
                session.messages,
                session.model || config.selectedModelId,
                session.systemInstruction || ''
            );

            // Если пользователь нажал Stop - игнорируем ответ
            if (isStopRequested.value) return;

            if (session) {
                session.messages.push({
                    id: crypto.randomUUID(), // Используем нативный UUID
                    role: 'model',
                    text: result.text,
                    thought: result.thought,
                    thoughtSignature: result.thoughtSignature,
                    html: renderMarkdown(result.text),
                    thoughtHtml: result.thought ? renderMarkdown(result.thought) : undefined,
                    timestamp: Date.now()
                });
                await updateSessionTokens();
            }
        } catch (error: any) {
            if (isStopRequested.value) return;
            session?.messages.push({
                id: crypto.randomUUID(), // ТРЕБОВАНИЕ: crypto.randomUUID
                role: 'error',
                text: `⚠️ Error: ${error.message}`,
                timestamp: Date.now()
            });
        } finally {
            generatingSessionId.value = null;
        }
    }

    function clearChat() {
        if (currentSession.value) {
            currentSession.value.messages = [];
            currentSession.value.title = 'New Chat';
            updateSessionTokens(); // Обновляем
        }
    }

    function retry(messageId: string) {
        if (!currentSession.value) return;
        const sessionId = currentSession.value.id;
        const index = currentSession.value.messages.findIndex(m => m.id === messageId);
        if (index === -1) return;

        const message = currentSession.value.messages[index];

        if (message.role === 'user') {
            // Если ретрай на сообщении пользователя:
            // Оставляем это сообщение, но удаляем всё, что было ПОСЛЕ него (старый ответ модели)
            currentSession.value.messages.splice(index + 1);
        } else {
            // Если ретрай на ответе модели (или ошибке):
            // Удаляем это сообщение и пробуем сгенерировать заново на основе предыдущего контекста
            currentSession.value.messages.splice(index);
        }

        updateSessionTokens().then(() => {
            _executeAI(sessionId);
        });
    }

    function editMessage(messageId: string, newText: string, clearAttachments: boolean = false) {
        if (!currentSession.value) return;

        const index = currentSession.value.messages.findIndex(m => m.id === messageId);
        if (index !== -1) {
            const message = currentSession.value.messages[index];

            // 1. Обновляем текст
            message.text = newText;

            // 2. Если нужно очистить вложения
            if (clearAttachments) message.attachments = [];

            // 3. Если это сообщение модели, обновляем и HTML представление
            if (message.role === 'model') {
                message.html = renderMarkdown(newText);
            }

            updateSessionTokens();
        }
    }

    async function updateAttachment(messageId: string, attachmentId: string, newContent: string) {
        const session = sessions.value.find(s => s.id === currentSessionId.value);
        if (!session) return;

        const message = session.messages.find(m => m.id === messageId);
        if (!message || !message.attachments) return;

        const attachment = message.attachments.find(a => a.id === attachmentId);
        if (attachment) {
            attachment.content = newContent;
            // Пересчитываем токены, но НЕ запускаем генерацию
            await updateSessionTokens();
        }
    }

    async function deleteAttachment(messageId: string, attachmentId: string) {
        const session = sessions.value.find(s => s.id === currentSessionId.value);
        if (!session) return;

        const message = session.messages.find(m => m.id === messageId);
        if (!message || !message.attachments) return;

        // Удаляем файл из массива
        message.attachments = message.attachments.filter(a => a.id !== attachmentId);

        // Пересчитываем токены, но НЕ запускаем генерацию
        await updateSessionTokens();
    }


    function deleteMessage(messageId: string) {
        if (currentSession.value) {
            currentSession.value.messages = currentSession.value.messages.filter(m => m.id !== messageId);
            updateSessionTokens(); // Пересчитываем
        }
    }

    return {
        // State
        sessions, currentSessionId, generatingSessionId, promptTokens,
        // Getters
        messages, currentSession, isGenerating, totalSessionTokens,
        // Actions
        sendMessage, createNewChat, switchSession, deleteSession,
        retry, editMessage, deleteMessage, clearChat,
        updateAttachment, updatePromptTokens, deleteAttachment, prevSession, nextSession, stopGeneration
    };
});