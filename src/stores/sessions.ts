// src/stores/sessions.ts
import { defineStore } from 'pinia';
import { ref, shallowRef, watch, computed, toRaw } from 'vue';
import type { ChatSession, Attachment } from '../types/chat';
import * as db from '../utils/db'; // <--- Импорт нашей базы

const DB_SESSIONS_KEY = 'gemini_chat_sessions';
const LS_CURRENT_ID_KEY = 'gemini_current_session_id';

export const useSessionStore = defineStore('sessions', () => {
    const sessions = shallowRef<ChatSession[]>([]);
    const currentSessionId = ref<string | null>(localStorage.getItem(LS_CURRENT_ID_KEY));
    const isLoaded = ref(false);
    const dbUpdateTrigger = ref(0);// <--- Флаг готовности базы

    // --- АСИНХРОННАЯ ИНИЦИАЛИЗАЦИЯ И МИГРАЦИЯ ---
    async function initDB() {
        // 1. Просим браузер не удалять наши данные
        await db.requestPersistentStorage();

        // 2. МИГРАЦИЯ: Если есть старые данные в localStorage (5MB лимит), переносим их в IndexedDB
        const legacySessions = localStorage.getItem('gemini_chat_sessions');
        if (legacySessions) {
            try {
                const parsed = JSON.parse(legacySessions);
                await db.set(DB_SESSIONS_KEY, parsed);
                localStorage.removeItem('gemini_chat_sessions'); // Удаляем старые, очищая память
                console.log('✅ Migrated sessions from localStorage to IndexedDB');
            } catch (e) {
                console.error('Migration failed', e);
            }
        }

        // 3. Загружаем данные из быстрой и безлимитной IndexedDB
        const savedSessions = await db.get<ChatSession[]>(DB_SESSIONS_KEY);
        if (savedSessions && Array.isArray(savedSessions)) {
            sessions.value = savedSessions.map(session => ({
                ...session,
                tokenCount: session.tokenCount || 0
            })).sort((a, b) => b.lastMessageAt - a.lastMessageAt);
        } else {
            sessions.value = [];
        }

        isLoaded.value = true;
    }

    // --- Геттеры ---
    const currentSession = computed(() =>
        sessions.value.find(s => s.id === currentSessionId.value) || null
    );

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
            tokenCount: 0
        };
        sessions.value.unshift(newSession);
        currentSessionId.value = newSession.id;
        dbUpdateTrigger.value++;
        return newSession.id;
    }

    function updateSessionTokenCount(sessionId: string, count: number) {
        const session = sessions.value.find(s => s.id === sessionId);
        if (session) { session.tokenCount = count; dbUpdateTrigger.value++; }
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
            dbUpdateTrigger.value++;
        }
    }

    function touchSession(sessionId: string) {
        const index = sessions.value.findIndex(s => s.id === sessionId);
        if (index !== -1) {
            const [session] = sessions.value.splice(index, 1);
            session.lastMessageAt = Date.now();
            sessions.value.unshift(session);
            // Принудительно говорим Vue, что массив обновился
            sessions.value = [...sessions.value];
            dbUpdateTrigger.value++;
        }
    }

    function saveSessionScroll(sessionId: string, scrollTop: number) {
        const session = sessions.value.find(s => s.id === sessionId);
        if (session) session.lastScrollTop = scrollTop;
    }

    function saveDraft(sessionId: string, text: string, attachments: Attachment[]) {
        const session = sessions.value.find(s => s.id === sessionId);
        if (session) {
            session.draftText = text;
            session.draftAttachments = attachments.length > 0 ? JSON.parse(JSON.stringify(attachments)) : undefined;
            dbUpdateTrigger.value++;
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

    let dbSaveTimeout: ReturnType<typeof setTimeout> | null = null;
    watch(dbUpdateTrigger, () => {
        if (isLoaded.value) {
            if (dbSaveTimeout) clearTimeout(dbSaveTimeout);
            dbSaveTimeout = setTimeout(() => {
                const rawData = toRaw(sessions.value); // берем sessions.value
                db.set(DB_SESSIONS_KEY, JSON.parse(JSON.stringify(rawData))).catch(console.error);
            }, 1500);
        }
    });

    watch(currentSessionId, (newId) => {
        if (newId) localStorage.setItem(LS_CURRENT_ID_KEY, newId);
        else localStorage.removeItem(LS_CURRENT_ID_KEY);
    });

    return {
        sessions, currentSessionId, currentSession, isLoaded,
        initDB, createSession, switchSession, deleteSession, touchSession,
        saveSessionScroll, nextSession, prevSession,
        updateSessionTokenCount, saveDraft
    };
});