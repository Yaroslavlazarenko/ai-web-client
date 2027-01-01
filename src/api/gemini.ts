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
import type { GoogleGenAI } from '@google/genai'; // the SDK itself is loaded on first use
import type { Attachment, GeminiModel, Message } from '../types/chat';

/** Helper to wrap raw 16-bit linear PCM base64 into a valid WAV base64 container */
function pcm16Base64ToWavBase64(pcmBase64: string, sampleRate = 24000, numChannels = 1): string {
    const binaryStr = atob(pcmBase64);
    const pcmLength = binaryStr.length;
    const headerLength = 44;
    const totalLength = headerLength + pcmLength;

    const buffer = new Uint8Array(totalLength);
    const view = new DataView(buffer.buffer);

    // "RIFF" chunk descriptor
    writeString(view, 0, 'RIFF');
    view.setUint32(4, totalLength - 8, true);
    writeString(view, 8, 'WAVE');

    // "fmt " sub-chunk
    writeString(view, 12, 'fmt ');
    view.setUint32(16, 16, true); // SubChunk1Size (16 for PCM)
    view.setUint16(20, 1, true);  // AudioFormat (1 for PCM)
    view.setUint16(22, numChannels, true);
    view.setUint32(24, sampleRate, true);
    const byteRate = sampleRate * numChannels * 2; // 16-bit = 2 bytes
    view.setUint32(28, byteRate, true);
    view.setUint16(32, numChannels * 2, true); // BlockAlign
    view.setUint16(34, 16, true); // BitsPerSample (16 bits)

    // "data" sub-chunk
    writeString(view, 36, 'data');
    view.setUint32(40, pcmLength, true);

    // Copy PCM bytes
    for (let i = 0; i < pcmLength; i++) {
        buffer[headerLength + i] = binaryStr.charCodeAt(i);
    }

    // Convert back to binary string and base64
    let bin = '';
    const chunk = 8192;
    for (let i = 0; i < buffer.length; i += chunk) {
        bin += String.fromCharCode.apply(null, Array.from(buffer.subarray(i, i + chunk)));
    }
    return btoa(bin);
}

function writeString(view: DataView, offset: number, string: string) {
    for (let i = 0; i < string.length; i++) {
        view.setUint8(offset + i, string.charCodeAt(i));
    }
}
import { getModelCapabilities } from "../utils/modelUtils";
import { closeOrphanedToolCalls } from '../utils/toolSanitizer';
import { plainCopy } from '../utils/plainCopy';
import { LargeStrings, toBody } from '../utils/jsonBlob';

/** Build the effective message text, appending artifact interaction state if present. */
function getMessageText(m: Message): string {
    if (!m.artifactState || Object.keys(m.artifactState).length === 0) return m.text;
    const stateLines = Object.entries(m.artifactState)
        .map(([title, state]) => `[Artifact "${title}" — user interaction state]: ${JSON.stringify(state)}`)
        .join('\n');
    return `${m.text}\n\n${stateLines}`;
}

/** Strip UI tool-call `<details>` and removed-tool placeholder blocks from a message's thought string. */
function stripToolBlocks(thought: string): string {
    return thought
        .replace(/<details class="tool-(?:call|completed|running|removed)"[\s\S]*?<\/details>/g, '')
        .replace(/<div class="tool-removed"[^>]*>[\s\S]*?<\/div>/g, '')
        .trim();
}

/**
 * Convert a stored Message into Gemini `Part[]`. Shared between `countTokens`,
 * `generateResponseStream`, and `generateResponseStreamWebSocket` so token counts
 * match outgoing requests. When `includeThoughtsInContext` is true, native
 * `{ thought: true, text }` parts are preserved in order from `rawParts` (falling
 * back to cleaned `m.thought` only when `rawParts` is absent).
 */
function buildMessageParts(
    m: Message,
    includeThoughtsInContext: boolean,
    opts: { excludeInlineData: boolean; cloneRawParts: boolean }
): any[] {
    let parts: any[] = [];
    const effectiveText = getMessageText(m);
    if (m.rawParts && m.rawParts.length > 0) {
        const rawParts = opts.cloneRawParts ? plainCopy(m.rawParts) : m.rawParts;
        closeOrphanedToolCalls({ rawParts }, { reason: 'Previous tool execution was interrupted', updateThought: false });

        parts = rawParts.filter((p: any) => {
            if (!p || typeof p !== 'object') return false;
            if (opts.excludeInlineData && 'inlineData' in p) return false;
            if ('thought' in p && p.thought) {
                return includeThoughtsInContext && Boolean(p.text || p.thoughtSignature);
            }
            if ('text' in p) return false;
            return true;
        });

        const hasSignatureInParts = parts.some((p: any) => p && typeof p === 'object' && 'thoughtSignature' in p && p.thoughtSignature);
        if (effectiveText || (!hasSignatureInParts && m.role === 'model' && m.thoughtSignature) || (parts.length === 0 && m.thought)) {
            const textPart: any = { text: effectiveText };
            if (m.role === 'model' && m.thoughtSignature) {
                textPart.thoughtSignature = m.thoughtSignature;
            }
            parts.push(textPart);
        }
    } else {
        const cleanThought = includeThoughtsInContext && m.role === 'model' && m.thought ? stripToolBlocks(m.thought) : '';
        if (cleanThought) {
            parts.push({ thought: true, text: cleanThought });
        }
        if (effectiveText || !cleanThought || (m.role === 'model' && m.thoughtSignature)) {
            const textPart: any = { text: effectiveText };
            if (m.role === 'model' && m.thoughtSignature) {
                textPart.thoughtSignature = m.thoughtSignature;
            }
            parts.push(textPart);
        }
    }

    if (m.attachments) {
        m.attachments.forEach(att => {
            attachFileToGeminiParts(att, parts);
        });
    }
    return parts;
}

// Module-level client cache (see getClient). The SDK client is reused as long as
// the (apiKey, baseUrl, customHeaders) triple is unchanged, so we don't rebuild it
// on every call. `currentHeadersKey` is the JSON-stringified headers used for the
// cheap equality check.
let genAIInstance: GoogleGenAI | null = null;
let currentApiKey: string = '';
let currentBaseUrl: string = '';
let currentHeadersKey: string = '';

/**
 * Convert an attachment into Gemini Content parts.
 *
 * Rules:
 * - `quote`: appended as blockquote text.
 * - `text-file`: appended as text with name.
 * - `link` / `sandbox-link` with external `url`: attached as a text download link.
 * - `content` (base64 / local media): sent as `inlineData` for supported
 *   media types (image, audio, video, pdf), or as a descriptive text line for others.
 */
function attachFileToGeminiParts(att: Attachment, parts: any[]) {
    const ensureTextPart = () => {
        let textPart = parts.find(p => p.text !== undefined);
        if (!textPart) {
            textPart = { text: '' };
            parts.unshift(textPart);
        }
        return textPart;
    };

    if (att.type === 'quote') {
        const quoted = att.content ? att.content.split('\n').map(line => `> ${line}`).join('\n') : '';
        const textPart = ensureTextPart();
        textPart.text += `\n\n[Quoted Context]:\n${quoted}`;
    } else if (att.type === 'text-file') {
        const textPart = ensureTextPart();
        textPart.text += `\n\n[Attached File: ${att.name}]\n${att.content || ''}`;
    } else if (att.type === 'link' && att.url && !att.url.startsWith('data:')) {
        const textPart = ensureTextPart();
        textPart.text += `\n\n[Attached File: ${att.name || 'file'}] Download link: ${att.url}`;
    } else if (att.type === 'sandbox-link' && att.url && !att.url.startsWith('data:')) {
        const textPart = ensureTextPart();
        textPart.text += `\n\n[Attached File: ${att.name || 'file'}] - This file is provided for sandbox usage. Download link: ${att.url}`;
    } else if (att.content) {
        const mime = att.mimeType || '';
        const isSupportedInlineMedia =
            att.type === 'image' ||
            att.type === 'pdf' ||
            mime.startsWith('image/') ||
            mime.startsWith('audio/') ||
            mime.startsWith('video/') ||
            mime === 'application/pdf';

        if (isSupportedInlineMedia) {
            let finalMime = mime;
            if (!finalMime) {
                if (att.type === 'image') finalMime = 'image/jpeg';
                else if (att.type === 'pdf') finalMime = 'application/pdf';
                else finalMime = 'application/octet-stream';
            }
            parts.push({
                inlineData: {
                    mimeType: finalMime,
                    data: att.content
                }
            });
        } else {
            const textPart = ensureTextPart();
            textPart.text += `\n\n[Attached File: ${att.name || 'file'}] (${att.mimeType || 'binary file'})`;
        }
    }
}

/**
 * Count the exact number of prompt tokens for a chat history plus an optional
 * in-progress user draft, using the Gemini `countTokens` endpoint.
 *
 * The history is rebuilt into Gemini `Content` parts; attachments are mapped by
 * type (quotes → blockquote text, text files → inline text, web link files →
 * text link, base64 media → `inlineData`). When a message has `rawParts` (a prior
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
    customHeaders?: Record<string, string>,
    includeThoughtsInContext: boolean = true
): Promise<number> {
    const headersKey = customHeaders?.['x-goog-api-key'] ||
                       customHeaders?.['x-api-key'] ||
                       customHeaders?.['x-target-api-key'] ||
                       customHeaders?.['x-base-api-key'] ||
                       (customHeaders?.['Authorization']?.replace(/^Bearer\s+/i, ''));

    const effectiveApiKey = (apiKey || headersKey || (baseUrl ? 'local-key' : '')).trim();
    if (!effectiveApiKey || !modelName) return 0;

    const mergedHeaders: Record<string, string> = { ...(customHeaders || {}) };
    if (effectiveApiKey && effectiveApiKey !== 'local-key') {
        if (!mergedHeaders['x-goog-api-key']) mergedHeaders['x-goog-api-key'] = effectiveApiKey;
        if (!mergedHeaders['x-api-key']) mergedHeaders['x-api-key'] = effectiveApiKey;
        if (!mergedHeaders['Authorization']) mergedHeaders['Authorization'] = `Bearer ${effectiveApiKey}`;
    }

    const ai = await getClient(effectiveApiKey, baseUrl, Object.keys(mergedHeaders).length > 0 ? mergedHeaders : undefined);

    const contents = history
        .filter(m => m.role !== 'error')
        .map(m => ({
            role: m.role === 'user' ? 'user' : 'model',
            parts: buildMessageParts(m, includeThoughtsInContext, { excludeInlineData: false, cloneRawParts: true }),
        }))
        .filter(c => c.parts.length > 0);

    if (currentUserText || currentUserAttachments?.length) {
        const userParts: any[] = [{ text: currentUserText || '' }];
        if (currentUserAttachments) {
            currentUserAttachments.forEach(att => {
                attachFileToGeminiParts(att, userParts);
            });
        }
        contents.push({ role: 'user', parts: userParts });
    }

    if (contents.length === 0) return 0;

    try {
        const response = await withHeldFiles(contents, contents => ai.models.countTokens({
            model: modelName,
            contents,
            config: signal ? { abortSignal: signal } : undefined,
        }));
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
// The SDK writes a request as one JSON string. With the photos of a whole chat in it that
// freezes the page (see utils/jsonBlob.ts), so the SDK only gets placeholders for them, and
// they are put back when it hands the request to `fetch`.
const heldForRequests = new Set<LargeStrings>();
let canHoldLargeStrings = false;

function restoreLargeStringsIn(apiClient: any): boolean {
    if (typeof apiClient?.apiCall !== 'function') return false; // a different SDK version
    const apiCall = apiClient.apiCall.bind(apiClient);
    apiClient.apiCall = async (url: string, init: RequestInit, ...rest: unknown[]) => {
        const body = init?.body;
        if (typeof body !== 'string') return apiCall(url, init, ...rest);
        const held = [...heldForRequests].find(large => large.isIn(body));
        return apiCall(url, { ...init, body: await toBody(held ? held.restore(body) : [body]) }, ...rest);
    };
    return true;
}

/** Run a request with the files in `contents` replaced by placeholders. */
async function withHeldFiles<T>(contents: any[], send: (contents: any[]) => Promise<T>): Promise<T> {
    if (!canHoldLargeStrings) return send(contents);
    const large = new LargeStrings();
    const light = contents.map(content => ({
        ...content,
        parts: content.parts.map((part: any) => part?.inlineData
            ? { ...part, inlineData: { ...part.inlineData, data: large.hold(part.inlineData.data) } }
            : part)
    }));
    if (large.isEmpty) return send(contents);
    heldForRequests.add(large);
    try {
        return await send(light);
    } finally {
        heldForRequests.delete(large);
    }
}

async function getClient(apiKey: string, baseUrl: string, customHeaders?: Record<string, string>): Promise<GoogleGenAI> {
    const sdk = await import('@google/genai');
    const config: any = {
        apiKey: apiKey,
    };

    const cleanBaseUrl = (baseUrl || '').trim().replace(/\/+$/, '');
    // Strip trailing /v1beta or /v1 because the @google/genai SDK automatically appends /v1beta
    const normalizedBaseUrl = cleanBaseUrl.replace(/\/(v1beta|v1)$/, '');

    if (normalizedBaseUrl || (customHeaders && Object.keys(customHeaders).length > 0)) {
        config.httpOptions = {};
        if (normalizedBaseUrl) {
            config.httpOptions.baseUrl = normalizedBaseUrl;
        }
        if (customHeaders && Object.keys(customHeaders).length > 0) {
            config.httpOptions.headers = customHeaders;
        }
    }

    const headersStr = customHeaders ? JSON.stringify(customHeaders) : '';

    // Reuse the cached instance if the parameters haven't changed
    if (!genAIInstance || currentApiKey !== apiKey || currentBaseUrl !== normalizedBaseUrl || currentHeadersKey !== headersStr) {
        genAIInstance = new sdk.GoogleGenAI(config);
        canHoldLargeStrings = restoreLargeStringsIn((genAIInstance as any).apiClient);
        currentApiKey = apiKey;
        currentBaseUrl = normalizedBaseUrl;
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
    customHeaders?: Record<string, string>,
    speechVoice?: string,
    onHeaderModel?: (model: string) => void,
    includeThoughtsInContext: boolean = true
): AsyncGenerator<{
    text?: string;
    thought?: string;
    thoughtSignature?: string;
    model?: string;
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
    const ai = await getClient(apiKey, baseUrl, customHeaders);

    const contents = history
        .filter(m => m.role !== 'error')
        .map(m => ({
            role: m.role === 'user' ? 'user' : 'model',
            parts: buildMessageParts(m, includeThoughtsInContext, { excludeInlineData: true, cloneRawParts: false }),
        }))
        .filter(c => c.parts.length > 0);

    const capabilities = getModelCapabilities(modelName);
    const supportsThinking = capabilities.supportsThinking;
    const thinkingType = capabilities.thinkingType;

    // Models with audio output (TTS) do not support system instructions (developer instruction)
    const requestConfig: any = {
        systemInstruction: (systemInstruction && !capabilities.isAudioOutput) ? { parts: [{ text: systemInstruction }] } : undefined,
        abortSignal: signal
    };

    if (capabilities.isAudioOutput) {
        requestConfig.responseModalities = ['AUDIO'];
        if (speechVoice) {
            requestConfig.speechConfig = {
                voiceConfig: {
                    prebuiltVoiceConfig: {
                        voiceName: speechVoice
                    }
                }
            };
        }
    }
    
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
        let currentStream = await withHeldFiles(contents, contents => ai.models.generateContentStream({
            model: modelName,
            contents,
            config: requestConfig
        }));

        let accumulatedParts: any[] = [];

        // Infinite loop, letting the model make as many tool calls as it needs
        while (true) {
            let funcCall: any = null;
            let lastSeenSignature: string | undefined = undefined;

            let accumulatedAudioPcm: string = '';
            let audioMimeType: string = '';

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
                        accumulatedParts.push(plainCopy(p));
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
                        const mime = p.inlineData.mimeType || 'image/png';
                        if (mime.startsWith('audio/')) {
                            // Accumulate PCM audio chunks across the stream into a single coherent track
                            accumulatedAudioPcm += p.inlineData.data;
                            audioMimeType = mime;
                        } else {
                            if (!chunkAttachments) chunkAttachments = [];
                            chunkAttachments.push({
                                id: crypto.randomUUID(),
                                name: `generated_image_${Date.now()}.png`,
                                content: p.inlineData.data,
                                type: 'image',
                                mimeType: mime
                            });
                        }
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
                    model: (chunk as any).modelVersion || undefined,
                    sources: chunkSources,
                    attachments: chunkAttachments,
                    rawParts: accumulatedParts
                };
            }

            // Once the stream completes, if we accumulated audio chunks, yield the single complete WAV file
            if (accumulatedAudioPcm) {
                let audioData = accumulatedAudioPcm;
                let finalMime = audioMimeType;
                let ext = 'wav';

                if (audioMimeType.includes('pcm') || audioMimeType.includes('L16') || audioMimeType.includes('l16')) {
                    try {
                        const rateMatch = audioMimeType.match(/rate=(\d+)/i);
                        const sampleRate = rateMatch ? parseInt(rateMatch[1], 10) : 24000;
                        audioData = pcm16Base64ToWavBase64(accumulatedAudioPcm, sampleRate, 1);
                        finalMime = 'audio/wav';
                    } catch (e) {
                        console.error('Failed to convert accumulated PCM to WAV:', e);
                    }
                } else if (audioMimeType.includes('mp3') || audioMimeType.includes('mpeg')) {
                    ext = 'mp3';
                }

                yield {
                    text: '',
                    thought: '',
                    thoughtSignature: lastSeenSignature,
                    attachments: [{
                        id: crypto.randomUUID(),
                        name: `generated_audio_${Date.now()}.${ext}`,
                        content: audioData,
                        type: 'text-file',
                        mimeType: finalMime
                    }],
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
 * Resilient WebSocket generator for MCP Relay.
 * Preserves execution in the relay background for up to 1 hour even if network/tab drops.
 * Supports auto-reconnect and returns ACKs for every delivered tool and text chunk.
 */
export async function* generateResponseStreamWebSocket(
    apiKey: string,
    relayWsUrl: string,
    history: Message[],
    modelName: string,
    systemInstruction?: string,
    thinkingLevel?: 'minimal' | 'low' | 'medium' | 'high',
    thinkingBudget?: number,
    signal?: AbortSignal,
    customHeaders?: Record<string, string>,
    speechVoice?: string,
    taskId?: string,
    includeThoughtsInContext: boolean = true,
    isResume: boolean = false,
    steerSignal?: AbortSignal
): AsyncGenerator<{
    text?: string;
    thought?: string;
    thoughtSignature?: string;
    usage?: {
        historyPrompt: number;
        historyResponse: number;
        toolTokens: number;
        thoughtTokens: number;
        cachedPromptTokens?: number;
    };
    model?: string;
    sources?: { uri: string; title: string }[];
    attachments?: Attachment[];
    rawParts?: any[];
}> {
    const effectiveTaskId = taskId || `turn_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;

    const contents = history
        .filter(m => m.role !== 'error')
        .map(m => ({
            role: m.role === 'user' ? 'user' : 'model',
            parts: buildMessageParts(m, includeThoughtsInContext, { excludeInlineData: true, cloneRawParts: false }),
        }))
        .filter(c => c.parts.length > 0);

    const capabilities = getModelCapabilities(modelName);
    const requestConfig: any = {
        systemInstruction: (systemInstruction && !capabilities.isAudioOutput) ? { parts: [{ text: systemInstruction }] } : undefined
    };

    if (capabilities.supportsThinking) {
        const thinkingConfig: any = {};
        if (capabilities.thinkingType === 'level') {
            let safeLevel = thinkingLevel || 'high';
            if (modelName.includes('-pro') && (safeLevel === 'minimal' || safeLevel === 'medium')) {
                safeLevel = 'high';
            }
            thinkingConfig.thinkingLevel = safeLevel.toUpperCase();
            thinkingConfig.includeThoughts = true;
        } else if (capabilities.thinkingType === 'budget') {
            if (thinkingBudget !== undefined && thinkingBudget >= 0) thinkingConfig.thinkingBudget = thinkingBudget;
            if (thinkingBudget !== 0) thinkingConfig.includeThoughts = true;
        }
        if (Object.keys(thinkingConfig).length > 0) requestConfig.thinkingConfig = thinkingConfig;
    }

    const payload = {
        contents,
        config: requestConfig
    };

    const wsUrl = relayWsUrl.replace(/^http/, 'ws').replace(/\/+$/, '').replace(/\/v\d+(?:beta)?$/i, '') + '/ws/generate';

    let lastReceivedIndex = 0;
    let isCompleted = false;
    let reconnectFailures = 0;
    const MAX_RECONNECT_FAILURES = 10;
    let accumulatedParts: any[] = [];
    let lastSeenSignature: string | undefined = undefined;
    let accumulatedAudioPcm: string = '';
    let audioMimeType: string = 'audio/wav';

    while (!isCompleted) {
        if (signal?.aborted) break;

        let ws: WebSocket;
        try {
            ws = new WebSocket(wsUrl);
            await new Promise<void>((resolve, reject) => {
                if (signal?.aborted) {
                    try { ws.close(); } catch {}
                    reject(new DOMException('Aborted', 'AbortError'));
                    return;
                }
                const onAbortDuringConnect = () => {
                    try { ws.close(); } catch {}
                    reject(new DOMException('Aborted', 'AbortError'));
                };
                signal?.addEventListener('abort', onAbortDuringConnect, { once: true });
                ws.onopen = () => {
                    signal?.removeEventListener('abort', onAbortDuringConnect);
                    resolve();
                };
                ws.onerror = (err) => {
                    signal?.removeEventListener('abort', onAbortDuringConnect);
                    reject(err);
                };
            });
            reconnectFailures = 0;
        } catch (e) {
            if (signal?.aborted) return;
            reconnectFailures += 1;
            if (reconnectFailures >= MAX_RECONNECT_FAILURES) {
                console.error('Failed to connect WebSocket for MCP Relay:', e);
                throw new Error('Failed to connect to MCP Relay WebSocket.');
            }
            await new Promise(resolve => setTimeout(resolve, 1000));
            continue;
        }

        // Send start or resume payload
        const action = (isResume || lastReceivedIndex > 0) ? 'resume' : 'start';
        ws.send(JSON.stringify({
            action,
            protocol: 'gemini',
            support_batch: true,
            task_id: effectiveTaskId,
            request_id: effectiveTaskId,
            resume_from_index: lastReceivedIndex,
            api_key: apiKey,
            base_url: customHeaders?.['x-target-base-url'] || customHeaders?.['x-base-url'] || import.meta.env.VITE_GEMINI_API_BASE_URL || '',
            model_name: modelName,
            mcp_servers: customHeaders?.['x-mcp-servers'],
            mcp_excluded_tools: customHeaders?.['x-mcp-excluded-tools'],
            payload
        }));

        const sendSteer = () => {
            if (ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ action: 'steer', task_id: effectiveTaskId }));
            }
        };
        if (steerSignal?.aborted) {
            sendSteer();
        } else if (steerSignal) {
            steerSignal.addEventListener('abort', sendSteer, { once: true });
        }

        // Async iterator bridge
        type WSChunkEntry = { index: number; data: any; model?: string };
        type WSEvent =
            | ({ type: 'chunk' } & WSChunkEntry)
            | { type: 'batch'; chunks: WSChunkEntry[]; has_more?: boolean }
            | { type: 'steering' }
            | { type: 'done'; error?: string; stopped_reason?: string }
            | { type: 'error'; code?: string; message: string };
        const eventQueue: WSEvent[] = [];
        let notifyEvent: (() => void) | null = null;
        let wsClosed = false;

        const onAbortSignal = () => {
            if (ws.readyState === WebSocket.OPEN) {
                try {
                    ws.send(JSON.stringify({ action: 'cancel', task_id: effectiveTaskId }));
                } catch {}
            }
            try { ws.close(); } catch {}
            if (notifyEvent) {
                notifyEvent();
                notifyEvent = null;
            }
        };
        if (signal?.aborted) {
            onAbortSignal();
        } else if (signal) {
            signal.addEventListener('abort', onAbortSignal, { once: true });
        }

        ws.onmessage = (event) => {
            try {
                const parsed = JSON.parse(event.data);
                eventQueue.push(parsed);
                if (notifyEvent) {
                    notifyEvent();
                    notifyEvent = null;
                }
            } catch (e) {
                console.warn('Invalid JSON from MCP Relay WS:', event.data);
            }
        };

        ws.onclose = () => {
            wsClosed = true;
            if (notifyEvent) {
                notifyEvent();
                notifyEvent = null;
            }
        };

        ws.onerror = (err) => {
            wsClosed = true;
            if (notifyEvent) {
                notifyEvent();
                notifyEvent = null;
            }
        };

        let receivedEventInSocket = false;
        while (!wsClosed || eventQueue.length > 0) {
            if (signal?.aborted) {
                ws.close();
                return;
            }

            if (eventQueue.length === 0) {
                await new Promise<void>((res) => { notifyEvent = res; });
                continue;
            }

            receivedEventInSocket = true;
            const item = eventQueue.shift()!;
            if (item.type === 'chunk' || item.type === 'batch') {
                // Drain consecutive queued chunk/batch events together so backlog replay
                // yields a single coalesced update instead of triggering hundreds of renders.
                const rawEntries: WSChunkEntry[] =
                    item.type === 'batch' ? [...item.chunks] : [item];
                while (eventQueue.length > 0 && (eventQueue[0].type === 'chunk' || eventQueue[0].type === 'batch')) {
                    const next = eventQueue.shift()!;
                    if (next.type === 'batch') {
                        rawEntries.push(...next.chunks);
                    } else if (next.type === 'chunk') {
                        rawEntries.push(next);
                    }
                }

                let textOutput = '';
                let thoughtOutput = '';
                let signatureOutput = '';
                let mergedUsage: any = undefined;
                let mergedModel: string | undefined = undefined;
                let chunkAttachments: Attachment[] | undefined = undefined;
                let highestIndex = lastReceivedIndex - 1;

                for (const entry of rawEntries) {
                    if (entry.index >= highestIndex) {
                        highestIndex = entry.index;
                    }
                    lastReceivedIndex = Math.max(lastReceivedIndex, entry.index + 1);

                    const chunkData = entry.data;
                    const candidate = chunkData?.candidates?.[0];
                    const parts = candidate?.content?.parts || [];

                    parts.forEach((p: any) => {
                        const lastPart = accumulatedParts[accumulatedParts.length - 1];
                        const isThought = 'thought' in p && p.thought;
                        const isText = !isThought && 'text' in p && p.text;

                        if (isText && lastPart && 'text' in lastPart && !('thought' in lastPart)) {
                            lastPart.text += p.text;
                        } else if (isThought && lastPart && 'thought' in lastPart && lastPart.thought) {
                            lastPart.text += p.text;
                        } else if (!('inlineData' in p)) {
                            accumulatedParts.push(plainCopy(p));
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
                            const mime = p.inlineData.mimeType || 'image/png';
                            if (mime.startsWith('audio/')) {
                                // Accumulate PCM audio chunks across the stream into a single coherent track
                                accumulatedAudioPcm += p.inlineData.data;
                                audioMimeType = mime;
                            } else {
                                if (!chunkAttachments) chunkAttachments = [];
                                chunkAttachments.push({
                                    id: crypto.randomUUID(),
                                    name: `generated_image_${Date.now()}.png`,
                                    content: p.inlineData.data,
                                    type: 'image',
                                    mimeType: mime
                                });
                            }
                        }
                    });

                    if (chunkData?.usageMetadata) {
                        const meta = chunkData.usageMetadata;
                        mergedUsage = {
                            historyPrompt: meta.promptTokenCount || 0,
                            historyResponse: meta.candidatesTokenCount || 0,
                            toolTokens: meta.toolUsePromptTokenCount || 0,
                            thoughtTokens: meta.thoughtsTokenCount || 0,
                            cachedPromptTokens: meta.cachedContentTokenCount || 0
                        };
                    }
                    if (chunkData?.modelVersion || entry.model) {
                        mergedModel = chunkData?.modelVersion || entry.model;
                    }
                }

                if (highestIndex >= 0 && ws.readyState === WebSocket.OPEN) {
                    ws.send(JSON.stringify({ action: 'ack', task_id: effectiveTaskId, index: highestIndex }));
                }

                yield {
                    text: textOutput,
                    thought: thoughtOutput,
                    thoughtSignature: signatureOutput,
                    usage: mergedUsage,
                    model: mergedModel,
                    attachments: chunkAttachments,
                    rawParts: accumulatedParts
                };
            } else if (item.type === 'steering') {
                // Relay acknowledged graceful stop; keep reading until current tools finish and `done` arrives
                continue;
            } else if (item.type === 'done') {
                steerSignal?.removeEventListener('abort', sendSteer);
                signal?.removeEventListener('abort', onAbortSignal);
                isCompleted = true;
                if (ws.readyState === WebSocket.OPEN) {
                    ws.send(JSON.stringify({ action: 'ack', task_id: effectiveTaskId, final: true }));
                    ws.close();
                }
                if (item.error) {
                    throw new Error(item.error);
                }
                break;
            } else if (item.type === 'error') {
                steerSignal?.removeEventListener('abort', sendSteer);
                signal?.removeEventListener('abort', onAbortSignal);
                const err: any = new Error(item.message || 'MCP Relay task failed');
                if (item.code) err.code = item.code;
                throw err;
            }
        }
        steerSignal?.removeEventListener('abort', sendSteer);
        signal?.removeEventListener('abort', onAbortSignal);

        if (!isCompleted && !signal?.aborted) {
            if (!receivedEventInSocket) {
                reconnectFailures += 1;
                if (reconnectFailures >= MAX_RECONNECT_FAILURES) {
                    throw new Error('Lost connection to MCP Relay WebSocket.');
                }
            }
            await new Promise(resolve => setTimeout(resolve, 1000));
        }
    }
}

// The Gemini catalog and the provider list ask for the same models at startup
const modelRequests = new Map<string, Promise<GeminiModel[]>>();

/** List available models; identical requests in flight share one response. */
export function fetchAvailableModels(apiKey: string, baseUrl: string, customHeaders?: Record<string, string>): Promise<GeminiModel[]> {
    const key = JSON.stringify([apiKey, baseUrl, customHeaders || null]);
    let request = modelRequests.get(key);
    if (!request) {
        request = requestAvailableModels(apiKey, baseUrl, customHeaders).finally(() => modelRequests.delete(key));
        modelRequests.set(key, request);
    }
    return request;
}

async function requestAvailableModels(apiKey: string, baseUrl: string, customHeaders?: Record<string, string>): Promise<GeminiModel[]> {
    if (!apiKey) return [];
    const ai = await getClient(apiKey, baseUrl, customHeaders);

    try {
        const pager = await ai.models.list();
        const models: GeminiModel[] = [];

        for await (const model of pager) {
            // The SDK's Pager has a bug where an empty nextPageToken ("") causes hasNextPage()
            // to return true, fetching an empty page and yielding undefined. Break safely if so.
            if (!model) break;
            const name = (model as any).name || (typeof model === 'string' ? model : '');
            if (!name) continue;

            const supportedMethods = (model as any).supportedGenerationMethods || (model as any).methods || [];
            const rawVoices = (model as any).capability_options?.voices || (model as any).voices || (model as any).voice_details?.map((v: any) => v.name) || [];
            models.push({
                name,
                displayName: (model as any).displayName || name || 'Unknown Model',
                description: (model as any).description || '',
                supportedActions: Array.isArray(supportedMethods) ? supportedMethods : [],
                voices: Array.isArray(rawVoices) ? rawVoices.filter(Boolean) : []
            });
        }
        return models;
    } catch (error) {
        console.error('Failed to fetch models:', error);
        throw error;
    }
}