// src/utils/dbChanges.ts
//
// Announces writes to the message store, so that anything derived from it (the text index,
// prefetched chats, other tabs) knows what is out of date.
export const DB_CHANGES_CHANNEL = 'gemini-db-changes';

export interface DbChange {
    /** Chats whose messages were added, changed or removed. */
    sessions?: string[];
    deletedMessages?: string[];
    /** Anything may have changed (import, wipe). */
    all?: boolean;
}

const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(DB_CHANGES_CHANNEL);
const listeners = new Set<(change: DbChange) => void>();

if (channel) channel.onmessage = e => listeners.forEach(listener => listener(e.data));

export function announceChange(change: DbChange) {
    listeners.forEach(listener => listener(change));
    channel?.postMessage(change);
}

/** Changes made by this tab and by the others. */
export function onDbChange(listener: (change: DbChange) => void) {
    listeners.add(listener);
}
