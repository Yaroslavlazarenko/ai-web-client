// useTokenCounter — session/prompt token counting using the hybrid local-estimate +
// retroactive-calibration strategy (full algorithm in docs/API.md). updateSessionTokens()
// runs an exact debounced (~1s) API count for Gemini, local-only for OpenAI providers;
// updatePromptTokens() estimates the draft with zero network requests; and
// calibrateSessionTokens() back-fits a per-session chars-per-token ratio from a real
// prompt token count so future local estimates get more accurate. Token counting must
// never throw into the UI — it always degrades to local estimates.
import { ref } from 'vue';
import { useAuthStore } from '../../stores/auth';
import { useConfigStore } from '../../stores/config';
import { useSessionStore } from '../../stores/sessions';
import { useMcpStore } from '../../stores/mcp';
import { countTokens } from '../../api/gemini';
import { countAnthropicTokens } from '../../api/anthropic';
import { resolveProviderForModel, getModelCapabilities } from '../../utils/modelUtils';
import { safeBtoa } from '../../utils/textUtils';
import type { Attachment, Message } from '../../types/chat';
import { plainCopy } from '../../utils/plainCopy';

export function useTokenCounter() {
    const auth = useAuthStore();
    const config = useConfigStore();
    const sessionStore = useSessionStore();
    const mcp = useMcpStore();

    const totalSessionTokens = ref(0);
    const promptTokens = ref(0);
    const isCountingTokens = ref(false);

    let liveMessageSnapshotResolver: ((sessionId: string) => Message | null) | null = null;

    function setLiveMessageSnapshotResolver(fn: (sessionId: string) => Message | null) {
        liveMessageSnapshotResolver = fn;
    }

    function getMessagesWithLiveSnapshot(sessionId: string): { messages: Message[]; liveSnapshot: Message | null } {
        const liveSnapshot = liveMessageSnapshotResolver?.(sessionId) || null;
        if (!liveSnapshot) {
            return { messages: sessionStore.currentMessages, liveSnapshot: null };
        }
        const messages = [...sessionStore.currentMessages];
        const idx = messages.findIndex(m => m.id === liveSnapshot.id);
        if (idx !== -1) {
            messages[idx] = liveSnapshot;
        } else {
            messages.push(liveSnapshot);
        }
        return { messages, liveSnapshot };
    }

    function getThoughtTextForFallback(msg: Message): string {
        if (msg.role !== 'model') return '';
        if (msg.rawParts && msg.rawParts.length > 0) {
            return msg.rawParts
                .filter(p => p && typeof p === 'object' && 'thought' in p && p.thought && typeof p.text === 'string')
                .map(p => p.text)
                .join('');
        }
        return msg.thought
            ? msg.thought.replace(/<details class="tool-(?:call|completed)"[\s\S]*?<\/details>/g, '').trim()
            : '';
    }

    function computeLocalTotal(messages: Message[], sysPrompt: string | undefined, includeThoughts: boolean): number {
        let localTotal = 0;
        if (sysPrompt) {
            localTotal += estimateTextTokensFast(sysPrompt);
        }
        messages.forEach(msg => {
            localTotal += estimateTokensForMessage(msg.text, msg.attachments);
            if (includeThoughts) {
                const thoughtText = getThoughtTextForFallback(msg);
                if (thoughtText) {
                    localTotal += estimateTextTokensFast(thoughtText, undefined, true);
                }
            }
        });
        return localTotal;
    }
    
    let sessionAbortController: AbortController | null = null;
    let promptAbortController: AbortController | null = null;
    let sessionDebounceTimer: ReturnType<typeof setTimeout> | null = null;
    let promptDebounceTimer: ReturnType<typeof setTimeout> | null = null;

    /**
     * Recompute the whole-history token total for the current session. For Gemini it
     * runs an exact `countTokens` API call debounced ~1s (cancelling any in-flight
     * one), falling back to a local estimate on failure; for OpenAI-compatible
     * providers it uses the local estimate only (no network). `force` bypasses the
     * debounce. Never throws — degrades to local estimation.
     */
    async function updateSessionTokens(force = false) {
        const targetModelId = sessionStore.currentSession?.model || config.selectedModelId;
        const resolved = resolveProviderForModel(targetModelId, config.customProviders, auth.apiKey, auth.baseUrl);
        if (!sessionStore.currentSession || !resolved || !targetModelId) {
            totalSessionTokens.value = 0;
            return;
        }

        const initialSessionId = sessionStore.currentSession.id;
        if (sessionStore.currentMessages.length === 0 && !liveMessageSnapshotResolver?.(initialSessionId)) {
            totalSessionTokens.value = 0;
            sessionStore.updateSessionTokenCount(initialSessionId, 0);
            return;
        }

        // Show the loading spinner right away, since an exact recount via the API is starting
        isCountingTokens.value = true;

        // Reset the previous debounce timer
        if (sessionDebounceTimer) {
            clearTimeout(sessionDebounceTimer);
        }

        const sysPrompt = sessionStore.currentSession?.systemInstruction || config.systemPrompt || '';

        // Define the function that performs the exact API-based count in the background
        const executeCount = async () => {
            if (sessionAbortController) {
                sessionAbortController.abort();
            }
            sessionAbortController = new AbortController();
            
            const currentModelId = sessionStore.currentSession?.model || config.selectedModelId;
            const currentResolved = resolveProviderForModel(currentModelId, config.customProviders, auth.apiKey, auth.baseUrl);
            if (!currentResolved) {
                isCountingTokens.value = false;
                return;
            }

            let finalApiKey = (currentResolved.apiKey || auth.apiKey || '').trim();
            let finalBaseUrl = (currentResolved.baseUrl || auth.baseUrl || '').trim();
            let finalModelId = currentResolved.modelName;
            let providerType = currentResolved.providerType;
            const customHeaders: Record<string, string> = { ...currentResolved.customHeaders };

            if (finalApiKey && providerType !== 'anthropic') {
                customHeaders['x-goog-api-key'] = finalApiKey;
                customHeaders['x-api-key'] = finalApiKey;
                customHeaders['Authorization'] = `Bearer ${finalApiKey}`;
            }

            if (mcp.isAnyServerEnabled && mcp.mcpHeaderValue && (providerType === 'gemini' || providerType === 'anthropic')) {
                customHeaders['x-mcp-servers'] = mcp.mcpHeaderValue;
                if (mcp.mcpExcludedToolsHeaderValue) {
                    customHeaders['x-mcp-excluded-tools'] = mcp.mcpExcludedToolsHeaderValue;
                }

                // 1. Ключ від MCP релея
                const mcpRelayKey = (mcp.customApiKey || mcp.relayApiKey || '').trim();
                if (mcpRelayKey) {
                    customHeaders['x-mcp-api-key'] = mcpRelayKey;
                    customHeaders['x-relay-api-key'] = mcpRelayKey;
                    if (providerType === 'gemini') {
                        customHeaders['x-api-key'] = mcpRelayKey;
                    }
                }

                // 2. Базова посилання моделі (куди MCP релей пересилатиме запити до моделі)
                const defaultUpstreamUrl = providerType === 'anthropic'
                    ? 'https://api.anthropic.com'
                    : 'https://generativelanguage.googleapis.com';
                const targetBaseUrl = (currentResolved.baseUrl || (currentResolved.isCustom ? '' : auth.baseUrl) || defaultUpstreamUrl)
                    .trim()
                    .replace(/\/+$/, '');
                if (targetBaseUrl) {
                    customHeaders['x-base-url'] = safeBtoa(targetBaseUrl);
                    customHeaders['x-target-base-url'] = targetBaseUrl;
                }

                // 3. Ключ від базової посилання моделі
                const targetApiKey = (currentResolved.apiKey || (currentResolved.isCustom ? '' : auth.apiKey) || '').trim();
                if (targetApiKey) {
                    customHeaders['x-base-api-key'] = targetApiKey;
                    customHeaders['x-target-api-key'] = targetApiKey;
                    if (providerType === 'gemini') {
                        customHeaders['x-goog-api-key'] = targetApiKey;
                    }
                }

                // 4. Адреса самого MCP релея (куди направляти первинний запит)
                const defaultRelayFallback = (import.meta.env.VITE_MCP_RELAY_URL || '').trim();
                const proxyUrl = (
                    mcp.customProxyUrl ||
                    mcp.relayUrl ||
                    (providerType === 'anthropic' ? defaultRelayFallback : auth.baseUrl) ||
                    ''
                ).trim().replace(/\/+$/, '');
                if (proxyUrl) {
                    finalBaseUrl = proxyUrl;
                }
            }

            const targetSessionId = sessionStore.currentSession?.id;
            if (!targetSessionId) {
                isCountingTokens.value = false;
                return;
            }
            const { messages: sessionMessages, liveSnapshot } = getMessagesWithLiveSnapshot(targetSessionId);

            // For OpenAI- and Hermes-compatible models use only the local count, without any API requests
            if (providerType === 'openai' || providerType === 'hermes') {
                const includeOpenAiThoughts = providerType === 'openai' && config.includeThoughtsInContext;
                const localTotal = computeLocalTotal(sessionMessages, sysPrompt, includeOpenAiThoughts);
                if (sessionStore.currentSessionId === targetSessionId) {
                    totalSessionTokens.value = localTotal;
                }
                sessionStore.updateSessionTokenCount(targetSessionId, localTotal);
                isCountingTokens.value = false;
                return;
            }

            const includeThoughts = config.includeThoughtsInContext;
            if (providerType === 'anthropic') {
                try {
                    const tokens = await countAnthropicTokens(
                        finalApiKey,
                        finalBaseUrl,
                        finalModelId,
                        sessionMessages,
                        sysPrompt || undefined,
                        undefined,
                        sessionAbortController.signal,
                        Object.keys(customHeaders).length > 0 ? customHeaders : undefined,
                        includeThoughts
                    );
                    if (tokens > 0) {
                        if (sessionStore.currentSessionId === targetSessionId) {
                            totalSessionTokens.value = tokens;
                        }
                        sessionStore.updateSessionTokenCount(targetSessionId, tokens);
                    } else if (!sessionAbortController.signal.aborted) {
                        const localTotal = computeLocalTotal(sessionMessages, sysPrompt, includeThoughts);
                        if (sessionStore.currentSessionId === targetSessionId) {
                            totalSessionTokens.value = localTotal;
                        }
                        sessionStore.updateSessionTokenCount(targetSessionId, localTotal);
                    }
                } catch (e: any) {
                    if (e.name !== 'AbortError' && !e.message?.includes('aborted')) {
                        const localTotal = computeLocalTotal(sessionMessages, sysPrompt, includeThoughts);
                        if (sessionStore.currentSessionId === targetSessionId) {
                            totalSessionTokens.value = localTotal;
                        }
                        sessionStore.updateSessionTokenCount(targetSessionId, localTotal);
                    }
                } finally {
                    isCountingTokens.value = false;
                    if (sessionAbortController && !sessionAbortController.signal.aborted) {
                        sessionAbortController = null;
                    }
                }
                return;
            }
            try {
                const targetModelInfo = config.sortedModels.find(m => m.name === finalModelId || m.name === `models/${finalModelId}`);
                const modelCapabilities = getModelCapabilities(finalModelId, targetModelInfo?.supportedActions);

                // For TTS models, only count the latest user message to avoid hitting the 8192 token limit
                const messagesToCount = modelCapabilities.isAudioOutput
                    ? sessionMessages.slice(-1)
                    : sessionMessages;
                const liveInScope = liveSnapshot && messagesToCount.some(m => m.id === liveSnapshot.id)
                    ? liveSnapshot
                    : null;

                const tokens = await countTokens(
                    finalApiKey,
                    finalBaseUrl,
                    finalModelId,
                    messagesToCount,
                    modelCapabilities.isAudioOutput ? undefined : (sysPrompt || undefined),
                    undefined,
                    sessionAbortController.signal,
                    Object.keys(customHeaders).length > 0 ? customHeaders : undefined,
                    includeThoughts
                );
                if (tokens > 0) {
                    if (sessionStore.currentSessionId === targetSessionId) {
                        totalSessionTokens.value = tokens;
                    }
                    sessionStore.updateSessionTokenCount(targetSessionId, tokens);
                } else if (liveInScope && !sessionAbortController.signal.aborted) {
                    // countTokens degrades to 0 on API errors; still report in-progress progress via local estimate
                    const localTotal = computeLocalTotal(
                        messagesToCount,
                        modelCapabilities.isAudioOutput ? undefined : sysPrompt,
                        includeThoughts
                    );
                    if (sessionStore.currentSessionId === targetSessionId) {
                        totalSessionTokens.value = localTotal;
                    }
                    sessionStore.updateSessionTokenCount(targetSessionId, localTotal);
                }
            } catch (e: any) {
                if (e.name !== 'AbortError' && !e.message?.includes('aborted')) {
                    console.warn('Session API token count failed, using local estimate as fallback', e);

                    // The local heuristic count is used only as a fallback on network errors
                    const localTotal = computeLocalTotal(sessionMessages, sysPrompt, includeThoughts);
                    if (sessionStore.currentSessionId === targetSessionId) {
                        totalSessionTokens.value = localTotal;
                    }
                    sessionStore.updateSessionTokenCount(targetSessionId, localTotal);
                }
            } finally {
                isCountingTokens.value = false;
                if (sessionAbortController && !sessionAbortController.signal.aborted) {
                    sessionAbortController = null;
                }
            }
        };

        if (force) {
            await executeCount();
        } else {
            // Run the exact full-history token count via the API after a 1-second debounce,
            // to batch up frequent deletions or attachment changes in the chat history!
            sessionDebounceTimer = setTimeout(() => {
                executeCount();
            }, 1000);
        }
    }

    /**
     * Retroactive calibration: given the exact prompt token count from a real API
     * response, separate known tokens (attachments that already have a `tokenCount`)
     * from unknown characters (system prompt + message text + thoughts + small text
     * files), then derive `charsPerToken = unknownChars / (exact - known)` and store
     * it on the session. Future local estimates use this calibrated ratio, and the
     * token counts of small text-file attachments are updated retroactively.
     */
    async function calibrateSessionTokens(exactPromptTokens: number) {
        if (!sessionStore.currentSession || sessionStore.currentMessages.length === 0) return;

        let knownTokens = 0;
        let totalUnknownChars = 0;
        let unknownAttachments: Attachment[] = [];

        // 1. Count the System Prompt as plain text
        const sysPrompt = sessionStore.currentSession?.systemInstruction || config.systemPrompt || '';
        totalUnknownChars += sysPrompt.length;

        // 2. Walk the ENTIRE history, separating exactly-known tokens from unknown text
        sessionStore.currentMessages.forEach(msg => {
            totalUnknownChars += msg.text.length;
            if (msg.role === 'model' && msg.thought) {
                totalUnknownChars += msg.thought.length;
            }

            if (msg.attachments) {
                msg.attachments.forEach(att => {
                    if (att.tokenCount !== undefined) {
                        knownTokens += att.tokenCount;
                    } else if (att.type === 'text-file') {
                        totalUnknownChars += (att.content?.length || 0);
                        unknownAttachments.push(att);
                    }
                });
            }
        });

        // 3. Compute the "remainder" of tokens attributable to ALL the text in the chat
        const textTokens = Math.max(1, exactPromptTokens - knownTokens);

        // 4. Compute the IDEAL chars-per-token ratio for this specific chat
        const actualCharsPerToken = totalUnknownChars > 0 ? (totalUnknownChars / textTokens) : 4.0;

        let dbModified = false;
        const updatedAttachments: Attachment[] = [];

        // 5. Store the ratio on the session itself so it can be reused for newly typed text!
        if (sessionStore.currentSession.charsPerToken !== actualCharsPerToken) {
            sessionStore.currentSession.charsPerToken = actualCharsPerToken;
            dbModified = true;
        }

        // 6. Retroactively update the sizes of all unknown text attachments
        unknownAttachments.forEach(att => {
            if (att.content) {
                const calibratedTokens = Math.ceil(att.content.length / actualCharsPerToken);
                // Update only if the difference is significant
                if (att.tokenCount === undefined || Math.abs(att.tokenCount - calibratedTokens) > 2) {
                    att.tokenCount = calibratedTokens;
                    updatedAttachments.push(att);
                    dbModified = true;
                }
            }
        });

        if (dbModified) {
            const { putMessagesBulk, set } = await import('../../utils/db');
            const recounted = new Set(updatedAttachments);
            await putMessagesBulk(sessionStore.currentMessages.filter(m => m.attachments?.some(a => recounted.has(a))));
            // Persist the session with its new ratio
            const s = plainCopy(sessionStore.currentSession);
            await set(`session_${s.id}`, s);
        }
    }

    /**
     * Fast, network-free token estimate for a string: `ceil(length / charsPerToken)`.
     * The divisor is the session's calibrated ratio when available, otherwise a
     * content-aware default - 4.6 for thoughts, 3.2/2.95 for code/table files
     * (ASCII/Cyrillic), 4.0/4.85 for prose (English/Cyrillic). Cyrillic is detected by
     * sampling the first 1000 chars.
     */
    function estimateTextTokensFast(text: string, filename?: string, isThought: boolean = false): number {
        if (!text) return 0;
        
        if (isThought) {
            return Math.ceil(text.length / 4.6);
        }

        // If we've already computed the ideal ratio for this session, use it!
        if (sessionStore.currentSession?.charsPerToken) {
            return Math.ceil(text.length / sessionStore.currentSession.charsPerToken);
        }

        let charsPerToken = 4.0; 
        
        const isTableOrCode = filename && /\.(xlsx|xlsm|csv|json|md|html|xml|yaml|yml|js|ts|py|go|rs|java|cpp|c|h|css|scss)$/i.test(filename);
        
        if (isTableOrCode) {
            const sample = text.slice(0, 1000);
            if (/[а-яА-Я]/.test(sample)) {
                charsPerToken = 2.95; 
            } else {
                charsPerToken = 3.2; 
            }
        } else {
            const sample = text.slice(0, 1000);
            if (/[а-яА-Я]/.test(sample)) {
                charsPerToken = 4.85;
            }
        }
        
        return Math.ceil(text.length / charsPerToken);
    }

    function estimateTokensForMessage(text: string, attachments?: Attachment[]) {
        let textTokens = estimateTextTokensFast(text);
        let fileTokens = 0;

        if (attachments) {
            attachments.forEach(att => {
                if (att.tokenCount !== undefined) {
                    fileTokens += att.tokenCount;
                    return;
                }
                
                if (att.type === 'text-file') {
                    fileTokens += estimateTextTokensFast(att.content, att.name);
                }
                // For images, PDFs, video and audio we locally return 0 tokens (since each model counts them differently).
                // The exact value comes from the asynchronous background API request!
            });
        }

        return textTokens + fileTokens;
    }

    /**
     * Estimate tokens for the current draft (text + attachments) for the live counter,
     * with NO network requests while typing: text via the fast estimate and media via
     * the known per-file counts. Large files (> ~10k tokens) are refreshed by a
     * background API call that updates `attachment.tokenCount`. Returns the estimate.
     */
    function updatePromptTokens(text: string, attachments: Attachment[], force = false) {
        const targetModelId = sessionStore.currentSession?.model || config.selectedModelId;
        const resolved = resolveProviderForModel(targetModelId, config.customProviders, auth.apiKey, auth.baseUrl);
        if (!resolved || !targetModelId) {
            promptTokens.value = 0;
            return 0;
        }
        if (!text.trim() && attachments.length === 0) {
            promptTokens.value = 0;
            return 0;
        }

        // We make NO network requests at all while typing or on page reload!
        // The total is computed locally:
        // total = fast text heuristic + the exact stored attachment tokens (already obtained from the API at upload time)
        const textTokens = estimateTextTokensFast(text);
        let fileTokens = 0;

        if (attachments) {
            attachments.forEach(att => {
                if (att.tokenCount !== undefined) {
                    fileTokens += att.tokenCount;
                    return;
                }
                
                if (att.type === 'text-file') {
                    fileTokens += estimateTextTokensFast(att.content, att.name);
                }
                // For non-text files without a tokenCount, count 0 for now (while they upload or are being counted by the API in the background)
            });
        }

        const calculated = textTokens + fileTokens;
        promptTokens.value = calculated;

        // Reset and clear stale, no-longer-needed debounce timers
        if (promptDebounceTimer) {
            clearTimeout(promptDebounceTimer);
            promptDebounceTimer = null;
        }
        if (promptAbortController) {
            promptAbortController.abort();
            promptAbortController = null;
        }

        return calculated;
    }

    return {
        totalSessionTokens,
        promptTokens,
        isCountingTokens,
        setLiveMessageSnapshotResolver,
        updateSessionTokens,
        updatePromptTokens,
        estimateTokensForMessage,
        calibrateSessionTokens
    };
}