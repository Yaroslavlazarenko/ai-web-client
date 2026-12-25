// src/utils/backup.ts
//
// Backup and Restore utilities — provides full and partial export/import of all chat sessions
// (IndexedDB) and localStorage settings into/from ZIP archives or JSON backups using JSZip.

import type JSZip from 'jszip';
import type { ChatSession, Message } from '../types/chat';
import * as db from './db';

/** The ZIP library is only needed for an actual export or import. */
const loadJSZip = async () => (await import('jszip')).default;

export interface ChatBundle {
    session: ChatSession;
    messages: Message[];
}

export interface BackupManifest {
    version: number;
    type: 'full' | 'chats' | 'localStorage' | 'custom';
    exportedAt: string;
    appName: string;
    counts: {
        sessions: number;
        messages: number;
        localStorageKeys: number;
    };
}

export interface ParsedBackup {
    manifest?: Partial<BackupManifest>;
    chats: ChatBundle[];
    categories?: any[];
    localStorageData: Record<string, string>;
}

export interface RestoreOptions {
    restoreChats: boolean;
    chatMergeMode: 'merge' | 'replace';
    restoreLocalStorage: boolean;
    localStorageMergeMode: 'merge' | 'replace';
}

export interface RestoreResult {
    sessionsRestored: number;
    messagesRestored: number;
    localStorageKeysRestored: number;
}

export interface ExportResult {
    blob: Blob;
    filename: string;
    url: string;
}

export interface BackupProgress {
    stage: 'reading_db' | 'packaging' | 'compressing' | 'parsing_archive' | 'restoring_db' | 'restoring_ls' | 'done';
    message: string;
    percent: number; // 0 to 100
    current?: number;
    total?: number;
}

export type ProgressCallback = (progress: BackupProgress) => void;

/** Helper to yield the main thread so browser UI can render updates */
const sleep = (ms = 0) => new Promise(resolve => setTimeout(resolve, ms));

let activeDownloadUrl: string | null = null;

/** Check if current device is running Apple iOS / iPadOS */
export function isIOS(): boolean {
    if (typeof navigator === 'undefined') return false;
    return /iPad|iPhone|iPod/.test(navigator.userAgent) ||
           (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

/** Check if browser is Safari (desktop or mobile).
 *  Desktop Safari also suffers from "WebKitBlobResource error 1" on programmatic
 *  blob URL downloads, especially for large files. */
export function isSafari(): boolean {
    if (typeof navigator === 'undefined') return false;
    const ua = navigator.userAgent;
    // Safari UA contains "Safari/" but not "Chrome/" or "Chromium/" (which also include "Safari/")
    return /Safari\//.test(ua) && !/Chrome\//.test(ua) && !/Chromium\//.test(ua);
}

/** Helper to trigger a browser file download from a Blob, returning the active ObjectURL */
export function triggerDownloadBlob(blob: Blob, filename: string): string {
    if (activeDownloadUrl) {
        try { URL.revokeObjectURL(activeDownloadUrl); } catch (_) {}
    }
    const url = URL.createObjectURL(blob);
    activeDownloadUrl = url;

    // On Safari (both iOS and desktop Mac), programmatic a.click() on blob: URLs
    // causes "WebKitBlobResource error 1", especially for large files.
    // The file must be saved via user interaction (manual tap on <a> link or Web Share API).
    if (!isSafari()) {
        try {
            const a = document.createElement('a');
            a.href = url;
            a.download = filename;
            a.rel = 'noopener noreferrer';
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
        } catch (e) {
            console.warn('Auto download triggered exception:', e);
        }
    }

    // Keep URL alive for 15 minutes so manual tap / share can still access the blob
    setTimeout(() => {
        if (activeDownloadUrl === url) {
            URL.revokeObjectURL(url);
            activeDownloadUrl = null;
        }
    }, 15 * 60 * 1000);

    return url;
}

/** Format current timestamp into a filename-friendly string: YYYY-MM-DD_HH-mm */
function getTimestampString(): string {
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const y = now.getFullYear();
    const m = pad(now.getMonth() + 1);
    const d = pad(now.getDate());
    const h = pad(now.getHours());
    const min = pad(now.getMinutes());
    return `${y}-${m}-${d}_${h}-${min}`;
}

/** Transient runtime keys that should never be exported or restored across sessions/sites. */
const EPHEMERAL_LS_KEYS = new Set<string>([
    'gemini_in_flight_tasks'
]);

/** Session-bound keys that only make sense when chat sessions are also included. */
const SESSION_BOUND_LS_KEYS = new Set<string>([
    'gemini_current_session_id'
]);

/** Extract all key-value entries from window.localStorage, skipping transient runtime keys. */
export function getLocalStorageDump(options?: { excludeSessionKeys?: boolean }): Record<string, string> {
    const dump: Record<string, string> = {};
    for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key || EPHEMERAL_LS_KEYS.has(key)) continue;
        if (options?.excludeSessionKeys && SESSION_BOUND_LS_KEYS.has(key)) continue;
        const val = localStorage.getItem(key);
        if (val !== null) {
            dump[key] = val;
        }
    }
    return dump;
}

/** Fetch all sessions and messages from IndexedDB session-by-session to minimize heap memory */
export async function getAllChatsData(onProgress?: ProgressCallback): Promise<ChatBundle[]> {
    onProgress?.({
        stage: 'reading_db',
        message: 'Reading database records...',
        percent: 10
    });
    await sleep(5);

    const allData = await db.getAll<any>();
    const sessions: ChatSession[] = [];
    for (const item of allData) {
        if (item && typeof item === 'object' && item.id && item.title) {
            const cleanSession = { ...item };
            if ('messages' in cleanSession) delete cleanSession.messages;
            sessions.push(cleanSession);
        }
    }

    const bundles: ChatBundle[] = [];
    const totalSessions = sessions.length;
    for (let i = 0; i < totalSessions; i++) {
        const session = sessions[i];
        if (i % 3 === 0) {
            onProgress?.({
                stage: 'reading_db',
                message: `Reading chat (${i + 1}/${totalSessions})...`,
                percent: Math.min(35, Math.round(10 + (i / Math.max(1, totalSessions)) * 25)),
                current: i + 1,
                total: totalSessions
            });
            await sleep(5);
        }
        const msgs = (await db.getMessagesBySession(session.id)) || [];
        msgs.sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
        bundles.push({
            session,
            messages: msgs
        });
    }

    return bundles;
}

/**
 * Streams chat sessions one-by-one into JSZip without loading
 * all messages and heavy Base64 attachments into memory simultaneously.
 */
async function streamChatsIntoZip(
    zip: JSZip,
    onProgress?: ProgressCallback,
    progressStart = 10,
    progressEnd = 50
): Promise<{ sessions: ChatSession[]; messageCount: number }> {
    onProgress?.({
        stage: 'reading_db',
        message: 'Fetching chat sessions...',
        percent: progressStart
    });
    await sleep(5);

    const allData = await db.getAll<any>();
    const sessions: ChatSession[] = [];
    for (const item of allData) {
        if (item && typeof item === 'object' && item.id && item.title) {
            const cleanSession = { ...item };
            if ('messages' in cleanSession) delete cleanSession.messages;
            sessions.push(cleanSession);
        }
    }

    const chatsFolder = zip.folder('chats');
    const categories = (await db.get<any[]>('app_categories')) || [];
    if (chatsFolder) {
        chatsFolder.file('categories.json', JSON.stringify(categories, null, 2));
        chatsFolder.file('sessions.json', JSON.stringify(sessions, null, 2));
    }

    let messageCount = 0;
    const totalSessions = sessions.length;

    for (let i = 0; i < totalSessions; i++) {
        const session = sessions[i];
        const percent = Math.min(
            progressEnd,
            Math.round(progressStart + ((i + 1) / Math.max(1, totalSessions)) * (progressEnd - progressStart))
        );

        onProgress?.({
            stage: 'packaging',
            message: `Packaging chat (${i + 1}/${totalSessions}): "${session.title || 'Chat'}"`,
            percent,
            current: i + 1,
            total: totalSessions
        });

        // Yield thread so GC can collect previous iteration objects
        if (i % 2 === 0) await sleep(5);

        // Fetch messages ONLY for this single session
        const msgs = (await db.getMessagesBySession(session.id)) || [];
        msgs.sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
        messageCount += msgs.length;

        if (chatsFolder) {
            const safeTitle = (session.title || 'chat').replace(/[\\/?%*:|"<>]/g, '_').slice(0, 50);
            const chatBundle = {
                session,
                messages: msgs
            };
            chatsFolder.file(`${session.id}_${safeTitle}.json`, JSON.stringify(chatBundle));
        }
    }

    return {
        sessions,
        messageCount
    };
}

/** Export full archive containing all chats (IndexedDB) and localStorage */
export async function exportFullBackupArchive(onProgress?: ProgressCallback): Promise<ExportResult> {
    onProgress?.({
        stage: 'reading_db',
        message: 'Starting full backup export...',
        percent: 5
    });
    await sleep(5);

    const zip = new (await loadJSZip())();
    const localStorageData = getLocalStorageDump({ excludeSessionKeys: false });

    // Stream chats one-by-one to avoid mobile out-of-memory
    const { sessions, messageCount } = await streamChatsIntoZip(zip, onProgress, 10, 50);

    const manifest: BackupManifest = {
        version: 1,
        type: 'full',
        exportedAt: new Date().toISOString(),
        appName: 'ai-web-client',
        counts: {
            sessions: sessions.length,
            messages: messageCount,
            localStorageKeys: Object.keys(localStorageData).length
        }
    };

    // 1. Manifest
    zip.file('manifest.json', JSON.stringify(manifest, null, 2));

    // 2. LocalStorage
    zip.file('localStorage.json', JSON.stringify(localStorageData, null, 2));

    onProgress?.({
        stage: 'compressing',
        message: 'Building ZIP archive...',
        percent: 55
    });
    await sleep(5);

    // DEFLATE compression drastically reduces JSON-heavy archives (often 5-10x).
    // This is critical for Safari which has a ~2 GB blob URL limit and fails with
    // "WebKitBlobResource error 1" on larger files. generateAsync already yields
    // to the event loop so UI stays responsive even with compression enabled.
    const blob = await zip.generateAsync(
        {
            type: 'blob',
            compression: 'DEFLATE',
            compressionOptions: { level: 6 }
        },
        (metadata) => {
            const calculatedPercent = Math.min(99, Math.round(55 + metadata.percent * 0.44));
            onProgress?.({
                stage: 'compressing',
                message: `Compressing ZIP archive (${Math.round(metadata.percent)}%)...`,
                percent: calculatedPercent
            });
        }
    );

    onProgress?.({
        stage: 'done',
        message: 'Download ready!',
        percent: 100
    });
    await sleep(10);

    const filename = `ai-client-full-backup_${getTimestampString()}.zip`;
    const url = triggerDownloadBlob(blob, filename);
    return { blob, filename, url };
}

/** Export archive of all chats only (IndexedDB) */
export async function exportChatsArchive(onProgress?: ProgressCallback): Promise<ExportResult> {
    onProgress?.({
        stage: 'reading_db',
        message: 'Starting chats backup export...',
        percent: 5
    });
    await sleep(5);

    const zip = new (await loadJSZip())();

    // Stream chats one-by-one to avoid mobile out-of-memory
    const { sessions, messageCount } = await streamChatsIntoZip(zip, onProgress, 10, 50);

    const manifest: BackupManifest = {
        version: 1,
        type: 'chats',
        exportedAt: new Date().toISOString(),
        appName: 'ai-web-client',
        counts: {
            sessions: sessions.length,
            messages: messageCount,
            localStorageKeys: 0
        }
    };

    zip.file('manifest.json', JSON.stringify(manifest, null, 2));

    onProgress?.({
        stage: 'compressing',
        message: 'Building ZIP archive...',
        percent: 55
    });
    await sleep(5);

    const blob = await zip.generateAsync(
        {
            type: 'blob',
            compression: 'DEFLATE',
            compressionOptions: { level: 6 }
        },
        (metadata) => {
            const calculatedPercent = Math.min(99, Math.round(55 + metadata.percent * 0.44));
            onProgress?.({
                stage: 'compressing',
                message: `Compressing ZIP archive (${Math.round(metadata.percent)}%)...`,
                percent: calculatedPercent
            });
        }
    );

    onProgress?.({
        stage: 'done',
        message: 'Download ready!',
        percent: 100
    });
    await sleep(10);

    const filename = `ai-client-chats_${getTimestampString()}.zip`;
    const url = triggerDownloadBlob(blob, filename);
    return { blob, filename, url };
}

/** Export archive/dump of localStorage only */
export async function exportLocalStorageArchive(asZip = true, onProgress?: ProgressCallback): Promise<ExportResult> {
    onProgress?.({
        stage: 'packaging',
        message: 'Exporting configuration...',
        percent: 20
    });
    await sleep(10);

    const localStorageData = getLocalStorageDump({ excludeSessionKeys: true });

    if (!asZip) {
        const jsonStr = JSON.stringify(localStorageData, null, 2);
        const blob = new Blob([jsonStr], { type: 'application/json' });
        const filename = `ai-client-settings_${getTimestampString()}.json`;
        const url = triggerDownloadBlob(blob, filename);
        onProgress?.({ stage: 'done', message: 'Download ready!', percent: 100 });
        return { blob, filename, url };
    }

    const zip = new (await loadJSZip())();
    const manifest: BackupManifest = {
        version: 1,
        type: 'localStorage',
        exportedAt: new Date().toISOString(),
        appName: 'ai-web-client',
        counts: {
            sessions: 0,
            messages: 0,
            localStorageKeys: Object.keys(localStorageData).length
        }
    };

    zip.file('manifest.json', JSON.stringify(manifest, null, 2));
    zip.file('localStorage.json', JSON.stringify(localStorageData, null, 2));

    onProgress?.({
        stage: 'compressing',
        message: 'Building settings archive...',
        percent: 50
    });
    await sleep(10);

    const blob = await zip.generateAsync(
        {
            type: 'blob',
            compression: 'DEFLATE',
            compressionOptions: { level: 6 }
        },
        (metadata) => {
            const calculatedPercent = Math.min(99, Math.round(50 + metadata.percent * 0.49));
            onProgress?.({
                stage: 'compressing',
                message: `Compressing archive (${Math.round(metadata.percent)}%)...`,
                percent: calculatedPercent
            });
        }
    );

    onProgress?.({
        stage: 'done',
        message: 'Download ready!',
        percent: 100
    });
    await sleep(10);

    const filename = `ai-client-settings_${getTimestampString()}.zip`;
    const url = triggerDownloadBlob(blob, filename);
    return { blob, filename, url };
}

/** Parse an uploaded archive file (.zip or .json) into structured ParsedBackup */
export async function parseBackupFile(file: File, onProgress?: ProgressCallback): Promise<ParsedBackup> {
    const fileName = file.name.toLowerCase();

    onProgress?.({
        stage: 'parsing_archive',
        message: `Loading ${file.name}...`,
        percent: 10
    });
    await sleep(10);

    if (fileName.endsWith('.zip')) {
        return parseZipBackup(file, onProgress);
    } else if (fileName.endsWith('.json')) {
        return parseJsonBackup(file, onProgress);
    } else {
        try {
            return await parseZipBackup(file, onProgress);
        } catch {
            return await parseJsonBackup(file, onProgress);
        }
    }
}

async function parseZipBackup(file: File, onProgress?: ProgressCallback): Promise<ParsedBackup> {
    onProgress?.({
        stage: 'parsing_archive',
        message: 'Unpacking ZIP archive...',
        percent: 15
    });
    await sleep(10);

    // JSZip.loadAsync takes a second argument (options or onUpdate function)
    const zip = await (await loadJSZip()).loadAsync(file, {
        createFolders: false
    });

    onProgress?.({
        stage: 'parsing_archive',
        message: 'Archive unpacked. Reading files...',
        percent: 30
    });
    await sleep(10);

    let manifest: Partial<BackupManifest> | undefined = undefined;
    let localStorageData: Record<string, string> = {};
    let categories: any[] | undefined = undefined;
    const chatMap = new Map<string, ChatBundle>();

    // 1. Read manifest if present
    const manifestFile = zip.file('manifest.json');
    if (manifestFile) {
        try {
            const manifestText = await manifestFile.async('text');
            manifest = JSON.parse(manifestText);
        } catch (e) {
            console.warn('Failed to parse manifest.json from ZIP', e);
        }
    }

    // Read categories if present
    const catFile = zip.file('chats/categories.json') || zip.file('categories.json');
    if (catFile) {
        try {
            const catText = await catFile.async('text');
            const parsedCats = JSON.parse(catText);
            if (Array.isArray(parsedCats)) {
                categories = parsedCats;
            }
        } catch (e) {
            console.warn('Failed to parse categories.json from ZIP', e);
        }
    }

    // 2. Read localStorage if present
    const lsFile = zip.file('localStorage.json') || zip.file('settings.json') || zip.file('localstorage.json');
    if (lsFile) {
        try {
            onProgress?.({
                stage: 'parsing_archive',
                message: 'Reading configuration settings...',
                percent: 40
            });
            await sleep(5);
            const lsText = await lsFile.async('text');
            const parsed = JSON.parse(lsText);
            if (parsed && typeof parsed === 'object') {
                localStorageData = parsed;
            }
        } catch (e) {
            console.warn('Failed to parse localStorage.json from ZIP', e);
        }
    }

    // 3. Read chats from all_chats.json if present
    const allChatsFile = zip.file('chats/all_chats.json') || zip.file('all_chats.json');
    if (allChatsFile) {
        try {
            onProgress?.({
                stage: 'parsing_archive',
                message: 'Reading all chats bundle...',
                percent: 50
            });
            await sleep(5);
            const allChatsText = await allChatsFile.async('text');
            const parsedChats = JSON.parse(allChatsText);
            if (Array.isArray(parsedChats)) {
                for (const item of parsedChats) {
                    if (item && item.session && item.session.id) {
                        chatMap.set(item.session.id, {
                            session: item.session,
                            messages: Array.isArray(item.messages) ? item.messages : []
                        });
                    }
                }
            }
        } catch (e) {
            console.warn('Failed to parse all_chats.json from ZIP', e);
        }
    }

    // 4. If all_chats.json was not present, read individual JSON chat files with live progress
    if (chatMap.size === 0) {
        const fileEntries = Object.keys(zip.files).filter(path => {
            const entry = zip.files[path];
            return !entry.dir && path.endsWith('.json') && 
                !path.endsWith('manifest.json') && 
                !path.endsWith('localStorage.json') && 
                !path.endsWith('settings.json') && 
                !path.endsWith('sessions.json') &&
                !path.endsWith('categories.json');
        });

        const totalEntries = fileEntries.length;
        for (let i = 0; i < totalEntries; i++) {
            const path = fileEntries[i];
            const percent = Math.min(95, Math.round(50 + (i / totalEntries) * 45));
            const shortName = path.split('/').pop() || path;

            onProgress?.({
                stage: 'parsing_archive',
                message: `Reading chat (${i + 1}/${totalEntries}): ${shortName}`,
                percent,
                current: i + 1,
                total: totalEntries
            });

            // Yield thread every few iterations so progress renders smoothly
            if (i % 5 === 0) await sleep(5);

            const zipEntry = zip.file(path);
            if (zipEntry) {
                try {
                    const text = await zipEntry.async('text');
                    const parsed = JSON.parse(text);
                    if (parsed && parsed.session && parsed.session.id) {
                        chatMap.set(parsed.session.id, {
                            session: parsed.session,
                            messages: Array.isArray(parsed.messages) ? parsed.messages : []
                        });
                    }
                } catch {
                    // Ignore non-chat json files
                }
            }
        }
    }

    onProgress?.({
        stage: 'done',
        message: 'Archive unpacked and ready for restore!',
        percent: 100
    });
    await sleep(10);

    return {
        manifest,
        chats: Array.from(chatMap.values()),
        categories,
        localStorageData
    };
}

async function parseJsonBackup(file: File, onProgress?: ProgressCallback): Promise<ParsedBackup> {
    onProgress?.({
        stage: 'parsing_archive',
        message: 'Parsing JSON file...',
        percent: 30
    });
    await sleep(10);

    const text = await file.text();
    const parsed = JSON.parse(text);

    let manifest: Partial<BackupManifest> | undefined = undefined;
    let localStorageData: Record<string, string> = {};
    let categories: any[] | undefined = undefined;
    const chats: ChatBundle[] = [];

    if (parsed && typeof parsed === 'object') {
        if (parsed.manifest) manifest = parsed.manifest;
        if (parsed.categories && Array.isArray(parsed.categories)) categories = parsed.categories;
        if (parsed.localStorageData && typeof parsed.localStorageData === 'object') {
            localStorageData = parsed.localStorageData;
        }

        if (Array.isArray(parsed.chats)) {
            for (const item of parsed.chats) {
                if (item && item.session && item.session.id) {
                    chats.push({
                        session: item.session,
                        messages: Array.isArray(item.messages) ? item.messages : []
                    });
                }
            }
        } else if (Array.isArray(parsed)) {
            for (const item of parsed) {
                if (item && item.session && item.session.id) {
                    chats.push({
                        session: item.session,
                        messages: Array.isArray(item.messages) ? item.messages : []
                    });
                } else if (item && item.id && item.title) {
                    chats.push({
                        session: item,
                        messages: Array.isArray(item.messages) ? item.messages : []
                    });
                }
            }
        } else if (parsed.session && parsed.session.id) {
            chats.push({
                session: parsed.session,
                messages: Array.isArray(parsed.messages) ? parsed.messages : []
            });
        } else if (!parsed.chats && !parsed.session) {
            let isLocalStorageDump = true;
            for (const [k, v] of Object.entries(parsed)) {
                if (typeof v !== 'string' && typeof v !== 'number' && typeof v !== 'boolean') {
                    isLocalStorageDump = false;
                    break;
                }
            }
            if (isLocalStorageDump) {
                for (const [k, v] of Object.entries(parsed)) {
                    localStorageData[k] = String(v);
                }
            }
        }
    }

    onProgress?.({
        stage: 'done',
        message: 'JSON parsed successfully',
        percent: 100
    });
    await sleep(10);

    return {
        manifest,
        chats,
        categories,
        localStorageData
    };
}

/** Execute restoration of the parsed backup into IndexedDB and LocalStorage */
export async function restoreBackupData(
    parsed: ParsedBackup,
    options: RestoreOptions,
    onProgress?: ProgressCallback
): Promise<RestoreResult> {
    let sessionsRestored = 0;
    let messagesRestored = 0;
    let localStorageKeysRestored = 0;

    // 1. Restore Chats
    if (options.restoreChats && (parsed.chats.length > 0 || (parsed.categories && parsed.categories.length > 0))) {
        if (options.chatMergeMode === 'replace') {
            onProgress?.({
                stage: 'restoring_db',
                message: 'Clearing previous chat database...',
                percent: 10
            });
            await sleep(10);
            await db.clearAllChatData();
        }

        // Restore Categories if present
        if (parsed.categories && Array.isArray(parsed.categories)) {
            const cleanCategories = JSON.parse(JSON.stringify(parsed.categories));
            if (options.chatMergeMode === 'replace') {
                await db.set('app_categories', cleanCategories);
            } else {
                const existing = (await db.get<any[]>('app_categories')) || [];
                const existingMap = new Map(existing.map(c => [c.id, c]));
                for (const cat of cleanCategories) {
                    existingMap.set(cat.id, cat);
                }
                await db.set('app_categories', Array.from(existingMap.values()));
            }
        }

        const totalChats = parsed.chats.length;
        for (let i = 0; i < totalChats; i++) {
            const chat = parsed.chats[i];
            if (!chat.session || !chat.session.id) continue;

            const percent = Math.min(85, Math.round(15 + (i / totalChats) * 70));
            onProgress?.({
                stage: 'restoring_db',
                message: `Restoring chat (${i + 1}/${totalChats}): "${chat.session.title || 'Chat'}"`,
                percent,
                current: i + 1,
                total: totalChats
            });

            // Yield thread every few chats so UI renders the progress bar
            if (i % 3 === 0) await sleep(5);

            const cleanSession = JSON.parse(JSON.stringify(chat.session));
            if ('messages' in cleanSession) delete cleanSession.messages;

            await db.set(`session_${cleanSession.id}`, cleanSession);
            sessionsRestored++;

            if (options.chatMergeMode === 'merge') {
                await db.deleteMessagesBySession(cleanSession.id);
            }

            if (chat.messages && chat.messages.length > 0) {
                const cleanMessages = chat.messages.map((m: any) => {
                    const cleanMsg = JSON.parse(JSON.stringify(m));
                    cleanMsg.sessionId = cleanSession.id;
                    return cleanMsg;
                });
                await db.putMessagesBulk(cleanMessages);
                messagesRestored += cleanMessages.length;
            }
        }
    }

    // 2. Restore LocalStorage
    if (options.restoreLocalStorage && Object.keys(parsed.localStorageData).length > 0) {
        onProgress?.({
            stage: 'restoring_ls',
            message: 'Restoring configuration settings...',
            percent: 90
        });
        await sleep(10);

        const preservedSessionId = !options.restoreChats
            ? localStorage.getItem('gemini_current_session_id')
            : null;

        if (options.localStorageMergeMode === 'replace') {
            localStorage.clear();
            if (preservedSessionId) {
                localStorage.setItem('gemini_current_session_id', preservedSessionId);
            }
        }

        for (const [key, value] of Object.entries(parsed.localStorageData)) {
            if (!key || EPHEMERAL_LS_KEYS.has(key)) continue;
            if (!options.restoreChats && SESSION_BOUND_LS_KEYS.has(key)) continue;
            if (value === undefined || value === null) continue;

            const serialized = typeof value === 'string'
                ? value
                : (typeof value === 'object' ? JSON.stringify(value) : String(value));
            localStorage.setItem(key, serialized);
            localStorageKeysRestored++;
        }
    }

    onProgress?.({
        stage: 'done',
        message: 'Restoration completed!',
        percent: 100
    });
    await sleep(10);

    return {
        sessionsRestored,
        messagesRestored,
        localStorageKeysRestored
    };
}
