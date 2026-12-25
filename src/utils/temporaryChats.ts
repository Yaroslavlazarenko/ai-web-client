// src/utils/temporaryChats.ts
//
// In-memory storage for temporary (incognito) chats. A temporary session's id is
// registered here, and utils/db.ts consults this registry: writes for such a session
// (its `session_{id}` record and its messages) land in these maps instead of IndexedDB,
// and reads are served from them. Nothing here survives a page reload — by design.

import { plainCopy } from './plainCopy';

const temporarySessionIds = new Set<string>();
// sessionId -> (messageId -> message)
const temporaryMessages = new Map<string, Map<string, any>>();

const clone = <T>(val: T): T => plainCopy(val);

/** Mark a session as temporary so the db layer keeps it out of IndexedDB. */
export function registerTemporarySession(sessionId: string): void {
    temporarySessionIds.add(sessionId);
    if (!temporaryMessages.has(sessionId)) temporaryMessages.set(sessionId, new Map());
}

/** Drop a temporary session and all of its in-memory messages. */
export function forgetTemporarySession(sessionId: string): void {
    temporarySessionIds.delete(sessionId);
    temporaryMessages.delete(sessionId);
}

export function isTemporarySession(sessionId: string | null | undefined): boolean {
    return !!sessionId && temporarySessionIds.has(sessionId);
}

/** Store (insert/update) a message of a temporary session (proxies stripped, like a DB write). */
export function putTemporaryMessage(msg: any): void {
    let msgs = temporaryMessages.get(msg.sessionId);
    if (!msgs) {
        msgs = new Map();
        temporaryMessages.set(msg.sessionId, msgs);
    }
    msgs.set(msg.id, clone(msg));
}

/** Copies of a temporary session's messages, sorted by timestamp (same contract as the DB). */
export function getTemporaryMessages(sessionId: string): any[] {
    const msgs = temporaryMessages.get(sessionId);
    if (!msgs) return [];
    return Array.from(msgs.values()).map(clone).sort((a, b) => a.timestamp - b.timestamp);
}

/** Delete a message by id from whichever temporary session holds it (no-op otherwise). */
export function deleteTemporaryMessage(messageId: string): void {
    for (const msgs of temporaryMessages.values()) {
        if (msgs.delete(messageId)) return;
    }
}

/** Remove all messages of a temporary session but keep it registered. */
export function clearTemporaryMessages(sessionId: string): void {
    temporaryMessages.get(sessionId)?.clear();
}
