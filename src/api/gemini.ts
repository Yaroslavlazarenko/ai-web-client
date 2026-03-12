import { GoogleGenAI } from '@google/genai';
import type {Attachment, GeminiModel, Message} from '../types/chat';
import {getModelCapabilities} from "../utils/modelUtils";

// Кэш для инстанса
let genAIInstance: GoogleGenAI | null = null;
let currentApiKey: string = '';
let currentBaseUrl: string = '';


export async function countTokens(
    apiKey: string,
    baseUrl: string,
    modelName: string,
    history: Message[],
    currentUserText?: string,
    currentUserAttachments?: Attachment[]
): Promise<number> {
    if (!apiKey || !modelName) return 0;

    const ai = getClient(apiKey, baseUrl);

    // ... (код сбора contents из history такой же, как был) ...
    const contents = history
        .filter(m => m.role !== 'error')
        .map(m => {
            // ... (логика маппинга) ...
            const parts: any[] = [{ text: m.text }];
            if (m.attachments) {
                m.attachments.forEach(att => {
                    if (att.type === 'image' || att.type === 'pdf') {
                        parts.push({ inlineData: { mimeType: att.mimeType || 'application/pdf', data: att.content } });
                    } else {
                        parts[0].text += `\n\n[Attached File: ${att.name}]\n${att.content}`;
                    }
                });
            }
            return { role: m.role === 'user' ? 'user' : 'model', parts };
        });

    // ... (код добавления текущего ввода такой же) ...
    if (currentUserText || currentUserAttachments?.length) {
        // ... (логика userParts) ...
        const userParts: any[] = [{ text: currentUserText || '' }];
        if (currentUserAttachments) {
            currentUserAttachments.forEach(att => {
                if (att.type === 'image' || att.type === 'pdf') {
                    userParts.push({ inlineData: { mimeType: att.mimeType || 'application/pdf', data: att.content } });
                } else {
                    userParts[0].text += `\n\n[Attached File: ${att.name}]\n${att.content}`;
                }
            });
        }
        contents.push({ role: 'user', parts: userParts });
    }

    // --- ВАЖНОЕ ИСПРАВЛЕНИЕ ---
    // Если контента нет вообще (пустой чат и пустой инпут), не шлем запрос
    if (contents.length === 0) {
        return 0;
    }

    try {
        const response = await ai.models.countTokens({
            model: modelName,
            contents: contents,
        });
        return response.totalTokens || 0;
    } catch (error) {
        // Тихо подавляем ошибку подсчета, возвращаем 0
        console.warn("Gemini countTokens Warning:", error);
        return 0;
    }
}

function getClient(apiKey: string, baseUrl: string, signal?: AbortSignal): GoogleGenAI {
    // Если передан сигнал отмены, создаем инстанс с перехватом встроенного fetch
    if (signal) {
        return new GoogleGenAI({
            apiKey: apiKey,
            httpOptions: {
                baseUrl: baseUrl ? baseUrl : undefined,
                // Явно указываем типы (any), чтобы исправить TS7006
                fetch: (url: any, init: any) => fetch(url, { ...init, signal })
            } as any // <--- Обходим строгую типизацию SDK (исправляет TS2353)
        });
    }

    // Для обычных запросов (без отмены) используем глобальный кэшированный клиент
    if (!genAIInstance || currentApiKey !== apiKey || currentBaseUrl !== baseUrl) {
        genAIInstance = new GoogleGenAI({
            apiKey: apiKey,
            httpOptions: baseUrl ? { baseUrl } : undefined
        });
        currentApiKey = apiKey;
        currentBaseUrl = baseUrl;
    }
    return genAIInstance;
}

// Обновляем интерфейс возвращаемого значения
export async function* generateResponseStream(
    apiKey: string,
    baseUrl: string,
    history: Message[],
    modelName: string,
    systemInstruction?: string,
    useGoogleSearch?: boolean,
    thinkingLevel?: 'minimal' | 'low' | 'medium' | 'high',
    thinkingBudget?: number,
    signal?: AbortSignal
): AsyncGenerator<{
    text: string;
    thought?: string;
    thoughtSignature?: string;
    usage?: {
        historyPrompt: number;
        historyResponse: number;
        toolTokens: number;
        thoughtTokens: number;
    };
    sources?: { uri: string; title: string }[];
    attachments?: Attachment[];
}> {
    const ai = getClient(apiKey, baseUrl);

    const contents = history
        .filter(m => m.role !== 'error')
        .map(m => {
            const parts: any[] = [];
            if (m.role === 'model' && m.thoughtSignature) {
                parts.push({
                    text: m.text,
                    thoughtSignature: m.thoughtSignature
                });
            } else {
                parts.push({ text: m.text });
            }

            if (m.attachments) {
                m.attachments.forEach(att => {
                    if (att.type === 'image' || att.type === 'pdf') {
                        parts.push({ inlineData: { mimeType: att.mimeType || 'application/pdf', data: att.content } });
                    } else {
                        parts[0].text += `\n\n[Attached File: ${att.name}]\n${att.content}`;
                    }
                });
            }

            return { role: m.role === 'user' ? 'user' : 'model', parts };
        });

    const { supportsThinking, thinkingType } = getModelCapabilities(modelName);

    const requestConfig: any = {
        systemInstruction: systemInstruction ? { parts: [{ text: systemInstruction }] } : undefined,
        tools: useGoogleSearch ? [{ googleSearch: {} }] : undefined
    };

    if (supportsThinking) {
        const thinkingConfig: any = {};

        if (thinkingType === 'level' && thinkingLevel) {
            // ПРЕДОХРАНИТЕЛЬ 1: Gemini 3 Pro не поддерживает уровни 'minimal' и 'medium'
            let safeLevel = thinkingLevel;
            if (modelName.includes('-pro') && (thinkingLevel === 'minimal' || thinkingLevel === 'medium')) {
                safeLevel = 'high'; // Спасательный дефолт
            }

            // ПРЕДОХРАНИТЕЛЬ 2: Баг регистра на стороне Google API
            // API часто падает с 400 INVALID_ARGUMENT, если отправлять значения в нижнем регистре
            thinkingConfig.thinkingLevel = safeLevel.toUpperCase();
            thinkingConfig.includeThoughts = true;

        } else if (thinkingType === 'budget' && thinkingBudget !== undefined) {
            // Если бюджет -1 (Dynamic), параметр в API не передаем
            if (thinkingBudget >= 0) {
                thinkingConfig.thinkingBudget = thinkingBudget;
            }

            // Запрашиваем сводку мыслей только если мышление не выключено
            if (thinkingBudget !== 0) {
                thinkingConfig.includeThoughts = true;
            }
        }

        // Если конфиг не пустой, добавляем его к запросу
        if (Object.keys(thinkingConfig).length > 0) {
            requestConfig.thinkingConfig = thinkingConfig;
        }
    }

    try {
        const responseStream = await ai.models.generateContentStream({
            model: modelName,
            contents: contents,
            config: requestConfig
        });

        for await (const chunk of responseStream) {
            let textOutput = '';
            let thoughtOutput = '';
            let signatureOutput = '';
            let chunkSources: {uri: string, title: string}[] | undefined = undefined;
            let chunkAttachments: Attachment[] | undefined = undefined; // <--- 2. ПЕРЕМЕННАЯ ДЛЯ КАРТИНОК

            const candidate = chunk.candidates?.[0];

            candidate?.content?.parts?.forEach((part: any) => {
                if ('thought' in part && part.thought) {
                    thoughtOutput += part.text;
                } else if ('text' in part && part.text) {
                    textOutput += part.text;
                }
                if ('thoughtSignature' in part) {
                    signatureOutput = part.thoughtSignature as string;
                }

                // === 3. НОВЫЙ БЛОК: ИЗВЛЕЧЕНИЕ СГЕНЕРИРОВАННЫХ ИЗОБРАЖЕНИЙ ===
                if ('inlineData' in part && part.inlineData) {
                    if (!chunkAttachments) chunkAttachments = [];
                    chunkAttachments.push({
                        id: crypto.randomUUID(),
                        name: `generated_image_${Date.now()}.png`,
                        content: part.inlineData.data, // Base64
                        type: 'image',
                        mimeType: part.inlineData.mimeType || 'image/png'
                    });
                }
            });

            // ИЗВЛЕКАЕМ ИСТОЧНИКИ
            const groundingChunks = candidate?.groundingMetadata?.groundingChunks;
            if (groundingChunks && groundingChunks.length > 0) {
                const webs = groundingChunks
                    .map((c: any) => c.web)
                    .filter((web: any) => !!web?.uri && !!web?.title);

                if (webs.length > 0) {
                    // Дедупликация (как в вашем React примере)
                    const unique = Array.from(new Map(webs.map((s: any) => [s.uri, s])).values());
                    chunkSources = unique as {uri: string, title: string}[];
                }
            }

            let usage = undefined;
            if (chunk.usageMetadata) {
                const meta = chunk.usageMetadata;
                usage = {
                    // Токены, которые станут историей (база для следующего запроса)
                    historyPrompt: meta.promptTokenCount || 0,
                    historyResponse: meta.candidatesTokenCount || 0,

                    // Дополнительные токены, за которые мы платим в ЭТОМ запросе
                    toolTokens: meta.toolUsePromptTokenCount || 0,
                    thoughtTokens: meta.thoughtsTokenCount || 0
                };
            }

            yield {
                text: textOutput,
                thought: thoughtOutput,
                thoughtSignature: signatureOutput,
                usage,
                sources: chunkSources,
                attachments: chunkAttachments // <--- 4. ОТДАЕМ КАРТИНКИ В ГЕНЕРАТОР
            };
        }
    } catch (error: any) {
        console.error("Gemini API Stream Error:", error);
        throw error;
    }
}

export async function fetchAvailableModels(apiKey: string, baseUrl: string): Promise<GeminiModel[]> {
    if (!apiKey) return [];
    const ai = getClient(apiKey, baseUrl);

    try {
        const pager = await ai.models.list();
        const models: GeminiModel[] = [];

        for (const model of pager.page) {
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