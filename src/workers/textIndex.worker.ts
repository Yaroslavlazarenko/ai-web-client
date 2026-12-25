// src/workers/textIndex.worker.ts
//
// Text index over all stored messages, kept off the main thread. Messages carry their
// attachments, so reading them all means hundreds of megabytes for a long-time user, while
// the searchable text is only a few. The index lives in memory for as long as the page does;
// it is built per chat, newest chat first, and a search reports what it has while the rest
// is still being read. Writes made by any tab arrive over a BroadcastChannel (see
// utils/dbChanges.ts) and mark the affected chats for re-reading.
import { DB_CHANGES_CHANNEL, type DbChange } from '../utils/dbChanges';
import type { IndexedArtifact, IndexRequest, IndexResponse, MessageHit } from '../utils/textIndex';

interface IndexedMessage {
    hit: MessageHit;
    haystack: string; // lower-cased text and thoughts
    artifacts: IndexedArtifact[];
}

const ARTIFACT = /```html:artifact\s+title="([^"]+)"\s*\n([\s\S]*?)```/g;
const PARTIAL_RESULTS_EVERY = 150; // ms
const READS_IN_FLIGHT = 4;

const chats = new Map<string, IndexedMessage[]>();
const stale = new Set<string>();
let everythingStale = true;

const request = <T>(req: IDBRequest<T>) => new Promise<T>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
});

let dbPromise: Promise<IDBDatabase> | null = null;
function openDb(): Promise<IDBDatabase> {
    return dbPromise ??= request(indexedDB.open('gemini-db')).then(db => {
        db.onversionchange = () => { db.close(); dbPromise = null; };
        db.onclose = () => { dbPromise = null; };
        return db;
    }, err => { dbPromise = null; throw err; });
}

async function readChat(id: string) {
    const db = await openDb();
    stale.delete(id); // before reading: a write that arrives meanwhile marks it again
    const messages = await request<any[]>(db.transaction('messages').objectStore('messages').index('sessionId').getAll(id));
    if (messages.length === 0) {
        chats.delete(id);
        return;
    }
    chats.set(id, messages.map(m => ({
        hit: { id: m.id, sessionId: m.sessionId, role: m.role, timestamp: m.timestamp, snippet: (m.text || '').substring(0, 100) },
        haystack: `${m.text || ''}\n${m.thought || ''}`.toLowerCase(),
        artifacts: m.role === 'model' && m.text?.includes('```html:artifact')
            ? [...m.text.matchAll(ARTIFACT)].map(([, title, code]) => ({ title, code: code.trim(), sessionId: m.sessionId, messageId: m.id, timestamp: m.timestamp }))
            : []
    })));
}

/** Bring the index up to date, chat by chat; every caller shares the same run. */
let updating: Promise<void> | null = null;
function update(): Promise<void> {
    return updating ??= (async () => {
        if (everythingStale) {
            everythingStale = false;
            const db = await openDb();
            const sessions = (await request<any[]>(db.transaction('keyval').objectStore('keyval').getAll()))
                .filter(s => s?.id && s?.title)
                .sort((a, b) => (b.lastMessageAt || b.createdAt || 0) - (a.lastMessageAt || a.createdAt || 0));
            const known = new Set(sessions.map(s => s.id));
            for (const id of chats.keys()) if (!known.has(id)) chats.delete(id);
            sessions.forEach(s => { stale.delete(s.id); stale.add(s.id); });
        }
        const queue = stale.values(); // a live iterator: chats marked meanwhile are included
        await Promise.all(Array.from({ length: READS_IN_FLIGHT }, async () => {
            for (let next = queue.next(); !next.done; next = queue.next()) await readChat(next.value);
        }));
    })().catch(err => {
        everythingStale = true;
        throw err;
    }).finally(() => { updating = null; });
}

function onChange({ data }: MessageEvent<DbChange>) {
    if (data.all) everythingStale = true;
    data.sessions?.forEach(id => stale.add(id));
    if (data.deletedMessages) {
        const deleted = new Set(data.deletedMessages);
        for (const [id, messages] of chats) {
            if (messages.some(m => deleted.has(m.hit.id))) chats.set(id, messages.filter(m => !deleted.has(m.hit.id)));
        }
    }
}
new BroadcastChannel(DB_CHANGES_CHANNEL).onmessage = onChange;

const reply = (message: IndexResponse) => postMessage(message);
let latestSearch = 0;

function find(query: string): MessageHit[] {
    const hits: MessageHit[] = [];
    for (const messages of chats.values()) {
        for (const m of messages) if (m.haystack.includes(query)) hits.push(m.hit);
    }
    return hits.sort((a, b) => b.timestamp - a.timestamp);
}

/** Bring the index up to date and report in between; `report` returns false to stop waiting. */
async function whileUpdating(report: () => boolean | void) {
    let isUpdating = true;
    const updated = update().finally(() => { isUpdating = false; });
    while (isUpdating) {
        await Promise.race([updated, new Promise(r => setTimeout(r, PARTIAL_RESULTS_EVERY))]);
        if (isUpdating && report() === false) return;
    }
    await updated;
}

onmessage = async ({ data }: MessageEvent<IndexRequest>) => {
    try {
        if (data.type === 'warmup') {
            await update();
        } else if (data.type === 'artifacts') {
            const reported = new Set<string>();
            await whileUpdating(() => {
                const found: IndexedArtifact[] = [];
                for (const [id, messages] of chats) {
                    if (reported.has(id)) continue;
                    reported.add(id);
                    found.push(...messages.flatMap(m => m.artifacts));
                }
                if (found.length) reply({ id: data.id, done: false, artifacts: found });
            });
            reply({ id: data.id, done: true, artifacts: [...chats.values()].flatMap(ms => ms.flatMap(m => m.artifacts)) });
        } else {
            latestSearch = data.id;
            const query = data.query.toLowerCase();
            let shown = 0;
            await whileUpdating(() => {
                if (latestSearch !== data.id) return false;
                const hits = find(query);
                if (hits.length > shown) reply({ id: data.id, done: false, hits });
                shown = hits.length;
            });
            if (latestSearch !== data.id) return; // the user typed on
            reply({ id: data.id, done: true, hits: find(query) });
        }
    } catch (err: any) {
        reply({ id: data.id, done: true, error: err?.message || String(err) });
    }
};
