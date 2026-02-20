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

    // --- АСИНХРОННАЯ ИНИЦИАЛИЗАЦИЯ И МИГРАЦИЯ ---
    async function initDB() {
        await db.requestPersistentStorage();

        // 1. Очистка самого старого формата (если остался)
        const legacyData = await db.get<any>(LEGACY_DB_KEY);
        if (legacyData) {
            await db.remove(LEGACY_DB_KEY);
        }

        // 2. Загружаем все значения из IndexedDB
        const allData = await db.getAll<any>();
        const loadedSessions: ChatSession[] = [];

        for (const item of allData) {
            if (item && typeof item === 'object' && item.id) {
                // МИГРАЦИЯ: Если в объекте есть массив messages, значит это старый формат
                if (Array.isArray(item.messages)) {
                    const { messages, ...meta } = item;

                    meta.messageCount = messages.length;

                    // Считаем примерный вес чата вручную с явным указанием типов
                    let size = 0;
                    messages.forEach((m: Message) => {
                        size += (m.text?.length || 0);
                        m.attachments?.forEach((a: Attachment) => size += (a.content?.length || 0));
                    });
                    meta.sizeBytes = size;

                    loadedSessions.push(meta);

                    // Разделяем в БД: отдельно метадату, отдельно сообщения
                    await db.set(`session_${meta.id}`, meta);
                    await db.set(`messages_${meta.id}`, messages);
                }
                // НОВЫЙ ФОРМАТ: это просто объект метаданных (без messages, но с title)
                else if (item.title && !Array.isArray(item.messages)) {
                    loadedSessions.push(item);
                }
            }
        }

        // Сортируем: свежие чаты сверху
        sessions.value = loadedSessions.sort((a, b) => b.lastMessageAt - a.lastMessageAt);
        isLoaded.value = true;

        // 3. Восстанавливаем сообщения для последнего открытого чата
        if (currentSessionId.value) {
            // Проверяем, существует ли этот чат вообще
            const exists = sessions.value.find(s => s.id === currentSessionId.value);
            if (exists) {
                await loadMessagesForSession(currentSessionId.value);
            } else {
                currentSessionId.value = null;
            }
        }
    }

    // Загрузка сообщений конкретного чата из IndexedDB
    async function loadMessagesForSession(id: string) {
        currentMessages.value = []; // Сначала очищаем RAM
        const msgs = await db.get<Message[]>(`messages_${id}`);
        currentMessages.value = msgs || [];
    }

    // --- УМНОЕ АВТОСОХРАНЕНИЕ ---
    function triggerSave(sessionId: string) {
        if (!isLoaded.value) return;

        // Отменяем предыдущий таймер именно для этого чата
        if (saveTimeouts.has(sessionId)) {
            clearTimeout(saveTimeouts.get(sessionId)!);
        }

        // Ждем 1 секунду после последнего изменения (Debounce)
        saveTimeouts.set(sessionId, setTimeout(() => {
            const session = sessions.value.find(s => s.id === sessionId);
            if (session) {
                // Если мы сохраняем ТЕКУЩИЙ активный чат
                if (sessionId === currentSessionId.value) {
                    session.messageCount = currentMessages.value.length;

                    // Считаем примерный вес чата вручную с явным указанием типов
                    let size = 0;
                    currentMessages.value.forEach((m: Message) => {
                        size += (m.text?.length || 0);
                        m.attachments?.forEach((a: Attachment) => size += (a.content?.length || 0));
                    });
                    session.sizeBytes = size;

                    // Сохраняем массив сообщений в свой ключ (toRaw отвязывает Vue Proxy для скорости)
                    db.set(`messages_${sessionId}`, toRaw(currentMessages.value)).catch(console.error);
                }

                // В любом случае сохраняем метадату чата
                db.set(`session_${sessionId}`, toRaw(session)).catch(console.error);
                sessions.value = [...sessions.value]; // Обновляем shallowRef для UI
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

        // Синхронно меняем ID, загрузка сообщений не нужна, так как чат пуст
        currentSessionId.value = newSession.id;
        currentMessages.value = [];

        triggerSave(newSession.id);
        return newSession.id;
    }

    async function switchSession(id: string) {
        if (currentSessionId.value === id) return;

        // Перед переключением сбросим таймер сохранения старого чата,
        // чтобы он сохранился немедленно, если были правки
        if (currentSessionId.value && saveTimeouts.has(currentSessionId.value)) {
            clearTimeout(saveTimeouts.get(currentSessionId.value)!);
            triggerSave(currentSessionId.value);
        }

        currentSessionId.value = id;
        await loadMessagesForSession(id); // Загружаем тяжелые данные только сейчас
    }

    function deleteSession(id: string) {
        const index = sessions.value.findIndex(s => String(s.id) === String(id));
        if (index !== -1) {
            sessions.value.splice(index, 1);
            sessions.value = [...sessions.value];

            if (currentSessionId.value === id) {
                const nextId = sessions.value[0]?.id || null;
                currentSessionId.value = nextId;
                if (nextId) loadMessagesForSession(nextId);
                else currentMessages.value = [];
            }

            if (saveTimeouts.has(id)) {
                clearTimeout(saveTimeouts.get(id)!);
                saveTimeouts.delete(id);
            }

            // Физически удаляем оба ключа из базы
            db.remove(`session_${id}`);
            db.remove(`messages_${id}`);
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
        sessions, currentSessionId, currentSession, currentMessages, isLoaded,
        initDB, createSession, switchSession, deleteSession, touchSession,
        saveSessionScroll, nextSession, prevSession,
        updateSessionTokenCount, saveDraft, triggerSave
    };
});