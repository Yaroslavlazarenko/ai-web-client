// src/types/chat.ts
/**
 * The core domain model shared across the entire app (stores, composables, API
 * layer). See `docs/DATA-MODEL.md` for the narrative version.
 */

/** Author of a message. `error` messages are display-only and never sent to a provider. */
export type Role = 'user' | 'model' | 'error';

/**
 * Kind of attachment, which controls how it is rendered, stored, and serialized
 * into a provider request:
 * - `text-file` — extracted plain text, embedded inline (stays local).
 * - `image` / `pdf` — media; sent as `inlineData` or via a `url`.
 * - `link` — a web resource passed as a file URI.
 * - `quote` — quoted context, rendered as a blockquote inside the message text.
 * - `sandbox-link` — binary media/file attachment kept locally (or via optional web `url`).
 */
export type AttachmentType = 'text-file' | 'image' | 'pdf' | 'link' | 'quote' | 'sandbox-link';

/** A grounding citation returned alongside a model response. */
export interface Source {
    uri: string;
    title: string;
}

/** Where a quote was taken from: a message, which part of it, and the character
 *  offsets of the selection in that part's rendered content text (see utils/quoteAnchor.ts). */
export interface QuoteSource {
    messageId: string;
    part: 'text' | 'thought';
    start: number;
    end: number;
    /** Content text between the offsets, used to validate them before jumping. */
    text: string;
}

/** A file/quote/link attached to a message, stored locally (`content`) or by web `url`. */
export interface Attachment {
    id: string;
    name: string;
    /** Base64 data or extracted text — the local copy. */
    content: string;
    /** Pre-compression copy (images keep both original and compressed). */
    originalContent?: string;
    type: AttachmentType;
    mimeType?: string;
    /** For `quote` attachments: the exact place it was quoted from (enables jump-back). */
    quoteSource?: QuoteSource;
    /** External web URL (for `link` attachments). */
    url?: string;
    uploadStatus?: 'uploading' | 'ready' | 'error';
    /** Resolves when async processing settles; awaited before a message is sent. */
    uploadPromise?: Promise<void>;
    sizeBytes?: number;
    /** Duration in seconds for audio/video — used for exact token math. */
    durationSeconds?: number;
    /** Page count for PDFs — used for exact token math. */
    pageCount?: number;
    /** Cached token estimate or exact count. */
    tokenCount?: number;
}

/** A single chat message (user, model, or error). */
export interface Message {
    id: string;
    sessionId: string;
    role: Role;
    text: string;
    /** Raw reasoning/thinking text (Gemini extended thinking). */
    thought?: string;
    /** Rendered HTML of `thought`. */
    thoughtHtml?: string;
    /** Dedup digest for extended thinking, echoed back on subsequent turns. */
    thoughtSignature?: string;
    /** Pre-rendered Markdown→HTML for model messages. */
    html?: string;
    timestamp: number;
    attachments?: Attachment[];
    /** Session ids of branches forked from this message. */
    branchedTo?: string[];
    /** Wall-clock generation duration (ms). */
    generationTime?: number;
    /** The actual model that produced the reply (from upstream headers or request). */
    model?: string;
    sources?: Source[];
    /** Unprocessed API response parts — kept for token calibration and re-sending tool turns. */
    rawParts?: any[];
    /** Last user-interaction state reported by embedded artifacts (via postMessage).
     *  Keyed by artifact title; each value is the latest state object the iframe sent.
     *  Appended to the message text when building the API request so the model sees
     *  what the user did inside the artifact. */
    artifactState?: Record<string, any>;
}

/** A conversation category / folder. */
export interface ChatCategory {
    id: string;
    name: string;
    color?: string;
    createdAt: number;
    updatedAt?: number;
    isCollapsed?: boolean;
}

/** A conversation: its config, sync state, draft, and accumulated metrics. */
export interface ChatSession {
    id: string;
    title: string;
    categoryId?: string;
    isFavorite?: boolean;
    /** The special read-only "Notes" session, which ignores config auto-sync. */
    isNotes?: boolean;
    /** Temporary (incognito) chat: kept in memory only — never written to IndexedDB or
     *  Drive, and gone after a page reload. See utils/temporaryChats.ts. */
    isTemporary?: boolean;
    /** Hidden "by the way" side chat (always temporary): seeded with a copy of another
     *  chat's history, shown only in its floating window, never listed in the sidebar. */
    isBtw?: boolean;
    model: string;
    systemInstruction?: string;
    thinkingLevel?: 'minimal' | 'low' | 'medium' | 'high';
    thinkingBudget?: number;
    createdAt: number;
    lastMessageAt: number;
    /** Persisted scroll position, restored when the session is reopened. */
    lastScrollTop?: number;
    /** The same position as "message at the top + offset inside it" (preferred on restore). */
    lastScrollAnchor?: { id: string; offset: number };
    tokenCount?: number;
    /** Lineage: the message this session was branched from. */
    branchedFrom?: {
        sessionId: string;
        messageId: string;
    };
    // --- Google Drive sync ---
    driveFileId?: string;
    isCloudSynced?: boolean;
    driveOwnerEmail?: string;
    /** Exact time of the last Drive sync — the conflict-resolution key. */
    driveModifiedTime?: number;
    /** Monotonic local revision counter, incremented on every local edit. */
    version?: number;
    /** Last known revision synced to/from Google Drive. */
    driveVersion?: number;
    /** Deleted message IDs kept as sync tombstones so Drive merges do not resurrect them. */
    deletedMessageIds?: string[];
    // --- Unsent draft ---
    draftText?: string;
    draftAttachments?: Attachment[];
    // --- Cached metadata / metrics ---
    messageCount?: number;
    sizeBytes?: number;
    /** Whether auto cloud-sync is enabled for this session. */
    cloudSync?: boolean;
    /** Whether auto cloud-sync was explicitly toggled by the user for this session. */
    cloudSyncExplicit?: boolean;
    unreadCount?: number;
    lastPromptTokens?: number;
    savedCostUSD?: number;
    savedCostInputUSD?: number;
    savedCostOutputUSD?: number;
    /** Per-session calibrated chars-per-token ratio (see docs/API.md). */
    charsPerToken?: number;
}

/** Metadata for a model shown in the model picker. */
export interface GeminiModel {
    name: string;
    displayName: string;
    description: string;
    supportedActions?: string[];
    voices?: string[];
}