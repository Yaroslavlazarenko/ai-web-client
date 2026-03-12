const DB_NAME = 'gemini-db';
const STORE_NAME = 'keyval'; // Для сессий и конфигов
const MSG_STORE_NAME = 'messages'; // НОВОЕ: Для сообщений
const VERSION = 2; // Увеличили версию для миграции

let dbPromise: Promise<IDBDatabase> | null = null;

function getDB(): Promise<IDBDatabase> {
    if (dbPromise) return dbPromise;

    dbPromise = new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, VERSION);

        // ОБРАБОТКА БЛОКИРОВКИ: Если другая вкладка держит старую версию
        request.onblocked = () => {
            alert("Обновление базы данных заблокировано. Пожалуйста, закройте другие вкладки этого приложения и обновите страницу.");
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

            // Если в соседней вкладке произошло обновление БД, закрываем текущее соединение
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

export async function requestPersistentStorage() {
    if (navigator.storage && navigator.storage.persist) {
        const isPersisted = await navigator.storage.persisted();
        if (!isPersisted) await navigator.storage.persist();
    }
}

// --- МЕТОДЫ ДЛЯ СЕССИЙ И КОНФИГА (key-value) ---
export async function set(key: string, val: any): Promise<void> {
    const db = await getDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(val, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
    });
}

export async function get<T>(key: string): Promise<T | undefined> {
    const db = await getDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(key);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
}

export async function remove(key: string): Promise<void> {
    const db = await getDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
    });
}

export async function getAll<T>(): Promise<T[]> {
    const db = await getDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).getAll();
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
}

// --- НОВЫЕ МЕТОДЫ ДЛЯ ОТДЕЛЬНЫХ СООБЩЕНИЙ ---

// Сохранить или обновить одно сообщение
export async function putMessage(msg: any): Promise<void> {
    const db = await getDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(MSG_STORE_NAME, 'readwrite');
        // Очищаем от Vue Proxies перед записью
        const cleanMsg = JSON.parse(JSON.stringify(msg));
        tx.objectStore(MSG_STORE_NAME).put(cleanMsg);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
    });
}

// Получить все сообщения конкретной сессии
export async function getMessagesBySession(sessionId: string): Promise<any[]> {
    const db = await getDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(MSG_STORE_NAME, 'readonly');
        const store = tx.objectStore(MSG_STORE_NAME);
        const index = store.index('sessionId');
        const req = index.getAll(IDBKeyRange.only(sessionId));

        req.onsuccess = () => {
            // Сортируем по времени, так как IndexedDB не гарантирует порядок
            const msgs = req.result.sort((a, b) => a.timestamp - b.timestamp);
            resolve(msgs);
        };
        req.onerror = () => reject(req.error);
    });
}

// --- ИСПРАВЛЕНИЕ 3: Массовые операции (Одна транзакция вместо цикла) ---
export async function putMessagesBulk(messages: any[]): Promise<void> {
    const db = await getDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(MSG_STORE_NAME, 'readwrite');
        const store = tx.objectStore(MSG_STORE_NAME);
        // Добавляем все сообщения внутри одной транзакции
        messages.forEach(msg => store.put(JSON.parse(JSON.stringify(msg))));
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
    });
}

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

// Удалить одно сообщение
export async function deleteMessage(messageId: string): Promise<void> {
    const db = await getDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(MSG_STORE_NAME, 'readwrite');
        tx.objectStore(MSG_STORE_NAME).delete(messageId);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
    });
}

// Удалить все сообщения сессии (при удалении чата)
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
                resolve(); // Завершили
            }
        };
        req.onerror = () => reject(tx.error);
    });
}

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
                // Ищем совпадения в тексте пользователя или ответе модели
                if ((msg.text && msg.text.toLowerCase().includes(q)) ||
                    (msg.thought && msg.thought.toLowerCase().includes(q))) {
                    results.push(msg);
                }
                cursor.continue();
            } else {
                // Сортируем: сначала новые
                resolve(results.sort((a, b) => b.timestamp - a.timestamp));
            }
        };
        req.onerror = () => reject(tx.error);
    });
}