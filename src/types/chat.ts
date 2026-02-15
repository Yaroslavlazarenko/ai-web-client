// src/types/chat.ts
export type Role = 'user' | 'model' | 'error';
export type AttachmentType = 'text-file' | 'image';

export interface Attachment {
    id: string;
    name: string;
    content: string; // Текст для файлов или Base64 строка (без префикса data:image/...)
    type: AttachmentType;
    mimeType?: string; // Например, 'image/jpeg'
    url?: string;      // Локальный URL для превью (blob)
}

export interface Message {
    id: string;
    role: Role;
    text: string;
    html?: string;
    timestamp: number;
    attachments?: Attachment[]; // Новое поле
}

export interface ChatSession {
    id: string;
    title: string;
    messages: Message[];
    model: string;
    systemInstruction?: string; // <--- НОВОЕ ПОЛЕ
    createdAt: number;
    lastMessageAt: number;
}

export interface GeminiModel {
    name: string;
    displayName: string;
    description: string;
    supportedActions?: string[];
}