// src/utils/db.ts
//
// IndexedDB persistence layer — the local source of truth for chat data. Two object
// stores in a v2 schema:
//   • `keyval`   — generic key/value (session metadata under `session_{id}`, config).
//   • `messages` — one record per message, keyed by `id` and indexed by `sessionId`.
//
// Multi-tab safety: `onblocked` warns the user when another tab pins the old schema,
// and `onversionchange` closes this connection when a sibling tab upgrades. Vue
// reactivity proxies are stripped (`JSON.parse(JSON.stringify(...))`) before every
// write because IndexedDB's structured clone can't serialize them.

const DB_NAME = 'gemini-db';
const STORE_NAME = 'keyval'; // sessions and config (key-value)
const MSG_STORE_NAME = 'messages'; // one record per message
const VERSION = 2; // bumped for the messages-store migration

let dbPromise: Promise<IDBDatabase> | null = null;

/** Open (once) and memoize the IndexedDB connection, running schema migrations in
 *  `onupgradeneeded` and handling block/version-change events. */
function getDB(): Promise<IDBDatabase> {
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

            resolve(db);
        };

        request.onerror = () => {
            dbPromise = null;
            reject(request.error);
        };
    });

    return dbPromise;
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
    const db = await getDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const cleanVal = val === undefined ? undefined : JSON.parse(JSON.stringify(val));
        tx.objectStore(STORE_NAME).put(cleanVal, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
    });
}

/** Get the value stored under `key`, or `undefined` if absent. */
export async function get<T>(key: string): Promise<T | undefined> {
    const db = await getDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(key);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
}

/** Delete the entry stored under `key`. */
export async function remove(key: string): Promise<void> {
    const db = await getDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
    });
}

/** Return every value in the `keyval` store (used to load all sessions). */
export async function getAll<T>(): Promise<T[]> {
    const db = await getDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).getAll();
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
}

// --- messages store ---

/** Return every message in the `messages` store across all sessions. */
export async function getAllMessages(): Promise<any[]> {
    const db = await getDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(MSG_STORE_NAME, 'readonly');
        const req = tx.objectStore(MSG_STORE_NAME).getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => reject(req.error);
    });
}

/** Clear all sessions (session_* keys in keyval store) and all messages from IndexedDB. */
export async function clearAllChatData(): Promise<void> {
    const db = await getDB();
    return new Promise((resolve, reject) => {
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
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
    });
}

/** Insert or update a single message (proxies stripped before write). */
export async function putMessage(msg: any): Promise<void> {
    const db = await getDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(MSG_STORE_NAME, 'readwrite');
        // Strip Vue proxies before writing
        const cleanMsg = JSON.parse(JSON.stringify(msg));
        tx.objectStore(MSG_STORE_NAME).put(cleanMsg);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
    });
}

/** Get all messages for a session via the `sessionId` index, sorted by timestamp
 *  (IndexedDB doesn't guarantee insertion order). */
export async function getMessagesBySession(sessionId: string): Promise<any[]> {
    const db = await getDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(MSG_STORE_NAME, 'readonly');
        const store = tx.objectStore(MSG_STORE_NAME);
        const index = store.index('sessionId');
        const req = index.getAll(IDBKeyRange.only(sessionId));

        req.onsuccess = () => {
            // Sort by timestamp, since IndexedDB doesn't guarantee order
            const msgs = req.result.sort((a, b) => a.timestamp - b.timestamp);
            resolve(msgs);
        };
        req.onerror = () => reject(req.error);
    });
}

// --- bulk operations: one transaction instead of N round-trips ---

/** Insert/update many messages in a single transaction. */
export async function putMessagesBulk(messages: any[]): Promise<void> {
    const db = await getDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(MSG_STORE_NAME, 'readwrite');
        const store = tx.objectStore(MSG_STORE_NAME);
        // Add all messages within a single transaction
        messages.forEach(msg => store.put(JSON.parse(JSON.stringify(msg))));
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
    });
}

/** Delete many messages by id in a single transaction. */
export async function deleteMessagesBulk(messageIds: string[]): Promise<void> {
    const db = await getDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(MSG_STORE_NAME, 'readwrite');
        const store = tx.objectStore(MSG_STORE_NAME);
        messageIds.forEach(id => store.delete(id));
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
    });
}

/** Delete a single message by id. */
export async function deleteMessage(messageId: string): Promise<void> {
    const db = await getDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(MSG_STORE_NAME, 'readwrite');
        tx.objectStore(MSG_STORE_NAME).delete(messageId);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
    });
}

/** Delete every message belonging to a session (used when a chat is deleted),
 *  walking the `sessionId` index with a cursor. */
export async function deleteMessagesBySession(sessionId: string): Promise<void> {
    const db = await getDB();
    return new Promise((resolve, reject) => {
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
                resolve(); // Done
            }
        };
        req.onerror = () => reject(tx.error);
    });
}

/** Full-scan search across all messages, matching `query` (case-insensitive) in the
 *  message text or thought, newest first. Used by the global session search. */
export async function searchMessages(query: string): Promise<any[]> {
    const db = await getDB();
    return new Promise((resolve, reject) => {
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
        req.onerror = () => reject(tx.error);
    });
}