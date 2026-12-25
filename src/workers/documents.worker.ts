// src/workers/documents.worker.ts
//
// Reads attached documents off the main thread, see utils/documents.ts.
import { runDocumentTask, type DocumentTask } from '../utils/documents';

self.onmessage = async ({ data }: MessageEvent<{ id: number; task: DocumentTask }>) => {
    try {
        const result = await runDocumentTask(data.task);
        self.postMessage({ id: data.id, result }, { transfer: (result.parts || []).map(part => part.buffer) });
    } catch (err: any) {
        self.postMessage({ id: data.id, error: err?.message || String(err) });
    }
};
