// src/api/hermes.ts
/**
 * Hermes Agent dedicated transport layer.
 *
 * Connects to the Hermes Agent API Server (OpenAI-compatible endpoints + Hermes native Runs API),
 * handling background autonomous execution, SSE streaming, tool lifecycle events,
 * and reconnecting to in-flight tasks without losing work or interrupting the server.
 */
import type { Message } from '../types/chat';
import { jsonBody } from '../utils/jsonBlob';

/** Map the app's internal role to chat completion role. */
function mapRoleToHermes(role: 'user' | 'model' | 'error'): 'user' | 'assistant' {
    if (role === 'model') return 'assistant';
    return 'user';
}

/** Sanitize base URL by stripping trailing slashes. */
function cleanBaseUrl(url: string): string {
    return (url || '').trim().replace(/\/+$/, '');
}

const NL = '\n';

/** Cleanly format tool argument or result payloads (JSON or plain text) for code block display */
function formatPayloadForDisplay(payload: any): string {
    if (payload === undefined || payload === null || payload === '') {
        return '';
    }
    if (typeof payload === 'object') {
        return JSON.stringify(payload, null, 2);
    }
    const str = String(payload).trim();
    if ((str.startsWith('{') && str.endsWith('}')) || (str.startsWith('[') && str.endsWith(']'))) {
        try {
            return JSON.stringify(JSON.parse(str), null, 2);
        } catch {}
    }
    return str;
}

/** Format a running/started tool call into HTML recognized by ThoughtBlock.vue */
function formatToolCallHtml(toolName: string, argsStr: string): string {
    return [
        '',
        `<details class="tool-call" data-tool="${toolName}">`,
        '  <summary>',
        '    <div class="tool-summary-left">',
        '      <span class="tool-spin"></span>',
        `      <span>Using <b>${toolName}</b>...</span>`,
        '    </div>',
        '    <span class="tool-chevron"></span>',
        '  </summary>',
        '  <div class="tool-content">',
        '',
        '```json',
        argsStr,
        '```',
        '',
        '  </div>',
        '</details>',
        ''
    ].join(NL);
}

/** Format a completed tool result into HTML recognized by ThoughtBlock.vue */
function formatToolCompletedHtml(toolName: string, resStr: string): string {
    return [
        '',
        `<details class="tool-completed" data-tool="${toolName}">`,
        '  <summary>',
        '    <div class="tool-summary-left">',
        '      <span class="tool-check"></span>',
        `      <span><b>${toolName}</b> returned a result</span>`,
        '    </div>',
        '    <span class="tool-chevron"></span>',
        '  </summary>',
        '  <div class="tool-content">',
        '',
        '```json',
        resStr,
        '```',
        '',
        '  </div>',
        '</details>',
        ''
    ].join(NL);
}

/**
 * Fetch available models from Hermes API Server.
 * Tries `GET /v1/models`, then `GET /api/model/options` if available,
 * falling back to ['hermes-agent'] if none found.
 */
export async function fetchHermesModels(
    apiKey: string,
    baseUrl: string,
    customHeaders?: Record<string, string>
): Promise<string[]> {
    const rootUrl = cleanBaseUrl(baseUrl) || 'http://127.0.0.1:8642/v1';
    const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        ...(apiKey ? { 'Authorization': `Bearer ${apiKey}` } : {}),
        ...(customHeaders || {})
    };

    try {
        const response = await fetch(`${rootUrl}/models`, {
            method: 'GET',
            headers
        });

        if (response.ok) {
            const data = await response.json();
            if (Array.isArray(data?.data) && data.data.length > 0) {
                return data.data.map((m: any) => m.id || m.name || String(m));
            }
        }
    } catch (e) {
        console.warn('Hermes API /v1/models probe failed, attempting /api/model/options fallback...', e);
    }

    try {
        const apiBase = rootUrl.replace(/\/v1$/, '');
        const response = await fetch(`${apiBase}/api/model/options`, {
            method: 'GET',
            headers
        });
        if (response.ok) {
            const data = await response.json();
            if (Array.isArray(data?.models) && data.models.length > 0) {
                return data.models.map((m: any) => m.id || m.name || String(m));
            }
            if (Array.isArray(data) && data.length > 0) {
                return data.map((m: any) => m.id || m.name || String(m));
            }
        }
    } catch (e) {
        console.warn('Hermes /api/model/options probe failed:', e);
    }

    return ['hermes-agent'];
}

/**
 * Fetch capabilities metadata from Hermes API Server.
 */
export async function fetchHermesCapabilities(
    apiKey: string,
    baseUrl: string,
    customHeaders?: Record<string, string>
): Promise<Record<string, any>> {
    const rootUrl = cleanBaseUrl(baseUrl) || 'http://127.0.0.1:8642/v1';
    const headers: Record<string, string> = {
        ...(apiKey ? { 'Authorization': `Bearer ${apiKey}` } : {}),
        ...(customHeaders || {})
    };

    try {
        const res = await fetch(`${rootUrl}/capabilities`, { headers });
        if (res.ok) {
            return await res.json();
        }
    } catch (e) {
        console.warn('Failed to fetch Hermes capabilities:', e);
    }
    return {};
}

/**
 * Start an asynchronous background agent run on the Hermes server.
 * Continues running autonomously even if the browser disconnects.
 */
export async function startHermesRun(
    apiKey: string,
    baseUrl: string,
    history: Message[],
    modelName: string,
    systemInstruction?: string,
    sessionId?: string,
    customHeaders?: Record<string, string>
): Promise<{ run_id: string; status: string }> {
    const rootUrl = cleanBaseUrl(baseUrl) || 'http://127.0.0.1:8642/v1';
    const endpoint = `${rootUrl}/runs`;

    const conversationHistory: Array<{ role: string; content: string }> = [];
    let lastUserMessage = '';

    for (let i = 0; i < history.length; i++) {
        const msg = history[i];
        if (msg.role === 'error') continue;
        const role = mapRoleToHermes(msg.role);
        const text = msg.text || '';

        if (i === history.length - 1 && role === 'user') {
            lastUserMessage = text;
        } else {
            conversationHistory.push({ role, content: text });
        }
    }

    const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        ...(apiKey ? { 'Authorization': `Bearer ${apiKey}` } : {}),
        ...(sessionId ? { 'X-Hermes-Session-Key': sessionId } : {}),
        ...(customHeaders || {})
    };

    const body: Record<string, any> = {
        input: lastUserMessage || 'continue',
        model: modelName || 'hermes-agent',
        ...(conversationHistory.length > 0 ? { conversation_history: conversationHistory } : {}),
        ...(systemInstruction ? { instructions: systemInstruction } : {}),
        ...(sessionId ? { session_id: sessionId } : {})
    };

    const response = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: await jsonBody(body)
    });

    if (!response.ok) {
        let errText = '';
        try {
            const errJson = await response.json();
            errText = errJson.error?.message || JSON.stringify(errJson);
        } catch {
            errText = await response.text();
        }
        throw new Error(`Failed to start Hermes run (${response.status}): ${errText || response.statusText}`);
    }

    return await response.json();
}

/**
 * Get current status and snapshot of an autonomous Hermes run.
 */
export async function getHermesRunStatus(
    apiKey: string,
    baseUrl: string,
    runId: string,
    customHeaders?: Record<string, string>
): Promise<{
    run_id: string;
    status: 'started' | 'running' | 'completed' | 'failed' | 'interrupted';
    output?: string;
    usage?: { input_tokens?: number; output_tokens?: number; total_tokens?: number };
    error?: string;
}> {
    const rootUrl = cleanBaseUrl(baseUrl) || 'http://127.0.0.1:8642/v1';
    const endpoint = `${rootUrl}/runs/${encodeURIComponent(runId)}`;

    const headers: Record<string, string> = {
        ...(apiKey ? { 'Authorization': `Bearer ${apiKey}` } : {}),
        ...(customHeaders || {})
    };

    const res = await fetch(endpoint, { headers });
    if (!res.ok) {
        throw new Error(`Failed to get Hermes run status (${res.status}): ${res.statusText}`);
    }
    return await res.json();
}

/**
 * Stream real-time events from an autonomous background Hermes run.
 */
export async function* streamHermesRunEvents(
    apiKey: string,
    baseUrl: string,
    runId: string,
    signal?: AbortSignal,
    customHeaders?: Record<string, string>
): AsyncGenerator<HermesStreamYield> {
    const rootUrl = cleanBaseUrl(baseUrl) || 'http://127.0.0.1:8642/v1';
    const endpoint = `${rootUrl}/runs/${encodeURIComponent(runId)}/events`;

    const headers: Record<string, string> = {
        ...(apiKey ? { 'Authorization': `Bearer ${apiKey}` } : {}),
        ...(customHeaders || {})
    };

    const response = await fetch(endpoint, { headers, signal });
    if (!response.ok) {
        throw new Error(`Failed to stream Hermes run events (${response.status}): ${response.statusText}`);
    }

    if (!response.body) return;

    const reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';

    try {
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split(NL);
            buffer = lines.pop() || '';

            for (const line of lines) {
                const trimmed = line.trim();
                if (!trimmed || !trimmed.startsWith('data:')) continue;

                const dataStr = trimmed.slice(5).trim();
                if (dataStr === '[DONE]' || dataStr === ': stream closed') continue;

                try {
                    const parsed = JSON.parse(dataStr);
                    const eventType = parsed.event;

                    if (eventType === 'message.delta' && parsed.delta) {
                        yield { text: parsed.delta, runId };
                    } else if (eventType === 'tool.started') {
                        const toolName = parsed.tool || 'tool';
                        const args = parsed.preview || parsed.arguments || '';
                        yield { thought: formatToolCallHtml(toolName, formatPayloadForDisplay(args)), runId };
                    } else if (eventType === 'tool.completed') {
                        const toolName = parsed.tool || 'tool';
                        const result = parsed.result || parsed.output || (parsed.error ? `Error: ${parsed.error}` : 'Success');
                        yield { thought: formatToolCompletedHtml(toolName, formatPayloadForDisplay(result)), runId };
                    } else if (eventType === 'run.completed') {
                        let usageObj = undefined;
                        if (parsed.usage) {
                            usageObj = {
                                historyPrompt: parsed.usage.input_tokens || 0,
                                historyResponse: parsed.usage.output_tokens || 0,
                                toolTokens: 0,
                                thoughtTokens: 0
                            };
                        }
                        yield { text: parsed.output || undefined, usage: usageObj, runId };
                    }
                } catch {}
            }
        }
    } finally {
        reader.releaseLock();
    }
}

/**
 * Send mid-run guidance to a live Hermes run at the next tool boundary.
 */
export async function steerHermesRun(
    apiKey: string,
    baseUrl: string,
    runId: string,
    instructionText: string,
    customHeaders?: Record<string, string>
): Promise<boolean> {
    const rootUrl = cleanBaseUrl(baseUrl) || 'http://127.0.0.1:8642/v1';
    const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        ...(apiKey ? { 'Authorization': `Bearer ${apiKey}` } : {}),
        ...(customHeaders || {})
    };

    const res = await fetch(`${rootUrl}/runs/${encodeURIComponent(runId)}/steer`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ text: instructionText })
    });
    return res.ok;
}

/**
 * Resolve a pending approval for a live Hermes run.
 */
export async function approveHermesRun(
    apiKey: string,
    baseUrl: string,
    runId: string,
    decision: 'approve' | 'reject',
    reason?: string,
    customHeaders?: Record<string, string>
): Promise<boolean> {
    const rootUrl = cleanBaseUrl(baseUrl) || 'http://127.0.0.1:8642/v1';
    const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        ...(apiKey ? { 'Authorization': `Bearer ${apiKey}` } : {}),
        ...(customHeaders || {})
    };

    const res = await fetch(`${rootUrl}/runs/${encodeURIComponent(runId)}/approval`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ decision, reason })
    });
    return res.ok;
}

/**
 * Interrupt a running Hermes agent.
 */
export async function stopHermesRun(
    apiKey: string,
    baseUrl: string,
    runId: string,
    customHeaders?: Record<string, string>
): Promise<boolean> {
    const rootUrl = cleanBaseUrl(baseUrl) || 'http://127.0.0.1:8642/v1';
    const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        ...(apiKey ? { 'Authorization': `Bearer ${apiKey}` } : {}),
        ...(customHeaders || {})
    };

    const res = await fetch(`${rootUrl}/runs/${encodeURIComponent(runId)}/stop`, {
        method: 'POST',
        headers
    });
    return res.ok;
}

export interface HermesStreamYield {
    text?: string;
    thought?: string;
    thoughtSignature?: string;
    runId?: string;
    usage?: {
        historyPrompt: number;
        historyResponse: number;
        toolTokens: number;
        thoughtTokens: number;
    };
    rawParts?: any[];
}

/**
 * Primary generator function: starts a background autonomous run via POST /v1/runs,
 * streams real-time events via GET /v1/runs/{id}/events, and guarantees background
 * server persistence if the client disconnects.
 */
export async function* generateHermesResponseStream(
    apiKey: string,
    baseUrl: string,
    history: Message[],
    modelName: string,
    systemInstruction?: string,
    sessionId?: string,
    signal?: AbortSignal,
    customHeaders?: Record<string, string>
): AsyncGenerator<HermesStreamYield> {
    try {
        // 1. Start autonomous background run
        const runRes = await startHermesRun(
            apiKey,
            baseUrl,
            history,
            modelName,
            systemInstruction,
            sessionId,
            customHeaders
        );

        if (runRes && runRes.run_id) {
            yield { runId: runRes.run_id };

            // 2. Stream events from the autonomous run
            let hasYieldedAny = false;
            for await (const chunk of streamHermesRunEvents(apiKey, baseUrl, runRes.run_id, signal, customHeaders)) {
                hasYieldedAny = true;
                yield chunk;
            }

            // 3. If stream finished, fetch final run snapshot to ensure all tokens and output are delivered
            if (hasYieldedAny) {
                try {
                    const status = await getHermesRunStatus(apiKey, baseUrl, runRes.run_id, customHeaders);
                    if (status.status === 'completed' && status.output) {
                        let usageObj = undefined;
                        if (status.usage) {
                            usageObj = {
                                historyPrompt: status.usage.input_tokens || 0,
                                historyResponse: status.usage.output_tokens || 0,
                                toolTokens: 0,
                                thoughtTokens: 0
                            };
                        }
                        yield { text: status.output, usage: usageObj, runId: runRes.run_id };
                    }
                } catch {}
            }
            return;
        }
    } catch (e: any) {
        console.warn('Hermes Runs API fell back to Chat Completions endpoint:', e?.message || e);
    }

    // Fallback: Standard Chat Completions SSE streaming
    const rootUrl = cleanBaseUrl(baseUrl) || 'http://127.0.0.1:8642/v1';
    const endpoint = `${rootUrl}/chat/completions`;

    const messages: Array<{ role: string; content: any }> = [];

    if (systemInstruction) {
        messages.push({
            role: 'system',
            content: systemInstruction
        });
    }

    for (const msg of history) {
        if (msg.role === 'error') continue;
        const role = mapRoleToHermes(msg.role);

        const contentParts: any[] = [];
        if (msg.text) {
            contentParts.push({ type: 'text', text: msg.text });
        }

        if (msg.attachments && msg.attachments.length > 0) {
            for (const att of msg.attachments) {
                if (att.type === 'image' && (att.content || att.url)) {
                    const imgUrl = att.content ? (att.content.startsWith('data:') ? att.content : `data:${att.mimeType || 'image/jpeg'};base64,${att.content}`) : att.url!;
                    contentParts.push({
                        type: 'image_url',
                        image_url: { url: imgUrl }
                    });
                } else if (att.type === 'link' && att.url && !att.url.startsWith('data:')) {
                    contentParts.push({
                        type: 'text',
                        text: `${NL}[Attached File: ${att.name || 'file'}] Download link: ${att.url}${NL}`
                    });
                } else if (att.type === 'quote' && att.content) {
                    const quoteText = att.content.split(/\r?\n/).map(l => `> ${l}`).join(NL);
                    contentParts.push({
                        type: 'text',
                        text: `${NL}${quoteText}${NL}`
                    });
                } else if (att.type === 'text-file' && att.content) {
                    contentParts.push({
                        type: 'text',
                        text: `${NL}\`\`\`${att.name || 'file'}${NL}${att.content}${NL}\`\`\`${NL}`
                    });
                }
            }
        }

        if (contentParts.length === 1 && contentParts[0].type === 'text') {
            messages.push({ role, content: contentParts[0].text });
        } else if (contentParts.length > 0) {
            messages.push({ role, content: contentParts });
        } else if (msg.text) {
            messages.push({ role, content: msg.text });
        }
    }

    const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        ...(apiKey ? { 'Authorization': `Bearer ${apiKey}` } : {}),
        ...(sessionId ? {
            'X-Hermes-Session-Key': sessionId
        } : {}),
        ...(customHeaders || {})
    };

    const requestBody = {
        model: modelName || 'hermes-agent',
        messages,
        stream: true,
        stream_options: {
            include_usage: true
        }
    };

    const response = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: await jsonBody(requestBody),
        signal
    });

    if (!response.ok) {
        let errorDetails = '';
        try {
            const errJson = await response.json();
            errorDetails = errJson.error?.message || JSON.stringify(errJson);
        } catch {
            errorDetails = await response.text();
        }
        throw new Error(`Hermes API error (${response.status}): ${errorDetails || response.statusText}`);
    }

    if (!response.body) {
        throw new Error('Hermes response body is empty');
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';

    try {
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split(NL);
            buffer = lines.pop() || '';

            let currentEvent = '';

            for (const line of lines) {
                const trimmed = line.trim();
                if (!trimmed) {
                    currentEvent = '';
                    continue;
                }

                if (trimmed.startsWith('event:')) {
                    currentEvent = trimmed.slice(6).trim();
                    continue;
                }

                if (trimmed.startsWith(':')) {
                    continue;
                }

                if (trimmed.startsWith('data:')) {
                    const dataStr = trimmed.slice(5).trim();
                    if (dataStr === '[DONE]') {
                        continue;
                    }

                    try {
                        const parsed = JSON.parse(dataStr);

                        if (currentEvent === 'hermes.tool.progress' || parsed.event === 'hermes.tool.progress') {
                            const toolName = parsed.tool || parsed.name || 'tool';
                            const action = parsed.action || parsed.status || 'running';
                            const toolArgs = parsed.arguments || parsed.args || '';
                            const toolResult = parsed.result || parsed.output || '';

                            let thoughtChunk = '';

                            if (action === 'running' || action === 'started' || action === 'call') {
                                const argsStr = formatPayloadForDisplay(toolArgs || parsed.label || '');
                                thoughtChunk = formatToolCallHtml(toolName, argsStr);
                            } else if (action === 'completed' || action === 'done' || action === 'result') {
                                const resStr = formatPayloadForDisplay(toolResult);
                                thoughtChunk = formatToolCompletedHtml(toolName, resStr);
                            }

                            if (thoughtChunk) {
                                yield { thought: thoughtChunk };
                            }
                            continue;
                        }

                        const choice = parsed.choices?.[0];
                        const delta = choice?.delta;

                        let textChunk = '';
                        let thoughtChunk = '';

                        if (delta?.content) {
                            textChunk += delta.content;
                        }

                        if (delta?.reasoning_content) {
                            thoughtChunk += delta.reasoning_content;
                        } else if (delta?.thought) {
                            thoughtChunk += delta.thought;
                        }

                        if (delta?.tool_calls && Array.isArray(delta.tool_calls)) {
                            for (const tc of delta.tool_calls) {
                                const fn = tc.function;
                                if (fn) {
                                    const toolName = fn.name || 'tool';
                                    const args = typeof fn.arguments === 'object'
                                        ? JSON.stringify(fn.arguments, null, 2)
                                        : String(fn.arguments || '');
                                    thoughtChunk += formatToolCallHtml(toolName, formatPayloadForDisplay(args));
                                }
                            }
                        }

                        let usageObj = undefined;
                        if (parsed.usage) {
                            usageObj = {
                                historyPrompt: parsed.usage.prompt_tokens || 0,
                                historyResponse: parsed.usage.completion_tokens || 0,
                                toolTokens: 0,
                                thoughtTokens: 0
                            };
                        }

                        if (textChunk || thoughtChunk || usageObj) {
                            yield {
                                text: textChunk || undefined,
                                thought: thoughtChunk || undefined,
                                usage: usageObj
                            };
                        }
                    } catch {}
                }
            }
        }
    } finally {
        reader.releaseLock();
    }
}
