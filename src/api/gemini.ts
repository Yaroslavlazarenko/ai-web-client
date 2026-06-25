// src/api/gemini.ts
/**
 * Google Gemini transport layer (built on the `@google/genai` SDK).
 *
 * This module is the *only* place that talks to the Gemini API. It exposes three
 * capabilities — exact token counting, streaming generation, and model listing —
 * and centralizes the conversion from the app's internal {@link Message} /
 * {@link Attachment} model into the Gemini `Content[]` / `Part[]` wire format.
 *
 * A `baseUrl` may point at a proxy instead of Google directly; `customHeaders`
 * carry MCP configuration to that proxy. See `docs/API.md` for the full picture.
 */
import { GoogleGenAI } from '@google/genai';
import type { Attachment, GeminiModel, Message } from '../types/chat';
import { getModelCapabilities } from "../utils/modelUtils";

// Module-level client cache (see getClient). The SDK client is reused as long as
// the (apiKey, baseUrl, customHeaders) triple is unchanged, so we don't rebuild it
// on every call. `currentHeadersKey` is the JSON-stringified headers used for the
// cheap equality check.
let genAIInstance: GoogleGenAI | null = null;
let currentApiKey: string = '';
let currentBaseUrl: string = '';
let currentHeadersKey: string = '';

/**
 * Count the exact number of prompt tokens for a chat history plus an optional
 * in-progress user draft, using the Gemini `countTokens` endpoint.
 *
 * The history is rebuilt into Gemini `Content` parts; attachments are mapped by
 * type (quotes → blockquote text, text files → inline text, GCS/web files →
 * `fileData`, base64 media → `inlineData`). When a message has `rawParts` (a prior
 * model turn), the original text/thought parts are dropped and the possibly-edited
 * `m.text` is re-appended, so user edits are respected and content isn't double-counted.
 *
 * @returns The exact total token count, or `0` on any error (token counting must
 *          never break the UI — callers fall back to local estimation).
 */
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

/**
 * Return a cached `GoogleGenAI` client, re-creating it only when the credentials,
 * base URL, or custom headers change. A custom `baseUrl` is sent as
 * `httpOptions.baseUrl` (proxy support); custom headers as `httpOptions.headers`
 * (used to forward MCP config to the proxy).
 */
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

    // Reuse the cached instance if the parameters haven't changed
    if (!genAIInstance || currentApiKey !== apiKey || currentBaseUrl !== baseUrl || currentHeadersKey !== headersStr) {
        genAIInstance = new GoogleGenAI(config);
        currentApiKey = apiKey;
        currentBaseUrl = baseUrl;
        currentHeadersKey = headersStr;
    }
    
    return genAIInstance;
}

/**
 * Stream a model response, yielding incremental chunks of text, thoughts, tool
 * activity, generated images, grounding sources, and usage metadata.
 *
 * Behaviors worth knowing:
 * - **Thinking config** is derived from {@link getModelCapabilities}: older models
 *   take an UPPERCASE `thinkingLevel`, newer ones a numeric `thinkingBudget`.
 *   `-pro` variants are forced up to `high`. The config is only attached when it
 *   actually has properties.
 * - **Text coalescing**: consecutive text/thought parts are merged into the
 *   accumulated part so consumers don't get thousands of single-character objects.
 * - **Tool calls/responses** are wrapped in collapsible `<details>` HTML and
 *   surfaced via the `thought` field.
 * - **Generated images** (`inlineData`) become {@link Attachment} objects.
 * - `rawParts` (the accumulated parts) and `usage` are yielded for retroactive
 *   token calibration downstream.
 *
 * The outer `while (true)` allows multiple tool-use iterations within one stream.
 * Errors are logged and re-thrown; cancellation comes via the `AbortSignal`.
 */
export async function* generateResponseStream(
    apiKey: string,
    baseUrl: string,
    history: Message[],
    modelName: string,
    systemInstruction?: string,
    thinkingLevel?: 'minimal' | 'low' | 'medium' | 'high',
    thinkingBudget?: number,
    signal?: AbortSignal,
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
}> {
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
    
    // When custom headers (MCP) are in use, we must NOT send an empty tools array,
    // as that could override the tools injected by the proxy server.
    // If a tools array exists but is empty, remove it.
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

        // Infinite loop, letting the model make as many tool calls as it needs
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
                        const toolName = p.functionCall.name;
                        let argsStr = '';
                        try {
                            argsStr = typeof p.functionCall.args === 'string' ? p.functionCall.args : JSON.stringify(p.functionCall.args, null, 2);
                        } catch(e) {
                            argsStr = String(p.functionCall.args);
                        }
                        thoughtOutput += `\n<details class="tool-call" data-tool="${toolName}">\n  <summary>\n    <div class="tool-summary-left">\n      <span class="tool-spin"></span>\n      <span>Using <b>${toolName}</b>...</span>\n    </div>\n    <span class="tool-chevron"></span>\n  </summary>\n  <div class="tool-content">\n\n\`\`\`json\n${argsStr}\n\`\`\`\n\n  </div>\n</details>\n`;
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
                        thoughtOutput += `\n<details class="tool-completed" data-tool="${toolName}">\n  <summary>\n    <div class="tool-summary-left">\n      <span class="tool-check"></span>\n      <span><b>${toolName}</b> returned a result</span>\n    </div>\n    <span class="tool-chevron"></span>\n  </summary>\n  <div class="tool-content">\n\n\`\`\`json\n${resultStr}\n\`\`\`\n\n  </div>\n</details>\n`;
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
                        thoughtTokens: meta.thoughtsTokenCount || 0,
                        cachedPromptTokens: meta.cachedContentTokenCount || 0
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
            }
            break;
        }
    } catch (error: any) {
        console.error("Gemini API Stream Error:", error);
        throw error;
    }
}

/**
 * List the models available for the given credentials, paging through the SDK's
 * model pager. Returns `[]` when no API key is set; throws on request failure.
 */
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