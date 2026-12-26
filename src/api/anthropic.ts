/**
 * Anthropic Messages API transport layer.
 *
 * Supports direct calls to `https://api.anthropic.com` (with browser CORS header
 * `anthropic-dangerous-direct-browser-access: true`), custom Anthropic-compatible
 * proxies, and MCP Relay routing (both HTTP SSE and resilient WebSocket `/ws/generate`
 * with `protocol: "anthropic"`).
 */
import type { Attachment, Message } from '../types/chat';
import { jsonBody } from '../utils/jsonBlob';
import { closeOrphanedToolCalls } from '../utils/toolSanitizer';

export type AnthropicStreamChunk = {
    text?: string;
    thought?: string;
    thoughtSignature?: string;
    model?: string;
    rawParts?: any[];
    usage?: {
        historyPrompt: number;
        historyResponse: number;
        toolTokens: number;
        thoughtTokens: number;
        cachedPromptTokens?: number;
    };
};

const DEFAULT_ANTHROPIC_BASE_URL = 'https://api.anthropic.com';
const DEFAULT_ANTHROPIC_VERSION = '2023-06-01';
const FALLBACK_ANTHROPIC_MODELS = [
    'claude-opus-5-6',
    'claude-sonnet-5-6',
    'claude-haiku-5-5',
    'claude-fable-5-2',
    'claude-opus-4-6',
    'claude-sonnet-4-6',
    'claude-haiku-4-5',
];

/** Build the effective message text, appending artifact interaction state if present. */
function getMessageText(m: Message): string {
    if (!m.artifactState || Object.keys(m.artifactState).length === 0) return m.text;
    const stateLines = Object.entries(m.artifactState)
        .map(([title, state]) => `[Artifact "${title}" — user interaction state]: ${JSON.stringify(state)}`)
        .join('\n');
    return `${m.text}\n\n${stateLines}`;
}

/** Resolve an Anthropic endpoint URL from a configured base URL. */
function resolveAnthropicEndpoint(
    baseUrl: string,
    endpoint: 'messages' | 'messages/count_tokens' | 'models'
): string {
    const clean = (baseUrl || DEFAULT_ANTHROPIC_BASE_URL).trim().replace(/\/+$/, '');
    if (endpoint === 'messages') {
        if (/\/messages$/i.test(clean)) return clean;
        if (/\/v\d+(?:beta)?$/i.test(clean)) return `${clean}/messages`;
        return `${clean}/v1/messages`;
    }
    if (endpoint === 'messages/count_tokens') {
        if (/\/messages\/count_tokens$/i.test(clean)) return clean;
        if (/\/messages$/i.test(clean)) return `${clean}/count_tokens`;
        if (/\/v\d+(?:beta)?$/i.test(clean)) return `${clean}/messages/count_tokens`;
        return `${clean}/v1/messages/count_tokens`;
    }
    // models
    const root = clean
        .replace(/\/messages\/count_tokens$/i, '')
        .replace(/\/messages$/i, '');
    if (/\/v\d+(?:beta)?$/i.test(root)) return `${root}/models`;
    return `${root}/v1/models`;
}

/** Case-insensitive header lookup helper. */
function hasHeader(headers: Record<string, string>, target: string): boolean {
    const lower = target.toLowerCase();
    return Object.keys(headers).some(k => k.toLowerCase() === lower);
}

/** Build standard Anthropic request headers merged with optional custom/MCP headers. */
function buildAnthropicHeaders(
    apiKey: string,
    customHeaders?: Record<string, string>,
    includeContentType: boolean = true
): Record<string, string> {
    const headers: Record<string, string> = {};
    if (includeContentType) {
        headers['Content-Type'] = 'application/json';
    }
    headers['anthropic-version'] = DEFAULT_ANTHROPIC_VERSION;
    headers['anthropic-dangerous-direct-browser-access'] = 'true';

    if (customHeaders) {
        for (const [k, v] of Object.entries(customHeaders)) {
            if (k && v !== undefined && v !== null) {
                headers[k] = String(v);
            }
        }
    }

    const trimmedKey = (apiKey || '').trim();
    if (trimmedKey && !hasHeader(headers, 'x-api-key') && !hasHeader(headers, 'authorization')) {
        headers['x-api-key'] = trimmedKey;
    }

    return headers;
}

/** Strip base64 data URL prefix and whitespace (Anthropic rejects newlines in base64 payloads). */
function extractCleanBase64(raw: string): string {
    const trimmed = (raw || '').trim();
    const commaIdx = trimmed.indexOf(',');
    const payload = trimmed.startsWith('data:') && commaIdx !== -1
        ? trimmed.slice(commaIdx + 1)
        : trimmed;
    return payload.replace(/\s+/g, '');
}

/** Detect Claude 4.6+ / 5.x models that use adaptive thinking + effort (and reject budget_tokens / disabled). */
export function isAdaptiveClaudeModel(modelName: string): boolean {
    const lower = (modelName || '').toLowerCase();
    return /(?:claude-(?:opus|sonnet|haiku|fable)-|claude-|(?:opus|sonnet|haiku|fable)[-.]?)(?:4[-.](?:[6-9]|\d{2})|[5-9](?:[-.]\d+)?)/.test(lower);
}

/** Detect Claude 3.7 – 4.5 models that use explicit thinking budget_tokens. */
export function isBudgetThinkingClaudeModel(modelName: string): boolean {
    if (isAdaptiveClaudeModel(modelName)) return false;
    const lower = (modelName || '').toLowerCase();
    return /(?:claude-(?:opus|sonnet|haiku)-|claude-)(?:3[-.]7|4(?:[-.][0-5]|-2025))/.test(lower);
}

/** Build `max_tokens`, `thinking`, and `output_config` parameters matching Anthropic's model rules. */
function buildThinkingAndTokenParams(
    modelName: string,
    thinkingLevel?: 'minimal' | 'low' | 'medium' | 'high',
    thinkingBudget?: number,
    disableThinking: boolean = false
): {
    max_tokens: number;
    thinking?: Record<string, any>;
    output_config?: Record<string, any>;
} {
    if (disableThinking) {
        return { max_tokens: 1024 };
    }

    if (isAdaptiveClaudeModel(modelName)) {
        const effortMap: Record<string, 'low' | 'medium' | 'high'> = {
            minimal: 'low',
            low: 'low',
            medium: 'medium',
            high: 'high',
        };
        const effort = effortMap[thinkingLevel || 'high'] || 'high';
        return {
            max_tokens: 16384,
            thinking: { type: 'adaptive', display: 'summarized' },
            output_config: { effort },
        };
    }

    if (isBudgetThinkingClaudeModel(modelName)) {
        if (thinkingBudget === 0) {
            return { max_tokens: 8192 };
        }
        const budget = !thinkingBudget || thinkingBudget === -1
            ? 8192
            : Math.max(1024, thinkingBudget);
        return {
            max_tokens: Math.max(16384, budget + 4096),
            thinking: { type: 'enabled', budget_tokens: budget },
        };
    }

    return { max_tokens: 8192 };
}

type AnthropicMessageParam = {
    role: 'user' | 'assistant';
    content: any[];
};

/** Push content blocks onto the Anthropic message list, merging consecutive turns of the same role. */
function pushAnthropicBlocks(
    messages: AnthropicMessageParam[],
    role: 'user' | 'assistant',
    blocks: any[]
) {
    const validBlocks = blocks.filter(b => {
        if (!b || typeof b !== 'object') return false;
        if (b.type === 'text') return typeof b.text === 'string' && b.text.length > 0;
        return true;
    });
    if (validBlocks.length === 0) return;

    const prev = messages[messages.length - 1];
    if (prev && prev.role === role) {
        prev.content.push(...validBlocks);
    } else {
        messages.push({ role, content: [...validBlocks] });
    }
}

/** Convert an array of Attachment objects to Anthropic content blocks. */
function buildAttachmentBlocks(attachments?: Attachment[]): any[] {
    if (!attachments || attachments.length === 0) return [];
    const blocks: any[] = [];

    for (const att of attachments) {
        if (att.type === 'image' && (att.content || att.url)) {
            if (att.content) {
                const cleanB64 = extractCleanBase64(att.content);
                let mediaType = att.mimeType || 'image/jpeg';
                const prefixMatch = att.content.match(/^data:([^;,]+);base64,/i);
                if (prefixMatch?.[1]) {
                    mediaType = prefixMatch[1];
                }
                if (cleanB64) {
                    blocks.push({
                        type: 'image',
                        source: {
                            type: 'base64',
                            media_type: mediaType,
                            data: cleanB64,
                        },
                    });
                }
            } else if (att.url && !att.url.startsWith('data:')) {
                blocks.push({
                    type: 'image',
                    source: {
                        type: 'url',
                        url: att.url,
                    },
                });
            }
        } else if (att.type === 'pdf' && (att.content || att.url)) {
            if (att.content) {
                const cleanB64 = extractCleanBase64(att.content);
                if (cleanB64) {
                    blocks.push({
                        type: 'document',
                        source: {
                            type: 'base64',
                            media_type: 'application/pdf',
                            data: cleanB64,
                        },
                    });
                }
            } else if (att.url && !att.url.startsWith('data:')) {
                blocks.push({
                    type: 'document',
                    source: {
                        type: 'url',
                        url: att.url,
                    },
                });
            }
        } else if (att.type === 'link' && att.url && !att.url.startsWith('data:')) {
            blocks.push({
                type: 'text',
                text: `\n\n[Attached File: ${att.name || 'file'}] Download link: ${att.url}`,
            });
        } else if (att.type === 'quote') {
            const quoted = att.content ? att.content.split('\n').map(line => `> ${line}`).join('\n') : '';
            blocks.push({
                type: 'text',
                text: `\n\n[Quoted Context]:\n${quoted}`,
            });
        } else if (att.type === 'text-file') {
            blocks.push({
                type: 'text',
                text: `\n\n[Attached File: ${att.name}]\n${att.content || ''}`,
            });
        }
    }

    return blocks;
}

/**
 * Convert internal chat history into strictly valid Anthropic `messages`:
 * - `error` messages are skipped.
 * - Signed `thinking` / `redacted_thinking` blocks are preserved verbatim when `includeThoughtsInContext` is enabled.
 * - Tool calls and responses stored in `rawParts` are reconstructed as `assistant` (`tool_use`) + `user` (`tool_result`) turns.
 * - Consecutive same-role turns are merged, and the list always begins with a `user` message.
 */
export function buildAnthropicMessages(
    history: Message[],
    includeThoughtsInContext: boolean = true
): AnthropicMessageParam[] {
    const messages: AnthropicMessageParam[] = [];

    for (const msg of history) {
        if (msg.role === 'error') continue;

        if (msg.role === 'user') {
            const userBlocks: any[] = [];
            const effectiveText = getMessageText(msg);
            if (effectiveText) {
                userBlocks.push({ type: 'text', text: effectiveText });
            }
            userBlocks.push(...buildAttachmentBlocks(msg.attachments));
            pushAnthropicBlocks(messages, 'user', userBlocks);
            continue;
        }

        // Model / assistant turn
        if (msg.rawParts && msg.rawParts.some(p => p && typeof p === 'object' && 'functionCall' in p)) {
            closeOrphanedToolCalls(msg, { reason: 'Previous tool execution was interrupted', updateThought: false });

            let pendingAssistantBlocks: any[] = [];
            let pendingToolResults: any[] = [];
            const callIdsByName: Record<string, string[]> = {};
            let syntheticSeq = 0;
            let emittedAnyTextFromParts = false;

            const flushAssistant = () => {
                if (pendingAssistantBlocks.length > 0) {
                    pushAnthropicBlocks(messages, 'assistant', pendingAssistantBlocks);
                    pendingAssistantBlocks = [];
                }
            };

            const flushToolResults = () => {
                if (pendingToolResults.length > 0) {
                    pushAnthropicBlocks(messages, 'user', pendingToolResults);
                    pendingToolResults = [];
                }
            };

            for (const part of msg.rawParts) {
                if (!part || typeof part !== 'object') continue;

                if (part.thought && includeThoughtsInContext) {
                    // Anthropic requires a valid signature on replayed thinking blocks
                    if (typeof part.signature === 'string' && part.signature && typeof part.text === 'string' && part.text) {
                        flushToolResults();
                        pendingAssistantBlocks.push({
                            type: 'thinking',
                            thinking: part.text,
                            signature: part.signature,
                        });
                    }
                } else if (part.redactedThinking && part.data && includeThoughtsInContext) {
                    flushToolResults();
                    pendingAssistantBlocks.push({
                        type: 'redacted_thinking',
                        data: part.data,
                    });
                } else if ('functionCall' in part && part.functionCall?.name) {
                    flushToolResults();
                    const fc = part.functionCall;
                    const callId = fc.id || `toolu_hist_${syntheticSeq++}`;
                    if (!callIdsByName[fc.name]) callIdsByName[fc.name] = [];
                    callIdsByName[fc.name].push(callId);

                    let inputObj: Record<string, any> = {};
                    if (fc.args && typeof fc.args === 'object' && !Array.isArray(fc.args)) {
                        inputObj = fc.args;
                    } else if (typeof fc.args === 'string') {
                        try {
                            const parsed = JSON.parse(fc.args);
                            inputObj = parsed && typeof parsed === 'object' && !Array.isArray(parsed)
                                ? parsed
                                : { value: parsed };
                        } catch {
                            inputObj = {};
                        }
                    }

                    pendingAssistantBlocks.push({
                        type: 'tool_use',
                        id: callId,
                        name: fc.name,
                        input: inputObj,
                    });
                } else if ('functionResponse' in part && part.functionResponse?.name) {
                    flushAssistant();
                    const fr = part.functionResponse;
                    const matchedId = fr.id || callIdsByName[fr.name]?.shift() || `toolu_hist_${syntheticSeq++}`;
                    pendingToolResults.push({
                        type: 'tool_result',
                        tool_use_id: matchedId,
                        content: typeof fr.response === 'string' ? fr.response : JSON.stringify(fr.response ?? {}),
                    });
                } else if (typeof part.text === 'string' && part.text && !part.thought) {
                    flushToolResults();
                    emittedAnyTextFromParts = true;
                    pendingAssistantBlocks.push({ type: 'text', text: part.text });
                }
            }

            flushAssistant();
            flushToolResults();

            const effectiveText = getMessageText(msg);
            if (!emittedAnyTextFromParts && effectiveText) {
                pushAnthropicBlocks(messages, 'assistant', [{ type: 'text', text: effectiveText }]);
            }
            continue;
        }

        const assistantBlocks: any[] = [];
        if (includeThoughtsInContext && msg.rawParts && msg.rawParts.length > 0) {
            for (const part of msg.rawParts) {
                if (!part || typeof part !== 'object') continue;
                if (part.thought && typeof part.signature === 'string' && part.signature && typeof part.text === 'string' && part.text) {
                    assistantBlocks.push({
                        type: 'thinking',
                        thinking: part.text,
                        signature: part.signature,
                    });
                } else if (part.redactedThinking && part.data) {
                    assistantBlocks.push({
                        type: 'redacted_thinking',
                        data: part.data,
                    });
                }
            }
        }

        const effectiveText = getMessageText(msg);
        if (effectiveText) {
            assistantBlocks.push({ type: 'text', text: effectiveText });
        }

        pushAnthropicBlocks(messages, 'assistant', assistantBlocks);
    }

    if (messages.length > 0 && messages[0].role !== 'user') {
        messages.unshift({ role: 'user', content: [{ type: 'text', text: 'Continue.' }] });
    }

    return messages;
}

/**
 * List available model IDs from an Anthropic or Anthropic-compatible endpoint (`GET /v1/models`).
 * Throws on authentication/server errors; falls back to known Claude models only if `/v1/models` is unimplemented (404/405/501).
 */
export async function fetchAnthropicModels(
    apiKey: string,
    baseUrl: string,
    customHeaders?: Record<string, string>
): Promise<string[]> {
    const url = resolveAnthropicEndpoint(baseUrl, 'models');
    const headers = buildAnthropicHeaders(apiKey, customHeaders, false);

    const response = await fetch(url, {
        method: 'GET',
        headers,
    });

    if (!response.ok) {
        if ([404, 405, 501].includes(response.status)) {
            return [...FALLBACK_ANTHROPIC_MODELS];
        }
        let errMessage = `HTTP ${response.status}`;
        try {
            const errJson = await response.json();
            if (errJson?.error?.message) errMessage = errJson.error.message;
        } catch {}
        throw new Error(`Failed to fetch Anthropic models: ${errMessage}`);
    }

    const data = await response.json();
    if (Array.isArray(data?.data) && data.data.length > 0) {
        return data.data.map((m: any) => m.id || m.name || String(m)).filter(Boolean);
    }
    if (Array.isArray(data?.models) && data.models.length > 0) {
        return data.models.map((m: any) => m.id || m.name || String(m)).filter(Boolean);
    }

    return [...FALLBACK_ANTHROPIC_MODELS];
}

/**
 * Count exact input tokens using `POST /v1/messages/count_tokens`.
 * Never throws into the UI — returns `0` on any error so callers fall back to local estimates.
 */
export async function countAnthropicTokens(
    apiKey: string,
    baseUrl: string,
    modelName: string,
    history: Message[],
    systemInstruction?: string,
    attachments?: Attachment[],
    signal?: AbortSignal,
    customHeaders?: Record<string, string>,
    includeThoughtsInContext: boolean = true
): Promise<number> {
    try {
        const effectiveHistory = [...history];
        if (attachments && attachments.length > 0) {
            effectiveHistory.push({
                id: 'count_tokens_attachment_probe',
                sessionId: 'count_tokens',
                role: 'user',
                text: '',
                attachments,
                timestamp: Date.now(),
            });
        }

        const messages = buildAnthropicMessages(effectiveHistory, includeThoughtsInContext);
        if (messages.length === 0) return 0;

        const payload: Record<string, any> = {
            model: modelName,
            messages,
        };
        if (systemInstruction) {
            payload.system = systemInstruction;
        }

        const url = resolveAnthropicEndpoint(baseUrl, 'messages/count_tokens');
        const headers = buildAnthropicHeaders(apiKey, customHeaders, true);
        const response = await fetch(url, {
            method: 'POST',
            headers,
            body: await jsonBody(payload),
            signal,
        });

        if (!response.ok) {
            return 0;
        }

        const data = await response.json();
        return typeof data?.input_tokens === 'number' ? data.input_tokens : 0;
    } catch {
        return 0;
    }
}

interface AnthropicStreamParserState {
    model?: string;
    inputTokens: number;
    cacheCreationTokens: number;
    cacheReadTokens: number;
    outputTokens: number;
    blocks: Record<number, {
        type: string;
        id?: string;
        name?: string;
        inputJson?: string;
        partRef?: any;
    }>;
}

function createStreamParserState(): AnthropicStreamParserState {
    return {
        inputTokens: 0,
        cacheCreationTokens: 0,
        cacheReadTokens: 0,
        outputTokens: 0,
        blocks: {},
    };
}

function formatToolCallHtml(toolName: string, argsObj: any): string {
    let argsStr = '';
    try {
        argsStr = typeof argsObj === 'string' ? argsObj : JSON.stringify(argsObj || {}, null, 2);
    } catch {
        argsStr = String(argsObj);
    }
    return `\n<details class="tool-call" data-tool="${toolName}">\n  <summary>\n    <div class="tool-summary-left">\n      <span class="tool-spin"></span>\n      <span>Using <b>${toolName}</b>...</span>\n    </div>\n    <span class="tool-chevron"></span>\n  </summary>\n  <div class="tool-content">\n\n\`\`\`json\n${argsStr}\n\`\`\`\n\n  </div>\n</details>\n`;
}

function formatToolCompletedHtml(toolName: string, respObj: any): string {
    let resultStr = '';
    try {
        resultStr = typeof respObj === 'string' ? respObj : JSON.stringify(respObj || {}, null, 2);
    } catch {
        resultStr = String(respObj);
    }
    return `\n<details class="tool-completed" data-tool="${toolName}">\n  <summary>\n    <div class="tool-summary-left">\n      <span class="tool-check"></span>\n      <span><b>${toolName}</b> returned a result</span>\n    </div>\n    <span class="tool-chevron"></span>\n  </summary>\n  <div class="tool-content">\n\n\`\`\`json\n${resultStr}\n\`\`\`\n\n  </div>\n</details>\n`;
}

function buildUsageFromState(state: AnthropicStreamParserState) {
    const totalInput = state.inputTokens + state.cacheCreationTokens + state.cacheReadTokens;
    return {
        historyPrompt: totalInput,
        historyResponse: state.outputTokens,
        toolTokens: 0,
        thoughtTokens: 0,
        cachedPromptTokens: state.cacheReadTokens,
    };
}

/** Parse one Anthropic SSE event (or MCP Relay `mcp_event`) into the app's normalized chunk shape. */
function processAnthropicEvent(
    eventData: any,
    state: AnthropicStreamParserState,
    accumulatedParts: any[]
): AnthropicStreamChunk | null {
    if (!eventData || typeof eventData !== 'object') return null;

    if (eventData.type === 'error' || eventData.error) {
        const errObj = eventData.error;
        const msg = typeof errObj === 'string'
            ? errObj
            : (errObj?.message || 'Anthropic upstream error');
        throw new Error(msg);
    }

    if (eventData.type === 'ping') {
        return null;
    }

    let textOutput = '';
    let thoughtOutput = '';
    let thoughtSigOutput: string | undefined = undefined;
    let usageUpdated = false;
    let modelUpdated: string | undefined = undefined;

    if (eventData.type === 'message_start') {
        const msg = eventData.message || {};
        if (msg.model) {
            state.model = msg.model;
            modelUpdated = msg.model;
        }
        const u = msg.usage || {};
        if (typeof u.input_tokens === 'number') state.inputTokens = u.input_tokens;
        if (typeof u.cache_creation_input_tokens === 'number') state.cacheCreationTokens = u.cache_creation_input_tokens;
        if (typeof u.cache_read_input_tokens === 'number') state.cacheReadTokens = u.cache_read_input_tokens;
        if (typeof u.output_tokens === 'number') state.outputTokens = u.output_tokens;
        usageUpdated = Boolean(msg.usage);
    } else if (eventData.type === 'content_block_start') {
        const idx = Number(eventData.index ?? 0);
        const cb = eventData.content_block || {};
        if (cb.type === 'text') {
            const part = { text: cb.text || '' };
            accumulatedParts.push(part);
            state.blocks[idx] = { type: 'text', partRef: part };
            if (cb.text) textOutput = cb.text;
        } else if (cb.type === 'thinking') {
            const part: any = { text: cb.thinking || '', thought: true };
            if (cb.signature) {
                part.signature = cb.signature;
                thoughtSigOutput = cb.signature;
            }
            accumulatedParts.push(part);
            state.blocks[idx] = { type: 'thinking', partRef: part };
            if (cb.thinking) thoughtOutput = cb.thinking;
        } else if (cb.type === 'redacted_thinking') {
            const part = { redactedThinking: true, data: cb.data || '' };
            accumulatedParts.push(part);
            state.blocks[idx] = { type: 'redacted_thinking', partRef: part };
        } else if (cb.type === 'tool_use') {
            state.blocks[idx] = {
                type: 'tool_use',
                id: cb.id,
                name: cb.name || 'tool',
                inputJson: cb.input && Object.keys(cb.input).length > 0 ? JSON.stringify(cb.input) : '',
            };
        } else {
            state.blocks[idx] = { type: cb.type || 'unknown' };
        }
    } else if (eventData.type === 'content_block_delta') {
        const idx = Number(eventData.index ?? 0);
        const delta = eventData.delta || {};
        const block = state.blocks[idx];

        if (delta.type === 'text_delta' && typeof delta.text === 'string') {
            textOutput += delta.text;
            if (block?.partRef) {
                block.partRef.text += delta.text;
            } else {
                const lastPart = accumulatedParts[accumulatedParts.length - 1];
                if (lastPart && 'text' in lastPart && !lastPart.thought) {
                    lastPart.text += delta.text;
                } else {
                    accumulatedParts.push({ text: delta.text });
                }
            }
        } else if (delta.type === 'thinking_delta' && typeof delta.thinking === 'string') {
            thoughtOutput += delta.thinking;
            if (block?.partRef) {
                block.partRef.text += delta.thinking;
            } else {
                const lastPart = accumulatedParts[accumulatedParts.length - 1];
                if (lastPart && lastPart.thought && 'text' in lastPart) {
                    lastPart.text += delta.thinking;
                } else {
                    accumulatedParts.push({ text: delta.thinking, thought: true });
                }
            }
        } else if (delta.type === 'signature_delta' && typeof delta.signature === 'string') {
            if (block?.partRef) {
                block.partRef.signature = (block.partRef.signature || '') + delta.signature;
                thoughtSigOutput = block.partRef.signature;
            }
        } else if (delta.type === 'input_json_delta' && typeof delta.partial_json === 'string') {
            if (block) {
                block.inputJson = (block.inputJson || '') + delta.partial_json;
            }
        }
    } else if (eventData.type === 'content_block_stop') {
        const idx = Number(eventData.index ?? 0);
        const block = state.blocks[idx];
        if (block && block.type === 'tool_use') {
            let parsedArgs: any = {};
            if (block.inputJson && block.inputJson.trim()) {
                try {
                    parsedArgs = JSON.parse(block.inputJson);
                } catch {
                    parsedArgs = { _raw: block.inputJson };
                }
            }
            const toolName = block.name || 'tool';
            accumulatedParts.push({
                functionCall: {
                    id: block.id,
                    name: toolName,
                    args: parsedArgs,
                },
            });
            thoughtOutput += formatToolCallHtml(toolName, parsedArgs);
        }
    } else if (eventData.type === 'message_delta') {
        const u = eventData.usage;
        if (u && typeof u === 'object') {
            if (typeof u.input_tokens === 'number') state.inputTokens = u.input_tokens;
            if (typeof u.cache_creation_input_tokens === 'number') state.cacheCreationTokens = u.cache_creation_input_tokens;
            if (typeof u.cache_read_input_tokens === 'number') state.cacheReadTokens = u.cache_read_input_tokens;
            if (typeof u.output_tokens === 'number') state.outputTokens = u.output_tokens;
            usageUpdated = true;
        }
    }

    if (Array.isArray(eventData.mcp_events)) {
        for (const ev of eventData.mcp_events) {
            if (!ev || typeof ev !== 'object') continue;
            if (ev.type === 'tool_call') {
                const toolName = ev.name || 'tool';
                accumulatedParts.push({
                    functionCall: {
                        id: ev.id,
                        name: toolName,
                        args: ev.args || {},
                    },
                });
                thoughtOutput += formatToolCallHtml(toolName, ev.args || {});
            } else if (ev.type === 'tool_result') {
                const toolName = ev.name || 'tool';
                accumulatedParts.push({
                    functionResponse: {
                        id: ev.id,
                        name: toolName,
                        response: ev.response || {},
                    },
                });
                thoughtOutput += formatToolCompletedHtml(toolName, ev.response || {});
            }
        }
    }

    if (textOutput || thoughtOutput || thoughtSigOutput || usageUpdated || modelUpdated) {
        return {
            text: textOutput || undefined,
            thought: thoughtOutput || undefined,
            thoughtSignature: thoughtSigOutput,
            model: modelUpdated,
            usage: usageUpdated ? buildUsageFromState(state) : undefined,
            rawParts: accumulatedParts.length > 0 ? accumulatedParts : undefined,
        };
    }

    return null;
}

/**
 * Stream an Anthropic Messages API response over HTTP/SSE (direct or via MCP Relay).
 */
export async function* generateAnthropicResponseStream(
    apiKey: string,
    baseUrl: string,
    history: Message[],
    modelName: string,
    systemInstruction?: string,
    thinkingLevel?: 'minimal' | 'low' | 'medium' | 'high',
    thinkingBudget?: number,
    signal?: AbortSignal,
    customHeaders?: Record<string, string>,
    includeThoughtsInContext: boolean = true,
    options?: { disableThinking?: boolean }
): AsyncGenerator<AnthropicStreamChunk> {
    const messages = buildAnthropicMessages(history, includeThoughtsInContext);
    const thinkingAndTokens = buildThinkingAndTokenParams(
        modelName,
        thinkingLevel,
        thinkingBudget,
        Boolean(options?.disableThinking)
    );

    const requestBody: Record<string, any> = {
        model: modelName,
        messages,
        stream: true,
        ...thinkingAndTokens,
    };
    if (systemInstruction) {
        requestBody.system = systemInstruction;
    }

    const url = resolveAnthropicEndpoint(baseUrl, 'messages');
    const headers = buildAnthropicHeaders(apiKey, customHeaders, true);

    const response = await fetch(url, {
        method: 'POST',
        headers,
        body: await jsonBody(requestBody),
        signal,
    });

    if (!response.ok) {
        let errorMessage = `HTTP ${response.status} ${response.statusText}`;
        try {
            const text = await response.text();
            const parsed = JSON.parse(text);
            if (parsed?.error?.message) {
                errorMessage = parsed.error.message;
            } else if (text) {
                errorMessage = text;
            }
        } catch {}
        throw new Error(errorMessage);
    }

    if (!response.body) {
        throw new Error('Anthropic response did not include a stream body.');
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    const state = createStreamParserState();
    const accumulatedParts: any[] = [];

    try {
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop() ?? '';

            for (const rawLine of lines) {
                const line = rawLine.trim();
                if (!line || line.startsWith(':') || line.startsWith('event:')) continue;
                if (!line.startsWith('data:')) continue;
                const dataStr = line.slice(5).trim();
                if (!dataStr || dataStr === '[DONE]') continue;

                let parsed: any;
                try {
                    parsed = JSON.parse(dataStr);
                } catch {
                    continue;
                }

                const chunk = processAnthropicEvent(parsed, state, accumulatedParts);
                if (chunk) yield chunk;
            }
        }

        buffer += decoder.decode();
        if (buffer.trim()) {
            for (const rawLine of buffer.split('\n')) {
                const line = rawLine.trim();
                if (!line.startsWith('data:')) continue;
                const dataStr = line.slice(5).trim();
                if (!dataStr || dataStr === '[DONE]') continue;
                try {
                    const parsed = JSON.parse(dataStr);
                    const chunk = processAnthropicEvent(parsed, state, accumulatedParts);
                    if (chunk) yield chunk;
                } catch {}
            }
        }
    } finally {
        try {
            reader.releaseLock();
        } catch {}
    }
}

/**
 * Stream an Anthropic Messages API response via MCP Relay WebSocket (`/ws/generate`,
 * `protocol: "anthropic"`). Survives page reloads and transient disconnects for up to 1 hour.
 */
export async function* generateAnthropicResponseStreamWebSocket(
    apiKey: string,
    relayWsUrl: string,
    history: Message[],
    modelName: string,
    systemInstruction?: string,
    thinkingLevel?: 'minimal' | 'low' | 'medium' | 'high',
    thinkingBudget?: number,
    signal?: AbortSignal,
    customHeaders?: Record<string, string>,
    includeThoughtsInContext: boolean = true,
    taskId?: string,
    isResume: boolean = false,
    steerSignal?: AbortSignal
): AsyncGenerator<AnthropicStreamChunk> {
    const effectiveTaskId = taskId || `turn_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
    const messages = buildAnthropicMessages(history, includeThoughtsInContext);
    const thinkingAndTokens = buildThinkingAndTokenParams(modelName, thinkingLevel, thinkingBudget, false);

    const payload: Record<string, any> = {
        model: modelName,
        messages,
        stream: true,
        ...thinkingAndTokens,
    };
    if (systemInstruction) {
        payload.system = systemInstruction;
    }

    const forwardHeaders: Record<string, string> = {};
    if (customHeaders) {
        for (const [k, v] of Object.entries(customHeaders)) {
            const kl = k.toLowerCase();
            if (
                !kl.startsWith('x-mcp-') &&
                !kl.startsWith('x-target-') &&
                !kl.startsWith('x-base-') &&
                kl !== 'x-relay-api-key' &&
                kl !== 'x-request-id' &&
                kl !== 'x-api-key'
            ) {
                forwardHeaders[k] = v;
            }
        }
    }

    const wsUrl = relayWsUrl.replace(/^http/, 'ws').replace(/\/+$/, '').replace(/\/v\d+(?:beta)?$/i, '') + '/ws/generate';
    let lastReceivedIndex = 0;
    let isCompleted = false;
    let reconnectFailures = 0;
    const MAX_RECONNECT_FAILURES = 10;
    const streamState = createStreamParserState();
    const accumulatedParts: any[] = [];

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
        } catch {
            if (signal?.aborted) return;
            reconnectFailures += 1;
            if (reconnectFailures >= MAX_RECONNECT_FAILURES) {
                throw new Error('Failed to connect to MCP Relay WebSocket.');
            }
            await new Promise(resolve => setTimeout(resolve, 1000));
            continue;
        }

        const action = (isResume || lastReceivedIndex > 0) ? 'resume' : 'start';
        ws.send(JSON.stringify({
            action,
            protocol: 'anthropic',
            support_batch: true,
            task_id: effectiveTaskId,
            request_id: effectiveTaskId,
            resume_from_index: lastReceivedIndex,
            api_key: customHeaders?.['x-target-api-key'] || apiKey || '',
            base_url: customHeaders?.['x-target-base-url'] || DEFAULT_ANTHROPIC_BASE_URL,
            model_name: modelName,
            mcp_servers: customHeaders?.['x-mcp-servers'],
            mcp_excluded_tools: customHeaders?.['x-mcp-excluded-tools'],
            headers: Object.keys(forwardHeaders).length > 0 ? forwardHeaders : undefined,
            payload,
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

        type WSEvent =
            | { type: 'chunk'; index: number; data: any; model?: string }
            | { type: 'batch'; chunks: Array<{ index: number; data: any; model?: string }>; has_more?: boolean }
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
                eventQueue.push(JSON.parse(event.data));
                if (notifyEvent) {
                    notifyEvent();
                    notifyEvent = null;
                }
            } catch (e) {
                console.warn('Invalid JSON from MCP Relay WS (Anthropic):', event.data);
            }
        };
        ws.onclose = () => {
            wsClosed = true;
            if (notifyEvent) {
                notifyEvent();
                notifyEvent = null;
            }
        };
        ws.onerror = () => {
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
                const rawEntries: Array<{ index: number; data: any; model?: string }> =
                    item.type === 'batch' ? [...item.chunks] : [item];
                while (eventQueue.length > 0 && (eventQueue[0].type === 'chunk' || eventQueue[0].type === 'batch')) {
                    const next = eventQueue.shift()!;
                    if (next.type === 'batch') {
                        rawEntries.push(...next.chunks);
                    } else if (next.type === 'chunk') {
                        rawEntries.push(next);
                    }
                }

                let mergedText = '';
                let mergedThought = '';
                let mergedSig: string | undefined = undefined;
                let mergedModel: string | undefined = undefined;
                let mergedUsage: any = undefined;
                let hasAnyParsed = false;
                let highestIndex = lastReceivedIndex - 1;

                for (const entry of rawEntries) {
                    if (entry.index >= highestIndex) {
                        highestIndex = entry.index;
                    }
                    lastReceivedIndex = Math.max(lastReceivedIndex, entry.index + 1);
                    const parsed = processAnthropicEvent(entry.data, streamState, accumulatedParts);
                    if (parsed) {
                        hasAnyParsed = true;
                        if (parsed.text) mergedText += parsed.text;
                        if (parsed.thought) mergedThought += parsed.thought;
                        if (parsed.thoughtSignature) mergedSig = parsed.thoughtSignature;
                        if (parsed.model) mergedModel = parsed.model;
                        else if (entry.model) mergedModel = entry.model;
                        if (parsed.usage) mergedUsage = parsed.usage;
                    } else if (entry.model) {
                        mergedModel = entry.model;
                    }
                }

                if (highestIndex >= 0 && ws.readyState === WebSocket.OPEN) {
                    ws.send(JSON.stringify({ action: 'ack', task_id: effectiveTaskId, index: highestIndex }));
                }

                if (hasAnyParsed) {
                    yield {
                        text: mergedText || undefined,
                        thought: mergedThought || undefined,
                        thoughtSignature: mergedSig,
                        model: mergedModel,
                        usage: mergedUsage,
                        rawParts: accumulatedParts,
                    };
                }
            } else if (item.type === 'steering') {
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
