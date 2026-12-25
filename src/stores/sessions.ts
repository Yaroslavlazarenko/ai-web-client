// src/stores/sessions.ts
//
// Sessions store — the persistence heart of the app. Owns the session list and the
// current session's messages, handles all IndexedDB reads/writes, and implements
// bidirectional Google Drive sync.
//
// Performance/reactivity note: `sessions` and `currentMessages` are `shallowRef`s.
// They are updated by *re-assignment* (spread into a new array) and reactivity is
// nudged with `triggerRef`. The repeated `sessions.value[i] = {...session}` +
// `sessions.value = [...sessions.value]` + `triggerRef(sessions)` dance throughout
// this file exists to make Vue re-render v-for lists after a shallow mutation — do
// not "simplify" it into in-place nested mutation, which won't trigger updates.
//
// Writes are debounced: `triggerSave` (~1 s) to IndexedDB and `triggerCloudSync`
// (~2 s) to Drive; `forceSaveCurrentSession` flushes immediately on `beforeunload`.
// Drive conflicts are resolved by timestamp (`driveModifiedTime`). See docs/STATE.md.
import { defineStore } from 'pinia';
import { ref, shallowRef, watch, computed, toRaw, triggerRef } from 'vue';
import type { ChatSession, Attachment, Message, ChatCategory } from '../types/chat';
import * as db from '../utils/db';
import { useAuthStore } from './auth';
import { useUIStore } from './ui';
import { useConfigStore } from './config';
import type { CostBreakdown } from '../utils/pricing';
import { registerTemporarySession, forgetTemporarySession, isTemporarySession } from '../utils/temporaryChats';
import { getOrCreateAppFolder, saveChatToDrive, loadChatFromDrive, deleteDriveFile, listDriveFiles, downloadChatsBatch, saveCategoriesToDrive, loadCategoriesFromDrive } from '../utils/drive';
import {
    serializeSessionAppProperties,
    shouldDownloadRemoteFile,
    mergeMessagesById,
    mergeSessionMetadata,
    hasUnsyncedLocalChanges
} from '../services/syncEngine';

const LS_CURRENT_ID_KEY = 'gemini_current_session_id';


// Module-level hook allowing useChatGenerator to register its in-memory message resolver
let liveGeneratingMessageResolver: ((sessionId: string) => Message | null) | null = null;

export function registerLiveGeneratingMessageResolver(fn: (sessionId: string) => Message | null) {
    liveGeneratingMessageResolver = fn;
}

export const useSessionStore = defineStore('sessions', () => {
    const sessions = shallowRef<ChatSession[]>([]);
    const categories = ref<ChatCategory[]>([]);
    const activeCategoryId = ref<string | null>(null);
    const isCloudSyncing = ref(false);

    // Google Drive sync state for categories/folders
    const categoriesDriveFileId = ref<string | null>(null);
    const categoriesDriveModifiedTime = ref<number>(0);
    const categoriesLastSyncTime = ref<number>(0);
    const categoriesLastLocalEditTime = ref<number>(0);
    const isCategoriesSaving = ref(false);
    let categoriesSyncTimeout: ReturnType<typeof setTimeout> | null = null;

    const currentMessages = shallowRef<Message[]>([]);
    const currentSessionId = ref<string | null>(localStorage.getItem(LS_CURRENT_ID_KEY));
    const isLoaded = ref(false);
    /** True while the messages of a just-opened chat are being read from IndexedDB. */
    const isLoadingMessages = ref(false);

    const saveTimeouts = new Map<string, ReturnType<typeof setTimeout>>();
    const notifyOnSave = new Set<string>();
    const cloudSyncTimeouts = new Map<string, ReturnType<typeof setTimeout>>();
    const retryTimeouts = new Map<string, ReturnType<typeof setTimeout>>();
    const retryAttempts = new Map<string, number>();
    let driveFolderIdCache: string | null = null;
    let lastGlobalSyncAt = 0;

    const savingSessions = ref<Record<string, boolean>>({});
    const pendingSyncs = new Set<string>();

    const RETRY_DELAYS_MS = [3000, 10000, 30000, 60000];

    function isTransientSyncError(err: any): boolean {
        const msg = String(err?.message || err || '');
        if (msg === '401_UNAUTHORIZED' || msg === 'FILE_INACCESSIBLE') return false;
        return (
            msg.startsWith('TRANSIENT_AUTH_ERROR') ||
            err?.name === 'TypeError' ||
            msg.includes('Failed to fetch') ||
            msg.includes('NetworkError') ||
            msg.includes('Load failed') ||
            msg.includes('429') ||
            msg.includes('500') ||
            msg.includes('502') ||
            msg.includes('503') ||
            msg.includes('504') ||
            (typeof navigator !== 'undefined' && !navigator.onLine)
        );
    }

    /** Execute a Google Drive API action, transparently refreshing a stale token once on 401. */
    async function runWithDriveToken<T>(fn: (token: string) => Promise<T>): Promise<T> {
        const auth = useAuthStore();
        let token = await auth.ensureValidToken();
        try {
            return await fn(token);
        } catch (err: any) {
            if (err?.message === '401_UNAUTHORIZED') {
                token = await auth.ensureValidToken(true);
                return await fn(token);
            }
            throw err;
        }
    }

    function clearRetryForSession(sessionId: string) {
        const t = retryTimeouts.get(sessionId);
        if (t) {
            clearTimeout(t);
            retryTimeouts.delete(sessionId);
        }
        retryAttempts.delete(sessionId);
    }

    function scheduleSyncRetry(sessionId: string) {
        const auth = useAuthStore();
        if (!auth.googleToken) return;
        if (retryTimeouts.has(sessionId)) return;

        const attempt = retryAttempts.get(sessionId) || 0;
        const delay = RETRY_DELAYS_MS[Math.min(attempt, RETRY_DELAYS_MS.length - 1)];
        retryAttempts.set(sessionId, attempt + 1);

        const timer = setTimeout(() => {
            retryTimeouts.delete(sessionId);
            if (typeof navigator !== 'undefined' && !navigator.onLine) return;
            forceSyncToDrive(sessionId, { silent: true }).catch(() => {});
        }, delay);
        retryTimeouts.set(sessionId, timer);
    }

    function shouldAutoSyncSession(session: ChatSession): boolean {
        if (session.isTemporary) return false;
        const config = useConfigStore();
        return config.cloudSyncMode === 'auto'
            ? session.cloudSync !== false
            : !!session.cloudSync;
    }

    /** Drain pending/unsynced sessions in small sequential batches without flooding Drive. */
    async function flushUnsyncedSessions(includeAutoSessions = true) {
        const auth = useAuthStore();
        if (!auth.googleToken || isCloudSyncing.value) return;

        const toSync = new Set<string>(pendingSyncs);
        pendingSyncs.clear();

        if (includeAutoSessions) {
            for (const s of sessions.value) {
                if (shouldAutoSyncSession(s) && hasUnsyncedLocalChanges(s)) {
                    toSync.add(s.id);
                }
            }
        }

        for (const id of toSync) {
            if (!auth.googleToken || isCloudSyncing.value) break;
            await forceSyncToDrive(id, { silent: true }).catch(() => {});
        }
    }

    // --- Sort solely by the date of the last message ---
    function sortSessions() {
        sessions.value = [...sessions.value].sort((a, b) => b.lastMessageAt - a.lastMessageAt);
        if (typeof triggerRef === 'function') triggerRef(sessions);
    }

    function isSessionSaving(id: string | null) {
        if (!id) return false;
        return !!savingSessions.value[id];
    }

    /** Debounced (~1.5 s) cloud sync for a session, if it has cloud-sync enabled.
     *  Coalesces rapid edits into a single silent Drive upload. */
    function triggerCloudSync(sessionId: string) {
        if (!isLoaded.value) return;

        const auth = useAuthStore();
        if (!auth.googleToken) return;

        const session = sessions.value.find(s => s.id === sessionId);
        if (!session || !shouldAutoSyncSession(session)) return;

        clearRetryForSession(sessionId);

        if (cloudSyncTimeouts.has(sessionId)) {
            clearTimeout(cloudSyncTimeouts.get(sessionId)!);
        }
        cloudSyncTimeouts.set(sessionId, setTimeout(() => {
            cloudSyncTimeouts.delete(sessionId);
            forceSyncToDrive(sessionId, { silent: true }).catch(() => {});
        }, 1500));
    }

    /**
     * Upload a session + its messages to Drive now (create or update the file).
     * Concurrent edits during upload are detected via `snapshotVersion` and queued via
     * `pendingSyncs`. Background (`silent`) runs swallow transient offline/5xx errors and
     * retry with exponential backoff so syncing stays seamless and invisible.
     */
    async function forceSyncToDrive(sessionId: string, options: { silent?: boolean; manual?: boolean } = {}) {
        const isSilent = options.silent ?? !options.manual;
        const isManual = !!options.manual || !isSilent;

        const auth = useAuthStore();
        if (!auth.googleToken) return;

        const session = sessions.value.find(s => s.id === sessionId);
        if (!session || session.isTemporary) return; // temporary chats never leave memory

        if (isCloudSyncing.value || savingSessions.value[sessionId]) {
            pendingSyncs.add(sessionId);
            return;
        }

        savingSessions.value = { ...savingSessions.value, [sessionId]: true };
        pendingSyncs.delete(sessionId);
        clearRetryForSession(sessionId);

        try {
            const messages = await db.getMessagesBySession(sessionId);

            // Avoid creating empty "New Chat.json" clutter on Drive during background auto-sync
            if (!isManual && !session.driveFileId && messages.length === 0) {
                return;
            }

            const config = useConfigStore();
            if (sessionId === currentSessionId.value && !session.isNotes) {
                if (config.selectedModelId) session.model = config.selectedModelId;
                if (config.systemPrompt !== undefined) session.systemInstruction = config.systemPrompt;
                if (config.thinkingLevel !== undefined) session.thinkingLevel = config.thinkingLevel;
                if (config.thinkingBudget !== undefined) session.thinkingBudget = config.thinkingBudget;
            } else if (!session.model && config.selectedModelId) {
                session.model = config.selectedModelId;
            }

            const snapshotVersion = session.version || 1;
            session.version = snapshotVersion;
            session.messageCount = messages.length;

            const exportData = {
                session: { ...session, driveVersion: snapshotVersion, isCloudSynced: true },
                messages
            };
            const appProps = serializeSessionAppProperties(session, messages.length);

            const { id: fileId, modifiedTime } = await runWithDriveToken(async (token) => {
                if (!driveFolderIdCache) {
                    driveFolderIdCache = await getOrCreateAppFolder(token);
                }
                return await saveChatToDrive(
                    token,
                    driveFolderIdCache,
                    session.driveFileId,
                    session.title || 'Untitled Chat',
                    exportData,
                    appProps
                );
            });

            if (session.driveFileId !== fileId) {
                session.driveFileId = fileId;
                session.driveOwnerEmail = auth.googleEmail;
            }

            session.driveVersion = snapshotVersion;
            session.driveModifiedTime = modifiedTime ? new Date(modifiedTime).getTime() : Date.now();

            // Only mark fully synced if no newer local edits happened while uploading
            if ((session.version || 1) === snapshotVersion) {
                session.isCloudSynced = true;
            } else {
                session.isCloudSynced = false;
                pendingSyncs.add(sessionId);
            }

            if (session.categoryId && categories.value.length > 0) {
                triggerCategoriesCloudSync();
            }

            const index = sessions.value.findIndex(s => s.id === sessionId);
            if (index !== -1) {
                sessions.value[index] = { ...session };
            }

            sessions.value = [...sessions.value];
            if (typeof triggerRef === 'function') triggerRef(sessions);

            db.set(`session_${sessionId}`, JSON.parse(JSON.stringify(session))).catch(() => {});

        } catch (e: any) {
            if (e?.message === '401_UNAUTHORIZED') {
                auth.logoutGoogle();
            } else if (e?.message === 'FILE_INACCESSIBLE') {
                const hadFileId = Boolean(session.driveFileId);
                session.driveFileId = undefined;
                session.driveVersion = 0;
                session.isCloudSynced = false;
                if (!isManual) {
                    session.cloudSync = false;
                }

                const index = sessions.value.findIndex(s => s.id === sessionId);
                if (index !== -1) {
                    sessions.value[index] = { ...session };
                }

                sessions.value = [...sessions.value];
                triggerRef(sessions);

                db.set(`session_${sessionId}`, JSON.parse(JSON.stringify(session))).catch(() => {});

                // If user explicitly asked to upload and the remote file was deleted externally, recreate cleanly
                if (isManual && hadFileId) {
                    pendingSyncs.add(sessionId);
                }
            } else {
                session.isCloudSynced = false;

                const index = sessions.value.findIndex(s => s.id === sessionId);
                if (index !== -1) {
                    sessions.value[index] = { ...session };
                }

                sessions.value = [...sessions.value];
                triggerRef(sessions);
                db.set(`session_${sessionId}`, JSON.parse(JSON.stringify(session))).catch(() => {});

                if (isTransientSyncError(e)) {
                    scheduleSyncRetry(sessionId);
                    if (isManual) {
                        const uiStore = useUIStore();
                        uiStore.showError('Drive sync paused (offline/network). Will retry automatically.');
                    }
                } else {
                    console.error('Google Drive Sync Error:', e);
                    if (!isSilent) {
                        const uiStore = useUIStore();
                        uiStore.showError(`Sync Error: ${e?.message || e}`);
                    }
                }
            }
        } finally {
            savingSessions.value = { ...savingSessions.value, [sessionId]: false };

            if (pendingSyncs.has(sessionId) && !isCloudSyncing.value) {
                setTimeout(() => forceSyncToDrive(sessionId, { silent: true }).catch(() => {}), 300);
            }
        }
    }

    /**
     * Full bidirectional sync with Drive: list remote files, sync categories, unlink
     * ghosts (remote deleted elsewhere), download + non-destructively merge remote
     * updates, then silently push any pending/unsynced local sessions.
     */
    async function syncAllFromDrive(options: { silent?: boolean; force?: boolean } = {}) {
        const isSilent = options.silent ?? true;
        const isForce = !!options.force;

        const auth = useAuthStore();
        if (!auth.googleToken || isCloudSyncing.value) return;
        if (!isForce && Date.now() - lastGlobalSyncAt < 30_000) return;

        isCloudSyncing.value = true;
        let shouldFlushAfter = false;
        try {
            // Cancel any pending debounced syncs; any modified sessions are preserved via version/hasUnsyncedLocalChanges
            if (categoriesSyncTimeout) {
                clearTimeout(categoriesSyncTimeout);
                categoriesSyncTimeout = null;
            }
            cloudSyncTimeouts.forEach((timeout, id) => {
                clearTimeout(timeout);
                pendingSyncs.add(id);
            });
            cloudSyncTimeouts.clear();

            const remoteFiles = await runWithDriveToken(async (token) => {
                if (!driveFolderIdCache) {
                    driveFolderIdCache = await getOrCreateAppFolder(token);
                }
                return await listDriveFiles(token, driveFolderIdCache);
            });
            lastGlobalSyncAt = Date.now();

            // --- CATEGORIES SYNC ---
            const allCatFiles = remoteFiles.filter((f: any) =>
                (categoriesDriveFileId.value && f.id === categoriesDriveFileId.value) || f.name === 'categories.json'
            );
            const categoryRemoteFile = allCatFiles.length > 0
                ? allCatFiles.sort((a: any, b: any) => new Date(b.modifiedTime).getTime() - new Date(a.modifiedTime).getTime())[0]
                : null;

            if (categoryRemoteFile) {
                categoriesDriveFileId.value = categoryRemoteFile.id;
                const remoteCatTime = new Date(categoryRemoteFile.modifiedTime).getTime();
                const isRecentlyModifiedLocally = categoriesDriveModifiedTime.value > Date.now();

                // Pull if remote file is newer, or if we have zero local categories, or if sync time mismatch
                if ((remoteCatTime > categoriesLastSyncTime.value || categories.value.length === 0) && !isRecentlyModifiedLocally) {
                    try {
                        const catData = await runWithDriveToken((token) => loadCategoriesFromDrive(token, categoryRemoteFile.id));
                        let remoteCats: ChatCategory[] = [];
                        if (Array.isArray(catData)) {
                            remoteCats = catData;
                        } else if (catData && Array.isArray(catData.categories)) {
                            remoteCats = catData.categories;
                        }

                        if (Array.isArray(remoteCats) && remoteCats.length > 0) {
                            if (categoriesLastLocalEditTime.value > categoriesLastSyncTime.value && categories.value.length > 0) {
                                // Concurrent edits: merge remote and local
                                const localMap = new Map(categories.value.map(c => [c.id, c]));
                                const mergedMap = new Map<string, ChatCategory>();
                                for (const rCat of remoteCats) {
                                    if (!rCat || !rCat.id) continue;
                                    const lCat = localMap.get(rCat.id);
                                    if (lCat && (lCat.updatedAt || lCat.createdAt || 0) > (rCat.updatedAt || rCat.createdAt || 0)) {
                                        mergedMap.set(lCat.id, lCat);
                                    } else {
                                        mergedMap.set(rCat.id, rCat);
                                    }
                                }
                                for (const lCat of categories.value) {
                                    if (!mergedMap.has(lCat.id)) {
                                        mergedMap.set(lCat.id, lCat);
                                    }
                                }
                                categories.value = Array.from(mergedMap.values());
                                await saveCategories();
                                await forceSyncCategoriesToDrive();
                            } else {
                                // Clean remote update: adopt remote categories (folders created first)
                                categories.value = remoteCats;
                                categoriesDriveModifiedTime.value = remoteCatTime;
                                categoriesLastSyncTime.value = remoteCatTime;
                                await saveCategories();
                                await saveCategoriesMeta();
                            }
                        }
                    } catch (catErr) {
                        console.error('Failed to sync categories from Drive:', catErr);
                    }
                } else if (categories.value.length > 0 && categoriesLastLocalEditTime.value > remoteCatTime && !isRecentlyModifiedLocally) {
                    forceSyncCategoriesToDrive().catch(() => {});
                }
            } else if (categories.value.length > 0) {
                // No categories file on Drive yet, upload local categories
                forceSyncCategoriesToDrive().catch(() => {});
            }

            // Exclude categories.json from chat files processing
            const chatRemoteFiles = remoteFiles.filter((f: any) =>
                f.id !== categoryRemoteFile?.id &&
                f.name !== 'categories.json' &&
                !f.name.endsWith('categories.json')
            );
            const remoteDriveIds = new Set(chatRemoteFiles.map((f: any) => f.id));
            const currentUserEmail = auth.googleEmail;

            sessions.value.forEach(s => {
                if (s.driveFileId && !s.driveOwnerEmail && remoteDriveIds.has(s.driveFileId)) {
                    s.driveOwnerEmail = currentUserEmail;
                    db.set(`session_${s.id}`, JSON.parse(JSON.stringify(s))).catch(() => {});
                }
            });

            // If remote file has appProperties.categoryId, apply it to the local session so chats land in their folders
            let appPropsCategoryUpdated = false;
            for (const remoteFile of chatRemoteFiles) {
                const remoteCatId = remoteFile.appProperties?.categoryId;
                if (remoteCatId) {
                    const localSession = sessions.value.find(s => s.driveFileId === remoteFile.id);
                    if (localSession && localSession.categoryId !== remoteCatId) {
                        localSession.categoryId = remoteCatId;
                        await db.set(`session_${localSession.id}`, JSON.parse(JSON.stringify(localSession)));
                        appPropsCategoryUpdated = true;

                        if (!categories.value.some(c => c.id === remoteCatId)) {
                            categories.value.push({
                                id: remoteCatId,
                                name: 'Folder',
                                color: '#3b82f6',
                                createdAt: Date.now()
                            });
                            await saveCategories();
                        }
                    }
                }
            }
            if (appPropsCategoryUpdated) {
                sessions.value = [...sessions.value];
                if (typeof triggerRef === 'function') triggerRef(sessions);
            }

            const ghostSessions = sessions.value.filter(s => {
                // Guard against Drive listing eventual consistency right after an upload
                const isRecentlyUploaded = s.driveModifiedTime && (Date.now() - s.driveModifiedTime < 15000);
                return s.driveFileId && s.driveOwnerEmail === currentUserEmail && !remoteDriveIds.has(s.driveFileId) && !isRecentlyUploaded;
            });

            ghostSessions.forEach(session => {
                clearDriveFileId(session.id);
            });

            const filesToDownload = [];

            for (const remoteFile of chatRemoteFiles) {
                const localSession = sessions.value.find(s => s.driveFileId === remoteFile.id);
                if (shouldDownloadRemoteFile(localSession, remoteFile)) {
                    filesToDownload.push(remoteFile);
                }
            }

            const config = useConfigStore();
            if (filesToDownload.length > 0) {
                const newSessions: ChatSession[] = [];
                let currentChatNeedsRefresh = false;

                const fileIds = filesToDownload.map(f => f.id);
                const downloadedChats = await runWithDriveToken((token) => downloadChatsBatch(token, fileIds));

                for (const { fileId, chatData } of downloadedChats) {
                    if (chatData && chatData.session) {
                        const sData = chatData.session;
                        const remoteFileObj = chatRemoteFiles.find((f: any) => f.id === fileId);
                        const remoteModTime = remoteFileObj ? new Date(remoteFileObj.modifiedTime).getTime() : Date.now();
                        const existingIndex = sessions.value.findIndex(s => s.id === sData.id || s.driveFileId === fileId);

                        let finalSession: ChatSession;

                        if (existingIndex !== -1) {
                            const existing = sessions.value[existingIndex];
                            finalSession = mergeSessionMetadata(existing, sData, fileId, remoteModTime);
                        } else {
                            finalSession = {
                                ...sData,
                                driveFileId: fileId,
                                driveOwnerEmail: currentUserEmail,
                                isCloudSynced: true,
                                version: sData.version || 1,
                                driveVersion: sData.version || 1,
                                cloudSync: config.cloudSyncMode === 'auto',
                                cloudSyncExplicit: false,
                                driveModifiedTime: remoteModTime
                            };
                        }

                        if (finalSession.categoryId && !categories.value.some(c => c.id === finalSession.categoryId)) {
                            categories.value.push({
                                id: finalSession.categoryId,
                                name: 'Folder',
                                color: '#3b82f6',
                                createdAt: finalSession.createdAt || Date.now()
                            });
                            await saveCategories();
                        }

                        // Non-destructive message merge: preserve any local-only messages while respecting deletion tombstones
                        const localMessages = await db.getMessagesBySession(finalSession.id);
                        const mergedMessages = mergeMessagesById(localMessages, chatData.messages || [], finalSession.deletedMessageIds);
                        finalSession.messageCount = mergedMessages.length;

                        await db.set(`session_${finalSession.id}`, JSON.parse(JSON.stringify(finalSession)));
                        const deletedSet = new Set(finalSession.deletedMessageIds || []);
                        const obsoleteLocalIds = localMessages.filter(m => deletedSet.has(m.id)).map(m => m.id);
                        if (obsoleteLocalIds.length > 0) {
                            await db.deleteMessagesBulk(obsoleteLocalIds);
                            if (currentSessionId.value === finalSession.id) {
                                currentChatNeedsRefresh = true;
                            }
                        }
                        if (mergedMessages.length > 0) {
                            await db.putMessagesBulk(mergedMessages);
                        }

                        if (existingIndex === -1) {
                            newSessions.push(finalSession);
                        } else {
                            sessions.value[existingIndex] = finalSession;
                            sessions.value = [...sessions.value];
                            triggerRef(sessions);
                            if (currentSessionId.value === finalSession.id) {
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
                    const currentSessionObj = sessions.value.find(s => s.id === currentSessionId.value);
                    if (currentSessionObj && !currentSessionObj.isNotes && currentSessionObj.model) {
                        config.selectedModelId = currentSessionObj.model;
                        if (currentSessionObj.systemInstruction !== undefined) config.systemPrompt = currentSessionObj.systemInstruction;
                        if (currentSessionObj.thinkingLevel !== undefined) config.thinkingLevel = currentSessionObj.thinkingLevel;
                        if (currentSessionObj.thinkingBudget !== undefined) config.thinkingBudget = currentSessionObj.thinkingBudget;
                    }
                }
            }

            shouldFlushAfter = true;
        } catch (e: any) {
            if (e?.message === '401_UNAUTHORIZED') {
                auth.logoutGoogle();
            } else if (isTransientSyncError(e)) {
                if (!isSilent) {
                    const uiStore = useUIStore();
                    uiStore.showError('Unable to reach Google Drive right now. Will sync automatically when online.');
                }
            } else {
                console.error("Global sync failed:", e);
                if (!isSilent) {
                    const uiStore = useUIStore();
                    uiStore.showError(`Global Sync Error: ${e?.message || e}`);
                }
            }
        } finally {
            isCloudSyncing.value = false;
            if (shouldFlushAfter) {
                flushUnsyncedSessions(true).catch(() => {});
            }
        }
    }

    async function pullAllFromDrive() {
        await syncAllFromDrive({ silent: false, force: true });
    }

    watch([() => useAuthStore().googleToken, isLoaded], ([hasToken, dbLoaded]) => {
        if (hasToken && dbLoaded) {
            syncAllFromDrive({ silent: true, force: true });
        } else if (!hasToken) {
            driveFolderIdCache = null;
            retryTimeouts.forEach(t => clearTimeout(t));
            retryTimeouts.clear();
            retryAttempts.clear();
            pendingSyncs.clear();
        }
    }, { immediate: true });

    /** Flush the current session's pending debounced save immediately (used before
     *  switching sessions and on page unload). */
    function forceSaveCurrentSession() {
        const id = currentSessionId.value;
        if (!id) return;

        if (saveTimeouts.has(id)) {
            clearTimeout(saveTimeouts.get(id)!);
            saveTimeouts.delete(id);
        }
        updateSessionMeta(id);
    }

    function flushPendingSavesAndSyncs() {
        forceSaveCurrentSession();
        if (categoriesSyncTimeout) {
            clearTimeout(categoriesSyncTimeout);
            categoriesSyncTimeout = null;
            forceSyncCategoriesToDrive().catch(() => {});
        }
        saveCategories().catch(() => {});
        saveTimeouts.forEach((timeout, id) => {
            clearTimeout(timeout);
            const session = sessions.value.find(s => s.id === id);
            if (session) {
                db.set(`session_${id}`, toRaw(session)).catch(() => {});
            }
        });
        saveTimeouts.clear();

        // Flush any pending cloud sync debounces immediately before the tab backgrounds/closes
        const auth = useAuthStore();
        if (auth.googleToken && cloudSyncTimeouts.size > 0) {
            const ids = Array.from(cloudSyncTimeouts.keys());
            cloudSyncTimeouts.forEach(t => clearTimeout(t));
            cloudSyncTimeouts.clear();
            ids.forEach(id => {
                forceSyncToDrive(id, { silent: true }).catch(() => {});
            });
        }
    }

    if (typeof window !== 'undefined') {
        window.addEventListener('beforeunload', flushPendingSavesAndSyncs);
        window.addEventListener('pagehide', flushPendingSavesAndSyncs);
        window.addEventListener('online', () => {
            const auth = useAuthStore();
            if (!auth.googleToken || !isLoaded.value) return;
            retryTimeouts.forEach(t => clearTimeout(t));
            retryTimeouts.clear();
            retryAttempts.clear();
            syncAllFromDrive({ silent: true, force: true }).catch(() => {});
        });
    }

    if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'hidden') {
                flushPendingSavesAndSyncs();
            } else if (document.visibilityState === 'visible') {
                const auth = useAuthStore();
                if (auth.googleToken && isLoaded.value) {
                    syncAllFromDrive({ silent: true }).catch(() => {});
                }
            }
        });
    }

    // Subtle periodic background pull (every 3 min while tab is visible & online)
    if (typeof window !== 'undefined') {
        setInterval(() => {
            if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
            if (typeof navigator !== 'undefined' && !navigator.onLine) return;
            const auth = useAuthStore();
            if (auth.googleToken && isLoaded.value && !isCloudSyncing.value) {
                syncAllFromDrive({ silent: true }).catch(() => {});
            }
        }, 180_000);
    }

    /** Detach a session from its Drive file locally (no remote delete): clears the
     *  file id and turns off sync. Used for ghosts and inaccessible files. */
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

    /** Unlink a session from Drive AND delete the remote file (local copy kept). */
    async function unlinkFromDrive(sessionId: string) {
        const session = sessions.value.find(s => s.id === sessionId);
        if (!session) return;

        const fileIdToDelete = session.driveFileId;
        clearDriveFileId(sessionId);

        const auth = useAuthStore();
        if (auth.googleToken && fileIdToDelete) {
            try {
                await runWithDriveToken((token) => deleteDriveFile(token, fileIdToDelete));
            } catch (err: any) {
                if (err?.message === '401_UNAUTHORIZED') auth.logoutGoogle();
                else console.error("Failed to delete chat from Google Drive during unlink:", err);
            }
        }
    }
    const pullingSessions = ref<Record<string, boolean>>({});

    /** Force-download a single session from Drive, overwriting the local copy and its
     *  messages (keeping the local session id). */
    async function pullSessionFromDrive(sessionId: string) {
        const auth = useAuthStore();
        if (!auth.googleToken) return;

        const session = sessions.value.find(s => s.id === sessionId);
        if (!session || !session.driveFileId) return;

        pullingSessions.value[sessionId] = true;
        try {
            const { chatData } = await runWithDriveToken((token) => loadChatFromDrive(token, session.driveFileId!));
            
            // If the data was fetched successfully
            if (chatData && chatData.session && chatData.messages) {
                const updatedSession = mergeSessionMetadata(session, chatData.session, session.driveFileId);
                updatedSession.driveModifiedTime = Date.now();

                // If session belongs to a category by categoryId, ensure the category exists locally
                if (updatedSession.categoryId && !categories.value.some(c => c.id === updatedSession.categoryId)) {
                    categories.value.push({
                        id: updatedSession.categoryId,
                        name: 'Folder',
                        color: '#3b82f6',
                        createdAt: updatedSession.createdAt || Date.now()
                    });
                    await saveCategories();
                }

                // Non-destructive message merge: preserve any local-only messages while respecting deletion tombstones
                const localMessages = await db.getMessagesBySession(session.id);
                const updatedRemoteMessages = chatData.messages.map((m: any) => ({ ...m, sessionId: session.id }));
                const mergedMessages = mergeMessagesById(localMessages, updatedRemoteMessages, updatedSession.deletedMessageIds);
                updatedSession.messageCount = mergedMessages.length;

                await db.set(`session_${session.id}`, JSON.parse(JSON.stringify(updatedSession)));
                const deletedSet = new Set(updatedSession.deletedMessageIds || []);
                const obsoleteLocalIds = localMessages.filter(m => deletedSet.has(m.id)).map(m => m.id);
                if (obsoleteLocalIds.length > 0) {
                    await db.deleteMessagesBulk(obsoleteLocalIds);
                }
                if (mergedMessages.length > 0) {
                    await db.putMessagesBulk(mergedMessages);
                }

                const index = sessions.value.findIndex(s => s.id === sessionId);
                if (index !== -1) {
                    sessions.value[index] = updatedSession;
                    sessions.value = [...sessions.value];
                    if (typeof triggerRef === 'function') triggerRef(sessions);
                }
                
                // If this is the current session, reload its messages and synchronize config
                if (currentSessionId.value === sessionId) {
                    await loadMessagesForSession(sessionId);
                    const config = useConfigStore();
                    if (!updatedSession.isNotes && updatedSession.model) {
                        config.selectedModelId = updatedSession.model;
                        if (updatedSession.systemInstruction !== undefined) config.systemPrompt = updatedSession.systemInstruction;
                        if (updatedSession.thinkingLevel !== undefined) config.thinkingLevel = updatedSession.thinkingLevel;
                        if (updatedSession.thinkingBudget !== undefined) config.thinkingBudget = updatedSession.thinkingBudget;
                    } else if (config.selectedModelId && !updatedSession.model) {
                        updatedSession.model = config.selectedModelId;
                        db.set(`session_${session.id}`, updatedSession).catch(() => {});
                    }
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

    /**
     * Import a shared Drive chat by file id. If the session already exists locally,
     * its messages are refreshed. Otherwise: if the user can edit the file, link to
     * it; if not, copy it in as a new read-only session with fresh ids and a
     * "(Shared)" title suffix.
     */
    async function importSharedChat(fileId: string) {
        const auth = useAuthStore();

        try {
            // Use the authenticated token when available, otherwise pass empty
            // string so loadChatFromDrive falls through to public API key access.
            let token = '';
            try { token = auth.googleToken ? await auth.ensureValidToken() : ''; }
            catch { /* proceed without auth */ }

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

    /** Load all sessions and categories from IndexedDB into memory and open the last-active session.
     *  Called once at app startup (from App.vue). */
    async function initDB() {
        // The browser may take its time to decide on persistence; nothing below depends on it
        db.requestPersistentStorage().catch(() => {});

        // Everything the first screen needs, read in parallel. A long chat takes longer than
        // the rest, so the app does not wait for it.
        const startId = currentSessionId.value;
        const shellData = Promise.all([
            db.getAll<any>(),
            db.get<ChatCategory[]>('app_categories'),
            db.get<any>('app_categories_drive_meta')
        ]);
        const startMessages: Promise<Message[]> | null = startId ? db.prefetchMessages(startId) : null;
        const [allData, savedCategories, catMeta] = await shellData;
        categories.value = Array.isArray(savedCategories) ? savedCategories : [];

        if (catMeta) {
            categoriesDriveFileId.value = catMeta.driveFileId || null;
            categoriesDriveModifiedTime.value = catMeta.driveModifiedTime || 0;
            categoriesLastSyncTime.value = catMeta.lastSyncTime || 0;
            categoriesLastLocalEditTime.value = catMeta.lastLocalEditTime || 0;
        }

        const loadedSessions: ChatSession[] = [];
        const sessionsToPersistMigration: ChatSession[] = [];
        const config = useConfigStore();

        for (const item of allData) {
            if (item && typeof item === 'object' && item.id && item.title) {
                if ('messages' in item) delete item.messages;
                let needsMigration = false;
                const expectedDefaultSync = !item.isTemporary && config.cloudSyncMode === 'auto';

                if (!item.cloudSyncExplicit && item.cloudSync !== expectedDefaultSync) {
                    item.cloudSync = expectedDefaultSync;
                    needsMigration = true;
                }
                if (!item.version) {
                    item.version = 1;
                    needsMigration = true;
                }
                if (!item.driveVersion && item.driveFileId) {
                    item.driveVersion = 1;
                    needsMigration = true;
                }

                loadedSessions.push(item);

                if (needsMigration) {
                    sessionsToPersistMigration.push(item);
                }
            }
        }

        sessions.value = loadedSessions;
        sortSessions();
        const currentExists = !!startId && loadedSessions.some(s => s.id === startId);
        const loadingCurrent = currentExists ? loadMessagesForSession(startId) : null;
        isLoaded.value = true;

        // Persist all migrated sessions to IndexedDB immediately in background
        if (sessionsToPersistMigration.length > 0) {
            db.setMany(sessionsToPersistMigration.map(s => [`session_${s.id}`, s] as [string, any])).catch(err => console.warn('Failed to persist session migrations:', err));
        }

        if (startId && !currentExists) {
            startMessages?.catch(() => {});
            currentSessionId.value = null;
        }
        await loadingCurrent;
    }

    watch(() => useConfigStore().cloudSyncMode, (newMode) => {
        sessions.value.forEach(s => {
            if (!s.cloudSyncExplicit && !s.isTemporary) { // temporary chats never sync
                s.cloudSync = newMode === 'auto';
                db.set(`session_${s.id}`, JSON.parse(JSON.stringify(s))).catch(() => {});
            }
        });
        sessions.value = [...sessions.value];
        if (typeof triggerRef === 'function') triggerRef(sessions);
        if (newMode === 'auto' && useAuthStore().googleToken && isLoaded.value) {
            flushUnsyncedSessions(true).catch(() => {});
        }
    });

    function toggleCloudSync(sessionId: string) {
        const session = sessions.value.find(s => s.id === sessionId);
        if (session) {
            session.cloudSync = !session.cloudSync;
            session.cloudSyncExplicit = true;
            db.set(`session_${sessionId}`, JSON.parse(JSON.stringify(session))).catch(console.error);
            sessions.value = [...sessions.value];

            if (session.cloudSync) {
                forceSyncToDrive(sessionId, { manual: true }).catch(() => {});
            }
        }
    }

    /** Load a session's messages into `currentMessages`. Also runs a one-time
     *  migration that back-fills missing PDF `pageCount` by parsing the base64 with
     *  pdf-lib — skipped for files > ~5 MB to avoid OOM on mobile (defaults to 1 page). */
    async function loadMessagesForSession(id: string) {
        // Only a different chat blanks the view; a reload of the open one swaps in place
        if (currentMessages.value[0]?.sessionId !== id) currentMessages.value = [];
        isLoadingMessages.value = true;
        try {
            const msgs = await readSessionMessages(id);
            // The user may have moved on to another chat while this one was loading
            if (currentSessionId.value === id) currentMessages.value = msgs;
        } finally {
            if (currentSessionId.value === id) isLoadingMessages.value = false;
        }
    }

    /** Whether any attachment still needs the one-time migration done on load. */
    function needsAttachmentMigration(msgs: Message[]): boolean {
        return msgs.some(m => m.attachments?.some(a =>
            a.uploadStatus || (a.type === 'pdf' && !a.pageCount && a.content)));
    }

    async function readSessionMessages(id: string): Promise<Message[]> {
        const msgs: Message[] = (await db.getMessagesBySession(id)) || [];

        // If this session is actively generating in-memory right now, do NOT let a stale or
        // partial disk snapshot overwrite the live reactive model message!
        const liveMsg = liveGeneratingMessageResolver ? liveGeneratingMessageResolver(id) : null;
        if (liveMsg) {
            const existingIdx = msgs.findIndex(m => m.id === liveMsg.id);
            if (existingIdx !== -1) {
                msgs[existingIdx] = liveMsg;
            } else {
                msgs.push(liveMsg);
            }
        }
        
        let dbModified = false;
        if (needsAttachmentMigration(msgs)) {
            for (const msg of msgs) {
                if (msg.attachments) {
                    for (const att of msg.attachments) {
                        if (att.uploadStatus) {
                            delete att.uploadStatus;
                            dbModified = true;
                        }
                        if (att.type === 'pdf' && !att.pageCount && att.content) {
                            try {
                                // Guard against OOM (out of memory) on mobile:
                                // Don't parse very large PDFs from Base64 on the fly.
                                if (att.content.length < 5 * 1024 * 1024) { // Hard limit of ~5MB base64
                                    console.log(`Migrating PDF page count for ${att.name}...`);
                                    const binaryString = window.atob(att.content);
                                    const len = binaryString.length;
                                    const bytes = new Uint8Array(len);
                                    for (let i = 0; i < len; i++) {
                                        bytes[i] = binaryString.charCodeAt(i);
                                    }
                                    const { PDFDocument } = await import('pdf-lib');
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
                await db.putMessagesBulk(msgs);
                // Also refresh the session's overall size (token recount)
                setTimeout(() => updateSessionMeta(id), 0);
            }
        }
        
        return msgs;
    }

    /** Debounced (~1 s) persist of a session to IndexedDB. For the current session it
     *  also recomputes message-count/size metadata. */
    function triggerSave(sessionId: string, notify = true) {
        if (!isLoaded.value) return;
        if (notify) notifyOnSave.add(sessionId);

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
                // Lists re-render on this, so skip it for saves with nothing visible in them
                if (notifyOnSave.delete(sessionId)) sessions.value = [...sessions.value];
            }
            saveTimeouts.delete(sessionId);
        }, 1000));
    }

    const currentSession = computed(() => sessions.value.find(s => s.id === currentSessionId.value) || null);

    /** Create a new session (or the Notes session when `isNotes`), make it current,
     *  persist it, and return its id. Flushes the previous session first. */
    function createSession(
        initialModel: string,
        systemInstruction: string,
        thinkingLevel: 'minimal' | 'low' | 'medium' | 'high' = 'high',
        thinkingBudget: number = -1,
        cloudSync?: boolean,
        isNotes: boolean = false,
        isTemporary: boolean = false
    ): string {
        forceSaveCurrentSession();

        const config = useConfigStore();
        const effectiveModel = (!isNotes && (!initialModel || initialModel === 'notes'))
            ? config.selectedModelId
            : initialModel;
        const effectiveCloudSync = isTemporary ? false : (cloudSync ?? (config.cloudSyncMode === 'auto'));

        const newSession: ChatSession = {
            id: crypto.randomUUID(),
            isTemporary: isTemporary || undefined,
            title: isNotes ? '📝 Notes' : 'New Chat',
            isNotes,
            categoryId: (!isNotes && activeCategoryId.value) ? activeCategoryId.value : undefined,
            model: effectiveModel,
            systemInstruction,
            thinkingLevel,
            thinkingBudget,
            cloudSync: effectiveCloudSync,
            createdAt: Date.now(),
            lastMessageAt: Date.now(),
            tokenCount: 0,
            messageCount: 0,
            sizeBytes: 0,
            isFavorite: false
        };

        // Register before any save so the db layer keeps it in memory only
        if (isTemporary) registerTemporarySession(newSession.id);

        sessions.value = [...sessions.value, newSession];
        sortSessions();

        currentSessionId.value = newSession.id;
        currentMessages.value = [];

        triggerSave(newSession.id);
        return newSession.id;
    }

    // --- CATEGORIES MANAGEMENT ---

    async function saveCategories() {
        await db.set('app_categories', JSON.parse(JSON.stringify(categories.value)));
    }

    async function saveCategoriesMeta() {
        await db.set('app_categories_drive_meta', {
            driveFileId: categoriesDriveFileId.value,
            driveModifiedTime: categoriesDriveModifiedTime.value,
            lastSyncTime: categoriesLastSyncTime.value,
            lastLocalEditTime: categoriesLastLocalEditTime.value
        });
    }

    function triggerCategoriesCloudSync() {
        const auth = useAuthStore();
        if (!auth.googleToken || isCloudSyncing.value) return;

        if (categoriesSyncTimeout) {
            clearTimeout(categoriesSyncTimeout);
        }
        categoriesSyncTimeout = setTimeout(() => {
            forceSyncCategoriesToDrive().catch(() => {});
        }, 1500);
    }

    async function forceSyncCategoriesToDrive(): Promise<string | null> {
        const auth = useAuthStore();
        if (!auth.googleToken || isCategoriesSaving.value) return null;

        isCategoriesSaving.value = true;
        try {
            const payload = {
                isCategoryFile: true,
                categories: JSON.parse(JSON.stringify(categories.value)),
                modifiedAt: Date.now()
            };

            categoriesDriveModifiedTime.value = Date.now();
            categoriesLastSyncTime.value = Date.now();
            await saveCategoriesMeta();

            const fileId = await runWithDriveToken(async (token) => {
                if (!driveFolderIdCache) {
                    driveFolderIdCache = await getOrCreateAppFolder(token);
                }

                // Look for existing categories.json on Drive before creating a duplicate
                if (!categoriesDriveFileId.value) {
                    try {
                        const remoteFiles = await listDriveFiles(token, driveFolderIdCache);
                        const existingCatFile = remoteFiles.find((f: any) => f.name === 'categories.json');
                        if (existingCatFile) {
                            categoriesDriveFileId.value = existingCatFile.id;
                        }
                    } catch {
                        // Ignore error and proceed
                    }
                }

                return await saveCategoriesToDrive(
                    token,
                    driveFolderIdCache,
                    categoriesDriveFileId.value || undefined,
                    payload
                );
            });

            if (categoriesDriveFileId.value !== fileId) {
                categoriesDriveFileId.value = fileId;
                await saveCategoriesMeta();
            }
            return fileId;
        } catch (e: any) {
            if (e?.message === '401_UNAUTHORIZED') {
                auth.logoutGoogle();
            } else if (e?.message === 'FILE_INACCESSIBLE') {
                categoriesDriveFileId.value = null;
                await saveCategoriesMeta();
            } else if (!isTransientSyncError(e)) {
                console.error('Google Drive Categories Sync Error:', e);
            }
            return null;
        } finally {
            isCategoriesSaving.value = false;
        }
    }

    async function createCategory(name: string, color?: string): Promise<string> {
        const now = Date.now();
        const id = `cat_${now}_${Math.random().toString(36).slice(2, 7)}`;
        const newCategory: ChatCategory = {
            id,
            name: name.trim() || 'New Category',
            color: color || '#3b82f6',
            createdAt: now,
            updatedAt: now
        };
        categories.value.push(newCategory);
        await saveCategories();
        categoriesLastLocalEditTime.value = now;
        await saveCategoriesMeta();
        triggerCategoriesCloudSync();
        return id;
    }

    async function renameCategory(id: string, name: string, color?: string): Promise<void> {
        const cat = categories.value.find(c => c.id === id);
        if (cat) {
            cat.name = name.trim() || cat.name;
            if (color) cat.color = color;
            const now = Date.now();
            cat.updatedAt = now;
            await saveCategories();
            categoriesLastLocalEditTime.value = now;
            await saveCategoriesMeta();
            triggerCategoriesCloudSync();
        }
    }

    async function deleteCategory(id: string): Promise<void> {
        categories.value = categories.value.filter(c => c.id !== id);
        await saveCategories();
        const now = Date.now();
        categoriesLastLocalEditTime.value = now;
        await saveCategoriesMeta();
        triggerCategoriesCloudSync();

        let modified = false;
        for (const session of sessions.value) {
            if (session.categoryId === id) {
                session.categoryId = undefined;
                db.set(`session_${session.id}`, JSON.parse(JSON.stringify(session))).catch(() => {});
                modified = true;
                if (session.driveFileId) {
                    triggerCloudSync(session.id);
                }
            }
        }
        if (modified) {
            sessions.value = [...sessions.value];
            if (typeof triggerRef === 'function') triggerRef(sessions);
        }

        if (activeCategoryId.value === id) {
            activeCategoryId.value = null;
        }
    }

    async function setSessionCategory(sessionId: string, categoryId: string | null): Promise<void> {
        const session = sessions.value.find(s => s.id === sessionId);
        if (session) {
            session.categoryId = categoryId ? categoryId : undefined;
            session.isCloudSynced = false;
            session.lastMessageAt = Date.now();
            sessions.value = [...sessions.value];
            if (typeof triggerRef === 'function') triggerRef(sessions);
            await db.set(`session_${sessionId}`, JSON.parse(JSON.stringify(session)));
            triggerCloudSync(sessionId);
        }
    }

    function setActiveCategory(categoryId: string | null) {
        activeCategoryId.value = categoryId;
    }

    async function switchSession(id: string) {
        if (currentSessionId.value === id) return;
        forceSaveCurrentSession();
        currentSessionId.value = id;
        await loadMessagesForSession(id);
        const { useChatStore } = await import('./chat');
        useChatStore().resumeInFlightTasks();
    }

    function deleteSession(id: string, localOnly: boolean = false) {
        if (saveTimeouts.has(id)) {
            clearTimeout(saveTimeouts.get(id)!);
            saveTimeouts.delete(id);
        }

        const index = sessions.value.findIndex(s => String(s.id) === String(id));
        if (index !== -1) {
            const fileIdToDelete = sessions.value[index].driveFileId;

            sessions.value.splice(index, 1);
            sessions.value = [...sessions.value];

            if (currentSessionId.value === id) {
                // Never fall back to a hidden Btw side chat (it may be sorted to the top)
                const nextId = sessions.value.find(s => !s.isBtw)?.id || null;
                currentSessionId.value = nextId;
                if (nextId) loadMessagesForSession(nextId);
                else currentMessages.value = [];
            }

            db.remove(`session_${id}`).catch(console.error);
            db.deleteMessagesBySession(id).catch(console.error);
            forgetTemporarySession(id);

            if (!localOnly) {
                const auth = useAuthStore();
                if (auth.googleToken && fileIdToDelete) {
                    runWithDriveToken((token) => deleteDriveFile(token, fileIdToDelete)).catch(err => {
                        if (err?.message === '401_UNAUTHORIZED') auth.logoutGoogle();
                        else console.error("Failed to delete chat from Google Drive:", err);
                    });
                }
            }
        }
    }

    /** Clear all chat sessions and messages permanently from memory, DB, and cloud. */
    async function clearAllSessions(): Promise<void> {
        // 1. Clear any pending debounced writes
        saveTimeouts.forEach(t => clearTimeout(t));
        saveTimeouts.clear();

        const auth = useAuthStore();
        const driveFilesToDelete = sessions.value
            .map(s => s.driveFileId)
            .filter((fileId): fileId is string => !!fileId);

        // 2. Wipe memory state immediately (incl. in-memory temporary / Btw chats)
        sessions.value.forEach(s => { if (s.isTemporary) forgetTemporarySession(s.id); });
        sessions.value = [];
        currentSessionId.value = null;
        currentMessages.value = [];

        // 3. Clear IndexedDB
        await db.clearAllChatData();

        // 4. Delete drive files asynchronously in background
        if (auth.googleToken && driveFilesToDelete.length > 0) {
            runWithDriveToken(async (token) => {
                await Promise.allSettled(driveFilesToDelete.map(fileId => deleteDriveFile(token, fileId)));
            }).catch(err => {
                if (err?.message === '401_UNAUTHORIZED') auth.logoutGoogle();
            });
        }
    }

    const MAX_DELETED_TOMBSTONES = 500;

    /** Record deleted message IDs on a session so subsequent Drive syncs do not resurrect them. */
    function recordDeletedMessages(sessionId: string, messageIds: string[]) {
        if (!messageIds || messageIds.length === 0) return;
        const session = sessions.value.find(s => s.id === sessionId);
        if (!session || session.isTemporary) return;

        const existing = session.deletedMessageIds || [];
        const seen = new Set(existing);
        const added: string[] = [];
        for (const id of messageIds) {
            if (id && !seen.has(id)) {
                seen.add(id);
                added.push(id);
            }
        }
        if (added.length === 0) return;

        const combined = [...existing, ...added];
        session.deletedMessageIds = combined.length > MAX_DELETED_TOMBSTONES
            ? combined.slice(combined.length - MAX_DELETED_TOMBSTONES)
            : combined;
        session.version = (session.version || 0) + 1;
        session.isCloudSynced = false;

        const index = sessions.value.findIndex(s => s.id === sessionId);
        if (index !== -1) {
            sessions.value[index] = { ...session };
            sessions.value = [...sessions.value];
            if (typeof triggerRef === 'function') triggerRef(sessions);
        }
        triggerSave(sessionId);
    }

    /** Bump `lastMessageAt`, mark the session dirty, re-sort, and schedule save +
     *  (optionally) cloud sync. Called whenever a session's content changes. */
    function touchSession(sessionId: string, skipCloudSync: boolean = false) {
        const session = sessions.value.find(s => s.id === sessionId);
        if (session) {
            session.lastMessageAt = Date.now();
            session.version = (session.version || 0) + 1;
            session.isCloudSynced = false; // Mark that there are unsaved changes

            if (sessionId === currentSessionId.value && !session.isNotes) {
                const config = useConfigStore();
                if (config.selectedModelId) session.model = config.selectedModelId;
                if (config.systemPrompt !== undefined) session.systemInstruction = config.systemPrompt;
                if (config.thinkingLevel !== undefined) session.thinkingLevel = config.thinkingLevel;
                if (config.thinkingBudget !== undefined) session.thinkingBudget = config.thinkingBudget;
            }
            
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
            session.version = (session.version || 0) + 1;
            session.isCloudSynced = false;

            const index = sessions.value.findIndex(s => s.id === sessionId);
            if (index !== -1) {
                sessions.value[index] = { ...session };
            }
            sessions.value = [...sessions.value];
            if (typeof triggerRef === 'function') triggerRef(sessions);

            triggerSave(sessionId);
            triggerCloudSync(sessionId);
        }
    }

    function saveSessionScroll(sessionId: string, scrollTop: number, anchor?: { id: string; offset: number }) {
        const session = sessions.value.find(s => s.id === sessionId);
        if (session) {
            session.lastScrollTop = scrollTop;
            session.lastScrollAnchor = anchor;
            triggerSave(sessionId, false); // nothing in the UI shows the scroll position
        }
    }

    /** Find an existing empty chat to reuse instead of creating another one. Each place
     *  has its own: only chats of the same kind (`temporary` or regular) in the same
     *  `scope` match — the same folder (`categoryId`, null = no folder) and the same
     *  favorite state (the Favorites tab counts as its own place).
     *  Empty = no messages and nothing typed/attached in its composer. For the current
     *  session the live composer state is passed in (the persisted draft is debounced).
     *  Sessions with an unknown `messageCount` (older data) are never treated as empty. */
    function findEmptySession(
        currentComposerHasContent: boolean,
        temporary: boolean,
        scope: { categoryId: string | null; favorite: boolean }
    ): ChatSession | null {
        const isSameKind = (s: ChatSession) =>
            !s.isNotes &&
            !s.isBtw &&
            !!s.isTemporary === temporary &&
            (s.categoryId || null) === scope.categoryId &&
            !!s.isFavorite === scope.favorite;
        const current = sessions.value.find(s => s.id === currentSessionId.value);
        // Live composer state covers the draft-save debounce; the saved draft covers the
        // case where no composer is mounted (e.g. New Chat pressed from another page)
        const currentHasDraft = currentComposerHasContent ||
            !!current?.draftText?.trim() || !!current?.draftAttachments?.length;
        if (current && isSameKind(current) && currentMessages.value.length === 0 && !currentHasDraft) {
            return current;
        }
        return sessions.value.find(s =>
            s.id !== currentSessionId.value &&
            isSameKind(s) &&
            s.messageCount === 0 &&
            !s.draftText?.trim() &&
            !s.draftAttachments?.length
        ) || null;
    }

    /** Create a hidden, in-memory "by the way" side chat seeded with a copy of `history`
     *  (fresh ids, so the source chat is untouched) and the source session's model and
     *  settings. It is not made current; the floating Btw window drives it and deletes it
     *  on close. Returns the new session id. */
    async function createBtwSession(source: ChatSession | null, history: Message[]): Promise<string> {
        const config = useConfigStore();
        const id = crypto.randomUUID();
        registerTemporarySession(id);

        const session: ChatSession = {
            id,
            title: 'Btw',
            isTemporary: true,
            isBtw: true,
            model: source?.model || config.selectedModelId,
            systemInstruction: source?.systemInstruction ?? config.systemPrompt,
            thinkingLevel: source?.thinkingLevel ?? config.thinkingLevel,
            thinkingBudget: source?.thinkingBudget ?? config.thinkingBudget,
            cloudSync: false,
            createdAt: Date.now(),
            lastMessageAt: Date.now(),
            tokenCount: 0,
            messageCount: history.length,
            sizeBytes: 0,
            isFavorite: false
        };

        const copies: Message[] = JSON.parse(JSON.stringify(history)).map((m: Message) => {
            const copy = { ...m, id: crypto.randomUUID(), sessionId: id };
            delete copy.branchedTo;
            return copy;
        });
        await db.putMessagesBulk(copies); // lands in memory (temporary session)

        sessions.value = [...sessions.value, session];
        return id;
    }

    function saveDraft(sessionId: string, text: string, attachments: Attachment[]) {
        const session = sessions.value.find(s => s.id === sessionId);
        if (session) {
            session.draftText = text;
            session.draftAttachments = attachments.length > 0 ? JSON.parse(JSON.stringify(attachments)) : undefined;
            triggerSave(sessionId, false);
        }
    }

    function updateSessionTokenCount(sessionId: string, count: number) {
        const session = sessions.value.find(s => s.id === sessionId);
        if (session) {
            session.tokenCount = count;
            triggerSave(sessionId);
        }
    }

    /** Recompute and persist the current session's cached `messageCount`/`sizeBytes`
     *  (size = message text lengths + attachment sizes). */
    function updateSessionMeta(sessionId: string) {
        const session = sessions.value.find(s => s.id === sessionId);
        if (session && sessionId === currentSessionId.value) {
            session.messageCount = currentMessages.value.length;
            let size = 0;
            currentMessages.value.forEach((m: Message) => {
                size += (m.text?.length || 0);
                m.attachments?.forEach((a: Attachment) => {
                    // Use the stored size, or the content length (base64)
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
            session.cloudSyncExplicit = true;

            const index = sessions.value.findIndex(s => s.id === sessionId);
            if (index !== -1) {
                sessions.value[index] = { ...session };
            }

            db.set(`session_${sessionId}`, JSON.parse(JSON.stringify(session))).catch(console.error);

            sessions.value = [...sessions.value];

            if (enabled) {
                forceSyncToDrive(sessionId, { manual: true }).catch(() => {});
            }
        }
    }

    function nextSession() {
        const list = sessions.value.filter(s => !s.isBtw);
        if (!currentSessionId.value || list.length <= 1) return;
        const currentIndex = list.findIndex(s => s.id === currentSessionId.value);
        if (currentIndex < list.length - 1) {
            switchSession(list[currentIndex + 1].id);
        }
    }

    function prevSession() {
        const list = sessions.value.filter(s => !s.isBtw);
        if (!currentSessionId.value || list.length <= 1) return;
        const currentIndex = list.findIndex(s => s.id === currentSessionId.value);
        if (currentIndex > 0) {
            switchSession(list[currentIndex - 1].id);
        }
    }

    watch(currentSessionId, (newId) => {
        if (newId && isTemporarySession(newId)) return; // keep the last regular chat for reload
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

    /** Accumulate a call's cost breakdown onto the session's running `savedCost*`
     *  totals and record the last prompt-token count. */
    function addSessionCost(sessionId: string, cost: CostBreakdown, promptTokens: number) {
        const index = sessions.value.findIndex(s => s.id === sessionId);
        if (index !== -1) {
            const updatedSession = { ...sessions.value[index] };

            updatedSession.savedCostUSD = (updatedSession.savedCostUSD || 0) + cost.total;
            updatedSession.savedCostInputUSD = (updatedSession.savedCostInputUSD || 0) + cost.input;
            updatedSession.savedCostCacheUSD = (updatedSession.savedCostCacheUSD || 0) + (cost.cache || 0);
            updatedSession.savedCostOutputUSD = (updatedSession.savedCostOutputUSD || 0) + cost.output;

            updatedSession.lastPromptTokens = promptTokens;

            sessions.value[index] = updatedSession;
            sessions.value = [...sessions.value];

            triggerSave(sessionId);
        }
    }

    /** Return the id of the singleton Notes session, creating it (model `'notes'`) if
     *  it doesn't exist yet. */
    function getOrCreateNotesSession(): string {
        const existing = sessions.value.find(s => s.isNotes);
        if (existing) return existing.id;
        return createSession('notes', '', 'high', -1, undefined, true);
    }

    return {
        sessions, categories, activeCategoryId, currentSessionId, currentSession, currentMessages, isLoaded, isLoadingMessages,
        initDB, createSession, switchSession, deleteSession, clearAllSessions, touchSession, recordDeletedMessages, toggleCloudSync,
        createCategory, renameCategory, deleteCategory, setSessionCategory, setActiveCategory,
        saveSessionScroll, nextSession, prevSession, triggerCloudSync, isCloudSyncing, setCloudSync,
        updateSessionTokenCount, saveDraft, findEmptySession, createBtwSession, triggerSave, importSharedChat, forceSyncToDrive, clearDriveFileId,
        clearUnreadCount, incrementUnreadCount, addSessionCost, syncAllFromDrive, pullAllFromDrive, isPullingAllFromDrive: isCloudSyncing, isSessionSaving, getOrCreateNotesSession,
        toggleFavorite, unlinkFromDrive, pullingSessions, pullSessionFromDrive,
        forceSyncCategoriesToDrive, triggerCategoriesCloudSync, isCategoriesSaving
    };
});