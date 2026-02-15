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

    // СОСТОЯНИЕ
    const sessions = ref<ChatSession[]>([]);
    const currentSessionId = ref<string | null>(null);
    const isGenerating = ref(false);

    // ИНИЦИАЛИЗАЦИЯ (Загрузка из LocalStorage)
    const savedSessions = localStorage.getItem(LS_SESSIONS_KEY);
    if (savedSessions) {
        try {
            sessions.value = JSON.parse(savedSessions);
        } catch {
            sessions.value = [];
        }
    }

    currentSessionId.value = localStorage.getItem(LS_CURRENT_ID_KEY);

    // ГЕТТЕРЫ
    const currentSession = computed(() =>
        sessions.value.find(s => s.id === currentSessionId.value) || null
    );

    const messages = computed(() => currentSession.value?.messages || []);

    // Сохранение в LS при любом изменении sessions
    watch(sessions, (newSessions) => {
        localStorage.setItem(LS_SESSIONS_KEY, JSON.stringify(newSessions));
    }, { deep: true });

    watch(currentSessionId, (newId) => {
        if (newId) localStorage.setItem(LS_CURRENT_ID_KEY, newId);
        else localStorage.removeItem(LS_CURRENT_ID_KEY);
    });

    // МЕТОДЫ
    function createNewChat() {
        const newSession: ChatSession = {
            id: crypto.randomUUID(),
            title: 'New Chat',
            messages: [],
            createdAt: Date.now(),
            lastMessageAt: Date.now()
        };
        sessions.value.unshift(newSession); // Новые сверху
        currentSessionId.value = newSession.id;
        return newSession.id;
    }

    function switchSession(id: string) {
        currentSessionId.value = id;
    }

    function deleteSession(id: string) {
        console.log('--- Процесс удаления начат ---');
        console.log('Ищем ID:', id);
        console.log('Всего сессий до:', sessions.value.length);

        // 1. Находим индекс элемента
        const index = sessions.value.findIndex(s => String(s.id) === String(id));

        console.log('Найденный индекс:', index);

        if (index !== -1) {
            // 2. Используем splice вместо filter для прямой мутации массива
            // Это более надежный способ для Pinia при работе с массивами
            sessions.value.splice(index, 1);

            console.log('Удаление выполнено успешно. Осталось:', sessions.value.length);

            // 3. Логика переключения активного чата
            if (currentSessionId.value === id) {
                const nextSession = sessions.value[0]?.id || null;
                currentSessionId.value = nextSession;
                console.log('Текущий чат удален, переключаемся на:', nextSession);
            }
        } else {
            console.error('Ошибка: Сессия с таким ID не найдена в сторе!');
            console.log('Доступные ID в сторе:', sessions.value.map(s => s.id));
        }
        console.log('--- Процесс удаления завершен ---');
    }

    async function sendMessage(text: string) {
        if (!text.trim() || isGenerating.value) return;

        // Если нет активного чата, создаем его
        if (!currentSessionId.value) {
            createNewChat();
        }

        const session = currentSession.value!;

        // Обновляем заголовок, если это первое сообщение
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

        await _executeAI();
    }

    async function _executeAI() {
        if (!currentSession.value || isGenerating.value) return;
        isGenerating.value = true;

        try {
            const responseText = await generateResponse(
                auth.apiKey,
                auth.baseUrl,
                currentSession.value.messages,
                config.selectedModelId,
                config.systemPrompt
            );

            currentSession.value.messages.push({
                id: crypto.randomUUID(),
                role: 'model',
                text: responseText,
                html: renderMarkdown(responseText),
                timestamp: Date.now()
            });
            currentSession.value.lastMessageAt = Date.now();
        } catch (error: any) {
            // ... (логика обработки ошибок остается прежней)
            currentSession.value.messages.push({
                id: crypto.randomUUID(),
                role: 'error',
                text: `⚠️ Error: ${error.message}`,
                timestamp: Date.now()
            });
        } finally {
            isGenerating.value = false;
        }
    }

    function clearChat() {
        if (currentSession.value) {
            currentSession.value.messages = [];
            currentSession.value.title = 'New Chat';
        }
    }

    // Для совместимости с ChatMessage.vue (retry/edit)
    function retry(messageId: string) {
        if (!currentSession.value) return;
        const index = currentSession.value.messages.findIndex(m => m.id === messageId);
        if (index === -1) return;

        const msg = currentSession.value.messages[index];
        if (msg.role === 'user') {
            const text = msg.text;
            currentSession.value.messages = currentSession.value.messages.slice(0, index);
            sendMessage(text);
        } else {
            currentSession.value.messages = currentSession.value.messages.slice(0, index);
            _executeAI();
        }
    }

    function editMessage(messageId: string, newText: string) {
        if (!currentSession.value) return;
        const index = currentSession.value.messages.findIndex(m => m.id === messageId);
        if (index !== -1) {
            currentSession.value.messages[index].text = newText;
            if (currentSession.value.messages[index].role === 'model') {
                currentSession.value.messages[index].html = renderMarkdown(newText);
            }
            currentSession.value.messages = currentSession.value.messages.slice(0, index + 1);
            if (currentSession.value.messages[index].role === 'user') _executeAI();
        }
    }

    function deleteMessage(messageId: string) {
        if (currentSession.value) {
            currentSession.value.messages = currentSession.value.messages.filter(m => m.id !== messageId);
        }
    }

    return {
        sessions, currentSessionId, messages, isGenerating, currentSession,
        sendMessage, createNewChat, switchSession, deleteSession,
        retry, editMessage, deleteMessage, clearChat
    };
});