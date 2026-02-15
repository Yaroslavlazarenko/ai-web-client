import { GoogleGenAI } from '@google/genai';
import type { GeminiModel, Message } from '../types/chat';

// Кэш для инстанса
let genAIInstance: GoogleGenAI | null = null;
let currentApiKey: string = '';
let currentBaseUrl: string = '';

/**
 * Инициализация клиента согласно новым типам SDK
 */
function getClient(apiKey: string, baseUrl: string): GoogleGenAI {
    if (!genAIInstance || currentApiKey !== apiKey || currentBaseUrl !== baseUrl) {
        genAIInstance = new GoogleGenAI({
            apiKey: apiKey,
            // В новом SDK httpOptions принимает baseUrl напрямую
            httpOptions: baseUrl ? { baseUrl } : undefined
        });
        currentApiKey = apiKey;
        currentBaseUrl = baseUrl;
    }
    return genAIInstance;
}

/**
 * Генерация ответа: в новом SDK вызывается ai.models.generateContent
 */
export async function generateResponse(
    apiKey: string,
    baseUrl: string,
    history: Message[],
    modelName: string,
    systemInstruction?: string
): Promise<string> {
    const ai = getClient(apiKey, baseUrl);

    // Преобразуем историю в формат SDK
    const contents = history
        .filter(m => m.role !== 'error')
        .map(m => {
            const parts: any[] = [{ text: m.text }];

            // Если есть вложения, добавляем их в части сообщения
            if (m.attachments) {
                m.attachments.forEach(att => {
                    if (att.type === 'image') {
                        parts.push({
                            inlineData: {
                                mimeType: att.mimeType,
                                data: att.content // Ожидается чистый base64
                            }
                        });
                    } else {
                        // Для текстовых файлов приклеиваем текст (как было раньше)
                        parts[0].text += `\n\n[Attached File: ${att.name}]\n${att.content}`;
                    }
                });
            }

            return {
                role: m.role === 'user' ? 'user' : 'model',
                parts
            };
        });

    try {
        const response = await ai.models.generateContent({
            model: modelName,
            contents: contents,
            config: {
                systemInstruction: systemInstruction ? { parts: [{ text: systemInstruction }] } : undefined,
            }
        });
        return response.text || '';
    } catch (error) {
        console.error("Gemini API Error:", error);
        throw error;
    }
}

/**
 * Получение списка моделей: используется ai.models.list
 */
export async function fetchAvailableModels(apiKey: string, baseUrl: string): Promise<GeminiModel[]> {
    if (!apiKey) return [];

    const ai = getClient(apiKey, baseUrl);

    try {
        // Метод list возвращает Pager, по которому можно итерироваться
        const pager = await ai.models.list();
        const models: GeminiModel[] = [];

        // pager.page содержит массив моделей текущей страницы
        for (const model of pager.page) {
            // Фильтруем модели, поддерживающие генерацию контента
            if (model.supportedActions?.includes('generateContent') && !model.name?.includes('embedding')) {
                models.push({
                    name: model.name || '',
                    displayName: model.displayName || model.name || 'Unknown Model',
                    description: model.description || ''
                });
            }
        }
        return models;
    } catch (error) {
        console.error('Failed to fetch models:', error);
        throw error;
    }
}