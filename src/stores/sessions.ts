import { defineStore } from 'pinia';
import { ref, watch, computed } from 'vue';
import type { ChatSession, Attachment } from '../types/chat';

const LS_SESSIONS_KEY = 'gemini_chat_sessions';
const LS_CURRENT_ID_KEY = 'gemini_current_session_id';

export const useSessionStore = defineStore('sessions', () => {
    const sessions = ref<ChatSession[]>([]);
    const currentSessionId = ref<string | null>(localStorage.getItem(LS_CURRENT_ID_KEY));

    // --- Инициализация ---
    const savedSessions = localStorage.getItem(LS_SESSIONS_KEY);
    if (savedSessions) {
        try {
            const parsed = JSON.parse(savedSessions);
            if (Array.isArray(parsed)) {
                sessions.value = parsed.sort((a, b) => b.lastMessageAt - a.lastMessageAt);
            }
        } catch {
            sessions.value = [];
        }
    }

    // --- Геттеры ---
    const currentSession = computed(() =>
        sessions.value.find(s => s.id === currentSessionId.value) || null
    );

    function saveDraft(sessionId: string, text: string, attachments: Attachment[]) {
        const session = sessions.value.find(s => s.id === sessionId);
        if (session) {
            session.draftText = text;
            // Делаем глубокую копию файлов, чтобы избежать конфликтов реактивности
            session.draftAttachments = attachments.length > 0 ? JSON.parse(JSON.stringify(attachments)) : undefined;
        }
    }

    // --- Действия ---
    function createSession(initialModel: string, systemInstruction: string): string {
        const newSession: ChatSession = {
            id: crypto.randomUUID(),
            title: 'New Chat',
            messages: [],
            model: initialModel,
            systemInstruction,
            createdAt: Date.now(),
            lastMessageAt: Date.now(),
            tokenCount: 0 // <--- Инициализация
        };
        sessions.value.unshift(newSession);
        currentSessionId.value = newSession.id;
        return newSession.id;
    }

    // Новая функция для обновления токенов без передергивания всего массива
    function updateSessionTokenCount(sessionId: string, count: number) {
        const session = sessions.value.find(s => s.id === sessionId);
        if (session) {
            session.tokenCount = count;
        }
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

    function touchSession(sessionId: string) {
        const index = sessions.value.findIndex(s => s.id === sessionId);
        if (index !== -1) {
            const [session] = sessions.value.splice(index, 1);
            session.lastMessageAt = Date.now();
            sessions.value.unshift(session);
        }
    }

    function saveSessionScroll(sessionId: string, scrollTop: number) {
        const session = sessions.value.find(s => s.id === sessionId);
        if (session) {
            session.lastScrollTop = scrollTop;
        }
    }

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

    // --- Watchers ---
    watch(sessions, (newSessions) => {
        localStorage.setItem(LS_SESSIONS_KEY, JSON.stringify(newSessions));
    }, { deep: true });

    watch(currentSessionId, (newId) => {
        if (newId) localStorage.setItem(LS_CURRENT_ID_KEY, newId);
        else localStorage.removeItem(LS_CURRENT_ID_KEY);
    });

    return {
        sessions, currentSessionId, currentSession,
        createSession, switchSession, deleteSession, touchSession,
        saveSessionScroll, nextSession, prevSession,
        updateSessionTokenCount, saveDraft // <--- Экспорт
    };
});