import { defineStore } from 'pinia';
import { ref, shallowRef, watch, computed, toRaw } from 'vue';
import type { ChatSession, Attachment, Message } from '../types/chat';
import * as db from '../utils/db';
import { useAuthStore } from './auth';
import { getOrCreateAppFolder, saveChatToDrive, loadChatFromDrive, deleteDriveFile, listDriveFiles } from '../utils/drive';

const LS_CURRENT_ID_KEY = 'gemini_current_session_id';

export const useSessionStore = defineStore('sessions', () => {
    const sessions = shallowRef<ChatSession[]>([]);
    const isCloudSyncing = ref(false);
    const currentMessages = shallowRef<Message[]>([]);
    const currentSessionId = ref<string | null>(localStorage.getItem(LS_CURRENT_ID_KEY));
    const isLoaded = ref(false);

    const saveTimeouts = new Map<string, ReturnType<typeof setTimeout>>();
    const cloudSyncTimeouts = new Map<string, ReturnType<typeof setTimeout>>();
    let driveFolderIdCache: string | null = null;

    // --- НОВОЕ: Канал связи между вкладками браузера ---
    const bc = new BroadcastChannel('gemini_sync_channel');

    bc.onmessage = async (e) => {
        if (e.data.type === 'SESSION_UPDATED') {
            const sid = e.data.sessionId;
            const dbSession = await db.get<ChatSession>(`session_${sid}`);
            if (dbSession) {
                const idx = sessions.value.findIndex(s => s.id === sid);
                if (idx !== -1) {
                    sessions.value[idx] = dbSession;
                } else {
                    sessions.value.push(dbSession);
                }
                sessions.value = [...sessions.value].sort((a, b) => b.lastMessageAt - a.lastMessageAt);
            }

            // Если открыт тот же чат, перезагружаем сообщения из БД
            if (currentSessionId.value === sid) {
                await loadMessagesForSession(sid);
            }
        } else if (e.data.type === 'SESSION_DELETED') {
            const sid = e.data.sessionId;
            sessions.value = sessions.value.filter(s => s.id !== sid);
            if (currentSessionId.value === sid) {
                const nextId = sessions.value[0]?.id || null;
                currentSessionId.value = nextId;
                if (nextId) await loadMessagesForSession(nextId);
                else currentMessages.value =[];
            }
        }
    };

    function triggerCloudSync(sessionId: string) {
        if (!isLoaded.value) return;

        // --- НОВОЕ: Не синхронизируем, если флаг отключен ---
        const session = sessions.value.find(s => s.id === sessionId);
        if (!session || !session.cloudSync) return;

        if (cloudSyncTimeouts.has(sessionId)) {
            clearTimeout(cloudSyncTimeouts.get(sessionId)!);
        }
        cloudSyncTimeouts.set(sessionId, setTimeout(() => {
            forceSyncToDrive(sessionId).catch(() => {});
            cloudSyncTimeouts.delete(sessionId);
        }, 2000));
    }

    async function forceSyncToDrive(sessionId: string) {
        const auth = useAuthStore();
        if (!auth.googleToken) return;

        const session = sessions.value.find(s => s.id === sessionId);
        if (!session) return;

        try {
            if (!driveFolderIdCache) {
                driveFolderIdCache = await getOrCreateAppFolder(auth.googleToken);
            }

            const messages = await db.getMessagesBySession(sessionId);
            const exportData = { session, messages };

            const fileId = await saveChatToDrive(
                auth.googleToken,
                driveFolderIdCache,
                session.driveFileId,
                session.title || 'Untitled Chat',
                exportData
            );

            if (!session.driveFileId) {
                session.driveFileId = fileId;
                session.isCloudSynced = true;
                session.driveOwnerEmail = auth.googleEmail;
                db.set(`session_${sessionId}`, JSON.parse(JSON.stringify(session))).catch(() => {});
            }
        } catch (e: any) {
            console.error('Google Drive Sync Error:', e);
            if (e.message === '401_UNAUTHORIZED') {
                auth.logoutGoogle();
                throw e;
            } else if (e.message === 'FILE_INACCESSIBLE') {
                session.driveFileId = undefined;
                session.isCloudSynced = false;
                sessions.value = [...sessions.value];
                db.set(`session_${sessionId}`, JSON.parse(JSON.stringify(session))).catch(() => {});
                return;
            }
            throw e;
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

            const remoteFiles = await listDriveFiles(auth.googleToken, driveFolderIdCache);
            const remoteDriveIds = new Set(remoteFiles.map((f: any) => f.id));
            const currentUserEmail = auth.googleEmail;

            // 1. Лечим старые чаты и удаляем призраков
            sessions.value.forEach(s => {
                if (s.driveFileId && !s.driveOwnerEmail && remoteDriveIds.has(s.driveFileId)) {
                    s.driveOwnerEmail = currentUserEmail;
                    db.set(`session_${s.id}`, JSON.parse(JSON.stringify(s))).catch(() => {});
                }
            });

            const ghostSessions = sessions.value.filter(s =>
                s.driveFileId && s.driveOwnerEmail === currentUserEmail && !remoteDriveIds.has(s.driveFileId)
            );

            ghostSessions.forEach(session => {
                deleteSession(session.id, true);
            });

            // --- НОВАЯ ЛОГИКА ЗАГРУЗКИ (С УЧЕТОМ ОБНОВЛЕНИЙ ИЗ ДРУГИХ БРАУЗЕРОВ) ---
            const filesToDownload =[];

            for (const remoteFile of remoteFiles) {
                const localSession = sessions.value.find(s => s.driveFileId === remoteFile.id);
                if (!localSession) {
                    // Файла нет локально - качаем
                    filesToDownload.push(remoteFile);
                } else {
                    // Файл есть. Проверяем, не обновили ли его из другого браузера
                    const remoteTime = new Date(remoteFile.modifiedTime).getTime();
                    // Буфер 10 секунд защищает от ложных срабатываний при нашей собственной загрузке в облако
                    if (remoteTime > localSession.lastMessageAt + 10000) {
                        filesToDownload.push(remoteFile);
                    }
                }
            }

            if (filesToDownload.length > 0) {
                const newSessions: ChatSession[] =[];
                let currentChatNeedsRefresh = false;

                for (const file of filesToDownload) {
                    try {
                        const { chatData } = await loadChatFromDrive(auth.googleToken, file.id);
                        if (chatData && chatData.session) {
                            const sData = chatData.session;
                            sData.driveFileId = file.id;
                            sData.driveOwnerEmail = currentUserEmail;
                            sData.isCloudSynced = true;

                            const existingIndex = sessions.value.findIndex(s => s.id === sData.id);

                            // Жестко перезаписываем локальную БД версией из облака
                            await db.set(`session_${sData.id}`, sData);
                            if (chatData.messages && chatData.messages.length > 0) {
                                await db.deleteMessagesBySession(sData.id);
                                await db.putMessagesBulk(chatData.messages);
                            }

                            if (existingIndex === -1) {
                                newSessions.push(sData);
                            } else {
                                sessions.value[existingIndex] = sData;
                                if (currentSessionId.value === sData.id) {
                                    currentChatNeedsRefresh = true;
                                }
                            }
                        }
                    } catch (err) {
                        console.warn(`Failed to pull chat ${file.id}`, err);
                    }
                    await new Promise(resolve => setTimeout(resolve, 200));
                }

                if (newSessions.length > 0) {
                    sessions.value = [...sessions.value, ...newSessions];
                }

                sessions.value = [...sessions.value].sort((a, b) => b.lastMessageAt - a.lastMessageAt);

                // Если мы обновили чат, который сейчас открыт на экране — перезагружаем его
                if (currentChatNeedsRefresh && currentSessionId.value) {
                    await loadMessagesForSession(currentSessionId.value);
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
        if (hasToken && dbLoaded) syncAllFromDrive();
    }, { immediate: true });

    function forceSaveCurrentSession() {
        const id = currentSessionId.value;
        if (!id) return;

        if (saveTimeouts.has(id)) {
            clearTimeout(saveTimeouts.get(id)!);
            saveTimeouts.delete(id);
        }
        updateSessionMeta(id);
    }

    window.addEventListener('beforeunload', () => {
        forceSaveCurrentSession();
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

            const existingIndex = sessions.value.findIndex(s => s.id === session.id);

            if (existingIndex !== -1) {
                await db.deleteMessagesBySession(session.id);
                await db.putMessagesBulk(messages);
                await switchSession(session.id);
                return;
            }

            if (!canEdit) {
                session.id = crypto.randomUUID();
                session.driveFileId = undefined;
                session.driveOwnerEmail = undefined;
                session.title = `${session.title} (Shared)`;
                session.createdAt = Date.now();
                messages.forEach((m: any) => {
                    m.id = crypto.randomUUID();
                    m.sessionId = session.id;
                });
            } else {
                session.driveFileId = fileId;
                session.driveOwnerEmail = auth.googleEmail;
            }

            await db.set(`session_${session.id}`, session);
            await db.putMessagesBulk(messages);

            sessions.value.unshift(session);
            sessions.value = [...sessions.value];
            await switchSession(session.id);

        } catch (e) {
            console.error("Import failed:", e);
            alert("Failed to load shared chat. It might be deleted or you don't have access.");
        }
    }

    async function initDB() {
        await db.requestPersistentStorage();
        const allData = await db.getAll<any>();
        const loadedSessions: ChatSession[] =[];

        for (const item of allData) {
            if (item && typeof item === 'object' && item.id && item.title) {
                if ('messages' in item) delete item.messages;

                // --- СОВМЕСТИМОСТЬ: Если флага нет, считаем, что синхронизация включена ---
                if (item.cloudSync === undefined) item.cloudSync = false;

                loadedSessions.push(item);
            }
        }

        sessions.value = loadedSessions.sort((a, b) => b.lastMessageAt - a.lastMessageAt);
        isLoaded.value = true;

        if (currentSessionId.value) {
            const exists = sessions.value.find(s => s.id === currentSessionId.value);
            if (exists) await loadMessagesForSession(currentSessionId.value);
            else currentSessionId.value = null;
        }
    }

    function toggleCloudSync(sessionId: string) {
        const session = sessions.value.find(s => s.id === sessionId);
        if (session) {
            session.cloudSync = !session.cloudSync;

            db.set(`session_${sessionId}`, JSON.parse(JSON.stringify(session)))
                .then(() => bc.postMessage({ type: 'SESSION_UPDATED', sessionId }))
                .catch(console.error);

            sessions.value =[...sessions.value];

            // Сразу же принудительно сохраняем, если только что включили
            if (session.cloudSync) {
                forceSyncToDrive(sessionId).catch(() => {});
            }
        }
    }

    async function loadMessagesForSession(id: string) {
        currentMessages.value =[];
        const msgs = await db.getMessagesBySession(id);
        currentMessages.value = msgs ||[];
    }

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
                    db.set(`session_${sessionId}`, JSON.parse(JSON.stringify(session)))
                        .then(() => bc.postMessage({ type: 'SESSION_UPDATED', sessionId }))
                        .catch(console.error);
                }
                sessions.value = [...sessions.value];
            }
            saveTimeouts.delete(sessionId);
        }, 1000));
    }

    const currentSession = computed(() => sessions.value.find(s => s.id === currentSessionId.value) || null);

    function createSession(
        initialModel: string,
        systemInstruction: string,
        useGoogleSearch: boolean = false,
        thinkingLevel: 'minimal' | 'low' | 'medium' | 'high' = 'high',
        thinkingBudget: number = -1,
        cloudSync: boolean = true // <--- НОВЫЙ ПАРАМЕТР
    ): string {
        forceSaveCurrentSession();

        const newSession: ChatSession = {
            id: crypto.randomUUID(),
            title: 'New Chat',
            model: initialModel,
            systemInstruction,
            useGoogleSearch,
            thinkingLevel,
            thinkingBudget,
            cloudSync, // <--- УСТАНАВЛИВАЕМ ФЛАГ
            createdAt: Date.now(),
            lastMessageAt: Date.now(),
            tokenCount: 0,
            messageCount: 0,
            sizeBytes: 0
        };

        sessions.value.unshift(newSession);
        sessions.value =[...sessions.value];

        currentSessionId.value = newSession.id;
        currentMessages.value =[];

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
                else currentMessages.value =[];
            } else {
                if (saveTimeouts.has(id)) {
                    clearTimeout(saveTimeouts.get(id)!);
                    saveTimeouts.delete(id);
                }
            }

            db.remove(`session_${id}`);
            db.deleteMessagesBySession(id);

            // Сообщаем другим вкладкам, что чат удален
            bc.postMessage({ type: 'SESSION_DELETED', sessionId: id });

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

            triggerSave(sessionId);
            triggerCloudSync(sessionId);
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

            db.set(`session_${sessionId}`, JSON.parse(JSON.stringify(session)))
                .then(() => bc.postMessage({ type: 'SESSION_UPDATED', sessionId }))
                .catch(console.error);
        }
    }

    // --- НОВАЯ ФУНКЦИЯ ДЛЯ ТУМБЛЕРА ---
    function setCloudSync(sessionId: string, enabled: boolean) {
        const session = sessions.value.find(s => s.id === sessionId);
        if (session && session.cloudSync !== enabled) {
            session.cloudSync = enabled;

            // Сохраняем в БД и уведомляем соседние вкладки
            db.set(`session_${sessionId}`, JSON.parse(JSON.stringify(session)))
                .then(() => bc.postMessage({ type: 'SESSION_UPDATED', sessionId }))
                .catch(console.error);

            sessions.value = [...sessions.value]; // Обновляем реактивность UI

            // Если включили - сразу форсируем отправку на диск
            if (enabled) {
                forceSyncToDrive(sessionId).catch(() => {});
            }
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

    function clearUnreadCount(sessionId: string) {
        const session = sessions.value.find(s => s.id === sessionId);
        if (session && session.unreadCount) {
            session.unreadCount = 0;
            sessions.value = [...sessions.value]; // Обновляем реактивность
            triggerSave(sessionId);
        }
    }

    function incrementUnreadCount(sessionId: string, count: number = 1) {
        const session = sessions.value.find(s => s.id === sessionId);
        if (session) {
            session.unreadCount = (session.unreadCount || 0) + count;
            sessions.value = [...sessions.value]; // Обновляем реактивность
            triggerSave(sessionId);
        }
    }

    function addSessionCost(sessionId: string, cost: { total: number, input: number, output: number }, promptTokens: number) {
        const index = sessions.value.findIndex(s => s.id === sessionId);
        if (index !== -1) {
            const updatedSession = { ...sessions.value[index] };

            // Плюсуем все 3 показателя
            updatedSession.savedCostUSD = (updatedSession.savedCostUSD || 0) + cost.total;
            updatedSession.savedCostInputUSD = (updatedSession.savedCostInputUSD || 0) + cost.input;
            updatedSession.savedCostOutputUSD = (updatedSession.savedCostOutputUSD || 0) + cost.output;

            updatedSession.lastPromptTokens = promptTokens;

            sessions.value[index] = updatedSession;
            sessions.value = [...sessions.value];

            triggerSave(sessionId);
        }
    }

    return {
        sessions, currentSessionId, currentSession, currentMessages, isLoaded,
        initDB, createSession, switchSession, deleteSession, touchSession, toggleCloudSync,
        saveSessionScroll, nextSession, prevSession, triggerCloudSync, isCloudSyncing, setCloudSync,
        updateSessionTokenCount, saveDraft, triggerSave, importSharedChat, forceSyncToDrive, clearDriveFileId,
        clearUnreadCount, incrementUnreadCount, addSessionCost
    };
});