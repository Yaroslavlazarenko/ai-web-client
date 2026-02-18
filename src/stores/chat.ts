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
            if (Array.isArray(parsed)) {
                // Сортируем при загрузке, чтобы верхний был самым свежим
                sessions.value = parsed.sort((a, b) => b.lastMessageAt - a.lastMessageAt);
            }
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

    function saveSessionScroll(sessionId: string, scrollTop: number) {
        const session = sessions.value.find(s => s.id === sessionId);
        if (session) {
            session.lastScrollTop = scrollTop;
        }
    }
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
        // 1. Дополнительная проверка, чтобы не отправить дважды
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

        config.recordModelUsage(session.model || config.selectedModelId);
        touchSession(sessionId);

        promptTokens.value = 0;

        // --- ИСПРАВЛЕНИЕ НАЧАЛО ---
        // 2. Блокируем состояние СРАЗУ, до любых асинхронных операций (подсчета токенов)
        generatingSessionId.value = session.id;

        try {
            await updateSessionTokens();
            // _executeAI внутри себя сама обработает ошибки генерации и снимет флаг в finally
            await _executeAI(session.id);
        } catch (e) {
            // Если ошибка произошла ДО входа в _executeAI (например, в updateSessionTokens), снимаем флаг вручную
            console.error("Error before generation started:", e);
            generatingSessionId.value = null;
        }
        // --- ИСПРАВЛЕНИЕ КОНЕЦ ---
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

            if (isStopRequested.value) return;

            session.messages.push({
                id: crypto.randomUUID(),
                role: 'model',
                text: result.text,
                thought: result.thought,
                thoughtSignature: result.thoughtSignature,
                html: renderMarkdown(result.text),
                thoughtHtml: result.thought ? renderMarkdown(result.thought) : undefined,
                timestamp: Date.now()
            });

            touchSession(targetSessionId);

            // --- ИСПРАВЛЕНИЕ ---
            // Сначала выключаем индикатор загрузки
            generatingSessionId.value = null;

            // Затем обновляем токены в фоне (без await),
            // чтобы не заставлять пользователя ждать исчезновения индикатора
            updateSessionTokens();

        } catch (error: any) {
            if (isStopRequested.value) return;
            session?.messages.push({
                id: crypto.randomUUID(),
                role: 'error',
                text: `⚠️ Error: ${error.message}`,
                timestamp: Date.now()
            });
        } finally {
            // На случай ошибки или отмены всё равно сбрасываем флаг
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

    function touchSession(sessionId: string) {
        const index = sessions.value.findIndex(s => s.id === sessionId);
        if (index !== -1) {
            // Вырезаем сессию из текущего места
            const [session] = sessions.value.splice(index, 1);
            // Обновляем время последней активности
            session.lastMessageAt = Date.now();
            // Вставляем в начало массива
            sessions.value.unshift(session);
        }
    }

    async function retry(messageId: string) {
        // 1. Проверка на занятость и наличие сессии
        if (!currentSession.value || generatingSessionId.value) return;

        const sessionId = currentSession.value.id;
        const index = currentSession.value.messages.findIndex(m => m.id === messageId);
        if (index === -1) return;

        // 2. Ставим "замок" немедленно
        generatingSessionId.value = sessionId;

        const message = currentSession.value.messages[index];

        // 3. Очищаем историю ПОСЛЕ сообщения пользователя или ВКЛЮЧАЯ ответ модели
        if (message.role === 'user') {
            currentSession.value.messages.splice(index + 1);
        } else {
            currentSession.value.messages.splice(index);
        }

        if (currentSession.value) {
            config.recordModelUsage(currentSession.value.model || config.selectedModelId);
        }
        // 4. Поднимаем этот чат в самый верх списка
        touchSession(sessionId);

        try {
            // 5. Пересчитываем токены (так как история уменьшилась)
            await updateSessionTokens();
            // 6. Запускаем генерацию
            await _executeAI(sessionId);
        } catch (e) {
            console.error("Retry failed:", e);
            // В случае критической ошибки снимаем замок
            generatingSessionId.value = null;
        }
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
        // 1. Находим сессию напрямую в исходном массиве, а не через computed currentSession
        const session = sessions.value.find(s => s.id === currentSessionId.value);

        if (session) {
            // 2. Находим индекс сообщения
            const index = session.messages.findIndex(m => m.id === messageId);

            if (index !== -1) {
                // 3. Используем splice для мутации существующего массива
                // Это гарантирует, что все ссылки на session.messages останутся актуальными
                session.messages.splice(index, 1);

                // 4. Пересчитываем токены
                updateSessionTokens();
            }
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
        updateAttachment, updatePromptTokens, deleteAttachment, prevSession, nextSession, stopGeneration, saveSessionScroll
    };
});