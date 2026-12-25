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
// reactivity proxies are stripped (`JSON.parse(JSON.stringify(...))`) before every
// write because IndexedDB's structured clone can't serialize them.

import {
    isTemporarySession, putTemporaryMessage, getTemporaryMessages,
    deleteTemporaryMessage, clearTemporaryMessages
} from './temporaryChats';
import { announceChange, onDbChange } from './dbChanges';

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

/** Put a value under `key` in the `keyval` store (strips Vue reactivity proxies before write). */
export async function set(key: string, val: any): Promise<void> {
    if (isTemporarySessionKey(key)) return;
    return withDB(db => new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const cleanVal = val === undefined ? undefined : JSON.parse(JSON.stringify(val));
        tx.objectStore(STORE_NAME).put(cleanVal, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error || new Error('Failed to set key in IndexedDB'));
        tx.onabort = () => reject(tx.error || new Error('Transaction aborted in set'));
    }));
}

/** Put many values in one transaction (temporary-session keys are skipped). */
export async function setMany(entries: Array<[string, any]>): Promise<void> {
    const persistent = entries.filter(([key]) => !isTemporarySessionKey(key));
    if (persistent.length === 0) return;
    return withDB(db => new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        persistent.forEach(([key, val]) => store.put(JSON.parse(JSON.stringify(val)), key));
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
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error || new Error('Failed to remove key from IndexedDB'));
        tx.onabort = () => reject(tx.error || new Error('Transaction aborted in remove'));
    }));
}

/** Return every value in the `keyval` store (used to load all sessions). */
export async function getAll<T>(): Promise<T[]> {
    return withDB(db => new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).getAll();
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error || new Error('Failed to getAll from IndexedDB'));
        tx.onerror = () => reject(tx.error || new Error('Transaction error in getAll'));
        tx.onabort = () => reject(tx.error || new Error('Transaction aborted in getAll'));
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
                if (typeof cursor.key === 'string' && cursor.key.startsWith('session_')) {
                    cursor.delete();
                }
                cursor.continue();
            }
        };

        msgStore.clear();
        tx.oncomplete = () => { announceChange({ all: true }); resolve(); };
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
    return withDB(db => new Promise((resolve, reject) => {
        const tx = db.transaction(MSG_STORE_NAME, 'readwrite');
        // Strip Vue proxies before writing
        const cleanMsg = JSON.parse(JSON.stringify(msg));
        tx.objectStore(MSG_STORE_NAME).put(cleanMsg);
        tx.oncomplete = () => { announceChange({ sessions: [msg.sessionId] }); resolve(); };
        tx.onerror = () => reject(tx.error || new Error('Failed to put message in IndexedDB'));
        tx.onabort = () => reject(tx.error || new Error('Transaction aborted in putMessage'));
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

/** Insert/update many messages in a single transaction. */
export async function putMessagesBulk(messages: any[]): Promise<void> {
    const persistent = messages.filter(msg => {
        if (!isTemporarySession(msg?.sessionId)) return true;
        putTemporaryMessage(msg);
        return false;
    });
    if (persistent.length === 0) return;
    return withDB(db => new Promise((resolve, reject) => {
        const tx = db.transaction(MSG_STORE_NAME, 'readwrite');
        const store = tx.objectStore(MSG_STORE_NAME);
        // Add all messages within a single transaction
        persistent.forEach(msg => store.put(JSON.parse(JSON.stringify(msg))));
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