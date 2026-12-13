/**
 * SyncEngine Service
 *
 * Provides pure, deterministic functions for:
 * 1. Monotonic version conflict resolution.
 * 2. Non-destructive message merging (merge by UUID).
 * 3. Compact metadata serialization into Google Drive appProperties.
 */

import type { ChatSession, Message } from '../types/chat';

export interface RemoteChatFile {
    id: string;
    name?: string;
    modifiedTime: string;
    appProperties?: Record<string, string>;
}

export interface ParsedAppProperties {
    version: number;
    lastMessageAt: number;
    messageCount: number;
    categoryId?: string;
    model?: string;
}

/**
 * Safely parse Drive appProperties into typed values.
 */
export function parseRemoteAppProperties(appProps?: Record<string, string>): ParsedAppProperties {
    if (!appProps || typeof appProps !== 'object') {
        return {
            version: 0,
            lastMessageAt: 0,
            messageCount: 0
        };
    }

    return {
        version: Number(appProps.version) || 0,
        lastMessageAt: Number(appProps.lastMessageAt) || 0,
        messageCount: Number(appProps.messageCount) || 0,
        categoryId: appProps.categoryId || undefined,
        model: appProps.model || undefined
    };
}

/**
 * Serialize local session metadata into compact Google Drive appProperties.
 * This metadata is returned in single-request file listings without downloading JSON bodies.
 */
export function serializeSessionAppProperties(
    session: ChatSession,
    messageCount: number = 0
): Record<string, string> {
    const props: Record<string, string> = {
        categoryId: session.categoryId ? String(session.categoryId) : '',
        version: String(session.version || 1),
        lastMessageAt: String(session.lastMessageAt || Date.now()),
        messageCount: String(messageCount)
    };

    if (session.model) {
        props.model = session.model;
    }

    return props;
}

/**
 * Determine whether a remote Drive file should be downloaded.
 * Uses monotonic version counters when available, with timestamp/count safeguards
 * so parallel edits across devices converge via non-destructive merge.
 */
export function shouldDownloadRemoteFile(
    localSession: ChatSession | undefined,
    remoteFile: RemoteChatFile
): boolean {
    // If not present locally, must download
    if (!localSession) {
        return true;
    }

    const remoteProps = parseRemoteAppProperties(remoteFile.appProperties);
    const localVersion = localSession.version || 0;
    const remoteTime = new Date(remoteFile.modifiedTime).getTime() || 0;

    // 1. Version-based comparison (preferred)
    if (remoteProps.version > 0 && localVersion > 0) {
        if (remoteProps.version > localVersion) {
            return true;
        }
        // Equal versions can still diverge if two devices edited independently offline
        if (remoteProps.version === localVersion) {
            if (remoteProps.lastMessageAt > (localSession.lastMessageAt || 0)) {
                return true;
            }
            if (remoteProps.messageCount > 0 && remoteProps.messageCount !== (localSession.messageCount || 0)) {
                return true;
            }
            if (remoteTime > (localSession.driveModifiedTime || 0) + 10000) {
                return true;
            }
        }
        return false;
    }

    // 2. Fallback for legacy files or missing version metadata
    const localLatestTime = Math.max(localSession.driveModifiedTime || 0, localSession.lastMessageAt || 0);

    // Only download if remote is strictly newer than local activity
    if (remoteTime > localLatestTime) {
        if (!localSession.isCloudSynced && (localSession.lastMessageAt || 0) >= remoteTime) {
            return false;
        }
        return true;
    }

    return false;
}

/** Whether a session has local edits not yet pushed to Google Drive. */
export function hasUnsyncedLocalChanges(session: ChatSession): boolean {
    if (session.isTemporary) return false;
    if (!session.driveFileId) return (session.messageCount || 0) > 0;
    if (!session.isCloudSynced) return true;
    return (session.version || 1) > (session.driveVersion || 0);
}

/**
 * Merge two sets of messages non-destructively by unique message ID.
 * - If a message exists in both, selects the most complete / latest one.
 * - Preserves all local-only messages (e.g. un-synced edits or offline additions).
 * - Preserves all remote-only messages.
 * - Sorts the result chronologically by timestamp.
 */
export function mergeMessagesById(localMessages: Message[], remoteMessages: Message[]): Message[] {
    if (!localMessages || localMessages.length === 0) {
        return remoteMessages ? [...remoteMessages].sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0)) : [];
    }
    if (!remoteMessages || remoteMessages.length === 0) {
        return [...localMessages].sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
    }

    const messageMap = new Map<string, Message>();

    // 1. Add remote messages first
    for (const remoteMsg of remoteMessages) {
        if (remoteMsg && remoteMsg.id) {
            messageMap.set(remoteMsg.id, remoteMsg);
        }
    }

    // 2. Merge local messages
    for (const localMsg of localMessages) {
        if (!localMsg || !localMsg.id) continue;

        const existingRemote = messageMap.get(localMsg.id);
        if (!existingRemote) {
            // Local-only message: preserve it!
            messageMap.set(localMsg.id, localMsg);
        } else {
            // Both exist: pick the more complete / up-to-date version
            const localHasText = typeof localMsg.text === 'string' && localMsg.text.length > 0;
            const remoteHasText = typeof existingRemote.text === 'string' && existingRemote.text.length > 0;

            const localHasAttachments = Array.isArray(localMsg.attachments) && localMsg.attachments.length > 0;
            const remoteHasAttachments = Array.isArray(existingRemote.attachments) && existingRemote.attachments.length > 0;

            const localTime = localMsg.timestamp || 0;
            const remoteTime = existingRemote.timestamp || 0;

            // If local has edits or more content, prefer local
            if ((localHasText && !remoteHasText) || (localHasAttachments && !remoteHasAttachments) || localTime > remoteTime) {
                messageMap.set(localMsg.id, {
                    ...existingRemote,
                    ...localMsg,
                    // Preserve thoughts/signatures if present in either
                    thought: localMsg.thought ?? existingRemote.thought,
                    thoughtSignature: localMsg.thoughtSignature ?? existingRemote.thoughtSignature,
                    rawParts: (localMsg.rawParts && localMsg.rawParts.length > 0) ? localMsg.rawParts : existingRemote.rawParts
                });
            } else {
                messageMap.set(localMsg.id, {
                    ...localMsg,
                    ...existingRemote,
                    thought: existingRemote.thought ?? localMsg.thought,
                    thoughtSignature: existingRemote.thoughtSignature ?? localMsg.thoughtSignature,
                    rawParts: (existingRemote.rawParts && existingRemote.rawParts.length > 0) ? existingRemote.rawParts : localMsg.rawParts
                });
            }
        }
    }

    // 3. Sort chronologically
    return Array.from(messageMap.values()).sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
}

/**
 * Safely merge local and remote session metadata.
 * Retains local IDs, preference flags, and applies the highest revision version.
 */
export function mergeSessionMetadata(
    localSession: ChatSession,
    remoteSession: Partial<ChatSession>,
    driveFileId?: string,
    remoteModifiedTimeMs?: number
): ChatSession {
    const localVersion = localSession.version || 1;
    const remoteVersion = remoteSession.version || 1;
    const highestVersion = Math.max(localVersion, remoteVersion);
    const localAhead = localVersion > remoteVersion || (!localSession.isCloudSynced && (localSession.lastMessageAt || 0) > (remoteSession.lastMessageAt || 0));

    const merged: ChatSession = localAhead
        ? { ...remoteSession, ...localSession }
        : { ...localSession, ...remoteSession };

    return {
        ...merged,
        // Crucial invariants:
        id: localSession.id, // always preserve local session id
        driveFileId: driveFileId || localSession.driveFileId || remoteSession.driveFileId,
        version: highestVersion,
        driveVersion: remoteVersion,
        driveModifiedTime: remoteModifiedTimeMs || localSession.driveModifiedTime || remoteSession.driveModifiedTime,
        lastMessageAt: Math.max(localSession.lastMessageAt || 0, remoteSession.lastMessageAt || 0),
        // Preserve user explicit sync preferences:
        cloudSync: localSession.cloudSyncExplicit ? localSession.cloudSync : (remoteSession.cloudSync ?? localSession.cloudSync),
        cloudSyncExplicit: localSession.cloudSyncExplicit,
        isFavorite: remoteVersion >= localVersion
            ? (remoteSession.isFavorite ?? localSession.isFavorite ?? false)
            : (localSession.isFavorite ?? remoteSession.isFavorite ?? false),
        isCloudSynced: !localAhead
    };
}
