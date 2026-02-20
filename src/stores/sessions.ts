// src/stores/sessions.ts
import { defineStore } from 'pinia';
import { ref, shallowRef, watch, computed, toRaw } from 'vue';
import type { ChatSession, Attachment } from '../types/chat';
import * as db from '../utils/db';

const LEGACY_DB_KEY = 'gemini_chat_sessions';
const LS_CURRENT_ID_KEY = 'gemini_current_session_id';

export const useSessionStore = defineStore('sessions', () => {
    const sessions = shallowRef<ChatSession[]>([]);
    const currentSessionId = ref<string | null>(localStorage.getItem(LS_CURRENT_ID_KEY));
    const isLoaded = ref(false);

    // Хранилище таймеров для независимого автосохранения каждого чата
    const saveTimeouts = new Map<string, ReturnType<typeof setTimeout>>();

    // --- АСИНХРОННАЯ ИНИЦИАЛИЗАЦИЯ И МИГРАЦИЯ ---
    async function initDB() {
        await db.requestPersistentStorage();

        // 1. МИГРАЦИЯ: Перенос данных из старого гигантского массива в раздельные ключи
        const legacyData = await db.get<ChatSession[]>(LEGACY_DB_KEY);
        if (legacyData && Array.isArray(legacyData)) {
            console.log('Migrating DB from single blob to split keys...');
            for (const session of legacyData) {
                await db.set(`session_${session.id}`, session);
            }
            await db.remove(LEGACY_DB_KEY); // Удаляем старый тормозящий ключ
        }

        // 2. Загружаем все раздельные сессии из базы
        const allData = await db.getAll<any>();

        // Отфильтровываем системные ключи базы, оставляем только чаты
        const loadedSessions = allData.filter(item => item && item.id && Array.isArray(item.messages));

        sessions.value = loadedSessions.map(session => ({
            ...session,
            tokenCount: session.tokenCount || 0
        })).sort((a, b) => b.lastMessageAt - a.lastMessageAt);

        isLoaded.value = true;
    }

    // --- УМНОЕ СОХРАНЕНИЕ (БЕЗ ФРИЗОВ) ---
    function triggerSave(sessionId: string) {
        if (!isLoaded.value) return;

        // Отменяем предыдущий таймер сохранения именно для этого чата
        if (saveTimeouts.has(sessionId)) {
            clearTimeout(saveTimeouts.get(sessionId)!);
        }

        // Ждем 1 секунду после последнего изменения и сохраняем ТОЛЬКО этот чат
        saveTimeouts.set(sessionId, setTimeout(() => {
            const session = sessions.value.find(s => s.id === sessionId);
            if (session) {
                // toRaw убирает обертки Proxy от Vue.
                // IndexedDB (через Structured Clone) сохранит объект без `JSON.stringify`!
                db.set(`session_${sessionId}`, toRaw(session)).catch(console.error);
            }
            saveTimeouts.delete(sessionId);
        }, 1000));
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
        sessions.value = [...sessions.value]; // Триггер реактивности для shallowRef
        currentSessionId.value = newSession.id;
        triggerSave(newSession.id);

        return newSession.id;
    }

    function updateSessionTokenCount(sessionId: string, count: number) {
        const session = sessions.value.find(s => s.id === sessionId);
        if (session) {
            session.tokenCount = count;
            triggerSave(sessionId);
        }
    }

    function switchSession(id: string) {
        currentSessionId.value = id;
    }

    function deleteSession(id: string) {
        const index = sessions.value.findIndex(s => String(s.id) === String(id));
        if (index !== -1) {
            sessions.value.splice(index, 1);
            sessions.value = [...sessions.value]; // Триггер реактивности

            if (currentSessionId.value === id) {
                currentSessionId.value = sessions.value[0]?.id || null;
            }

            // Очищаем таймер, если чат пытался сохраниться
            if (saveTimeouts.has(id)) {
                clearTimeout(saveTimeouts.get(id)!);
                saveTimeouts.delete(id);
            }

            // Физически удаляем из базы
            db.remove(`session_${id}`);
        }
    }

    function touchSession(sessionId: string) {
        const index = sessions.value.findIndex(s => s.id === sessionId);
        if (index !== -1) {
            const [session] = sessions.value.splice(index, 1);
            session.lastMessageAt = Date.now();
            sessions.value.unshift(session);
            sessions.value = [...sessions.value]; // Триггер реактивности
            triggerSave(sessionId);
        }
    }

    function saveSessionScroll(sessionId: string, scrollTop: number) {
        const session = sessions.value.find(s => s.id === sessionId);
        if (session) {
            session.lastScrollTop = scrollTop;
            triggerSave(sessionId);
        }
    }

    function saveDraft(sessionId: string, text: string, attachments: Attachment[]) {
        const session = sessions.value.find(s => s.id === sessionId);
        if (session) {
            session.draftText = text;
            session.draftAttachments = attachments.length > 0 ? JSON.parse(JSON.stringify(attachments)) : undefined;
            triggerSave(sessionId);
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

    // Сохраняем ID текущего чата в LocalStorage, чтобы восстанавливать при F5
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