// src/utils/documentReader.ts
//
// Client of the document worker (workers/documents.worker.ts). The worker lives for as long
// as documents keep coming: ending it gives back the memory a large file took to read.
import type { DocumentResult, DocumentTask } from './documents';

const IDLE_LIFETIME = 20_000; // ms

let worker: Worker | null = null;
let idleTimer: ReturnType<typeof setTimeout> | undefined;
let lastId = 0;
const pending = new Map<number, { resolve: (r: DocumentResult) => void; reject: (e: Error) => void }>();

/** The worker itself did not work, as opposed to a document that cannot be read. */
class WorkerFailure extends Error {}

function getWorker(): Worker {
    if (worker) return worker;
    const created = new Worker(new URL('../workers/documents.worker.ts', import.meta.url), { type: 'module' });
    created.onmessage = ({ data }: MessageEvent<{ id: number; result?: DocumentResult; error?: string }>) => {
        const request = pending.get(data.id);
        pending.delete(data.id);
        if (data.result) request?.resolve(data.result);
        else request?.reject(new Error(data.error));
        if (pending.size === 0) idleTimer = setTimeout(stop, IDLE_LIFETIME);
    };
    created.onerror = () => {
        stop();
        pending.forEach(request => request.reject(new WorkerFailure('Document worker failed')));
        pending.clear();
    };
    return worker = created;
}

function stop() {
    worker?.terminate();
    worker = null;
}

export async function readDocument(task: DocumentTask): Promise<DocumentResult> {
    try {
        return await new Promise((resolve, reject) => {
            const id = ++lastId;
            clearTimeout(idleTimer);
            pending.set(id, { resolve, reject });
            try {
                getWorker().postMessage({ id, task });
            } catch (err) {
                pending.delete(id);
                reject(new WorkerFailure(String(err)));
            }
        });
    } catch (err) {
        if (!(err instanceof WorkerFailure)) throw err;
        console.warn('Reading the document on the main thread:', err);
        return (await import('./documents')).runDocumentTask(task);
    }
}
