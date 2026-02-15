export type Role = 'user' | 'model' | 'error';

export interface Message {
    id: string;
    role: Role;
    text: string;
    html?: string; // <--- Кэш отрендеренного Markdown
    timestamp: number;
}

// Интерфейс модели, приходящей от Google API
export interface GeminiModel {
    name: string;
    displayName: string;
    description: string;
    // Делаем эти поля необязательными (добавляем ?),
    // так как их имена могут меняться в разных версиях API
    supportedGenerationMethods?: string[];
    supportedActions?: string[];
}
