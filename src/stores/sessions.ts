// src/stores/sessions.ts
import { defineStore } from 'pinia';
import { ref, shallowRef, watch, computed, toRaw } from 'vue';
import type { ChatSession, Attachment, Message } from '../types/chat';
import * as db from '../utils/db';
import { useAuthStore } from './auth';
import { getOrCreateAppFolder, saveChatToDrive, loadChatFromDrive, deleteDriveFile, listDriveFiles } from '../utils/drive';
const LS_CURRENT_ID_KEY = 'gemini_current_session_id';

export const useSessionStore = defineStore('sessions', () => {
    // Хранит ТОЛЬКО легкие метаданные (без сообщений)
    const sessions = shallowRef<ChatSession[]>([]);

    const isCloudSyncing = ref(false);

    // Хранит сообщения ТОЛЬКО активного чата (экономия RAM)
    const currentMessages = shallowRef<Message[]>([]);

    const currentSessionId = ref<string | null>(localStorage.getItem(LS_CURRENT_ID_KEY));
    const isLoaded = ref(false);

    // Хранилище таймеров для независимого дебаунса автосохранения
    const saveTimeouts = new Map<string, ReturnType<typeof setTimeout>>();
    // Хранилище таймеров для облачной синхронизации
    const cloudSyncTimeouts = new Map<string, ReturnType<typeof setTimeout>>();

    function triggerCloudSync(sessionId: string) {
        if (!isLoaded.value) return;
        if (cloudSyncTimeouts.has(sessionId)) {
            clearTimeout(cloudSyncTimeouts.get(sessionId)!);
        }
        // Ждем 2 секунды после последнего изменения перед отправкой в Гугл
        cloudSyncTimeouts.set(sessionId, setTimeout(() => {
            forceSyncToDrive(sessionId).catch(() => {});
            cloudSyncTimeouts.delete(sessionId);
        }, 2000));
    }

    // Кэш ID папки, чтобы не искать её при каждом сообщении
    let driveFolderIdCache: string | null = null;

    // Фоновая синхронизация с Google Диском
    async function forceSyncToDrive(sessionId: string) {
        const auth = useAuthStore();
        if (!auth.googleToken) return;

        const session = sessions.value.find(s => s.id === sessionId);
        // Добавил проверку на длину сообщений
        if (!session) return;

        try {
            // 1. Узнаем ID нашей папки (создаст, если её нет)
            if (!driveFolderIdCache) {
                driveFolderIdCache = await getOrCreateAppFolder(auth.googleToken);
            }

            // 2. Собираем весь чат в один JSON
            const messages = await db.getMessagesBySession(sessionId);
            const exportData = { session, messages };

            // 3. Отправляем в облако
            const fileId = await saveChatToDrive(
                auth.googleToken,
                driveFolderIdCache,
                session.driveFileId,
                session.title || 'Untitled Chat',
                exportData
            );

            // 4. Если файл создался впервые — запоминаем его ID локально
            if (!session.driveFileId) {
                session.driveFileId = fileId;
                session.isCloudSynced = true;
                session.driveOwnerEmail = auth.googleEmail; // <--- СОХРАНЯЕМ ВЛАДЕЛЬЦА
                db.set(`session_${sessionId}`, JSON.parse(JSON.stringify(session))).catch(() => {});
            }
        } catch (e: any) {
            console.error('Google Drive Sync Error:', e);
            if (e.message === '401_UNAUTHORIZED') {
                auth.logoutGoogle();
                throw e; // Пробрасываем только фатальные проблемы авторизации
            } else if (e.message === 'FILE_INACCESSIBLE') {
                // Сбрасываем ID локально
                session.driveFileId = undefined;
                session.isCloudSynced = false;

                // ОБЯЗАТЕЛЬНО обновляем массив для реактивности Vue
                sessions.value = [...sessions.value];

                // Сохраняем это изменение в IndexedDB
                db.set(`session_${sessionId}`, JSON.parse(JSON.stringify(session))).catch(() => {});

                // МЫ НЕ ВЫБРАСЫВАЕМ ОШИБКУ ЗДЕСЬ
                // Просто тихо возвращаемся. В следующий раз, когда юзер введет текст,
                // функция увидит, что driveFileId нет, и нормально создаст новый файл (POST).
                console.warn('File missing on Drive. Link detached. Will recreate on next save.');
                return;
            }
            throw e; // Пробрасываем все остальные неизвестные ошибки
        }
    }

    async function syncAllFromDrive() {
        const auth = useAuthStore();
        if (!auth.googleToken || isCloudSyncing.value) return;

        isCloudSyncing.value = true;
        try {
            if (!driveFolderIdCache) {
                driveFolderIdCache = await getOrCreateAppFolder(auth.googleToken);
            }

            // 1. Получаем список файлов с Диска
            const remoteFiles = await listDriveFiles(auth.googleToken, driveFolderIdCache);
            const remoteDriveIds = new Set(remoteFiles.map((f: any) => f.id));
            const currentUserEmail = auth.googleEmail;

            // --- СИНХРОНИЗАЦИЯ УДАЛЕНИЙ (БЕЗОПАСНАЯ) ---

            // Лечим старые чаты: если у чата не был записан email,
            // но мы нашли его файл на текущем диске, присваиваем ему текущий email
            sessions.value.forEach(s => {
                if (s.driveFileId && !s.driveOwnerEmail && remoteDriveIds.has(s.driveFileId)) {
                    s.driveOwnerEmail = currentUserEmail;
                    db.set(`session_${s.id}`, JSON.parse(JSON.stringify(s))).catch(() => {});
                }
            });

            // Ищем призраков:
            // 1. Файл привязан к облаку
            // 2. Владелец файла СОВПАДАЕТ с текущим аккаунтом
            // 3. Файла больше нет на диске
            const ghostSessions = sessions.value.filter(s =>
                s.driveFileId &&
                s.driveOwnerEmail === currentUserEmail &&
                !remoteDriveIds.has(s.driveFileId)
            );

            // Удаляем "призраков" только локально (true)
            ghostSessions.forEach(session => {
                console.log(`Sync: removing deleted chat "${session.title}"`);
                deleteSession(session.id, true);
            });
            // ------------------------------------------

            // 2. Смотрим, какие файлы уже есть у нас в локальной базе
            const localDriveIds = new Set(sessions.value.map(s => s.driveFileId).filter(Boolean));

            // 3. Отбираем те файлы из облака, которых у нас еще нет
            const missingFiles = remoteFiles.filter((f: any) => !localDriveIds.has(f.id));

            if (missingFiles.length > 0) {
                const newSessions: ChatSession[] = [];

                // 4. Скачиваем недостающие чаты по очереди
                for (const file of missingFiles) {
                    try {
                        const { chatData } = await loadChatFromDrive(auth.googleToken, file.id);
                        if (chatData && chatData.session) {

                            // Страховочная проверка по внутреннему ID
                            const exists = sessions.value.some(s => s.id === chatData.session.id);
                            if (!exists) {
                                chatData.session.driveFileId = file.id;
                                chatData.session.driveOwnerEmail = currentUserEmail; // Сохраняем владельца
                                chatData.session.isCloudSynced = true;

                                // Сохраняем в локальную IndexedDB
                                await db.set(`session_${chatData.session.id}`, chatData.session);
                                if (chatData.messages && chatData.messages.length > 0) {
                                    await db.putMessagesBulk(chatData.messages);
                                }
                                newSessions.push(chatData.session);
                            }
                        }
                    } catch (err) {
                        console.warn(`Failed to pull chat ${file.id}`, err);
                    }

                    // Пауза 200мс, чтобы не спамить API Google (обход ошибки 429 Rate Limit)
                    await new Promise(resolve => setTimeout(resolve, 200));
                }

                // 5. Если что-то скачали — добавляем в UI и сортируем по времени
                if (newSessions.length > 0) {
                    sessions.value = [...sessions.value, ...newSessions].sort((a, b) => b.lastMessageAt - a.lastMessageAt);
                }
            }
        } catch (e: any) {
            console.error("Global sync failed:", e);
            if (e.message === '401_UNAUTHORIZED') auth.logoutGoogle();
        } finally {
            isCloudSyncing.value = false;
        }
    }

    watch([() => useAuthStore().googleToken, isLoaded], ([hasToken, dbLoaded]) => {
        if (hasToken && dbLoaded) {
            syncAllFromDrive();
        }
    }, { immediate: true });

    // === ПРИНУДИТЕЛЬНОЕ СОХРАНЕНИЕ СЕССИИ ===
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

    function clearDriveFileId(sessionId: string) {
        const session = sessions.value.find(s => s.id === sessionId);
        if (session) {
            session.driveFileId = undefined;
            session.isCloudSynced = false;
            db.set(`session_${sessionId}`, JSON.parse(JSON.stringify(session))).catch(() => {});
        }
    }

    async function importSharedChat(fileId: string) {
        const auth = useAuthStore();
        if (!auth.googleToken) return;

        try {
            const { chatData, canEdit } = await loadChatFromDrive(auth.googleToken, fileId);
            const { session, messages } = chatData;

            // Проверяем, нет ли уже этого чата у нас локально
            const existingIndex = sessions.value.findIndex(s => s.id === session.id);

            if (existingIndex !== -1) {
                // Чат уже есть. Просто обновляем сообщения (если кто-то другой туда написал)
                await db.deleteMessagesBySession(session.id);
                await db.putMessagesBulk(messages);
                await switchSession(session.id);
                return;
            }

            // Если это НОВЫЙ для нас чат:
            if (!canEdit) {
                // РЕЖИМ ЧТЕНИЯ: Делаем локальный ФОРК (копию)
                const oldSessionId = session.id;
                session.id = crypto.randomUUID();
                session.driveFileId = undefined;
                session.driveOwnerEmail = undefined; // <--- сброс
                session.title = `${session.title} (Shared)`;
                session.createdAt = Date.now();

                messages.forEach((m: any) => {
                    m.id = crypto.randomUUID();
                    m.sessionId = session.id;
                });
            } else {
                // РЕЖИМ СОВМЕСТНОЙ РАБОТЫ
                session.driveFileId = fileId;
                session.driveOwnerEmail = auth.googleEmail; // <--- ДОБАВИТЬ ЭТО
            }

            // Сохраняем в локальную БД
            await db.set(`session_${session.id}`, session);
            await db.putMessagesBulk(messages);

            // Обновляем UI
            sessions.value.unshift(session);
            sessions.value = [...sessions.value];
            await switchSession(session.id);

        } catch (e) {
            console.error("Import failed:", e);
            alert("Failed to load shared chat. It might be deleted or you don't have access.");
        }


    }

    // --- АСИНХРОННАЯ ИНИЦИАЛИЗАЦИЯ ---
    async function initDB() {
        await db.requestPersistentStorage();

        const allData = await db.getAll<any>();
        const loadedSessions: ChatSession[] = [];

        for (const item of allData) {
            // Валидируем, что это объект сессии
            if (item && typeof item === 'object' && item.id && item.title) {
                // На всякий случай жестко удаляем старый массив messages,
                // если он чудом остался в кэше старых клиентов, чтобы не засорять RAM
                if ('messages' in item) {
                    delete item.messages;
                }
                loadedSessions.push(item);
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

                // УБРАЛИ forceSyncToDrive ОТСЮДА!
            }
            saveTimeouts.delete(sessionId);
        }, 1000));
    }

    const currentSession = computed(() =>
        sessions.value.find(s => s.id === currentSessionId.value) || null
    );

    // --- Действия ---
    function createSession(
        initialModel: string,
        systemInstruction: string,
        useGoogleSearch: boolean = false,
        thinkingLevel: 'minimal' | 'low' | 'medium' | 'high' = 'high', // <--- ДОБАВЛЕНО
        thinkingBudget: number = -1 // <--- ДОБАВЛЕНО
    ): string {
        forceSaveCurrentSession();

        const newSession: ChatSession = {
            id: crypto.randomUUID(),
            title: 'New Chat',
            model: initialModel,
            systemInstruction,
            useGoogleSearch,
            thinkingLevel,     // <--- ДОБАВЛЕНО
            thinkingBudget,    // <--- ДОБАВЛЕНО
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

        forceSaveCurrentSession();

        currentSessionId.value = id;
        await loadMessagesForSession(id);
    }

    function deleteSession(id: string, localOnly: boolean = false) {
        const index = sessions.value.findIndex(s => String(s.id) === String(id));
        if (index !== -1) {
            const fileIdToDelete = sessions.value[index].driveFileId;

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

            // --- УДАЛЕНИЕ ИЗ GOOGLE DRIVE (Только если это ручное удаление юзером) ---
            if (!localOnly) {
                const auth = useAuthStore();
                if (auth.googleToken && fileIdToDelete) {
                    deleteDriveFile(auth.googleToken, fileIdToDelete).catch(err => {
                        console.error("Failed to delete chat from Google Drive:", err);
                    });
                }
            }
        }
    }

    function touchSession(sessionId: string) {
        const index = sessions.value.findIndex(s => s.id === sessionId);
        if (index !== -1) {
            const [session] = sessions.value.splice(index, 1);
            session.lastMessageAt = Date.now();
            sessions.value.unshift(session);
            sessions.value = [...sessions.value];

            triggerSave(sessionId); // Локальное сохранение
            triggerCloudSync(sessionId); // <--- ДОБАВЛЕНО: Синхронизация с облаком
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

            // Быстрый подсчет размера (длина строк)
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
        saveSessionScroll, nextSession, prevSession, triggerCloudSync, isCloudSyncing,
        updateSessionTokenCount, saveDraft, triggerSave, importSharedChat, forceSyncToDrive, clearDriveFileId
    };
});