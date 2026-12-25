// src/workers/backup.worker.ts
//
// The heavy part of a backup, one chat per task: read it from the database and compress it,
// or read it from an archive and store it. utils/backup.ts runs several of these at once.
// No chat stays in memory after its task.
import type { ChatSession } from '../types/chat';
import * as db from '../utils/db';
import { jsonParts } from '../utils/jsonBlob';
import { packFile, unpackFile, type PackedFile } from '../utils/zip';

export type BackupTask =
    | { action: 'pack'; name: string; session: ChatSession }
    /** Is the file a chat, and can it be read to the end? */
    | { action: 'check'; file: PackedFile }
    | { action: 'restore'; file: PackedFile; replaceMessages: boolean };

export interface BackupTaskResult {
    file?: PackedFile;
    session?: { id: string; title?: string };
    messageCount: number;
}

async function pack(name: string, session: ChatSession): Promise<BackupTaskResult> {
    const messages = await db.getMessagesBySession(session.id);
    return { file: await packFile(name, jsonParts({ session, messages })), messageCount: messages.length };
}

async function readChat(file: PackedFile) {
    const chat = await unpackFile(file).json().catch(() => null);
    if (!chat?.session?.id) return null;
    return { session: chat.session, messages: Array.isArray(chat.messages) ? chat.messages : [] };
}

async function check(file: PackedFile): Promise<BackupTaskResult> {
    const chat = await readChat(file);
    return {
        session: chat ? { id: chat.session.id, title: chat.session.title } : undefined,
        messageCount: chat?.messages.length || 0
    };
}

async function restore(file: PackedFile, replaceMessages: boolean): Promise<BackupTaskResult> {
    const chat = await readChat(file);
    if (!chat) throw new Error('The file can no longer be read');
    await db.restoreChat(chat.session, chat.messages, replaceMessages);
    return { messageCount: chat.messages.length };
}

self.onmessage = async ({ data }: MessageEvent<BackupTask>) => {
    try {
        const result = data.action === 'pack' ? await pack(data.name, data.session)
            : data.action === 'check' ? await check(data.file)
                : await restore(data.file, data.replaceMessages);
        const bytes = result.file?.data;
        self.postMessage(result, { transfer: bytes instanceof Uint8Array ? [bytes.buffer] : [] });
    } catch (err: any) {
        self.postMessage({ error: err?.message || String(err) });
    }
};
