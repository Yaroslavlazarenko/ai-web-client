import { defineStore } from 'pinia';
import { ref, computed, watch } from 'vue';
import { useAuthStore } from './auth';
import { useConfigStore } from './config';
import { generateResponse } from '../api/gemini';
import type {Message, ChatSession, Attachment} from '../types/chat';
import { renderMarkdown } from "../utils/markdown";

const LS_SESSIONS_KEY = 'gemini_chat_sessions';
const LS_CURRENT_ID_KEY = 'gemini_current_session_id';

export const useChatStore = defineStore('chat', () => {
    const auth = useAuthStore();
    const config = useConfigStore();

    // --- СОСТОЯНИЕ (STATE) ---

    // Все чаты
    const sessions = ref<ChatSession[]>([]);

    // ID чата, который мы сейчас просматриваем
    const currentSessionId = ref<string | null>(null);

    // ID чата, в котором прямо сейчас идет генерация ответа
    // (Может отличаться от currentSessionId, если пользователь переключил вкладку)
    const generatingSessionId = ref<string | null>(null);

    // --- ИНИЦИАЛИЗАЦИЯ (Загрузка из LocalStorage) ---
    const savedSessions = localStorage.getItem(LS_SESSIONS_KEY);
    if (savedSessions) {
        try {
            sessions.value = JSON.parse(savedSessions);
        } catch {
            sessions.value = [];
        }
    }

    currentSessionId.value = localStorage.getItem(LS_CURRENT_ID_KEY);

    // --- ГЕТТЕРЫ (COMPUTED) ---

    // Объект текущей сессии
    const currentSession = computed(() =>
        sessions.value.find(s => s.id === currentSessionId.value) || null
    );

    // Сообщения текущей сессии
    const messages = computed(() => currentSession.value?.messages || []);

    /**
     * Флаг для UI: "Идет ли генерация в ТЕКУЩЕМ открытом чате?"
     * Используется для блокировки input и показа спиннера внизу чата.
     * Возвращает false, если генерация идет в другом чате (фоновая).
     */
    const isGenerating = computed(() => {
        return generatingSessionId.value !== null &&
            generatingSessionId.value === currentSessionId.value;
    });

    // --- WATCHERS (Автосохранение) ---
    watch(sessions, (newSessions) => {
        localStorage.setItem(LS_SESSIONS_KEY, JSON.stringify(newSessions));
    }, { deep: true });

    watch(currentSessionId, (newId) => {
        if (newId) localStorage.setItem(LS_CURRENT_ID_KEY, newId);
        else localStorage.removeItem(LS_CURRENT_ID_KEY);
    });

    // --- МЕТОДЫ (ACTIONS) ---

    function createNewChat() {
        const newSession: ChatSession = {
            id: crypto.randomUUID(),
            title: 'New Chat',
            messages: [],
            createdAt: Date.now(),
            lastMessageAt: Date.now()
        };
        sessions.value.unshift(newSession); // Добавляем в начало списка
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

            // Если удалили тот чат, в котором находились — переключаемся
            if (currentSessionId.value === id) {
                const nextSession = sessions.value[0]?.id || null;
                currentSessionId.value = nextSession;
            }
        }
    }

    /**
     * Отправка сообщения пользователем
     */
    async function sendMessage(text: string, attachments?: Attachment[]) {
        if (!text.trim() && (!attachments || attachments.length === 0)) return;
        if (isGenerating.value) return;

        if (!currentSessionId.value) createNewChat();
        const sessionId = currentSessionId.value!;
        const session = sessions.value.find(s => s.id === sessionId);
        if (!session) return;

        // Формируем заголовок чата, если он пустой
        if (session.messages.length === 0) {
            const titleText = text || (attachments ? attachments[0].name : 'New Chat');
            session.title = titleText.length > 30 ? titleText.substring(0, 30) + '...' : titleText;
        }

        const userMsg: Message = {
            id: crypto.randomUUID(),
            role: 'user',
            text,
            attachments,
            timestamp: Date.now()
        };

        session.messages.push(userMsg);

        // Для API: если есть вложения, мы добавляем их содержимое в контекст запроса
        await _executeAI(sessionId);
    }

    /**
     * Внутренняя логика запроса к API.
     * Принимает targetSessionId, чтобы знать, куда писать ответ,
     * даже если пользователь сменил вкладку.
     */
    async function _executeAI(targetSessionId: string) {
        const session = sessions.value.find(s => s.id === targetSessionId);
        if (!session) return;

        generatingSessionId.value = targetSessionId;

        try {
            // Подготовка истории для API с учетом вложений
            const historyForApi = session.messages.map(m => {
                let fullText = m.text;
                if (m.attachments) {
                    m.attachments.forEach(a => {
                        fullText += `\n\n[Attached File: ${a.name}]\n${a.content}`;
                    });
                }
                return { ...m, text: fullText };
            });

            const responseText = await generateResponse(
                auth.apiKey,
                auth.baseUrl,
                historyForApi,
                config.selectedModelId,
                config.systemPrompt
            );

            const targetSession = sessions.value.find(s => s.id === targetSessionId);
            if (targetSession) {
                targetSession.messages.push({
                    id: crypto.randomUUID(),
                    role: 'model',
                    text: responseText,
                    html: renderMarkdown(responseText),
                    timestamp: Date.now()
                });
            }
        } catch (error: any) {
            const targetSession = sessions.value.find(s => s.id === targetSessionId);
            if (targetSession) {
                targetSession.messages.push({
                    id: crypto.randomUUID(),
                    role: 'error',
                    text: `⚠️ Error: ${error.message}`,
                    timestamp: Date.now()
                });
            }
        } finally {
            // Снимаем флаг занятости
            generatingSessionId.value = null;
        }
    }

    function clearChat() {
        if (currentSession.value) {
            currentSession.value.messages = [];
            currentSession.value.title = 'New Chat';
        }
    }

    function retry(messageId: string) {
        if (!currentSession.value) return;

        const sessionId = currentSession.value.id;
        const index = currentSession.value.messages.findIndex(m => m.id === messageId);
        if (index === -1) return;

        const msg = currentSession.value.messages[index];

        // Если мы переотправляем сообщение пользователя
        if (msg.role === 'user') {
            // Запоминаем текст и ВЛОЖЕНИЯ
            const oldText = msg.text;
            const oldAttachments = msg.attachments ? [...msg.attachments] : [];

            // Удаляем историю начиная с этого сообщения
            currentSession.value.messages = currentSession.value.messages.slice(0, index);

            // Отправляем заново, ПЕРЕДАВАЯ старые вложения
            sendMessage(oldText, oldAttachments);
        } else {
            // Если нажали retry на ответе модели — удаляем этот ответ и всё что после
            currentSession.value.messages = currentSession.value.messages.slice(0, index);
            // Запускаем генерацию заново для оставшегося контекста
            _executeAI(sessionId);
        }
    }


    /**
     * Редактирование сообщения.
     * @param messageId - ID сообщения
     * @param newText - Новый текст
     * @param clearAttachments - Если true, вложения будут удалены (используется для превращения файла в текст)
     */
    function editMessage(messageId: string, newText: string, clearAttachments: boolean = false) {
        if (!currentSession.value) return;

        const sessionId = currentSession.value.id;
        const index = currentSession.value.messages.findIndex(m => m.id === messageId);

        if (index !== -1) {
            const message = currentSession.value.messages[index];

            // Обновляем текст
            message.text = newText;

            // Очищаем вложения только если передан специальный флаг (например, при "развертывании" файла в текст)
            if (clearAttachments) {
                message.attachments = [];
            }

            if (message.role === 'model') {
                message.html = renderMarkdown(newText);
            }

            if (message.role === 'user') {
                // Отрезаем историю после этого сообщения
                currentSession.value.messages = currentSession.value.messages.slice(0, index + 1);
                // Запускаем ИИ. Так как вложения остались в объекте message, _executeAI их увидит.
                _executeAI(sessionId);
            }
        }
    }

    function updateAttachment(messageId: string, attachmentId: string, newContent: string) {
        const session = sessions.value.find(s => s.id === currentSessionId.value);
        if (!session) return;

        const message = session.messages.find(m => m.id === messageId);
        if (!message || !message.attachments) return;

        const attachment = message.attachments.find(a => a.id === attachmentId);
        if (attachment) {
            attachment.content = newContent;
            // LocalStorage обновится автоматически благодаря watch(sessions)
        }
    }

    function deleteMessage(messageId: string) {
        // Ищем сессию напрямую в исходном массиве (источнике правды)
        const session = sessions.value.find(s => s.id === currentSessionId.value);

        if (session) {
            session.messages = session.messages.filter(m => m.id !== messageId);
        }
    }

    return {
        // State
        sessions,
        currentSessionId,
        generatingSessionId, // Можно использовать для индикации в сайдбаре

        // Getters
        messages,
        currentSession,
        isGenerating,

        // Actions
        sendMessage,
        createNewChat,
        switchSession,
        deleteSession,
        retry,
        editMessage,
        deleteMessage,
        clearChat,
        updateAttachment
    };
});