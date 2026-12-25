// src/utils/textIndex.ts
//
// Client of the text index worker (workers/textIndex.worker.ts): full-text search over all
// chats and the list of artifacts, without reading the database on the main thread.
import { searchMessages } from './db';

/** What a search result list needs to know about a message. */
export interface MessageHit {
    id: string;
    sessionId: string;
    role: string;
    timestamp: number;
    snippet: string;
}

export interface IndexedArtifact {
    title: string;
    code: string;
    sessionId: string;
    messageId: string;
    timestamp: number;
}

export type IndexRequest = { id: number } & ({ type: 'warmup' } | { type: 'artifacts' } | { type: 'search'; query: string });
export interface IndexResponse {
    id: number;
    done: boolean;
    hits?: MessageHit[];
    artifacts?: IndexedArtifact[];
    error?: string;
}

type Outgoing = { type: 'warmup' } | { type: 'artifacts' } | { type: 'search'; query: string };

let worker: Worker | null = null;
let lastId = 0;
let lastSearchId = 0;
const pending = new Map<number, { onPart?: (r: IndexResponse) => void; resolve: (r: IndexResponse) => void; reject: (e: Error) => void }>();

function getWorker(): Worker {
    if (worker) return worker;
    const created = new Worker(new URL('../workers/textIndex.worker.ts', import.meta.url), { type: 'module' });
    created.onmessage = ({ data }: MessageEvent<IndexResponse>) => {
        const request = pending.get(data.id);
        if (!request) return;
        if (!data.done) return request.onPart?.(data);
        pending.delete(data.id);
        if (data.error) request.reject(new Error(data.error));
        else request.resolve(data);
    };
    created.onerror = () => {
        worker = null;
        pending.forEach(request => request.reject(new Error('Text index worker failed')));
        pending.clear();
    };
    return worker = created;
}

function ask(message: Outgoing, onPart?: (r: IndexResponse) => void): Promise<IndexResponse> {
    return new Promise((resolve, reject) => {
        const id = ++lastId;
        if (message.type === 'search') {
            pending.delete(lastSearchId); // the worker drops an unfinished search for a newer one
            lastSearchId = id;
        }
        pending.set(id, { onPart, resolve, reject });
        getWorker().postMessage({ ...message, id });
    });
}

/** Start building the index; call when a search is likely to follow. */
export function warmUpTextIndex() {
    try {
        getWorker().postMessage({ type: 'warmup', id: 0 });
    } catch {
        // no worker support: search falls back to reading the database directly
    }
}

/** Messages containing `query` (case-insensitive), newest first. `onPart` receives what has
 *  been found so far while the index is still being built. */
export async function searchAllMessages(query: string, onPart?: (hits: MessageHit[]) => void): Promise<MessageHit[]> {
    try {
        return (await ask({ type: 'search', query }, r => onPart?.(r.hits || []))).hits || [];
    } catch (err) {
        console.warn('Text index unavailable, searching the database directly:', err);
        return (await searchMessages(query)).map(m => ({
            id: m.id, sessionId: m.sessionId, role: m.role, timestamp: m.timestamp, snippet: (m.text || '').substring(0, 100)
        }));
    }
}

/** Every artifact. `onPart` receives the ones found since its last call, newest chats first. */
export async function listAllArtifacts(onPart?: (artifacts: IndexedArtifact[]) => void): Promise<IndexedArtifact[]> {
    return (await ask({ type: 'artifacts' }, r => onPart?.(r.artifacts || []))).artifacts || [];
}
