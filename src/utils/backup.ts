// src/utils/backup.ts
//
// Backup and Restore utilities — provides full and partial export/import of all chat sessions
// (IndexedDB) and localStorage settings into/from ZIP archives or JSON backups. Archives are
// written and read by workers, with zip.ts.

import type { ChatSession, Message } from '../types/chat';
import * as db from './db';
import { isReadable } from './jsonBlob';
import { plainCopy } from './plainCopy';
import { buildZip, packFile, readZip, unpackFile, type PackedFile } from './zip';
import type { BackupTask, BackupTaskResult } from '../workers/backup.worker';

export interface ChatBundle {
    session: ChatSession;
    messages: Message[];
}

/** A chat that stays in the archive until it is restored. */
export interface ArchivedChat {
    session: { id: string; title?: string };
    file: PackedFile;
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
    chats: Array<ChatBundle | ArchivedChat>;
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

// Each chat is processed by itself, so only a few are in memory at a time
const WORKERS = Math.max(1, Math.min(4, Math.floor((navigator.hardwareConcurrency || 2) / 2)));

/** Do the tasks in the background, a few at a time. Stops at the first error. */
async function runTasks(
    tasks: BackupTask[],
    onResult: (result: BackupTaskResult, index: number, done: number) => void,
    describe: (index: number) => string
): Promise<void> {
    let next = 0;
    let done = 0;
    const runWorker = () => new Promise<void>((resolve, reject) => {
        const worker = new Worker(new URL('../workers/backup.worker.ts', import.meta.url), { type: 'module' });
        let current = 0;
        const finish = (error?: string) => {
            worker.terminate();
            if (error === undefined) return resolve();
            next = tasks.length; // nothing more for the others to start
            reject(new Error(`${describe(current)}: ${error}`));
        };
        const startNext = () => {
            if (next >= tasks.length) return finish();
            current = next++;
            worker.postMessage(tasks[current]);
        };
        worker.onmessage = ({ data }: MessageEvent<BackupTaskResult | { error: string }>) => {
            if ('error' in data) return finish(data.error);
            onResult(data, current, ++done);
            startNext();
        };
        worker.onerror = event => finish(event.message || 'the backup worker failed to start');
        startNext();
    });
    await Promise.all(Array.from({ length: Math.min(WORKERS, tasks.length) }, runWorker));
}

const jsonFile = (name: string, value: unknown): Promise<PackedFile> =>
    packFile(name, [JSON.stringify(value, null, 2)]);

/** Compress every chat in the background, a few at a time. */
async function packChats(
    onProgress?: ProgressCallback
): Promise<{ files: PackedFile[]; sessions: ChatSession[]; messageCount: number }> {
    onProgress?.({ stage: 'reading_db', message: 'Fetching chat sessions...', percent: 5 });

    const sessions: ChatSession[] = [];
    for (const item of await db.getAllSessions<any>()) {
        if (item && typeof item === 'object' && item.id && item.title) {
            const { messages: _legacy, ...session } = item;
            sessions.push(session);
        }
    }
    const categories = (await db.get<any[]>('app_categories')) || [];
    const files = [
        await jsonFile('chats/categories.json', categories),
        await jsonFile('chats/sessions.json', sessions)
    ];

    const chatFiles: PackedFile[] = new Array(sessions.length);
    let messageCount = 0;
    await runTasks(
        sessions.map(session => {
            const safeTitle = (session.title || 'chat').replace(/[\\/?%*:|"<>]/g, '_').slice(0, 50);
            return { action: 'pack', name: `chats/${session.id}_${safeTitle}.json`, session };
        }),
        (result, index, done) => {
            // As a Blob, the browser can move the finished file out of the page's memory
            chatFiles[index] = { ...result.file!, data: new Blob([result.file!.data]) };
            messageCount += result.messageCount;
            onProgress?.({
                stage: 'packaging',
                message: `Packaging chat (${done}/${sessions.length}): "${sessions[index].title || 'Chat'}"`,
                percent: Math.round(5 + (done / sessions.length) * 90),
                current: done,
                total: sessions.length
            });
        },
        index => `Could not back up "${sessions[index].title}"`
    );

    return { files: [...files, ...chatFiles], sessions, messageCount };
}

/** Finish an archive and offer it for download. */
async function saveArchive(files: PackedFile[], kind: string, onProgress?: ProgressCallback): Promise<ExportResult> {
    onProgress?.({ stage: 'compressing', message: 'Building ZIP archive...', percent: 97 });
    const blob = buildZip(files);
    if (!await isReadable(blob, 30000)) {
        throw new Error('The browser has no room for an archive of this size. Free some disk space and try again.');
    }
    const filename = `ai-client-${kind}_${getTimestampString()}.zip`;
    onProgress?.({ stage: 'done', message: 'Download ready!', percent: 100 });
    await sleep(10);
    return { blob, filename, url: triggerDownloadBlob(blob, filename) };
}

const createManifest = (type: BackupManifest['type'], sessions: number, messages: number, localStorageKeys: number): BackupManifest => ({
    version: 1,
    type,
    exportedAt: new Date().toISOString(),
    appName: 'ai-web-client',
    counts: { sessions, messages, localStorageKeys }
});

/** Export full archive containing all chats (IndexedDB) and localStorage */
export async function exportFullBackupArchive(onProgress?: ProgressCallback): Promise<ExportResult> {
    const settings = getLocalStorageDump({ excludeSessionKeys: false });
    const { files, sessions, messageCount } = await packChats(onProgress);
    const manifest = createManifest('full', sessions.length, messageCount, Object.keys(settings).length);
    return saveArchive([
        ...files,
        await jsonFile('manifest.json', manifest),
        await jsonFile('localStorage.json', settings)
    ], 'full-backup', onProgress);
}

/** Export archive of all chats only (IndexedDB) */
export async function exportChatsArchive(onProgress?: ProgressCallback): Promise<ExportResult> {
    const { files, sessions, messageCount } = await packChats(onProgress);
    const manifest = createManifest('chats', sessions.length, messageCount, 0);
    return saveArchive([...files, await jsonFile('manifest.json', manifest)], 'chats', onProgress);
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

    const manifest = createManifest('localStorage', 0, 0, Object.keys(localStorageData).length);
    return saveArchive([
        await jsonFile('manifest.json', manifest),
        await jsonFile('localStorage.json', localStorageData)
    ], 'settings', onProgress);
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

    const files = new Map((await readZip(file)).map(entry => [entry.name, entry]));
    const readJson = (entry: PackedFile) => unpackFile(entry).json();

    onProgress?.({
        stage: 'parsing_archive',
        message: 'Archive opened. Reading files...',
        percent: 30
    });
    await sleep(10);

    let manifest: Partial<BackupManifest> | undefined = undefined;
    let localStorageData: Record<string, string> = {};
    let categories: any[] | undefined = undefined;
    const chatMap = new Map<string, ChatBundle | ArchivedChat>();

    // 1. Read manifest if present
    const manifestFile = files.get('manifest.json');
    if (manifestFile) {
        try {
            manifest = await readJson(manifestFile);
        } catch (e) {
            console.warn('Failed to parse manifest.json from ZIP', e);
        }
    }

    // Read categories if present
    const catFile = files.get('chats/categories.json') || files.get('categories.json');
    if (catFile) {
        try {
            const parsedCats = await readJson(catFile);
            if (Array.isArray(parsedCats)) {
                categories = parsedCats;
            }
        } catch (e) {
            console.warn('Failed to parse categories.json from ZIP', e);
        }
    }

    // 2. Read localStorage if present
    const lsFile = files.get('localStorage.json') || files.get('settings.json') || files.get('localstorage.json');
    if (lsFile) {
        try {
            onProgress?.({
                stage: 'parsing_archive',
                message: 'Reading configuration settings...',
                percent: 40
            });
            await sleep(5);
            const parsed = await readJson(lsFile);
            if (parsed && typeof parsed === 'object') {
                localStorageData = parsed;
            }
        } catch (e) {
            console.warn('Failed to parse localStorage.json from ZIP', e);
        }
    }

    // 3. Read chats from all_chats.json if present
    const allChatsFile = files.get('chats/all_chats.json') || files.get('all_chats.json');
    if (allChatsFile) {
        try {
            onProgress?.({
                stage: 'parsing_archive',
                message: 'Reading all chats bundle...',
                percent: 50
            });
            await sleep(5);
            const parsedChats = await readJson(allChatsFile);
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

    // 4. Otherwise each chat has a file. They are checked now and read again for the restore
    if (chatMap.size === 0) {
        const chatFiles = [...files.values()].filter(({ name }) => name.endsWith('.json') &&
            !/(manifest|localStorage|settings|sessions|categories)\.json$/.test(name));
        const chats: Array<ArchivedChat | undefined> = new Array(chatFiles.length);
        await runTasks(
            chatFiles.map(file => ({ action: 'check', file })),
            ({ session }, index, done) => {
                if (session) chats[index] = { file: chatFiles[index], session }; // else some other JSON file
                onProgress?.({
                    stage: 'parsing_archive',
                    message: `Reading chat (${done}/${chatFiles.length}): ${chatFiles[index].name.split('/').pop()}`,
                    percent: Math.min(95, Math.round(50 + (done / chatFiles.length) * 45)),
                    current: done,
                    total: chatFiles.length
                });
            },
            index => `Could not read ${chatFiles[index].name}`
        );
        for (const chat of chats) if (chat) chatMap.set(chat.session.id, chat);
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
            const cleanCategories = plainCopy(parsed.categories);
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
        const replaceMessages = options.chatMergeMode === 'merge';
        const report = (done: number, title?: string) => onProgress?.({
            stage: 'restoring_db',
            message: `Restoring chat (${done}/${totalChats}): "${title || 'Chat'}"`,
            percent: Math.min(85, Math.round(15 + (done / totalChats) * 70)),
            current: done,
            total: totalChats
        });

        const archived = parsed.chats.filter((chat): chat is ArchivedChat => 'file' in chat);
        await runTasks(
            archived.map(({ file }) => ({ action: 'restore', file, replaceMessages })),
            ({ messageCount }, index, done) => {
                sessionsRestored++;
                messagesRestored += messageCount;
                report(done, archived[index].session.title);
            },
            index => `Could not restore "${archived[index].session.title}"`
        );

        for (const chat of parsed.chats) {
            if ('file' in chat || !chat.session?.id) continue;
            await db.restoreChat(chat.session, chat.messages || [], replaceMessages);
            sessionsRestored++;
            messagesRestored += chat.messages?.length || 0;
            report(sessionsRestored, chat.session.title);
            // Yield thread every few chats so UI renders the progress bar
            if (sessionsRestored % 3 === 0) await sleep(5);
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
