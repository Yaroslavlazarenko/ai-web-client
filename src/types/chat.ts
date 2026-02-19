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
    thought?: string;          // Сырой текст мыслей
    thoughtHtml?: string;      // Отрендеренный Markdown мыслей
    thoughtSignature?: string; // Техническая подпись
    html?: string;             // Отрендеренный Markdown основного ответа
    timestamp: number;
    attachments?: Attachment[];
}

export interface ChatSession {
    id: string;
    title: string;
    messages: Message[];
    model: string;
    systemInstruction?: string;
    createdAt: number;
    lastMessageAt: number;
    lastScrollTop?: number;
    tokenCount?: number; // <--- НОВОЕ ПОЛЕ
}


export interface GeminiModel {
    name: string;
    displayName: string;
    description: string;
    supportedActions?: string[];
}