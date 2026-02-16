import { GoogleGenAI } from '@google/genai';
import type {Attachment, GeminiModel, Message} from '../types/chat';

// Кэш для инстанса
let genAIInstance: GoogleGenAI | null = null;
let currentApiKey: string = '';
let currentBaseUrl: string = '';


export async function countTokens(
    apiKey: string,
    baseUrl: string,
    modelName: string,
    history: Message[], // Принимаем историю для подсчета всего контекста
    currentUserText?: string, // Или только текущий текст пользователя
    currentUserAttachments?: Attachment[]
): Promise<number> {
    if (!apiKey || !modelName) return 0;

    const ai = getClient(apiKey, baseUrl);

    // Собираем контент для подсчета. Логика идентична generateResponse
    const contents = history
        .filter(m => m.role !== 'error')
        .map(m => {
            const parts: any[] = [{ text: m.text }];
            if (m.attachments) {
                m.attachments.forEach(att => {
                    if (att.type === 'image') {
                        parts.push({ inlineData: { mimeType: att.mimeType, data: att.content } });
                    } else {
                        parts[0].text += `\n\n[Attached File: ${att.name}]\n${att.content}`;
                    }
                });
            }
            return { role: m.role === 'user' ? 'user' : 'model', parts };
        });

    // Добавляем текущий ввод пользователя, если он передан
    if (currentUserText || currentUserAttachments?.length) {
        const userParts: any[] = [{ text: currentUserText || '' }];
        if (currentUserAttachments) {
            currentUserAttachments.forEach(att => {
                if (att.type === 'image') {
                    userParts.push({ inlineData: { mimeType: att.mimeType, data: att.content } });
                } else {
                    userParts[0].text += `\n\n[Attached File: ${att.name}]\n${att.content}`;
                }
            });
        }
        contents.push({ role: 'user', parts: userParts });
    }

    try {
        const response = await ai.models.countTokens({
            model: modelName,
            contents: contents,
        });
        return response.totalTokens || 0;
    } catch (error) {
        console.error("Gemini countTokens Error:", error);
        return 0; // Возвращаем 0 в случае ошибки
    }
}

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
): Promise<{ text: string; thought?: string; thoughtSignature?: string }> {
    const ai = getClient(apiKey, baseUrl);

    const contents = history
        .filter(m => m.role !== 'error')
        .map(m => {
            const parts: any[] = [];

            // Если была подпись, добавляем её в часть сообщения
            if (m.role === 'model' && m.thoughtSignature) {
                parts.push({
                    text: m.text,
                    thoughtSignature: m.thoughtSignature
                });
            } else {
                parts.push({ text: m.text });
            }

            // Добавляем вложения
            if (m.attachments) {
                m.attachments.forEach(att => {
                    if (att.type === 'image') {
                        parts.push({ inlineData: { mimeType: att.mimeType, data: att.content } });
                    } else {
                        parts[0].text += `\n\n[Attached File: ${att.name}]\n${att.content}`;
                    }
                });
            }

            return { role: m.role === 'user' ? 'user' : 'model', parts };
        });

    try {
        // ИСПРАВЛЕНО: Один аргумент-объект для предотвращения TS2554
        const response = await ai.models.generateContent({
            model: modelName,
            contents: contents,
            config: {
                systemInstruction: systemInstruction ? { parts: [{ text: systemInstruction }] } : undefined,
                thinkingConfig: { includeThoughts: true }
            }
        });

        const candidate = response.candidates?.[0];
        let textOutput = '';
        let thoughtOutput = '';
        let signatureOutput = '';

        candidate?.content?.parts?.forEach(part => {
            // 1. Извлекаем текст размышлений
            if ('thought' in part && part.thought) {
                thoughtOutput += part.text;
            }
            // 2. Извлекаем основной текст
            if ('text' in part && !part.thought) {
                textOutput += part.text;
            }
            // 3. Извлекаем подпись (thoughtSignature)
            if ('thoughtSignature' in part) {
                signatureOutput = part.thoughtSignature as string;
            }
        });

        return {
            text: textOutput,
            thought: thoughtOutput,
            thoughtSignature: signatureOutput
        };
    } catch (error: any) {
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