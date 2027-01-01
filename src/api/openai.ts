/**
 * OpenAI-compatible transport layer (built on the `openai` SDK).
 *
 * Used for any endpoint speaking the OpenAI Chat Completions protocol — the
 * official API, local models, alternative providers, or MCP Relay when MCP tools
 * are enabled. Supports text streaming, image inputs, reasoning deltas, and MCP
 * relay tool-execution tracing (`mcp_events`).
 */
import type OpenAI from 'openai'; // the SDK itself is loaded on first use
import type { Stream } from 'openai/streaming';
import type { Message } from '../types/chat';
import { jsonBody } from '../utils/jsonBlob';
import { closeOrphanedToolCalls } from '../utils/toolSanitizer';

/** Build the effective message text, appending artifact interaction state if present. */
function getMessageText(m: Message): string {
    if (!m.artifactState || Object.keys(m.artifactState).length === 0) return m.text;
    const stateLines = Object.entries(m.artifactState)
        .map(([title, state]) => `[Artifact "${title}" — user interaction state]: ${JSON.stringify(state)}`)
        .join('\n');
    return `${m.text}\n\n${stateLines}`;
}

/** Map the app's internal role to an OpenAI chat role. `error` messages are never
 *  sent, but default to `user` defensively. */
function mapRoleToOpenAI(role: 'user' | 'model' | 'error'): 'user' | 'assistant' {
    if (role === 'model') return 'assistant';
    return 'user'; // We shouldn't send 'error' messages, but default to user just in case
}

/** List model ids from an OpenAI-compatible endpoint. Throws on failure. */
export async function fetchOpenAIModels(apiKey: string, baseUrl: string, customHeaders?: Record<string, string>): Promise<string[]> {
    const config: any = {
        apiKey: apiKey || 'no-key',
        baseURL: baseUrl,
        dangerouslyAllowBrowser: true
    };
    if (customHeaders && Object.keys(customHeaders).length > 0) {
        config.defaultHeaders = customHeaders;
    }
    const { default: OpenAIClient } = await import('openai');
    const client = new OpenAIClient(config);

    try {
        const response = await client.models.list();
        return response.data.map(m => m.id);
    } catch (error) {
        console.error("Failed to fetch OpenAI models:", error);
        throw error;
    }
}

/**
 * Stream a chat completion from an OpenAI-compatible endpoint (or via MCP Relay).
 *
 * The system instruction is sent as a leading `system` message. History is mapped
 * to OpenAI messages (including tool call / tool response turns stored in `rawParts`).
 * Usage is requested via `stream_options.include_usage` and mapped to the internal
 * shape (`toolTokens`/`thoughtTokens` are always 0; cached tokens come from
 * `prompt_tokens_details.cached_tokens` when the provider reports them).
 */
type OpenAIStreamChunk = {
    text?: string;
    thought?: string;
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

/** Strip UI tool-call `<details>` and removed-tool placeholder blocks from a message's thought string. */
function stripToolBlocks(thought: string): string {
    return thought
        .replace(/<details class="tool-(?:call|completed|running|removed)"[\s\S]*?<\/details>/g, '')
        .replace(/<div class="tool-removed"[^>]*>[\s\S]*?<\/div>/g, '')
        .trim();
}

/** Build OpenAI Chat Completions `messages` from internal history (shared between HTTP and WS). */
function buildOpenAIMessages(
    history: Message[],
    systemInstruction?: string,
    includeThoughtsInContext: boolean = true
): OpenAI.Chat.ChatCompletionMessageParam[] {
    const messages: OpenAI.Chat.ChatCompletionMessageParam[] = [];

    if (systemInstruction) {
        messages.push({
            role: 'system',
            content: systemInstruction
        });
    }

    for (const msg of history) {
        if (msg.role === 'error') continue;

        const role = mapRoleToOpenAI(msg.role);

        let assistantReasoning = '';

        // Reconstruct prior assistant tool_calls + tool response turns from rawParts
        if (msg.role === 'model' && msg.rawParts && msg.rawParts.some(p => p && typeof p === 'object' && 'functionCall' in p)) {
            closeOrphanedToolCalls(msg, { reason: 'Previous tool execution was interrupted', updateThought: false });

            let pendingToolCalls: OpenAI.Chat.ChatCompletionMessageToolCall[] = [];
            let pendingReasoning = '';
            const callIdsByName: Record<string, string[]> = {};
            let syntheticSeq = 0;

            const flushToolCalls = () => {
                if (pendingToolCalls.length > 0) {
                    const toolCallMsg: any = {
                        role: 'assistant',
                        content: null,
                        tool_calls: pendingToolCalls
                    };
                    if (includeThoughtsInContext && pendingReasoning) {
                        toolCallMsg.reasoning_content = pendingReasoning;
                    }
                    messages.push(toolCallMsg);
                    pendingToolCalls = [];
                    pendingReasoning = '';
                }
            };

            for (const part of msg.rawParts) {
                if (!part || typeof part !== 'object') continue;
                if (includeThoughtsInContext && 'thought' in part && part.thought && typeof part.text === 'string') {
                    pendingReasoning += part.text;
                } else if ('functionCall' in part && part.functionCall?.name) {
                    const fc = part.functionCall;
                    const callId = fc.id || `call_hist_${syntheticSeq++}`;
                    if (!callIdsByName[fc.name]) callIdsByName[fc.name] = [];
                    callIdsByName[fc.name].push(callId);
                    pendingToolCalls.push({
                        id: callId,
                        type: 'function',
                        function: {
                            name: fc.name,
                            arguments: typeof fc.args === 'string' ? fc.args : JSON.stringify(fc.args || {})
                        }
                    });
                } else if ('functionResponse' in part && part.functionResponse?.name) {
                    flushToolCalls();
                    const fr = part.functionResponse;
                    const matchedId = fr.id || callIdsByName[fr.name]?.shift() || `call_hist_${syntheticSeq++}`;
                    messages.push({
                        role: 'tool',
                        tool_call_id: matchedId,
                        content: typeof fr.response === 'string' ? fr.response : JSON.stringify(fr.response ?? {})
                    } as OpenAI.Chat.ChatCompletionToolMessageParam);
                }
            }
            flushToolCalls();
            if (includeThoughtsInContext && pendingReasoning) {
                assistantReasoning = pendingReasoning;
            }
        } else if (includeThoughtsInContext && msg.role === 'model') {
            if (msg.rawParts && msg.rawParts.length > 0) {
                assistantReasoning = msg.rawParts
                    .filter(p => p && typeof p === 'object' && 'thought' in p && p.thought && typeof p.text === 'string')
                    .map(p => p.text)
                    .join('');
            } else if (msg.thought) {
                assistantReasoning = stripToolBlocks(msg.thought);
            }
        }

        let content: OpenAI.Chat.ChatCompletionContentPart[] = [];

        const effectiveText = getMessageText(msg);
        if (effectiveText) {
            content.push({ type: 'text', text: effectiveText });
        }

        // Mapping for attachments
        if (msg.attachments && msg.attachments.length > 0) {
            for (const att of msg.attachments) {
                if (att.type === 'image' && (att.content || att.url)) {
                    content.push({
                        type: 'image_url',
                        image_url: {
                            url: att.content ? (att.content.startsWith('data:') ? att.content : `data:${att.mimeType || 'image/jpeg'};base64,${att.content}`) : att.url!
                        }
                    });
                } else if (att.type === 'link' && att.url && !att.url.startsWith('data:')) {
                    content.push({
                        type: 'text',
                        text: `\n\n[Attached File: ${att.name || 'file'}] Download link: ${att.url}`
                    });
                } else if (att.type === 'quote') {
                    const quoted = att.content ? att.content.split('\n').map(line => `> ${line}`).join('\n') : '';
                    content.push({
                        type: 'text',
                        text: `\n\n[Quoted Context]:\n${quoted}`
                    });
                } else if (att.type === 'text-file') {
                    content.push({
                        type: 'text',
                        text: `\n\n[Attached File: ${att.name}]\n${att.content || ''}`
                    });
                }
            }
        }

        // If no content parts were created, skip empty turn (unless carrying reasoning)
        if (content.length === 0 && !msg.text && !assistantReasoning) {
            continue;
        }

        const outMsg: any = {
            role: role,
            content: content.length === 0
                ? ''
                : (content.length === 1 && content[0].type === 'text' ? content[0].text : content)
        };
        if (assistantReasoning) {
            outMsg.reasoning_content = assistantReasoning;
        }
        messages.push(outMsg as OpenAI.Chat.ChatCompletionMessageParam);
    }

    return messages;
}

/** Parse one OpenAI SSE/WS chunk into the app's normalized stream chunk shape. */
function processOpenAIChunk(chunk: any, accumulatedParts: any[]): OpenAIStreamChunk | null {
    if (!chunk || typeof chunk !== 'object') return null;

    if (chunk.error) {
        const msg = typeof chunk.error === 'string' ? chunk.error : (chunk.error.message || 'Upstream OpenAI error');
        throw new Error(msg);
    }

    const delta = chunk.choices?.[0]?.delta as any;
    const content: string = delta?.content || '';
    const reasoning: string = delta?.reasoning_content || delta?.reasoning || delta?.thought || '';
    const mcpEvents: any[] | undefined = chunk.mcp_events;
    const usage = chunk.usage;

    let thoughtOutput = reasoning;

    if (reasoning) {
        const lastPart = accumulatedParts[accumulatedParts.length - 1];
        if (lastPart && 'thought' in lastPart && lastPart.thought && 'text' in lastPart) {
            lastPart.text += reasoning;
        } else {
            accumulatedParts.push({ text: reasoning, thought: true });
        }
    }

    if (Array.isArray(mcpEvents)) {
        for (const ev of mcpEvents) {
            if (!ev || typeof ev !== 'object') continue;
            if (ev.type === 'tool_call') {
                const toolName = ev.name || 'tool';
                accumulatedParts.push({
                    functionCall: {
                        id: ev.id,
                        name: toolName,
                        args: ev.args || {}
                    }
                });
                let argsStr = '';
                try {
                    argsStr = typeof ev.args === 'string' ? ev.args : JSON.stringify(ev.args || {}, null, 2);
                } catch {
                    argsStr = String(ev.args);
                }
                thoughtOutput += `\n<details class="tool-call" data-tool="${toolName}">\n  <summary>\n    <div class="tool-summary-left">\n      <span class="tool-spin"></span>\n      <span>Using <b>${toolName}</b>...</span>\n    </div>\n    <span class="tool-chevron"></span>\n  </summary>\n  <div class="tool-content">\n\n\`\`\`json\n${argsStr}\n\`\`\`\n\n  </div>\n</details>\n`;
            } else if (ev.type === 'tool_result') {
                const toolName = ev.name || 'tool';
                accumulatedParts.push({
                    functionResponse: {
                        id: ev.id,
                        name: toolName,
                        response: ev.response || {}
                    }
                });
                let resultStr = '';
                try {
                    resultStr = typeof ev.response === 'string' ? ev.response : JSON.stringify(ev.response || {}, null, 2);
                } catch {
                    resultStr = String(ev.response);
                }
                thoughtOutput += `\n<details class="tool-completed" data-tool="${toolName}">\n  <summary>\n    <div class="tool-summary-left">\n      <span class="tool-check"></span>\n      <span><b>${toolName}</b> returned a result</span>\n    </div>\n    <span class="tool-chevron"></span>\n  </summary>\n  <div class="tool-content">\n\n\`\`\`json\n${resultStr}\n\`\`\`\n\n  </div>\n</details>\n`;
            }
        }
    }

    if (content) {
        const lastPart = accumulatedParts[accumulatedParts.length - 1];
        if (lastPart && 'text' in lastPart && !('thought' in lastPart)) {
            lastPart.text += content;
        } else {
            accumulatedParts.push({ text: content });
        }
    }

    let mappedUsage;
    if (usage) {
        mappedUsage = {
            historyPrompt: usage.prompt_tokens || 0,
            historyResponse: usage.completion_tokens || 0,
            toolTokens: 0,
            thoughtTokens: 0,
            cachedPromptTokens: usage.prompt_tokens_details?.cached_tokens || 0
        };
    }

    if (content || thoughtOutput || mappedUsage || chunk.model) {
        return {
            text: content || undefined,
            thought: thoughtOutput || undefined,
            model: chunk.model || undefined,
            usage: mappedUsage,
            rawParts: accumulatedParts.length > 0 ? accumulatedParts : undefined
        };
    }
    return null;
}

export async function* generateOpenAIResponseStream(
    apiKey: string,
    baseUrl: string,
    history: Message[],
    modelName: string,
    systemInstruction?: string,
    signal?: AbortSignal,
    customHeaders?: Record<string, string>,
    includeThoughtsInContext: boolean = true
): AsyncGenerator<OpenAIStreamChunk> {

    const config: any = {
        apiKey: apiKey || 'no-key',
        baseURL: baseUrl,
        dangerouslyAllowBrowser: true, // Required for running in the browser
    };
    if (customHeaders && Object.keys(customHeaders).length > 0) {
        config.defaultHeaders = customHeaders;
    }
    const { default: OpenAIClient } = await import('openai');
    const client = new OpenAIClient(config);
    const messages = buildOpenAIMessages(history, systemInstruction, includeThoughtsInContext);
    const accumulatedParts: any[] = [];

    try {
        // `chat.completions.create` would turn the photos of the whole chat into one string
        const stream = await client.post<Stream<OpenAI.Chat.ChatCompletionChunk>>('/chat/completions', {
            body: await jsonBody({
                model: modelName,
                messages: messages,
                stream: true,
                stream_options: { include_usage: true }
            }),
            headers: { 'Content-Type': 'application/json' },
            stream: true,
            signal
        }) as Stream<OpenAI.Chat.ChatCompletionChunk>;

        for await (const chunk of stream) {
            const parsed = processOpenAIChunk(chunk, accumulatedParts);
            if (parsed) yield parsed;
        }
    } catch (error: any) {
        console.error("OpenAI generation error:", error);
        throw error;
    }
}

/**
 * Stream an OpenAI-compatible chat completion via MCP Relay WebSocket (`/ws/generate`,
 * `protocol: "openai"`). Survives page reloads and transient disconnects for up to 1 hour.
 */
export async function* generateOpenAIResponseStreamWebSocket(
    apiKey: string,
    relayWsUrl: string,
    history: Message[],
    modelName: string,
    systemInstruction?: string,
    signal?: AbortSignal,
    customHeaders?: Record<string, string>,
    includeThoughtsInContext: boolean = true,
    taskId?: string,
    isResume: boolean = false,
    steerSignal?: AbortSignal
): AsyncGenerator<OpenAIStreamChunk> {
    const effectiveTaskId = taskId || `turn_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
    const messages = buildOpenAIMessages(history, systemInstruction, includeThoughtsInContext);
    const payload = {
        model: modelName,
        messages,
        stream: true,
        stream_options: { include_usage: true }
    };

    const wsUrl = relayWsUrl.replace(/^http/, 'ws').replace(/\/+$/, '').replace(/\/v\d+(?:beta)?$/i, '') + '/ws/generate';
    let lastReceivedIndex = 0;
    let isCompleted = false;
    let reconnectFailures = 0;
    const MAX_RECONNECT_FAILURES = 10;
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
        } catch (e) {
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
            protocol: 'openai',
            support_batch: true,
            task_id: effectiveTaskId,
            request_id: effectiveTaskId,
            resume_from_index: lastReceivedIndex,
            api_key: customHeaders?.['x-target-api-key'] || apiKey || '',
            base_url: customHeaders?.['x-target-base-url'] || 'https://api.openai.com/v1',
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
                console.warn('Invalid JSON from MCP Relay WS (OpenAI):', event.data);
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
                // Drain consecutive queued chunk/batch events together so backlog replay
                // yields a single coalesced update instead of triggering hundreds of renders.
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
                let mergedModel: string | undefined = undefined;
                let mergedUsage: any = undefined;
                let hasAnyParsed = false;
                let highestIndex = lastReceivedIndex - 1;

                for (const entry of rawEntries) {
                    if (entry.index >= highestIndex) {
                        highestIndex = entry.index;
                    }
                    lastReceivedIndex = Math.max(lastReceivedIndex, entry.index + 1);
                    const parsed = processOpenAIChunk(entry.data, accumulatedParts);
                    if (parsed) {
                        hasAnyParsed = true;
                        if (parsed.text) mergedText += parsed.text;
                        if (parsed.thought) mergedThought += parsed.thought;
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
                        model: mergedModel,
                        usage: mergedUsage,
                        rawParts: accumulatedParts
                    };
                }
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
