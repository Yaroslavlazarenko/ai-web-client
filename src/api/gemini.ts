// src/api/gemini.ts
import { GoogleGenAI } from '@google/genai';
import { fetchGrokResponse } from './grok';
import type { Attachment, GeminiModel, Message } from '../types/chat';
import { getModelCapabilities } from "../utils/modelUtils";

let genAIInstance: GoogleGenAI | null = null;
let currentApiKey: string = '';
let currentBaseUrl: string = '';
let currentHeadersKey: string = '';

export async function countTokens(
    apiKey: string,
    baseUrl: string,
    modelName: string,
    history: Message[],
    currentUserText?: string,
    currentUserAttachments?: Attachment[],
    signal?: AbortSignal,
    customHeaders?: Record<string, string>
): Promise<number> {
    if (!apiKey || !modelName) return 0;

    if (modelName.startsWith('grok-')) return 0;

    // ensure baseUrl ends with slash for SDK or strip depending on what works best for SDK
    // Actually the SDK handles baseUrl fine, but we need to ensure proxy URL is clean.
    
    const ai = getClient(apiKey, baseUrl, customHeaders);

    const contents = history
        .filter(m => m.role !== 'error')
        .map(m => {
            let parts: any[] = [];
            if (m.rawParts && m.rawParts.length > 0) {
                // Filter out original text/thought to respect any user edits,
                // keeping only tool calls/responses and other non-text parts.
                const systemParts = m.rawParts.filter(p => !('text' in p) && !('thought' in p));
                parts = [...systemParts];
                
                // Add the potentially edited text back
                if (m.text || m.thought) {
                    const textPart: any = { text: m.text };
                    if (m.role === 'model' && m.thoughtSignature) {
                        textPart.thoughtSignature = m.thoughtSignature;
                    }
                    parts.push(textPart);
                }
            } else {
                parts = [{ text: m.text }];
                if (m.role === 'model' && m.thoughtSignature) {
                    parts[0].thoughtSignature = m.thoughtSignature;
                }
            }

            if (m.attachments) {
                m.attachments.forEach(att => {
                    if (att.type === 'quote') {
                        const quoted = att.content.split('\n').map(line => `> ${line}`).join('\n');
                        // Ensure there is a text part to append to if rawParts was used but didn't have one?
                        // Usually attachments are on user messages which probably won't have rawParts.
                        // If they do, we can safely append a text part or modify the first one.
                        let textPart = parts.find(p => p.text !== undefined);
                        if (!textPart) {
                            textPart = { text: '' };
                            parts.unshift(textPart);
                        }
                        textPart.text += `\n\n[Quoted Context]:\n${quoted}`;
                    }
                    else if (att.type === 'sandbox-link') {
                        let textPart = parts.find(p => p.text !== undefined);
                        if (!textPart) {
                            textPart = { text: '' };
                            parts.unshift(textPart);
                        }
                        const uri = att.gcsUri || att.url || 'Not available';
                        textPart.text += `\n\n[Attached File: ${att.name || 'file'}] - This file is provided for sandbox usage. Download link: ${uri}`;
                    }
                    else if (att.gcsUri) {
                        parts.push({
                            fileData: {
                                fileUri: att.gcsUri,
                                mimeType: att.mimeType || 'application/octet-stream'
                            }
                        });
                        let textPart = parts.find(p => p.text !== undefined);
                        if (!textPart) {
                            textPart = { text: '' };
                            parts.unshift(textPart);
                        }
                        textPart.text += `\n\n[Attached File: ${att.name || 'file'}] can also be downloaded from: ${att.gcsUri}`;
                    }
                    else if (att.type === 'text-file') {
                        let textPart = parts.find(p => p.text !== undefined);
                        if (!textPart) {
                            textPart = { text: '' };
                            parts.unshift(textPart);
                        }
                        textPart.text += `\n\n[Attached File: ${att.name}]\n${att.content}`;
                    }
                    else if (att.content && (['image', 'pdf', 'link'] as string[]).includes(att.type)) {
                        parts.push({ inlineData: { mimeType: att.mimeType || 'application/octet-stream', data: att.content } });
                    }
                    else if (att.url) {
                        parts.push({
                            fileData: {
                                fileUri: att.url,
                                mimeType: att.mimeType || 'application/octet-stream'
                            }
                        });
                        let textPart = parts.find(p => p.text !== undefined);
                        if (!textPart) {
                            textPart = { text: '' };
                            parts.unshift(textPart);
                        }
                        textPart.text += `\n\n[Attached File: ${att.name || 'file'}] can also be downloaded from: ${att.url}`;
                    }
                });
            }
            return { role: m.role === 'user' ? 'user' : 'model', parts };
        });

    if (currentUserText || currentUserAttachments?.length) {
        const userParts: any[] = [{ text: currentUserText || '' }];
        if (currentUserAttachments) {
            currentUserAttachments.forEach(att => {
                if (att.type === 'quote') {
                    const quoted = att.content.split('\n').map(line => `> ${line}`).join('\n');
                    userParts[0].text += `\n\n[Quoted Context]:\n${quoted}`;
                }
                else if (att.type === 'sandbox-link') {
                    const uri = att.gcsUri || att.url || 'Not available';
                    userParts[0].text += `\n\n[Attached File: ${att.name || 'file'}] - This file is provided for sandbox usage. Download link: ${uri}`;
                }
                else if (att.gcsUri) {
                    userParts.push({
                        fileData: {
                            fileUri: att.gcsUri,
                            mimeType: att.mimeType || 'application/octet-stream'
                        }
                    });
                    userParts[0].text += `\n\n[Attached File: ${att.name || 'file'}] can also be downloaded from: ${att.gcsUri}`;
                }
                else if (att.type === 'text-file') {
                    userParts[0].text += `\n\n[Attached File: ${att.name}]\n${att.content}`;
                }
                else if (att.content && (['image', 'pdf', 'link'] as string[]).includes(att.type)) {
                    userParts.push({ inlineData: { mimeType: att.mimeType || 'application/octet-stream', data: att.content } });
                }
                else if (att.url) {
                    userParts.push({
                        fileData: {
                            fileUri: att.url,
                            mimeType: att.mimeType || 'application/octet-stream'
                        }
                    });
                    userParts[0].text += `\n\n[Attached File: ${att.name || 'file'}] can also be downloaded from: ${att.url}`;
                }

            });
        }
        contents.push({ role: 'user', parts: userParts });
    }

    if (contents.length === 0) return 0;

    try {
        const response = await ai.models.countTokens({
            model: modelName,
            contents: contents,
            config: signal ? { abortSignal: signal } : undefined,
        });
        return response.totalTokens || 0;
    } catch (error) {
        console.warn("Gemini countTokens Warning:", error);
        return 0;
    }
}

function getClient(apiKey: string, baseUrl: string, customHeaders?: Record<string, string>): GoogleGenAI {
    const config: any = {
        apiKey: apiKey,
    };

    if (baseUrl || (customHeaders && Object.keys(customHeaders).length > 0)) {
        config.httpOptions = {};
        if (baseUrl) {
            config.httpOptions.baseUrl = baseUrl;
        }
        if (customHeaders && Object.keys(customHeaders).length > 0) {
            config.httpOptions.headers = customHeaders;
        }
    }

    const headersStr = customHeaders ? JSON.stringify(customHeaders) : '';

    // Кэшируем инстанс, если параметры не менялись
    if (!genAIInstance || currentApiKey !== apiKey || currentBaseUrl !== baseUrl || currentHeadersKey !== headersStr) {
        genAIInstance = new GoogleGenAI(config);
        currentApiKey = apiKey;
        currentBaseUrl = baseUrl;
        currentHeadersKey = headersStr;
    }
    
    return genAIInstance;
}

export async function* generateResponseStream(
    apiKey: string,
    baseUrl: string,
    history: Message[],
    modelName: string,
    systemInstruction?: string,
    thinkingLevel?: 'minimal' | 'low' | 'medium' | 'high',
    thinkingBudget?: number,
    signal?: AbortSignal,
    grokConfig?: { enabled: boolean, model: string, extraData: any, grokApiKey: string },
    customHeaders?: Record<string, string>
): AsyncGenerator<{
    text?: string;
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
    rawParts?: any[];
    isGrokSearching?: boolean;
    grokExtraData?: any;
}> {
    if (modelName.startsWith('grok-')) {
        // Берем только последний запрос пользователя, как указано в ТЗ
        const lastUserMsg = history.filter(m => m.role === 'user').pop();
        const queryText = lastUserMsg?.text || '';

        try {
            // apiKey в данном контексте - это единый X-API-Key для бэкенда
            const grokRes = await fetchGrokResponse(queryText, modelName, apiKey, signal);

            // Извлекаем текст
            const textResponse = grokRes.response || grokRes.message || JSON.stringify(grokRes);

            // Отправляем как один большой кусок (typewriter-эффект всё равно его плавно анимирует)
            yield { text: textResponse, usage: undefined };
        } catch (error: any) {
            console.error("Grok direct generation error:", error);
            throw error;
        }
        return; // Завершаем выполнение, в Gemini не отправляем!
    }

    const ai = getClient(apiKey, baseUrl, customHeaders);

    const contents = history
        .filter(m => m.role !== 'error')
        .map(m => {
            let parts: any[] = [];
            if (m.rawParts && m.rawParts.length > 0) {
                const systemParts = m.rawParts.filter(p => !('text' in p) && !('thought' in p) && !('inlineData' in p));
                parts = [...systemParts];
                
                if (m.text || m.thought) {
                    const textPart: any = { text: m.text };
                    if (m.role === 'model' && m.thoughtSignature) {
                        textPart.thoughtSignature = m.thoughtSignature;
                    }
                    parts.push(textPart);
                }
            } else {
                if (m.role === 'model' && m.thoughtSignature) {
                    parts.push({ text: m.text, thoughtSignature: m.thoughtSignature });
                } else {
                    parts.push({ text: m.text });
                }
            }

            if (m.attachments) {
                m.attachments.forEach(att => {
                    if (att.type === 'quote') {
                        const quoted = att.content.split('\n').map(line => `> ${line}`).join('\n');
                        let textPart = parts.find(p => p.text !== undefined);
                        if (!textPart) {
                            textPart = { text: '' };
                            parts.unshift(textPart);
                        }
                        textPart.text += `\n\n[Quoted Context]:\n${quoted}`;
                    } else if (att.type === 'sandbox-link') {
                        let textPart = parts.find(p => p.text !== undefined);
                        if (!textPart) {
                            textPart = { text: '' };
                            parts.unshift(textPart);
                        }
                        const uri = att.gcsUri || att.url || 'Not available';
                        textPart.text += `\n\n[Attached File: ${att.name || 'file'}] - This file is provided for sandbox usage. Download link: ${uri}`;
                    } else if (att.gcsUri) {
                        parts.push({ fileData: { fileUri: att.gcsUri, mimeType: att.mimeType || 'application/octet-stream' } });
                        let textPart = parts.find(p => p.text !== undefined);
                        if (!textPart) {
                            textPart = { text: '' };
                            parts.unshift(textPart);
                        }
                        textPart.text += `\n\n[Attached File: ${att.name || 'file'}] can also be downloaded from: ${att.gcsUri}`;
                    } else if (att.type === 'text-file') {
                        let textPart = parts.find(p => p.text !== undefined);
                        if (!textPart) {
                            textPart = { text: '' };
                            parts.unshift(textPart);
                        }
                        textPart.text += `\n\n[Attached File: ${att.name}]\n${att.content}`;
                    } else if (att.content && (['image', 'pdf', 'link'] as string[]).includes(att.type)) {
                        parts.push({ inlineData: { mimeType: att.mimeType || 'application/octet-stream', data: att.content } });
                    }
 else if (att.url) {
                        parts.push({ fileData: { fileUri: att.url, mimeType: att.mimeType || 'application/octet-stream' } });
                        let textPart = parts.find(p => p.text !== undefined);
                        if (!textPart) {
                            textPart = { text: '' };
                            parts.unshift(textPart);
                        }
                        textPart.text += `\n\n[Attached File: ${att.name || 'file'}] can also be downloaded from: ${att.url}`;
                    }
                });
            }

            return { role: m.role === 'user' ? 'user' : 'model', parts };
        });

    const { supportsThinking, thinkingType } = getModelCapabilities(modelName);

    const requestConfig: any = {
        systemInstruction: systemInstruction ? { parts: [{ text: systemInstruction }] } : undefined,
        abortSignal: signal
    };

    // === ДЕКЛАРАЦИЯ ИНСТРУМЕНТА ДЛЯ GROK ===
    if (grokConfig?.enabled) {
        requestConfig.tools = [{
            functionDeclarations: [{
                name: 'research_agent', // <--- Переименовали, чтобы подчеркнуть суть
                description: 'A powerful AI research agent with real-time internet access (powered by Grok). Use this agent to gather up-to-date facts, news, or deep analysis. IMPORTANT: Do NOT use simple search keywords (like "news today"). Instead, write a FULL, detailed prompt instructing the agent exactly what to research, what specific details to find, and how to format the summary.',
                parameters: {
                    type: 'OBJECT',
                    properties: {
                        prompt: {
                            type: 'STRING',
                            description: 'A detailed, multi-sentence prompt for the research agent. Example: "Search the web for the latest news on drone attacks in Odesa, Ukraine today. Provide a chronological summary of events, specify the exact dates and times mentioned in reports, and list the affected infrastructure.".'
                        }
                    },
                    required: ['prompt']
                }
            }]
        }];
    }
    
    // Если используются кастомные заголовки (MCP), мы НЕ должны отправлять пустой массив tools,
    // так как это может перезаписать инструменты, добавленные прокси-сервером.
    // Если массив tools есть, но пустой, удаляем его (за исключением случая когда включен Grok).
    if (requestConfig.tools && requestConfig.tools.length === 0) {
        delete requestConfig.tools;
    }
    
    // Client-level config handles customHeaders now.

    if (supportsThinking) {
        const thinkingConfig: any = {};
        if (thinkingType === 'level' && thinkingLevel) {
            let safeLevel = thinkingLevel;
            if (modelName.includes('-pro') && (thinkingLevel === 'minimal' || thinkingLevel === 'medium')) safeLevel = 'high';
            thinkingConfig.thinkingLevel = safeLevel.toUpperCase();
            thinkingConfig.includeThoughts = true;
        } else if (thinkingType === 'budget' && thinkingBudget !== undefined) {
            if (thinkingBudget >= 0) thinkingConfig.thinkingBudget = thinkingBudget;
            if (thinkingBudget !== 0) thinkingConfig.includeThoughts = true;
        }
        if (Object.keys(thinkingConfig).length > 0) requestConfig.thinkingConfig = thinkingConfig;
    }

    try {
        let currentStream = await ai.models.generateContentStream({
            model: modelName,
            contents: contents,
            config: requestConfig
        });

        let accumulatedParts: any[] = [];

        // Бесконечный цикл, даем модели искать сколько угодно раз
        while (true) {
            let funcCall: any = null;
            let lastSeenSignature: string | undefined = undefined;

            for await (const chunk of currentStream) {
                const candidate = chunk.candidates?.[0];
                const parts = candidate?.content?.parts || [];

                let textOutput = '';
                let thoughtOutput = '';
                let signatureOutput = '';
                let chunkSources = undefined;
                let chunkAttachments: Attachment[] | undefined = undefined;

                parts.forEach((p: any) => {
                    // Accumulate parts, coalescing text/thought to avoid huge arrays of single characters
                    const lastPart = accumulatedParts[accumulatedParts.length - 1];
                    const isThought = 'thought' in p && p.thought;
                    const isText = !isThought && 'text' in p && p.text;
                    
                    if (isText && lastPart && 'text' in lastPart && !('thought' in lastPart)) {
                        lastPart.text += p.text;
                    } else if (isThought && lastPart && 'thought' in lastPart && lastPart.thought) {
                        lastPart.text += p.text;
                    } else if (!('inlineData' in p)) {
                        accumulatedParts.push(JSON.parse(JSON.stringify(p)));
                    }

                    if ('thought' in p && p.thought) thoughtOutput += p.text;
                    else if ('text' in p && p.text) textOutput += p.text;

                    if ('thoughtSignature' in p) {
                        signatureOutput = p.thoughtSignature;
                        lastSeenSignature = p.thoughtSignature;
                    }

                    if ('functionCall' in p && p.functionCall) {
                        if (p.functionCall.name === 'research_agent') {
                            funcCall = p.functionCall;
                            if (p.thoughtSignature) lastSeenSignature = p.thoughtSignature;
                        } else {
                            const toolName = p.functionCall.name;
                            let argsStr = '';
                            try {
                                argsStr = typeof p.functionCall.args === 'string' ? p.functionCall.args : JSON.stringify(p.functionCall.args, null, 2);
                            } catch(e) {
                                argsStr = String(p.functionCall.args);
                            }
                            thoughtOutput += `\n<details class="grok-tool-call" data-tool="${toolName}">\n  <summary>\n    <div class="grok-summary-left">\n      <span class="grok-spin"></span>\n      <span>Using <b>${toolName}</b>...</span>\n    </div>\n    <span class="grok-chevron"></span>\n  </summary>\n  <div class="grok-tool-content">\n\n\`\`\`json\n${argsStr}\n\`\`\`\n\n  </div>\n</details>\n`;
                        }
                    }

                    if ('functionResponse' in p && p.functionResponse) {
                        const toolName = p.functionResponse.name;
                        const resultObj = p.functionResponse.response;
                        let resultStr = '';
                        try {
                            resultStr = typeof resultObj === 'string' ? resultObj : JSON.stringify(resultObj, null, 2);
                        } catch(e) {
                            resultStr = String(resultObj);
                        }
                        thoughtOutput += `\n<details class="grok-tool-completed" data-tool="${toolName}">\n  <summary>\n    <div class="grok-summary-left">\n      <span class="grok-check"></span>\n      <span><b>${toolName}</b> returned a result</span>\n    </div>\n    <span class="grok-chevron"></span>\n  </summary>\n  <div class="grok-tool-content">\n\n\`\`\`json\n${resultStr}\n\`\`\`\n\n  </div>\n</details>\n`;
                    }

                    if ('inlineData' in p && p.inlineData) {
                        if (!chunkAttachments) chunkAttachments = [];
                        chunkAttachments.push({
                            id: crypto.randomUUID(),
                            name: `generated_image_${Date.now()}.png`,
                            content: p.inlineData.data,
                            type: 'image',
                            mimeType: p.inlineData.mimeType || 'image/png'
                        });
                    }
                });

                let usage = undefined;
                if (chunk.usageMetadata) {
                    const meta = chunk.usageMetadata;
                    usage = {
                        historyPrompt: meta.promptTokenCount || 0,
                        historyResponse: meta.candidatesTokenCount || 0,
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
                    attachments: chunkAttachments,
                    rawParts: accumulatedParts
                };

                if (funcCall) break; // Прерываем чтение потока для обработки функции
            }

            // Модель не вызвала функцию, значит она генерирует финальный ответ
            if (!funcCall) break;

            // === ОБРАБОТКА ВЫЗОВА ИНСТРУМЕНТА ===
            if (funcCall.name === 'research_agent') { // <--- Новое имя
                const agentPrompt = funcCall.args.prompt || ''; // <--- Новый аргумент

                yield { isGrokSearching: true };

                // Выводим промпт, который Gemini составила для Grok
                let argsStr = '';
                try {
                    argsStr = typeof funcCall.args === 'string' ? funcCall.args : JSON.stringify(funcCall.args, null, 2);
                } catch(e) {
                    argsStr = String(funcCall.args);
                }
                yield { thought: `\n<details class="grok-tool-call" data-tool="research_agent">\n  <summary>\n    <div class="grok-summary-left">\n      <span class="grok-spin"></span>\n      <span>Dispatching <b>Research Agent (Grok)</b>...</span>\n    </div>\n    <span class="grok-chevron"></span>\n  </summary>\n  <div class="grok-tool-content">\n\n\`\`\`json\n${argsStr}\n\`\`\`\n\n  </div>\n</details>\n` };

                try {
                    // Отправляем развернутый промпт в Grok
                    const grokRes = await fetchGrokResponse(
                        agentPrompt,
                        grokConfig!.model,
                        grokConfig!.grokApiKey,
                        signal
                    );

                    const textResponse = grokRes.response || grokRes.message || JSON.stringify(grokRes);
                    console.log(`[Research Agent] Prompt: "${agentPrompt}"\nReport:`, textResponse);

                    yield { thought: `\n<details class="grok-tool-completed" data-tool="research_agent">\n  <summary>\n    <div class="grok-summary-left">\n      <span class="grok-check"></span>\n      <span><b>Research Agent (Grok)</b> report received</span>\n    </div>\n    <span class="grok-chevron"></span>\n  </summary>\n  <div class="grok-tool-content">\n\n${textResponse}\n\n  </div>\n</details>\n` };

                    const modelPart: any = { functionCall: { name: funcCall.name, args: funcCall.args } };
                    if (funcCall.id) modelPart.functionCall.id = funcCall.id;
                    if (lastSeenSignature) modelPart.thoughtSignature = lastSeenSignature;

                    contents.push({ role: 'model', parts: [modelPart] });

                    const userPart: any = {
                        functionResponse: {
                            name: funcCall.name,
                            response: { agent_report: textResponse } // <--- Возвращаем как отчет агента
                        }
                    };
                    if (funcCall.id) userPart.functionResponse.id = funcCall.id;

                    contents.push({ role: 'user', parts: [userPart] });
                    accumulatedParts.push(userPart);

                    // Перезапускаем поток с отчетом
                    currentStream = await ai.models.generateContentStream({ model: modelName, contents: contents, config: requestConfig });
                } catch (err: any) {
                    yield { thought: `\n> ❌ **Agent failed:** ${err.message}. Formulating response based on existing knowledge...\n\n` };
                    yield { isGrokSearching: false };

                    console.error("[Research Agent] Failed:", err);

                    const modelPart: any = { functionCall: { name: funcCall.name, args: funcCall.args } };
                    if (funcCall.id) modelPart.functionCall.id = funcCall.id;
                    if (lastSeenSignature) modelPart.thoughtSignature = lastSeenSignature;
                    contents.push({ role: 'model', parts: [modelPart] });

                    const userPart: any = {
                        functionResponse: {
                            name: funcCall.name,
                            response: { agent_report: `SYSTEM: Agent failed due to network error (${err.message}). Formulate answer based on existing knowledge.` }
                        }
                    };
                    if (funcCall.id) userPart.functionResponse.id = funcCall.id;
                    contents.push({ role: 'user', parts: [userPart] });
                    accumulatedParts.push(userPart);

                    currentStream = await ai.models.generateContentStream({ model: modelName, contents: contents, config: requestConfig });
                } finally {
                    yield { isGrokSearching: false };
                }
            } else {
                break; // Вызвана неизвестная функция, выходим из цикла
            }
        }
    } catch (error: any) {
        console.error("Gemini API Stream Error:", error);
        throw error;
    }
}

export async function fetchAvailableModels(apiKey: string, baseUrl: string, customHeaders?: Record<string, string>): Promise<GeminiModel[]> {
    if (!apiKey) return [];
    const ai = getClient(apiKey, baseUrl, customHeaders);

    try {
        const pager = await ai.models.list();
        const models: GeminiModel[] = [];

        for await (const model of pager) {
            models.push({
                name: model.name || '',
                displayName: model.displayName || model.name || 'Unknown Model',
                description: model.description || ''
            });
        }
        return models;
    } catch (error) {
        console.error('Failed to fetch models:', error);
        throw error;
    }
}