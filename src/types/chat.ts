// src/types/chat.ts
export type Role = 'user' | 'model' | 'error';

export interface Attachment {
    id: string;
    name: string;
    content: string;
    type: 'text-file';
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
    createdAt: number;
    lastMessageAt: number;
}

export interface GeminiModel {
    name: string;
    displayName: string;
    description: string;
    supportedActions?: string[];
}