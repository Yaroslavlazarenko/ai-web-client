/**
 * OpenAI-compatible transport layer (built on the `openai` SDK).
 *
 * Used for any endpoint speaking the OpenAI Chat Completions protocol — the
 * official API, local models, alternative providers, or MCP Relay when MCP tools
 * are enabled. Supports text streaming, image inputs, reasoning deltas, and MCP
 * relay tool-execution tracing (`mcp_events`).
 */
import OpenAI from 'openai';
import type { Message } from '../types/chat';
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
    const client = new OpenAI(config);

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
export async function* generateOpenAIResponseStream(
    apiKey: string,
    baseUrl: string,
    history: Message[],
    modelName: string,
    systemInstruction?: string,
    signal?: AbortSignal,
    customHeaders?: Record<string, string>
): AsyncGenerator<{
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
}> {

    const config: any = {
        apiKey: apiKey || 'no-key',
        baseURL: baseUrl,
        dangerouslyAllowBrowser: true, // Required for running in the browser
    };
    if (customHeaders && Object.keys(customHeaders).length > 0) {
        config.defaultHeaders = customHeaders;
    }
    const client = new OpenAI(config);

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

        // Reconstruct prior assistant tool_calls + tool response turns from rawParts
        if (msg.role === 'model' && msg.rawParts && msg.rawParts.some(p => p && typeof p === 'object' && 'functionCall' in p)) {
            closeOrphanedToolCalls(msg, { reason: 'Previous tool execution was interrupted', updateThought: false });

            let pendingToolCalls: OpenAI.Chat.ChatCompletionMessageToolCall[] = [];
            const callIdsByName: Record<string, string[]> = {};
            let syntheticSeq = 0;

            const flushToolCalls = () => {
                if (pendingToolCalls.length > 0) {
                    messages.push({
                        role: 'assistant',
                        content: null,
                        tool_calls: pendingToolCalls
                    });
                    pendingToolCalls = [];
                }
            };

            for (const part of msg.rawParts) {
                if (!part || typeof part !== 'object') continue;
                if ('functionCall' in part && part.functionCall?.name) {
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

        // If no content parts were created, skip empty turn
        if (content.length === 0 && !msg.text) {
            continue;
        }

        messages.push({
            role: role,
            content: content.length === 1 && content[0].type === 'text' ? content[0].text : content
        } as OpenAI.Chat.ChatCompletionMessageParam);
    }

    const accumulatedParts: any[] = [];

    try {
        const stream = await client.chat.completions.create({
            model: modelName,
            messages: messages,
            stream: true,
            stream_options: { include_usage: true }
        }, { signal });

        for await (const chunk of stream) {
            const delta = chunk.choices[0]?.delta as any;
            const content: string = delta?.content || '';
            const reasoning: string = delta?.reasoning_content || delta?.reasoning || delta?.thought || '';
            const mcpEvents: any[] | undefined = (chunk as any).mcp_events;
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
                    cachedPromptTokens: (usage as any).prompt_tokens_details?.cached_tokens || 0
                };
            }

            if (content || thoughtOutput || mappedUsage || chunk.model) {
                yield {
                    text: content || undefined,
                    thought: thoughtOutput || undefined,
                    model: chunk.model || undefined,
                    usage: mappedUsage,
                    rawParts: accumulatedParts.length > 0 ? accumulatedParts : undefined
                };
            }
        }
    } catch (error: any) {
        console.error("OpenAI generation error:", error);
        throw error;
    }
}
