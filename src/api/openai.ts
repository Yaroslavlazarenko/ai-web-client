/**
 * OpenAI-compatible transport layer (built on the `openai` SDK).
 *
 * Used for any endpoint speaking the OpenAI Chat Completions protocol — the
 * official API, local models, or alternative providers. Intentionally minimal
 * compared to the Gemini layer: text streaming plus image inputs only, no
 * thinking, no tool use, no file URIs, and no token-counting endpoint (callers
 * always estimate tokens locally for OpenAI providers).
 */
import OpenAI from 'openai';
import type { Message, Attachment } from '../types/chat';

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
        apiKey: apiKey,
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
 * Stream a chat completion from an OpenAI-compatible endpoint.
 *
 * The system instruction is sent as a leading `system` message. History is mapped
 * to OpenAI messages: text plus `image` attachments (as image-URL data URLs) and
 * `quote` attachments (as blockquote text); all other attachment types are
 * ignored. Usage is requested via `stream_options.include_usage` and mapped to the
 * internal shape (`toolTokens`/`thoughtTokens` are always 0; cached tokens come
 * from `prompt_tokens_details.cached_tokens` when the provider reports them).
 */
export async function* generateOpenAIResponseStream(
    apiKey: string,
    baseUrl: string,
    history: Message[],
    modelName: string,
    systemInstruction?: string,
    signal?: AbortSignal,
    customHeaders?: Record<string, string>
): AsyncGenerator<{ text?: string; usage?: { historyPrompt: number; historyResponse: number; toolTokens: number; thoughtTokens: number; } }> {
    
    const config: any = {
        apiKey: apiKey,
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
                } else if (att.gcsUri || (att.type === 'link' && att.url && !att.url.startsWith('data:'))) {
                    content.push({
                        type: 'text',
                        text: `\n\n[Attached File: ${att.name || 'file'}] Download link: ${att.gcsUri || att.url}`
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
        
        // If no content parts were created, ensure we at least send empty text if required, or skip
        if (content.length === 0 && !msg.text) {
            continue;
        }

        messages.push({
            role: role,
            content: content.length === 1 && content[0].type === 'text' ? content[0].text : content
        } as OpenAI.Chat.ChatCompletionMessageParam);
    }

    try {
        const stream = await client.chat.completions.create({
            model: modelName,
            messages: messages,
            stream: true,
            stream_options: { include_usage: true }
        }, { signal });

        for await (const chunk of stream) {
            const content = chunk.choices[0]?.delta?.content || '';
            const usage = chunk.usage;
            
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

            if (content || mappedUsage || chunk.model) {
                yield { 
                    text: content,
                    model: chunk.model || undefined,
                    usage: mappedUsage
                };
            }
        }
    } catch (error: any) {
        console.error("OpenAI generation error:", error);
        throw error;
    }
}
