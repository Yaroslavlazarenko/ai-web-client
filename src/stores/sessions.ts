// src/stores/sessions.ts
import { defineStore } from 'pinia';
import { ref, shallowRef, watch, computed, toRaw } from 'vue';
import type { ChatSession, Attachment, Message } from '../types/chat';
import * as db from '../utils/db';

const LEGACY_DB_KEY = 'gemini_chat_sessions';
const LS_CURRENT_ID_KEY = 'gemini_current_session_id';

export const useSessionStore = defineStore('sessions', () => {
    // Хранит ТОЛЬКО легкие метаданные (без сообщений)
    const sessions = shallowRef<ChatSession[]>([]);

    // Хранит сообщения ТОЛЬКО активного чата (экономия RAM)
    const currentMessages = shallowRef<Message[]>([]);

    const currentSessionId = ref<string | null>(localStorage.getItem(LS_CURRENT_ID_KEY));
    const isLoaded = ref(false);

    // Хранилище таймеров для независимого дебаунса автосохранения
    const saveTimeouts = new Map<string, ReturnType<typeof setTimeout>>();

    // === ИСПРАВЛЕНИЕ: ПРИНУДИТЕЛЬНОЕ СОХРАНЕНИЕ СЕССИИ ===
    function forceSaveCurrentSession() {
        const id = currentSessionId.value;
        if (!id) return;

        if (saveTimeouts.has(id)) {
            clearTimeout(saveTimeouts.get(id)!);
            saveTimeouts.delete(id);
        }
        updateSessionMeta(id);
    }

    // Страховка: принудительно сохраняем всё при закрытии вкладки браузера
    window.addEventListener('beforeunload', () => {
        forceSaveCurrentSession();
        // Сохраняем черновики других чатов, если у них висят таймеры
        saveTimeouts.forEach((_, id) => {
            const session = sessions.value.find(s => s.id === id);
            if (session) {
                db.set(`session_${id}`, toRaw(session)).catch(() => {});
            }
        });
    });

    // --- АСИНХРОННАЯ ИНИЦИАЛИЗАЦИЯ И МИГРАЦИЯ ---
    async function initDB() {
        await db.requestPersistentStorage();

        const allData = await db.getAll<any>();
        const loadedSessions: ChatSession[] = [];

        for (const item of allData) {
            if (item && typeof item === 'object' && item.id && item.title) {
                // Если внутри item есть массив messages — это СТАРЫЙ формат. Делаем миграцию!
                if (Array.isArray(item.messages)) {
                    const { messages, ...meta } = item;
                    loadedSessions.push(meta);

                    // Переносим сообщения поштучно в новое хранилище
                    for (const msg of messages) {
                        msg.sessionId = meta.id; // Добавляем связь
                        await db.putMessage(msg);
                    }

                    // Обновляем саму сессию без массива сообщений
                    await db.set(`session_${meta.id}`, meta);
                    // Удаляем старый массив из базы
                    await db.remove(`messages_${meta.id}`);
                }
                // Иначе это новый формат (просто сессия)
                else {
                    loadedSessions.push(item);
                }
            }
        }

        sessions.value = loadedSessions.sort((a, b) => b.lastMessageAt - a.lastMessageAt);
        isLoaded.value = true;

        if (currentSessionId.value) {
            const exists = sessions.value.find(s => s.id === currentSessionId.value);
            if (exists) {
                await loadMessagesForSession(currentSessionId.value);
            } else {
                currentSessionId.value = null;
            }
        }
    }

    async function loadMessagesForSession(id: string) {
        currentMessages.value = [];
        // Берем поштучно из нового хранилища по индексу
        const msgs = await db.getMessagesBySession(id);
        currentMessages.value = msgs || [];
    }

    // --- УМНОЕ АВТОСОХРАНЕНИЕ ---
    function triggerSave(sessionId: string) {
        if (!isLoaded.value) return;

        if (saveTimeouts.has(sessionId)) {
            clearTimeout(saveTimeouts.get(sessionId)!);
        }

        saveTimeouts.set(sessionId, setTimeout(() => {
            const session = sessions.value.find(s => s.id === sessionId);
            if (session) {
                if (sessionId === currentSessionId.value) {
                    updateSessionMeta(sessionId);
                } else {
                    db.set(`session_${sessionId}`, JSON.parse(JSON.stringify(session))).catch(console.error);
                }
                sessions.value = [...sessions.value];
            }
            saveTimeouts.delete(sessionId);
        }, 1000));
    }

    const currentSession = computed(() =>
        sessions.value.find(s => s.id === currentSessionId.value) || null
    );

    // --- Действия ---
    function createSession(initialModel: string, systemInstruction: string): string {
        // ИСПРАВЛЕНИЕ: Сохраняем старый чат перед созданием нового
        forceSaveCurrentSession();

        const newSession: ChatSession = {
            id: crypto.randomUUID(),
            title: 'New Chat',
            model: initialModel,
            systemInstruction,
            createdAt: Date.now(),
            lastMessageAt: Date.now(),
            tokenCount: 0,
            messageCount: 0,
            sizeBytes: 0
        };

        sessions.value.unshift(newSession);
        sessions.value = [...sessions.value];

        currentSessionId.value = newSession.id;
        currentMessages.value = [];

        triggerSave(newSession.id);
        return newSession.id;
    }

    async function switchSession(id: string) {
        if (currentSessionId.value === id) return;

        // ИСПРАВЛЕНИЕ: Жестко сохраняем все сообщения старого чата перед переключением
        forceSaveCurrentSession();

        currentSessionId.value = id;
        await loadMessagesForSession(id);
    }

    function deleteSession(id: string) {
        const index = sessions.value.findIndex(s => String(s.id) === String(id));
        if (index !== -1) {
            sessions.value.splice(index, 1);
            sessions.value = [...sessions.value];

            if (currentSessionId.value === id) {
                if (saveTimeouts.has(id)) {
                    clearTimeout(saveTimeouts.get(id)!);
                    saveTimeouts.delete(id);
                }

                const nextId = sessions.value[0]?.id || null;
                currentSessionId.value = nextId;
                if (nextId) loadMessagesForSession(nextId);
                else currentMessages.value = [];
            } else {
                if (saveTimeouts.has(id)) {
                    clearTimeout(saveTimeouts.get(id)!);
                    saveTimeouts.delete(id);
                }
            }

            db.remove(`session_${id}`);
            db.deleteMessagesBySession(id);
        }
    }

    function touchSession(sessionId: string) {
        const index = sessions.value.findIndex(s => s.id === sessionId);
        if (index !== -1) {
            const [session] = sessions.value.splice(index, 1);
            session.lastMessageAt = Date.now();
            sessions.value.unshift(session);
            sessions.value = [...sessions.value];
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

    function updateSessionTokenCount(sessionId: string, count: number) {
        const session = sessions.value.find(s => s.id === sessionId);
        if (session) {
            session.tokenCount = count;
            triggerSave(sessionId);
        }
    }

    function updateSessionMeta(sessionId: string) {
        const session = sessions.value.find(s => s.id === sessionId);
        if (session && sessionId === currentSessionId.value) {
            session.messageCount = currentMessages.value.length;
            let size = 0;
            currentMessages.value.forEach((m: Message) => {
                size += (m.text?.length || 0);
                m.attachments?.forEach((a: Attachment) => size += (a.content?.length || 0));
            });
            session.sizeBytes = size;
            db.set(`session_${sessionId}`, JSON.parse(JSON.stringify(session))).catch(console.error);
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

    watch(currentSessionId, (newId) => {
        if (newId) localStorage.setItem(LS_CURRENT_ID_KEY, newId);
        else localStorage.removeItem(LS_CURRENT_ID_KEY);
    });

    return {
        sessions, currentSessionId, currentSession, currentMessages, isLoaded,
        initDB, createSession, switchSession, deleteSession, touchSession,
        saveSessionScroll, nextSession, prevSession,
        updateSessionTokenCount, saveDraft, triggerSave
    };
});