// src/types/chat.ts
export type Role = 'user' | 'model' | 'error';
export type AttachmentType = 'text-file' | 'image' | 'pdf';

export interface Source {
    uri: string;
    title: string;
}

export interface Attachment {
    id: string;
    name: string;
    content: string;
    type: AttachmentType;
    mimeType?: string;
    url?: string;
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
    sources?: Source[]; // <--- ДОБАВЛЕНО
}

export interface ChatSession {
    id: string;
    title: string;
    model: string;
    systemInstruction?: string;
    useGoogleSearch?: boolean;
    thinkingLevel?: 'minimal' | 'low' | 'medium' | 'high'; // <--- ДОБАВЛЕНО
    thinkingBudget?: number; // <--- ДОБАВЛЕНО
    createdAt: number;
    lastMessageAt: number;
    lastScrollTop?: number;
    tokenCount?: number;
    branchedFrom?: {
        sessionId: string;
        messageId: string;
    };
    driveFileId?: string; // ID файла в Google Drive
    isCloudSynced?: boolean; // Флаг, что сессия синхронизирована
    driveOwnerEmail?: string;
    draftText?: string;
    draftAttachments?: Attachment[];
    messageCount?: number;
    sizeBytes?: number;
    cloudSync?: boolean;
}



export interface GeminiModel {
    name: string;
    displayName: string;
    description: string;
    supportedActions?: string[];
}