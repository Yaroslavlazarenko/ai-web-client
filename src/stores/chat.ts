import { defineStore } from 'pinia';
import { ref, computed, watch } from 'vue';
import { useAuthStore } from './auth';
import { useConfigStore } from './config';
import { generateResponse } from '../api/gemini';
import type { Message, ChatSession } from '../types/chat';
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
    async function sendMessage(text: string) {
        // Блокируем отправку только если В ЭТОМ чате уже идет генерация
        if (!text.trim() || isGenerating.value) return;

        // Если чата нет, создаем
        if (!currentSessionId.value) {
            createNewChat();
        }

        // Фиксируем ID сессии на момент отправки
        const sessionId = currentSessionId.value!;
        const session = sessions.value.find(s => s.id === sessionId);

        if (!session) return;

        // Если это первое сообщение, меняем заголовок чата
        if (session.messages.length === 0) {
            session.title = text.length > 30 ? text.substring(0, 30) + '...' : text;
        }

        const userMsg: Message = {
            id: crypto.randomUUID(),
            role: 'user',
            text,
            timestamp: Date.now()
        };

        session.messages.push(userMsg);
        session.lastMessageAt = Date.now();

        // Запускаем процесс генерации для КОНКРЕТНОГО ID
        await _executeAI(sessionId);
    }

    /**
     * Внутренняя логика запроса к API.
     * Принимает targetSessionId, чтобы знать, куда писать ответ,
     * даже если пользователь сменил вкладку.
     */
    async function _executeAI(targetSessionId: string) {
        // Проверяем существование сессии
        const session = sessions.value.find(s => s.id === targetSessionId);
        if (!session) return;

        // Ставим флаг занятости для этой сессии
        generatingSessionId.value = targetSessionId;

        try {
            const responseText = await generateResponse(
                auth.apiKey,
                auth.baseUrl,
                session.messages, // Передаем историю конкретной сессии
                config.selectedModelId,
                config.systemPrompt
            );

            // Снова ищем сессию (на случай реактивных изменений массива)
            const targetSession = sessions.value.find(s => s.id === targetSessionId);

            if (targetSession) {
                targetSession.messages.push({
                    id: crypto.randomUUID(),
                    role: 'model',
                    text: responseText,
                    html: renderMarkdown(responseText),
                    timestamp: Date.now()
                });
                targetSession.lastMessageAt = Date.now();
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

        // Фиксируем ID текущей сессии
        const sessionId = currentSession.value.id;
        const index = currentSession.value.messages.findIndex(m => m.id === messageId);
        if (index === -1) return;

        const msg = currentSession.value.messages[index];

        // Обрезаем историю сообщений до выбранного
        currentSession.value.messages = currentSession.value.messages.slice(0, index);

        if (msg.role === 'user') {
            // Если повторяем свое сообщение — просто отправляем его заново
            sendMessage(msg.text);
        } else {
            // Если повторяем ответ модели — запускаем генерацию для этой сессии
            _executeAI(sessionId);
        }
    }

    function editMessage(messageId: string, newText: string) {
        if (!currentSession.value) return;

        const sessionId = currentSession.value.id;
        const index = currentSession.value.messages.findIndex(m => m.id === messageId);

        if (index !== -1) {
            currentSession.value.messages[index].text = newText;

            // Если правим ответ модели — обновляем HTML
            if (currentSession.value.messages[index].role === 'model') {
                currentSession.value.messages[index].html = renderMarkdown(newText);
            }

            // Если правим своё сообщение — обрезаем всё, что после, и генерируем заново
            if (currentSession.value.messages[index].role === 'user') {
                currentSession.value.messages = currentSession.value.messages.slice(0, index + 1);
                _executeAI(sessionId);
            }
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
        clearChat
    };
});