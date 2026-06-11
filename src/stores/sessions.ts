// src/stores/sessions.ts
import { defineStore } from 'pinia';
import { ref, shallowRef, watch, computed, toRaw, triggerRef } from 'vue';
import type { ChatSession, Attachment, Message } from '../types/chat';
import * as db from '../utils/db';
import { useAuthStore } from './auth';
import { useUIStore } from './ui';
import { getOrCreateAppFolder, saveChatToDrive, loadChatFromDrive, deleteDriveFile, listDriveFiles, downloadChatsBatch } from '../utils/drive';

const LS_CURRENT_ID_KEY = 'gemini_current_session_id';

import { PDFDocument } from 'pdf-lib';

export const useSessionStore = defineStore('sessions', () => {
    const sessions = shallowRef<ChatSession[]>([]);
    const isCloudSyncing = ref(false);

    const currentMessages = shallowRef<Message[]>([]);
    const currentSessionId = ref<string | null>(localStorage.getItem(LS_CURRENT_ID_KEY));
    const isLoaded = ref(false);

    const saveTimeouts = new Map<string, ReturnType<typeof setTimeout>>();
    const cloudSyncTimeouts = new Map<string, ReturnType<typeof setTimeout>>();
    let driveFolderIdCache: string | null = null;

    const savingSessions = ref<Record<string, boolean>>({});
    const pendingSyncs = new Set<string>();

    // --- Сортировка только по дате последнего сообщения ---
    function sortSessions() {
        sessions.value = [...sessions.value].sort((a, b) => b.lastMessageAt - a.lastMessageAt);
        if (typeof triggerRef === 'function') triggerRef(sessions);
    }

    function isSessionSaving(id: string | null) {
        if (!id) return false;
        return !!savingSessions.value[id];
    }

    function triggerCloudSync(sessionId: string) {
        if (!isLoaded.value) return;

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

        if (savingSessions.value[sessionId]) {
            pendingSyncs.add(sessionId);
            return;
        }

        savingSessions.value = { ...savingSessions.value, [sessionId]: true };
        pendingSyncs.delete(sessionId);

        try {
            const startTime = Date.now();
            const token = await auth.ensureValidToken();

            if (!driveFolderIdCache) {
                driveFolderIdCache = await getOrCreateAppFolder(token);
            }

            session.driveModifiedTime = Date.now() + 60000;
            session.isCloudSynced = true; // Устанавливаем до экспорта

            const messages = await db.getMessagesBySession(sessionId);
            const exportData = { session, messages };

            const fileId = await saveChatToDrive(
                token,
                driveFolderIdCache,
                session.driveFileId,
                session.title || 'Untitled Chat',
                exportData
            );

            if (session.driveFileId !== fileId) {
                session.driveFileId = fileId;
                session.driveOwnerEmail = auth.googleEmail;
            }

            // ЗАМЕНЯЕМ ОБЪЕКТ СЕССИИ НА НОВЫЙ, ЧТОБЫ VUE ТОЧНО УВИДЕЛ ИЗМЕНЕНИЯ В V-FOR
            const index = sessions.value.findIndex(s => s.id === sessionId);
            if (index !== -1) {
                sessions.value[index] = { ...session };
            }

            sessions.value = [...sessions.value]; 
            // @ts-ignore
            if (typeof triggerRef === 'function') triggerRef(sessions);

            db.set(`session_${sessionId}`, JSON.parse(JSON.stringify(session))).catch(() => {});

            const elapsed = Date.now() - startTime;
            if (elapsed < 600) {
                await new Promise(resolve => setTimeout(resolve, 600 - elapsed));
            }

        } catch (e: any) {
            console.error('Google Drive Sync Error:', e);
            if (e.message === '401_UNAUTHORIZED') {
                auth.logoutGoogle();
            } else if (e.message === 'FILE_INACCESSIBLE') {
                session.driveFileId = undefined;
                session.isCloudSynced = false;
                session.cloudSync = false;

                const index = sessions.value.findIndex(s => s.id === sessionId);
                if (index !== -1) {
                    sessions.value[index] = { ...session };
                }

                sessions.value = [...sessions.value];
                triggerRef(sessions);

                db.set(`session_${sessionId}`, JSON.parse(JSON.stringify(session))).catch(() => {});
            } else {
                session.isCloudSynced = false; // Откат оптимистичного изменения
                
                const index = sessions.value.findIndex(s => s.id === sessionId);
                if (index !== -1) {
                    sessions.value[index] = { ...session };
                }
                
                sessions.value = [...sessions.value];
                triggerRef(sessions);
                db.set(`session_${sessionId}`, JSON.parse(JSON.stringify(session))).catch(() => {});

                if (e.message && e.message !== '401_UNAUTHORIZED') {
                    const uiStore = useUIStore();
                    uiStore.showError(`Sync Error: ${e.message || e}`);
                }
            }
        } finally {
            savingSessions.value = { ...savingSessions.value, [sessionId]: false };

            if (pendingSyncs.has(sessionId)) {
                setTimeout(() => forceSyncToDrive(sessionId).catch(() => {}), 1000);
            }
        }
    }

    async function syncAllFromDrive() {
        const auth = useAuthStore();
        if (!auth.googleToken || isCloudSyncing.value) return;

        isCloudSyncing.value = true;
        try {
            await new Promise(resolve => setTimeout(resolve, 600));

            const token = await auth.ensureValidToken();

            if (!driveFolderIdCache) {
                driveFolderIdCache = await getOrCreateAppFolder(token);
            }

            const remoteFiles = await listDriveFiles(token, driveFolderIdCache);
            const remoteDriveIds = new Set(remoteFiles.map((f: any) => f.id));
            const currentUserEmail = auth.googleEmail;

            sessions.value.forEach(s => {
                if (s.driveFileId && !s.driveOwnerEmail && remoteDriveIds.has(s.driveFileId)) {
                    s.driveOwnerEmail = currentUserEmail;
                    db.set(`session_${s.id}`, JSON.parse(JSON.stringify(s))).catch(() => {});
                }
            });

            const ghostSessions = sessions.value.filter(s => {
                // Если файл только что загружен (или изменен локально), не считаем его призраком сразу
                const isRecentlyModified = s.driveModifiedTime && s.driveModifiedTime > Date.now();
                return s.driveFileId && s.driveOwnerEmail === currentUserEmail && !remoteDriveIds.has(s.driveFileId) && !isRecentlyModified;
            });

            ghostSessions.forEach(session => {
                clearDriveFileId(session.id);
            });

            const filesToDownload = [];

            for (const remoteFile of remoteFiles) {
                const localSession = sessions.value.find(s => s.driveFileId === remoteFile.id);
                if (!localSession) {
                    filesToDownload.push(remoteFile);
                } else {
                    const remoteTime = new Date(remoteFile.modifiedTime).getTime();
                    const localKnownTime = localSession.driveModifiedTime || (localSession.lastMessageAt + 60000);

                    if (remoteTime > localKnownTime) {
                        filesToDownload.push(remoteFile);
                    }
                }
            }

            if (filesToDownload.length > 0) {
                const newSessions: ChatSession[] = [];
                let currentChatNeedsRefresh = false;

                const fileIds = filesToDownload.map(f => f.id);

                const downloadedChats = await downloadChatsBatch(token, fileIds);

                for (const { fileId, chatData } of downloadedChats) {
                    if (chatData && chatData.session) {
                        const sData = chatData.session;

                        sData.driveFileId = fileId;
                        sData.driveOwnerEmail = currentUserEmail;
                        sData.isCloudSynced = true;
                        sData.driveModifiedTime = Date.now() + 60000;

                        const existingIndex = sessions.value.findIndex(s => s.id === sData.id);

                        await db.set(`session_${sData.id}`, sData);
                        if (chatData.messages && chatData.messages.length > 0) {
                            await db.deleteMessagesBySession(sData.id);
                            await db.putMessagesBulk(chatData.messages);
                        }

                        if (existingIndex === -1) {
                            newSessions.push(sData);
                        } else {
                            sessions.value[existingIndex] = sData;
                            sessions.value = [...sessions.value]; 
                            triggerRef(sessions);
                            if (currentSessionId.value === sData.id) {
                                currentChatNeedsRefresh = true;
                            }
                        }
                    }
                }

                if (newSessions.length > 0) {
                    sessions.value = [...sessions.value, ...newSessions];
                }

                sortSessions();

                if (currentChatNeedsRefresh && currentSessionId.value) {
                    await loadMessagesForSession(currentSessionId.value);
                }
            }
        } catch (e: any) {
            console.error("Global sync failed:", e);
            if (e.message === '401_UNAUTHORIZED') auth.logoutGoogle();
            else {
                const uiStore = useUIStore();
                uiStore.showError(`Global Sync Error: ${e.message || e}`);
            }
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
            session.cloudSync = false;

            const index = sessions.value.findIndex(s => s.id === sessionId);
            if (index !== -1) {
                sessions.value[index] = { ...session };
            }

            sessions.value = [...sessions.value];
            triggerRef(sessions);

            db.set(`session_${sessionId}`, JSON.parse(JSON.stringify(session))).catch(() => {});
        }
    }

    async function unlinkFromDrive(sessionId: string) {
        const session = sessions.value.find(s => s.id === sessionId);
        if (!session) return;

        const fileIdToDelete = session.driveFileId;
        clearDriveFileId(sessionId);

        const auth = useAuthStore();
        if (auth.googleToken && fileIdToDelete) {
            try {
                const token = await auth.ensureValidToken();
                await deleteDriveFile(token, fileIdToDelete);
            } catch (err) {
                console.error("Failed to delete chat from Google Drive during unlink:", err);
            }
        }
    }
    const pullingSessions = ref<Record<string, boolean>>({});

    async function pullSessionFromDrive(sessionId: string) {
        const auth = useAuthStore();
        if (!auth.googleToken) return;

        const session = sessions.value.find(s => s.id === sessionId);
        if (!session || !session.driveFileId) return;

        pullingSessions.value[sessionId] = true;
        try {
            const token = await auth.ensureValidToken();
            const { chatData } = await loadChatFromDrive(token, session.driveFileId);
            
            // Если данные получены успешно
            if (chatData && chatData.session && chatData.messages) {
                // Обновляем сессию (кроме локальных ID)
                const updatedSession = { 
                    ...session, 
                    ...chatData.session, 
                    id: session.id, // сохраняем локальный ID
                    driveFileId: session.driveFileId // сохраняем ID файла
                };
                
                await db.set(`session_${session.id}`, updatedSession);
                await db.deleteMessagesBySession(session.id);
                
                // Присваиваем сообщениям правильный локальный ID сессии
                const updatedMessages = chatData.messages.map((m: any) => ({ ...m, sessionId: session.id }));
                await db.putMessagesBulk(updatedMessages);

                const index = sessions.value.findIndex(s => s.id === sessionId);
                if (index !== -1) {
                    sessions.value[index] = updatedSession;
                }
                
                // Если это текущая сессия, перезагружаем сообщения
                if (currentSessionId.value === sessionId) {
                    await loadMessagesForSession(sessionId);
                }
            }
        } catch (e: any) {
            console.error(`Failed to pull session ${sessionId} from Drive:`, e);
            if (e.message === '401_UNAUTHORIZED') {
                auth.logoutGoogle();
            } else if (e.message === 'FILE_INACCESSIBLE') {
                clearDriveFileId(sessionId);
            }
        } finally {
            pullingSessions.value[sessionId] = false;
        }
    }

    async function importSharedChat(fileId: string) {
        const auth = useAuthStore();
        if (!auth.googleToken) return;

        try {
            const token = await auth.ensureValidToken();
            const { chatData, canEdit } = await loadChatFromDrive(token, fileId);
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
                session.driveModifiedTime = Date.now() + 60000;
            }

            await db.set(`session_${session.id}`, session);
            await db.putMessagesBulk(messages);

            sessions.value = [...sessions.value, session];
            sortSessions();
            await switchSession(session.id);

        } catch (e) {
            console.error("Import failed:", e);
            alert("Failed to load shared chat. It might be deleted or you don't have access.");
        }
    }

    async function initDB() {
        await db.requestPersistentStorage();
        const allData = await db.getAll<any>();
        const loadedSessions: ChatSession[] = [];

        for (const item of allData) {
            if (item && typeof item === 'object' && item.id && item.title) {
                if ('messages' in item) delete item.messages;
                if (item.cloudSync === undefined) item.cloudSync = false;
                loadedSessions.push(item);
            }
        }

        sessions.value = loadedSessions;
        sortSessions();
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
            db.set(`session_${sessionId}`, JSON.parse(JSON.stringify(session))).catch(console.error);
            sessions.value = [...sessions.value];

            if (session.cloudSync) {
                forceSyncToDrive(sessionId).catch(() => {});
            }
        }
    }

    async function loadMessagesForSession(id: string) {
        currentMessages.value = [];
        const msgs = await db.getMessagesBySession(id);
        
        let dbModified = false;
        if (msgs && msgs.length > 0) {
            for (const msg of msgs) {
                if (msg.attachments) {
                    for (const att of msg.attachments) {
                        if (att.type === 'pdf' && !att.pageCount && att.content) {
                            try {
                                // Защита от OOM (Out of Memory) на мобильных:
                                // Не пытаемся парсить слишком большие PDF из Base64 на лету.
                                if (att.content.length < 5 * 1024 * 1024) { // Строгое ограничение ~5MB base64
                                    console.log(`Migrating PDF page count for ${att.name}...`);
                                    const binaryString = window.atob(att.content);
                                    const len = binaryString.length;
                                    const bytes = new Uint8Array(len);
                                    for (let i = 0; i < len; i++) {
                                        bytes[i] = binaryString.charCodeAt(i);
                                    }
                                    const pdfDoc = await PDFDocument.load(bytes.buffer, { ignoreEncryption: true });
                                    att.pageCount = pdfDoc.getPageCount();
                                    dbModified = true;
                                } else {
                                    console.warn(`PDF ${att.name} is too large to migrate page count on client, skipping.`);
                                    att.pageCount = 1;
                                    dbModified = true;
                                }
                            } catch (e) {
                                console.warn(`Failed to migrate PDF page count for ${att.name}, fallback to 1`);
                                att.pageCount = 1;
                                dbModified = true;
                            }
                        }
                    }
                }
            }
            if (dbModified) {
                for (const msg of msgs) {
                    await db.putMessage(msg);
                }
                // Также обновим общий размер в сессии (пересчет токенов)
                setTimeout(() => updateSessionMeta(id), 0);
            }
        }
        
        currentMessages.value = msgs || [];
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
                    db.set(`session_${sessionId}`, JSON.parse(JSON.stringify(session))).catch(console.error);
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
        thinkingLevel: 'minimal' | 'low' | 'medium' | 'high' = 'high',
        thinkingBudget: number = -1,
        cloudSync: boolean = false,
        isNotes: boolean = false,
        useGrokSearch: boolean = false,
        grokModel: string = 'grok-3-fast'
    ): string {
        forceSaveCurrentSession();

        const newSession: ChatSession = {
            id: crypto.randomUUID(),
            title: isNotes ? '📝 Notes' : 'New Chat',
            isNotes,
            model: initialModel,
            systemInstruction,
            thinkingLevel,
            thinkingBudget,
            cloudSync,
            useGrokSearch,
            grokModel,
            grokExtraData: null,
            createdAt: Date.now(),
            lastMessageAt: Date.now(),
            tokenCount: 0,
            messageCount: 0,
            sizeBytes: 0,
            isFavorite: false
        };

        sessions.value = [...sessions.value, newSession];
        sortSessions();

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

            if (!localOnly) {
                const auth = useAuthStore();
                if (auth.googleToken && fileIdToDelete) {
                    auth.ensureValidToken().then(token => {
                        deleteDriveFile(token, fileIdToDelete).catch(err => {
                            console.error("Failed to delete chat from Google Drive:", err);
                        });
                    }).catch(() => {});
                }
            }
        }
    }

    function touchSession(sessionId: string, skipCloudSync: boolean = false) {
        const session = sessions.value.find(s => s.id === sessionId);
        if (session) {
            session.lastMessageAt = Date.now();
            session.isCloudSynced = false; // Отмечаем, что есть несохраненные изменения
            
            const index = sessions.value.findIndex(s => s.id === sessionId);
            if (index !== -1) {
                sessions.value[index] = { ...session };
            }
            
            sortSessions();
            triggerSave(sessionId);

            if (!skipCloudSync) {
                triggerCloudSync(sessionId);
            }
        }
    }

    function toggleFavorite(sessionId: string) {
        const session = sessions.value.find(s => s.id === sessionId);
        if (session) {
            session.isFavorite = !session.isFavorite;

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
                m.attachments?.forEach((a: Attachment) => {
                    // Используем сохраненный размер или длину контента (base64)
                    if (a.sizeBytes) {
                        size += a.sizeBytes;
                    } else if (a.content) {
                        size += a.content.length;
                    }
                });
            });
            session.sizeBytes = size;

            db.set(`session_${sessionId}`, JSON.parse(JSON.stringify(session))).catch(console.error);
        }
    }

    function setCloudSync(sessionId: string, enabled: boolean) {
        const session = sessions.value.find(s => s.id === sessionId);
        if (session && session.cloudSync !== enabled) {
            session.cloudSync = enabled;

            const index = sessions.value.findIndex(s => s.id === sessionId);
            if (index !== -1) {
                sessions.value[index] = { ...session };
            }

            db.set(`session_${sessionId}`, JSON.parse(JSON.stringify(session))).catch(console.error);

            sessions.value = [...sessions.value];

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
            sessions.value = [...sessions.value];
            triggerSave(sessionId);
        }
    }

    function incrementUnreadCount(sessionId: string, count: number = 1) {
        const session = sessions.value.find(s => s.id === sessionId);
        if (session) {
            session.unreadCount = (session.unreadCount || 0) + count;
            sessions.value = [...sessions.value];
            triggerSave(sessionId);
        }
    }

    function addSessionCost(sessionId: string, cost: { total: number, input: number, output: number }, promptTokens: number) {
        const index = sessions.value.findIndex(s => s.id === sessionId);
        if (index !== -1) {
            const updatedSession = { ...sessions.value[index] };

            updatedSession.savedCostUSD = (updatedSession.savedCostUSD || 0) + cost.total;
            updatedSession.savedCostInputUSD = (updatedSession.savedCostInputUSD || 0) + cost.input;
            updatedSession.savedCostOutputUSD = (updatedSession.savedCostOutputUSD || 0) + cost.output;

            updatedSession.lastPromptTokens = promptTokens;

            sessions.value[index] = updatedSession;
            sessions.value = [...sessions.value];

            triggerSave(sessionId);
        }
    }

    function getOrCreateNotesSession(): string {
        const existing = sessions.value.find(s => s.isNotes);
        if (existing) return existing.id;
        return createSession('notes', '', 'high', -1, false, true);
    }

    return {
        sessions, currentSessionId, currentSession, currentMessages, isLoaded,
        initDB, createSession, switchSession, deleteSession, touchSession, toggleCloudSync,
        saveSessionScroll, nextSession, prevSession, triggerCloudSync, isCloudSyncing, setCloudSync,
        updateSessionTokenCount, saveDraft, triggerSave, importSharedChat, forceSyncToDrive, clearDriveFileId,
        clearUnreadCount, incrementUnreadCount, addSessionCost, syncAllFromDrive, isSessionSaving, getOrCreateNotesSession,
        toggleFavorite, unlinkFromDrive, pullingSessions, pullSessionFromDrive
    };
});