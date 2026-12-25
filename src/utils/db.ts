// src/utils/db.ts
//
// IndexedDB persistence layer — the local source of truth for chat data. Two object
// stores in a v2 schema:
//   • `keyval`   — generic key/value (session metadata under `session_{id}`, config).
//   • `messages` — one record per message, keyed by `id` and indexed by `sessionId`.
//
// Temporary (incognito) chats are routed to an in-memory store instead — see
// utils/temporaryChats.ts and the `isTemporarySession` checks below.
//
// Multi-tab safety: `onblocked` warns the user when another tab pins the old schema,
// and `onversionchange` closes this connection when a sibling tab upgrades. Vue
// reactivity proxies are stripped (`plainCopy`) before every write because IndexedDB's
// structured clone can't serialize them.
//
// Files attached to a draft are kept out of the session record, under `draftfiles_{id}`:
// that record is saved after every pause in typing, the files only when they change.
// Callers don't notice: `set` splits a session and `getAllSessions` puts it together.

import {
    isTemporarySession, putTemporaryMessage, getTemporaryMessages,
    deleteTemporaryMessage, clearTemporaryMessages
} from './temporaryChats';
import { announceChange, onDbChange } from './dbChanges';
import { plainCopy } from './plainCopy';

// Temporary (incognito) chats are intercepted below: their `session_{id}` records and
// messages are kept in memory (utils/temporaryChats.ts) and never reach IndexedDB.
const isTemporarySessionKey = (key: string) =>
    key.startsWith('session_') && isTemporarySession(key.slice('session_'.length));

const DB_NAME = 'gemini-db';
const STORE_NAME = 'keyval'; // sessions and config (key-value)
const MSG_STORE_NAME = 'messages'; // one record per message
const VERSION = 2; // bumped for the messages-store migration

let dbPromise: Promise<IDBDatabase> | null = null;

/** Close any active database connection and reset the memoized connection promise. */
export function closeDB() {
    if (dbPromise) {
        dbPromise.then(db => {
            try { db.close(); } catch (e) {}
        }).catch(() => {});
        dbPromise = null;
    }
}

/** Open and memoize the IndexedDB connection, running schema migrations in
 *  `onupgradeneeded` and handling block/version-change/close events. */
export function getDB(): Promise<IDBDatabase> {
    if (dbPromise) return dbPromise;

    dbPromise = new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, VERSION);

        // BLOCKED HANDLING: when another tab is holding an older version open
        request.onblocked = () => {
            alert("Database upgrade is blocked. Please close other tabs of this app and refresh the page.");
            reject(new Error("IndexedDB blocked"));
        };

        request.onupgradeneeded = (event: any) => {
            const db = request.result;
            if (!db.objectStoreNames.contains(STORE_NAME)) {
                db.createObjectStore(STORE_NAME);
            }
            if (!db.objectStoreNames.contains(MSG_STORE_NAME)) {
                const msgStore = db.createObjectStore(MSG_STORE_NAME, { keyPath: 'id' });
                msgStore.createIndex('sessionId', 'sessionId', { unique: false });
            }
        };

        request.onsuccess = () => {
            const db = request.result;

            // If another tab upgraded the DB, close this connection
            db.onversionchange = () => {
                db.close();
                dbPromise = null;
            };

            // Mobile browsers / OS sleep disconnects: clear cached promise so subsequent operations reconnect
            db.onclose = () => {
                dbPromise = null;
            };

            resolve(db);
        };

        request.onerror = () => {
            dbPromise = null;
            reject(request.error);
        };
    });

    return dbPromise;
}

/** Verify that the IndexedDB connection is alive; if closed or broken, re-establish it. */
export async function ensureDBConnection(): Promise<void> {
    try {
        if (!dbPromise) {
            await getDB();
            return;
        }
        const db = await dbPromise;
        // Test if the connection is still alive by creating a lightweight transaction
        const tx = db.transaction(STORE_NAME, 'readonly');
        tx.abort();
    } catch (e) {
        console.warn('[IndexedDB] Connection lost or invalid, re-establishing:', e);
        closeDB();
        await getDB();
    }
}

/**
 * Execute an operation on IDBDatabase with automatic retry and reconnection
 * if the database was closed or disconnected in the background.
 */
async function withDB<T>(operation: (db: IDBDatabase) => Promise<T>, isRetry = false): Promise<T> {
    try {
        const db = await getDB();
        return await operation(db);
    } catch (err: any) {
        const isConnectionError =
            err?.name === 'InvalidStateError' ||
            err?.message?.includes('closing') ||
            err?.message?.includes('closed') ||
            err?.message?.includes('database connection');

        if (!isRetry && isConnectionError) {
            console.warn('[IndexedDB] Connection dropped or invalid state, reconnecting and retrying operation...', err);
            closeDB();
            return withDB(operation, true);
        }
        throw err;
    }
}

/** Ask the browser to mark storage as persistent so the DB isn't evicted under
 *  pressure. No-op if the API is unavailable or already granted. */
export async function requestPersistentStorage() {
    if (navigator.storage && navigator.storage.persist) {
        const isPersisted = await navigator.storage.persisted();
        if (!isPersisted) await navigator.storage.persist();
    }
}

// --- key-value store (sessions & config) ---

const SESSION_KEY = 'session_';
const DRAFT_FILES_KEY = 'draftfiles_';
const draftFilesKey = (sessionKey: string) => DRAFT_FILES_KEY + sessionKey.slice(SESSION_KEY.length);
const keysWithPrefix = (prefix: string) => IDBKeyRange.bound(prefix, prefix + '\uffff');

// session key -> the draft files this tab last read or wrote for it
const storedDraftFiles = new Map<string, any[] | undefined>();

/** Equality of plain data. Fast for shared strings, however long they are. */
function sameData(a: any, b: any): boolean {
    if (a === b) return true;
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every(k => sameData(a[k], b[k]));
}

/** Put a value; for a session, its draft files go to a record of their own. */
function putValue(store: IDBObjectStore, key: string, value: any) {
    if (!key.startsWith(SESSION_KEY) || !value || typeof value !== 'object') {
        store.put(value, key);
        return;
    }
    const { draftAttachments, draftFiles: _count, ...record } = value;
    const files = draftAttachments?.length ? draftAttachments : undefined;
    store.put(files ? { ...record, draftFiles: files.length } : record, key);

    if (storedDraftFiles.has(key) && sameData(storedDraftFiles.get(key), files)) return;
    if (files) store.put(files, draftFilesKey(key));
    else store.delete(draftFilesKey(key));
    storedDraftFiles.set(key, files);
    store.transaction.addEventListener('abort', () => storedDraftFiles.delete(key));
}

/** Put a value under `key` in the `keyval` store (strips Vue reactivity proxies before write). */
export async function set(key: string, val: any): Promise<void> {
    if (isTemporarySessionKey(key)) return;
    const cleanVal = val === undefined ? undefined : plainCopy(val);
    return withDB(db => new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        putValue(tx.objectStore(STORE_NAME), key, cleanVal);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error || new Error('Failed to set key in IndexedDB'));
        tx.onabort = () => reject(tx.error || new Error('Transaction aborted in set'));
    }));
}

/** Put many values in one transaction (temporary-session keys are skipped). */
export async function setMany(entries: Array<[string, any]>): Promise<void> {
    const persistent = entries.filter(([key]) => !isTemporarySessionKey(key));
    if (persistent.length === 0) return;
    const clean = persistent.map(([key, val]) => [key, plainCopy(val)] as const);
    return withDB(db => new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        clean.forEach(([key, val]) => putValue(store, key, val));
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error || new Error('Failed to set keys in IndexedDB'));
        tx.onabort = () => reject(tx.error || new Error('Transaction aborted in setMany'));
    }));
}

/** Get the value stored under `key`, or `undefined` if absent. */
export async function get<T>(key: string): Promise<T | undefined> {
    return withDB(db => new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(key);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error || new Error('Failed to get key from IndexedDB'));
        tx.onerror = () => reject(tx.error || new Error('Transaction error in get'));
        tx.onabort = () => reject(tx.error || new Error('Transaction aborted in get'));
    }));
}

/** Delete the entry stored under `key`. */
export async function remove(key: string): Promise<void> {
    return withDB(db => new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(key);
        if (key.startsWith(SESSION_KEY)) {
            tx.objectStore(STORE_NAME).delete(draftFilesKey(key));
            storedDraftFiles.delete(key);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error || new Error('Failed to remove key from IndexedDB'));
        tx.onabort = () => reject(tx.error || new Error('Transaction aborted in remove'));
    }));
}

/** Return every session record, with its draft files. */
export async function getAllSessions<T>(): Promise<T[]> {
    return withDB(db => new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = store.getAll(keysWithPrefix(SESSION_KEY));
        req.onsuccess = () => {
            const sessions: any[] = req.result;
            // Resolved by the last request, not by the end of the transaction: at startup that
            // waits for the messages, which are read at the same time
            let last: IDBRequest | null = null;
            for (const session of sessions) {
                const key = SESSION_KEY + session?.id;
                storedDraftFiles.delete(key); // a worker or another tab may have changed them
                if (!session?.draftFiles) continue;
                const files = last = store.get(draftFilesKey(key));
                files.addEventListener('success', () => {
                    delete session.draftFiles;
                    if (!files.result) return;
                    session.draftAttachments = files.result;
                    storedDraftFiles.set(key, plainCopy(files.result));
                });
            }
            if (last) last.addEventListener('success', () => resolve(sessions));
            else resolve(sessions);
        };
        tx.onerror = () => reject(tx.error || new Error('Transaction error in getAllSessions'));
        tx.onabort = () => reject(tx.error || new Error('Transaction aborted in getAllSessions'));
    }));
}

// --- messages store ---

/** Return every message in the `messages` store across all sessions. */
export async function getAllMessages(): Promise<any[]> {
    return withDB(db => new Promise((resolve, reject) => {
        const tx = db.transaction(MSG_STORE_NAME, 'readonly');
        const req = tx.objectStore(MSG_STORE_NAME).getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => reject(req.error || new Error('Failed to getAllMessages'));
        tx.onerror = () => reject(tx.error || new Error('Transaction error in getAllMessages'));
        tx.onabort = () => reject(tx.error || new Error('Transaction aborted in getAllMessages'));
    }));
}

/** Clear all sessions (session_* keys in keyval store) and all messages from IndexedDB. */
export async function clearAllChatData(): Promise<void> {
    return withDB(db => new Promise((resolve, reject) => {
        const tx = db.transaction([STORE_NAME, MSG_STORE_NAME], 'readwrite');
        const keyvalStore = tx.objectStore(STORE_NAME);
        const msgStore = tx.objectStore(MSG_STORE_NAME);

        const req = keyvalStore.openCursor();
        req.onsuccess = (e: any) => {
            const cursor = e.target.result;
            if (cursor) {
                if (typeof cursor.key === 'string' &&
                    (cursor.key.startsWith(SESSION_KEY) || cursor.key.startsWith(DRAFT_FILES_KEY))) {
                    cursor.delete();
                }
                cursor.continue();
            }
        };

        msgStore.clear();
        tx.oncomplete = () => { storedDraftFiles.clear(); announceChange({ all: true }); resolve(); };
        tx.onerror = () => reject(tx.error || new Error('Transaction error in clearAllChatData'));
        tx.onabort = () => reject(tx.error || new Error('Transaction aborted in clearAllChatData'));
    }));
}

/** Insert or update a single message (proxies stripped before write). */
export async function putMessage(msg: any): Promise<void> {
    if (isTemporarySession(msg?.sessionId)) {
        putTemporaryMessage(msg);
        return;
    }
    const cleanMsg = plainCopy(msg); // without Vue proxies, as it is at this moment
    return withDB(db => new Promise((resolve, reject) => {
        const tx = db.transaction(MSG_STORE_NAME, 'readwrite');
        tx.objectStore(MSG_STORE_NAME).put(cleanMsg);
        tx.oncomplete = () => { announceChange({ sessions: [msg.sessionId] }); resolve(); };
        tx.onerror = () => reject(tx.error || new Error('Failed to put message in IndexedDB'));
        tx.onabort = () => reject(tx.error || new Error('Transaction aborted in putMessage'));
    }));
}

/** Get one message by id (not for temporary chats). */
export async function getMessage(messageId: string): Promise<any | undefined> {
    return withDB(db => new Promise((resolve, reject) => {
        const req = db.transaction(MSG_STORE_NAME, 'readonly').objectStore(MSG_STORE_NAME).get(messageId);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error || new Error('Failed to get message from IndexedDB'));
    }));
}

// A chat the user is about to open (see prefetchMessages); dropped on any write
let prefetched: { sessionId: string; messages: Promise<any[]> } | null = null;
onDbChange(() => { prefetched = null; });

/** Start reading a chat that is likely to be opened next. The next
 *  {@link getMessagesBySession} for it takes over the result. */
export function prefetchMessages(sessionId: string): Promise<any[]> {
    if (prefetched?.sessionId === sessionId) return prefetched.messages;
    const entry = { sessionId, messages: getMessagesBySession(sessionId) };
    const drop = () => { if (prefetched === entry) prefetched = null; };
    prefetched = entry;
    entry.messages.catch(drop);
    setTimeout(drop, 5000);
    return entry.messages;
}

/** Get all messages for a session via the `sessionId` index, sorted by timestamp
 *  (IndexedDB doesn't guarantee insertion order). */
export async function getMessagesBySession(sessionId: string): Promise<any[]> {
    if (isTemporarySession(sessionId)) return getTemporaryMessages(sessionId);
    if (prefetched?.sessionId === sessionId) {
        const { messages } = prefetched;
        prefetched = null; // handed over: the caller may modify the objects
        return messages;
    }
    return withDB(db => new Promise((resolve, reject) => {
        const tx = db.transaction(MSG_STORE_NAME, 'readonly');
        const store = tx.objectStore(MSG_STORE_NAME);
        const index = store.index('sessionId');
        const req = index.getAll(IDBKeyRange.only(sessionId));

        req.onsuccess = () => {
            // Sort by timestamp, since IndexedDB doesn't guarantee order
            const msgs = (req.result || []).sort((a: any, b: any) => a.timestamp - b.timestamp);
            resolve(msgs);
        };
        req.onerror = () => reject(req.error || new Error('Failed to get messages by session'));
        tx.onerror = () => reject(tx.error || new Error('Transaction error in getMessagesBySession'));
        tx.onabort = () => reject(tx.error || new Error('Transaction aborted in getMessagesBySession'));
    }));
}

// --- bulk operations: one transaction instead of N round-trips ---

// Handing a value to IndexedDB copies it on this thread. Long lists of messages with
// photos are therefore handed over in portions, with other work possible in between.
const PORTION_CHARS = 8_000_000;
const contentChars = (msg: any): number =>
    (msg.attachments || []).reduce((sum: number, a: any) => sum + (a.content?.length || 0) + (a.originalContent?.length || 0), 0);

/** Insert/update many messages in a single transaction. */
export async function putMessagesBulk(messages: any[]): Promise<void> {
    const persistent = messages.filter(msg => {
        if (!isTemporarySession(msg?.sessionId)) return true;
        putTemporaryMessage(msg);
        return false;
    });
    if (persistent.length === 0) return;
    const clean = persistent.map(msg => plainCopy(msg));
    return withDB(db => new Promise((resolve, reject) => {
        const tx = db.transaction(MSG_STORE_NAME, 'readwrite');
        const store = tx.objectStore(MSG_STORE_NAME);
        let next = 0;
        const putPortion = () => {
            let chars = 0;
            let last: IDBRequest | null = null;
            while (next < clean.length && chars < PORTION_CHARS) {
                chars += contentChars(clean[next]);
                last = store.put(clean[next++]);
            }
            // The transaction stays open as long as each portion follows from the previous one
            if (last && next < clean.length) last.onsuccess = putPortion;
        };
        putPortion();
        tx.oncomplete = () => { announceChange({ sessions: [...new Set(persistent.map(msg => msg.sessionId))] }); resolve(); };
        tx.onerror = () => reject(tx.error || new Error('Transaction error in putMessagesBulk'));
        tx.onabort = () => reject(tx.error || new Error('Transaction aborted in putMessagesBulk'));
    }));
}

/** Delete many messages by id in a single transaction. */
export async function deleteMessagesBulk(messageIds: string[]): Promise<void> {
    messageIds.forEach(deleteTemporaryMessage);
    return withDB(db => new Promise((resolve, reject) => {
        const tx = db.transaction(MSG_STORE_NAME, 'readwrite');
        const store = tx.objectStore(MSG_STORE_NAME);
        messageIds.forEach(id => store.delete(id));
        tx.oncomplete = () => { announceChange({ deletedMessages: messageIds }); resolve(); };
        tx.onerror = () => reject(tx.error || new Error('Transaction error in deleteMessagesBulk'));
        tx.onabort = () => reject(tx.error || new Error('Transaction aborted in deleteMessagesBulk'));
    }));
}

/** Delete a single message by id. */
export async function deleteMessage(messageId: string): Promise<void> {
    deleteTemporaryMessage(messageId);
    return withDB(db => new Promise((resolve, reject) => {
        const tx = db.transaction(MSG_STORE_NAME, 'readwrite');
        tx.objectStore(MSG_STORE_NAME).delete(messageId);
        tx.oncomplete = () => { announceChange({ deletedMessages: [messageId] }); resolve(); };
        tx.onerror = () => reject(tx.error || new Error('Failed to delete message'));
        tx.onabort = () => reject(tx.error || new Error('Transaction aborted in deleteMessage'));
    }));
}

/** Delete every message belonging to a session (used when a chat is deleted),
 *  walking the `sessionId` index with a cursor. */
export async function deleteMessagesBySession(sessionId: string): Promise<void> {
    if (isTemporarySession(sessionId)) {
        clearTemporaryMessages(sessionId);
        return;
    }
    return withDB(db => new Promise((resolve, reject) => {
        const tx = db.transaction(MSG_STORE_NAME, 'readwrite');
        const store = tx.objectStore(MSG_STORE_NAME);
        const index = store.index('sessionId');
        const req = index.openCursor(IDBKeyRange.only(sessionId));

        req.onsuccess = (e: any) => {
            const cursor = e.target.result;
            if (cursor) {
                cursor.delete();
                cursor.continue();
            } else {
                announceChange({ sessions: [sessionId] });
                resolve(); // Done
            }
        };
        req.onerror = () => reject(req.error || new Error('Cursor error in deleteMessagesBySession'));
        tx.onerror = () => reject(tx.error || new Error('Transaction error in deleteMessagesBySession'));
        tx.onabort = () => reject(tx.error || new Error('Transaction aborted in deleteMessagesBySession'));
    }));
}

/** Store a chat from a backup, optionally in place of the messages it has now. */
export async function restoreChat(session: any, messages: any[], replaceMessages: boolean): Promise<void> {
    const { messages: _legacy, ...record } = session;
    storedDraftFiles.delete(SESSION_KEY + session.id); // write them in any case
    await set(SESSION_KEY + session.id, record);
    if (replaceMessages) await deleteMessagesBySession(session.id);
    await putMessagesBulk(messages.map(msg => ({ ...msg, sessionId: session.id })));
}

/** Full-scan search across all messages, matching `query` (case-insensitive) in the
 *  message text or thought, newest first. Used by the global session search. */
export async function searchMessages(query: string): Promise<any[]> {
    return withDB(db => new Promise((resolve, reject) => {
        const tx = db.transaction(MSG_STORE_NAME, 'readonly');
        const store = tx.objectStore(MSG_STORE_NAME);
        const req = store.openCursor();
        const results: any[] =[];
        const q = query.toLowerCase();

        req.onsuccess = (e: any) => {
            const cursor = e.target.result;
            if (cursor) {
                const msg = cursor.value;
                // Match against the message text or the model's thought
                if ((msg.text && msg.text.toLowerCase().includes(q)) ||
                    (msg.thought && msg.thought.toLowerCase().includes(q))) {
                    results.push(msg);
                }
                cursor.continue();
            } else {
                // Sort newest first
                resolve(results.sort((a, b) => b.timestamp - a.timestamp));
            }
        };
        req.onerror = () => reject(req.error || new Error('Cursor error in searchMessages'));
        tx.onerror = () => reject(tx.error || new Error('Transaction error in searchMessages'));
        tx.onabort = () => reject(tx.error || new Error('Transaction aborted in searchMessages'));
    }));
}