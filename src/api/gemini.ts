import { GoogleGenAI } from '@google/genai';
import type { GeminiModel, Message } from '../types/chat';

/**
 * Вспомогательная функция: преобразует историю сообщений из нашего формата
 * в формат "Content", который ожидает SDK (role: user/model + parts)
 */
function mapMessagesToContent(messages: Message[]) {
    return messages
        .filter(m => m.role !== 'error') // Исключаем сообщения об ошибках из контекста
        .map(m => ({
            role: m.role === 'user' ? 'user' : 'model',
            parts: [{ text: m.text }]
        }));
}

export async function fetchAvailableModels(apiKey: string, baseUrl: string): Promise<GeminiModel[]> {
    if (!apiKey) return [];
    const ai = new GoogleGenAI({
        apiKey: apiKey,
        httpOptions: { baseUrl: baseUrl }
    } as any);

    try {
        const pager = await ai.models.list();
        const models: GeminiModel[] = [];
        for await (const model of pager) {
            const rawModel = model as any;
            const actions = rawModel.supportedActions || rawModel.supportedGenerationMethods || [];
            if (actions.includes('generateContent') && !rawModel.name.includes('embedding')) {
                models.push({
                    name: rawModel.name,
                    displayName: rawModel.displayName || rawModel.name,
                    description: rawModel.description || ''
                });
            }
        }
        return models;
    } catch (error) {
        console.error('Failed to fetch models:', error);
        throw error;
    }
}

/**
 * Обновленная функция: принимает всю историю сообщений
 */
export async function generateResponse(
    apiKey: string,
    baseUrl: string,
    history: Message[], // Теперь принимаем весь массив
    modelName: string
): Promise<string> {

    const ai = new GoogleGenAI({
        apiKey: apiKey,
        httpOptions: { baseUrl: baseUrl }
    } as any);

    try {
        // Преобразуем историю в формат Google Content
        const contents = mapMessagesToContent(history);

        const response = await ai.models.generateContent({
            model: modelName,
            contents: contents, // Отправляем весь массив сообщений
        });

        return response.text;
    } catch (error) {
        console.error("Gemini API Error:", error);
        throw error;
    }
}