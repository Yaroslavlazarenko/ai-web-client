// src/types/chat.ts
export type Role = 'user' | 'model' | 'error';
export type AttachmentType = 'text-file' | 'image' | 'pdf' | 'link' | 'quote' | 'sandbox-link';

export interface Source {
    uri: string;
    title: string;
}

export interface Attachment {
    id: string;
    name: string;
    content: string;
    originalContent?: string;
    type: AttachmentType;
    mimeType?: string;
    url?: string;
    gcsUri?: string;
    uploadStatus?: 'uploading' | 'ready' | 'error';
    uploadPromise?: Promise<void>;
    sizeBytes?: number;
    durationSeconds?: number;
    pageCount?: number;
    tokenCount?: number;
}

export interface Message {
    id: string;
    sessionId: string;
    role: Role;
    text: string;
    thought?: string;
    thoughtHtml?: string;
    thoughtSignature?: string;
    html?: string;
    timestamp: number;
    attachments?: Attachment[];
    branchedTo?: string[];
    generationTime?: number;
    sources?: Source[];
    rawParts?: any[];
}

export interface ChatSession {
    id: string;
    title: string;
    isFavorite?: boolean;
    isNotes?: boolean;
    model: string;
    systemInstruction?: string;
    thinkingLevel?: 'minimal' | 'low' | 'medium' | 'high';
    thinkingBudget?: number;
    createdAt: number;
    lastMessageAt: number;
    lastScrollTop?: number;
    tokenCount?: number;
    branchedFrom?: {
        sessionId: string;
        messageId: string;
    };
    driveFileId?: string;
    isCloudSynced?: boolean;
    driveOwnerEmail?: string;
    driveModifiedTime?: number; // <--- НОВОЕ: Точное время последней синхронизации
    draftText?: string;
    draftAttachments?: Attachment[];
    messageCount?: number;
    sizeBytes?: number;
    cloudSync?: boolean;
    unreadCount?: number;
    lastPromptTokens?: number;
    savedCostUSD?: number;
    savedCostInputUSD?: number;
    savedCostOutputUSD?: number;
    useGrokSearch?: boolean;
    grokModel?: string;
    grokExtraData?: any; // Для хранения контекста Grok
    charsPerToken?: number;
}

export interface GeminiModel {
    name: string;
    displayName: string;
    description: string;
    supportedActions?: string[];
}