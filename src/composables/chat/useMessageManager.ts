// useMessageManager — CRUD over the current session's messages and attachments,
// plus chat-level operations (clear, branch). One of the three composables the
// `chat` store façades. Every mutation rebuilds the array/objects (never mutates in
// place) so the `sessions` store's shallowRef reactivity fires, persists to
// IndexedDB, touches the session, and asks for a token recount via the injected
// `updateSessionTokens` callback.
import { useSessionStore } from '../../stores/sessions';
import { useConfigStore } from '../../stores/config';
import * as db from '../../utils/db';
import { getMarkdown, loadMarkdown } from '../../utils/markdownLoader';
import type {Attachment, Message} from '../../types/chat';
import { plainCopy } from '../../utils/plainCopy';
import { REMOVED_TOOL_CONTENT_MARKER, redactPayloadPreservingKeys, isPayloadRedacted } from '../../utils/toolSanitizer';

function escapeHtml(value: string): string {
    return value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function unescapeHtml(value: string): string {
    return value
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&lt;/g, '<')
        .replace(/>/g, '>')
        .replace(/&amp;/g, '&');
}

/**
 * Redact a rawPart so the tool call/response structure and argument/result key names
 * remain intact for LLM APIs while all values are replaced with `REMOVED_TOOL_CONTENT_MARKER`.
 */
function redactToolRawPart(part: any): { part: any; redacted: boolean; toolName?: string; redactedValue?: any } {
    if (!part || typeof part !== 'object') return { part, redacted: false };

    if (part.functionCall) {
        const toolName = part.functionCall.name || 'tool';
        const redactedArgs = redactPayloadPreservingKeys(part.functionCall.args);
        return {
            part: {
                ...part,
                functionCall: {
                    ...part.functionCall,
                    args: redactedArgs
                }
            },
            redacted: true,
            toolName,
            redactedValue: redactedArgs
        };
    }

    if (part.functionResponse) {
        const toolName = part.functionResponse.name || 'tool';
        const redactedResp = redactPayloadPreservingKeys(part.functionResponse.response);
        return {
            part: {
                ...part,
                functionResponse: {
                    ...part.functionResponse,
                    response: redactedResp
                }
            },
            redacted: true,
            toolName,
            redactedValue: redactedResp
        };
    }

    if (part.executableCode) {
        return {
            part: {
                ...part,
                executableCode: {
                    ...part.executableCode,
                    code: REMOVED_TOOL_CONTENT_MARKER
                }
            },
            redacted: true,
            toolName: 'code_execution',
            redactedValue: REMOVED_TOOL_CONTENT_MARKER
        };
    }

    if (part.codeExecutionResult) {
        return {
            part: {
                ...part,
                codeExecutionResult: {
                    ...part.codeExecutionResult,
                    output: REMOVED_TOOL_CONTENT_MARKER
                }
            },
            redacted: true,
            toolName: 'code_execution',
            redactedValue: REMOVED_TOOL_CONTENT_MARKER
        };
    }

    return { part, redacted: false };
}

function isRawPartRedacted(part: any): boolean {
    if (!part || typeof part !== 'object') return false;
    if (part.functionCall) return isPayloadRedacted(part.functionCall.args);
    if (part.functionResponse) return isPayloadRedacted(part.functionResponse.response);
    if (part.executableCode) return isPayloadRedacted(part.executableCode.code);
    if (part.codeExecutionResult) return isPayloadRedacted(part.codeExecutionResult.output);
    return false;
}

function formatPayloadForDisplay(value: any): string {
    if (value === undefined || value === null) return REMOVED_TOOL_CONTENT_MARKER;
    if (typeof value === 'string') return value;
    try {
        return JSON.stringify(value, null, 2);
    } catch {
        return String(value);
    }
}

function extractFirstCodeBlock(blockHtml: string): string | null {
    const match = /```(?:[a-zA-Z0-9_-]*)\n([\s\S]*?)```/.exec(blockHtml);
    return match ? match[1].trim() : null;
}

function formatRemovedToolPlaceholder(
    toolName: string,
    argsDisplay?: string,
    resultDisplay?: string
): string {
    const safeTool = escapeHtml(toolName || 'tool');
    const paramsText = argsDisplay ?? REMOVED_TOOL_CONTENT_MARKER;
    const resultText = resultDisplay ?? REMOVED_TOOL_CONTENT_MARKER;
    return [
        '',
        `<details class="tool-removed" data-tool="${safeTool}">`,
        '  <summary>',
        '    <div class="tool-summary-left">',
        '      <span class="tool-removed-icon" aria-hidden="true"></span>',
        `      <span>Tool call removed: <b>${safeTool}</b></span>`,
        '    </div>',
        '    <span class="tool-chevron"></span>',
        '  </summary>',
        '  <div class="tool-content">',
        '<div class="tool-removed-section-label">Parameters</div>',
        '',
        '```json',
        paramsText,
        '```',
        '',
        '<div class="tool-removed-section-label">Result</div>',
        '',
        '```json',
        resultText,
        '```',
        '',
        '  </div>',
        '</details>',
        ''
    ].join('\n');
}

/**
 * Replace tool-call / tool-result blocks in a message's thought string with expandable
 * `tool-removed` `<details>` placeholders preserving parameter/result key names while
 * replacing all values with `REMOVED_TOOL_CONTENT_MARKER`.
 */
function replaceToolBlocksWithPlaceholders(
    thought: string,
    targetToolName?: string,
    redactedPayloadsByTool?: Map<string, { args: string[]; results: string[] }>
): { thought: string; replacedCount: number } {
    const blockRegex = /<details class="(tool-call|tool-completed|tool-running)" data-tool="([^"]*)">([\s\S]*?)<\/details>|<div class="(tool-running)" data-tool="([^"]*)">([\s\S]*?)<\/div>|> (?:⚙️ \*\*Using tool (.*?)\.\.\.\*\*|✅ \*\*Tool (.*?) returned a result:\*\*)[\s\S]*?(?=(?:\n\n|> ⚙️|> ✅|$))/gi;

    interface ToolMatch {
        start: number;
        end: number;
        kind: 'call' | 'completed';
        toolName: string;
        inner: string;
        skip: boolean;
        pairedArgs?: string;
    }

    const matches: ToolMatch[] = [];
    let match: RegExpExecArray | null;
    while ((match = blockRegex.exec(thought)) !== null) {
        const isDetails = match[1] !== undefined;
        const isRunningDiv = match[4] !== undefined;
        const rawKind = isDetails ? match[1].toLowerCase() : (isRunningDiv ? 'tool-running' : (match[7] !== undefined ? 'tool-call' : 'tool-completed'));
        const rawToolName = isDetails ? match[2] : (isRunningDiv ? match[5] : (match[7] ?? match[8] ?? 'tool'));
        const inner = isDetails ? (match[3] || '') : (isRunningDiv ? (match[6] || '') : match[0]);
        const decodedName = unescapeHtml(rawToolName);

        if (targetToolName !== undefined && decodedName !== targetToolName && rawToolName !== targetToolName) {
            continue;
        }

        matches.push({
            start: match.index,
            end: match.index + match[0].length,
            kind: rawKind === 'tool-completed' ? 'completed' : 'call',
            toolName: decodedName || 'tool',
            inner,
            skip: false
        });
    }

    if (matches.length === 0) {
        return { thought, replacedCount: 0 };
    }

    // Match ThoughtBlock.vue pairing: hide a tool-call when a later tool-completed exists for it,
    // forwarding its extracted code block so the redacted keys survive into the completed card.
    const pendingCalls = new Map<string, ToolMatch[]>();
    for (const item of matches) {
        if (item.kind === 'call') {
            if (!pendingCalls.has(item.toolName)) pendingCalls.set(item.toolName, []);
            pendingCalls.get(item.toolName)!.push(item);
        } else {
            const queue = pendingCalls.get(item.toolName);
            if (queue && queue.length > 0) {
                const paired = queue.shift()!;
                paired.skip = true;
                item.pairedArgs = extractFirstCodeBlock(paired.inner) ?? undefined;
            }
        }
    }

    const redactBlock = (raw: string | null | undefined): string => {
        if (!raw) return REMOVED_TOOL_CONTENT_MARKER;
        return formatPayloadForDisplay(redactPayloadPreservingKeys(raw));
    };

    let result = '';
    let cursor = 0;
    let replacedCount = 0;
    for (const item of matches) {
        result += thought.slice(cursor, item.start);
        if (item.skip) {
            result += '';
        } else {
            const queued = redactedPayloadsByTool?.get(item.toolName);
            const argsDisplay = queued?.args.shift()
                ?? (item.kind === 'call' ? redactBlock(extractFirstCodeBlock(item.inner)) : redactBlock(item.pairedArgs));
            const resultDisplay = queued?.results.shift()
                ?? (item.kind === 'completed' ? redactBlock(extractFirstCodeBlock(item.inner)) : REMOVED_TOOL_CONTENT_MARKER);
            result += formatRemovedToolPlaceholder(item.toolName, argsDisplay, resultDisplay);
            replacedCount++;
        }
        cursor = item.end;
    }
    result += thought.slice(cursor);

    return {
        thought: result.replace(/\n{3,}/g, '\n\n').trim(),
        replacedCount
    };
}

/**
 * @param updateSessionTokens Callback (from the token counter) invoked after any
 *        mutation so the session token total is recomputed.
 */
export function useMessageManager(
    updateSessionTokens: () => void
) {
    const sessionStore = useSessionStore();
    const config = useConfigStore();

    /** Replace a message's text (and optionally its attachments). For model messages
     *  the Markdown is re-rendered to `html`. Persists and recounts tokens. */
    async function editMessage(messageId: string, newText: string, newAttachments?: Attachment[]) {
        if (!sessionStore.currentSession) return;

        const newMsgs = [...sessionStore.currentMessages];
        const msgIndex = newMsgs.findIndex(m => m.id === messageId);

        if (msgIndex !== -1) {
            // Edited down to nothing (no text, no attachments, no thought) → delete the message instead
            const remainingAttachments = newAttachments ?? newMsgs[msgIndex].attachments ?? [];
            const hasNoThought = !newMsgs[msgIndex].thought?.trim();
            if (!newText.trim() && remainingAttachments.length === 0 && hasNoThought) {
                await deleteMessage(messageId);
                return;
            }

            // Create a new message object
            const updatedMsg = { ...newMsgs[msgIndex], text: newText };

            if (newAttachments !== undefined) {
                updatedMsg.attachments = plainCopy(newAttachments);
            }

            if (updatedMsg.role === 'model') {
                let markdown = getMarkdown();
                // Await only when needed: callers rely on edits being applied synchronously
                if (!markdown) markdown = await loadMarkdown();
                updatedMsg.html = markdown.renderMarkdown(newText);
            }

            newMsgs[msgIndex] = updatedMsg;
            sessionStore.currentMessages = newMsgs;
            await db.putMessage(updatedMsg);

            sessionStore.touchSession(sessionStore.currentSession.id);
            updateSessionTokens();
        }
    }

    /** Remove a message from the current session and IndexedDB. */
    async function deleteMessage(messageId: string) {
        if (!sessionStore.currentSession) return;

        const sessionId = sessionStore.currentSession.id;
        const newMsgs = [...sessionStore.currentMessages];
        const idx = newMsgs.findIndex(m => m.id === messageId);
        if (idx !== -1) {
            newMsgs.splice(idx, 1);
            sessionStore.currentMessages = newMsgs;
            await db.deleteMessage(messageId);

            sessionStore.recordDeletedMessages(sessionId, [messageId]);
            sessionStore.touchSession(sessionId);
            updateSessionTokens();
        }
    }

    /** Replace one attachment's `content` on a message (e.g. after the file editor),
     *  rebuilding the message and attachment array for reactivity. */
    async function updateAttachment(messageId: string, attachmentId: string, newContent: string) {
        const newMsgs = [...sessionStore.currentMessages];
        const msgIndex = newMsgs.findIndex(m => m.id === messageId);

        if (msgIndex !== -1) {
            const msg = newMsgs[msgIndex];
            const attachments = msg.attachments || [];
            const attIndex = attachments.findIndex(a => a.id === attachmentId);

            if (attIndex !== -1) {
                // Copy the attachments and replace the target one
                const updatedAttachments = [...attachments];
                updatedAttachments[attIndex] = { ...updatedAttachments[attIndex], content: newContent };

                // Create a new message object
                const updatedMsg = { ...msg, attachments: updatedAttachments };

                newMsgs[msgIndex] = updatedMsg;
                sessionStore.currentMessages = newMsgs;
                await db.putMessage(updatedMsg);

                if (sessionStore.currentSession) {
                    sessionStore.touchSession(sessionStore.currentSession.id);
                    updateSessionTokens();
                }
            }
        }
    }

    /** Remove a single attachment from a message. */
    async function deleteAttachment(messageId: string, attachmentId: string) {
        const newMsgs = [...sessionStore.currentMessages];
        const msgIndex = newMsgs.findIndex(m => m.id === messageId);

        if (msgIndex !== -1 && newMsgs[msgIndex].attachments) {
            const targetMsg = newMsgs[msgIndex];
            const remainingAttachments = targetMsg.attachments.filter(a => a.id !== attachmentId);

            // If the message has no text, no thought, and no remaining attachments -> delete the entire message!
            const hasNoText = !targetMsg.text?.trim();
            const hasNoThought = !targetMsg.thought?.trim();
            if (hasNoText && hasNoThought && remainingAttachments.length === 0) {
                await deleteMessage(messageId);
                return;
            }

            // Create a NEW message object so Vue reactivity is triggered
            const updatedMsg = {
                ...targetMsg,
                attachments: remainingAttachments
            };

            newMsgs[msgIndex] = updatedMsg;
            sessionStore.currentMessages = newMsgs;

            await db.putMessage(updatedMsg);

            if (sessionStore.currentSession) {
                sessionStore.touchSession(sessionStore.currentSession.id);
                updateSessionTokens();
            }
        }
    }

    /**
     * Fork the conversation at `messageId` into a new session: deep-copy the history
     * up to and including that message with fresh ids, then record bidirectional
     * lineage — `branchedFrom` on the new session and `branchedTo` on the source
     * message — so the UI can show branch navigation.
     */
    async function branchChat(messageId: string) {
        if (!sessionStore.currentSession) return;

        const oldSessionId = sessionStore.currentSession.id;
        const oldSessionTitle = sessionStore.currentSession.title;
        const oldModel = sessionStore.currentSession.model || config.selectedModelId;
        const oldSystem = sessionStore.currentSession.systemInstruction || config.systemPrompt;
        // A branch of a temporary chat stays temporary (its history must not get persisted)
        const isTemporary = !!sessionStore.currentSession.isTemporary;

        const currentIndex = sessionStore.currentMessages.findIndex(m => m.id === messageId);
        if (currentIndex === -1) return;

        // Copy the history up to and including the selected message
        const historyToCopy = plainCopy(sessionStore.currentMessages.slice(0, currentIndex + 1));

        // Create a new session
        const newSessionId = sessionStore.createSession(oldModel, oldSystem, undefined, undefined, undefined, false, isTemporary);
        const newSession = sessionStore.sessions.find(s => s.id === newSessionId);
        if (!newSession) return;

        // Assign fresh IDs to the copied messages
        let newTargetMessageId = '';
        for (let i = 0; i < historyToCopy.length; i++) {
            const msg = historyToCopy[i];
            msg.id = crypto.randomUUID();
            msg.sessionId = newSessionId;
            delete msg.branchedTo;

            if (i === historyToCopy.length - 1) {
                newTargetMessageId = msg.id;
            }
        }

        // Persist and update the UI
        await db.putMessagesBulk(historyToCopy);
        sessionStore.currentMessages = historyToCopy;

        // "Back" link (from the new branch to the source)
        newSession.title = oldSessionTitle + ' (Branch)';
        newSession.branchedFrom = {
            sessionId: oldSessionId,
            messageId: newTargetMessageId
        };
        sessionStore.touchSession(newSessionId);

        // "Forward" link (recorded on the original session)
        const source = isTemporary
            ? (await db.getMessagesBySession(oldSessionId)).find(m => m.id === messageId)
            : await db.getMessage(messageId);
        if (source && !source.branchedTo?.includes(newSessionId)) {
            source.branchedTo = [...(source.branchedTo || []), newSessionId];
            await db.putMessage(source);
        }

        updateSessionTokens();
    }

    /**
     * Remove a specific tool invocation (call and/or response) from a message.
     * Cleans functionCall/functionResponse/executableCode/codeExecutionResult from rawParts
     * and removes corresponding tool details from thought/thoughtHtml.
     */
    async function deleteToolCall(messageId: string, toolIdentifier: { toolName: string; rawPartIndices?: number[] }) {
        if (!sessionStore.currentSession) return;

        const newMsgs = [...sessionStore.currentMessages];
        const msgIndex = newMsgs.findIndex(m => m.id === messageId);
        if (msgIndex === -1) return;

        const msg = newMsgs[msgIndex];
        let updatedRawParts = msg.rawParts ? [...msg.rawParts] : undefined;
        let updatedThought = msg.thought;
        let updatedThoughtHtml = msg.thoughtHtml;

        // 1. Redact rawParts in place so tool call/response structure & key names stay valid for LLM APIs
        let redactedInRawParts = false;
        const redactedPayloadsByTool = new Map<string, { args: string[]; results: string[] }>();
        const pushRedactedPayload = (name: string, kind: 'args' | 'results', val: any) => {
            if (!redactedPayloadsByTool.has(name)) {
                redactedPayloadsByTool.set(name, { args: [], results: [] });
            }
            redactedPayloadsByTool.get(name)![kind].push(formatPayloadForDisplay(val));
        };

        if (updatedRawParts && updatedRawParts.length > 0) {
            if (toolIdentifier.rawPartIndices && toolIdentifier.rawPartIndices.length > 0) {
                const indicesToRedact = new Set(toolIdentifier.rawPartIndices);
                updatedRawParts = updatedRawParts.map((p, idx) => {
                    if (!indicesToRedact.has(idx) || isRawPartRedacted(p)) return p;
                    const res = redactToolRawPart(p);
                    if (res.redacted) {
                        redactedInRawParts = true;
                        const name = res.toolName || toolIdentifier.toolName;
                        if (p.functionCall || p.executableCode) pushRedactedPayload(name, 'args', res.redactedValue);
                        if (p.functionResponse || p.codeExecutionResult) pushRedactedPayload(name, 'results', res.redactedValue);
                    }
                    return res.part;
                });
            } else {
                updatedRawParts = updatedRawParts.map(p => {
                    const matchesName =
                        (p?.functionCall && p.functionCall.name === toolIdentifier.toolName) ||
                        (p?.functionResponse && p.functionResponse.name === toolIdentifier.toolName);
                    if (!matchesName || isRawPartRedacted(p)) return p;
                    const res = redactToolRawPart(p);
                    if (res.redacted) {
                        redactedInRawParts = true;
                        const name = res.toolName || toolIdentifier.toolName;
                        if (p.functionCall) pushRedactedPayload(name, 'args', res.redactedValue);
                        if (p.functionResponse) pushRedactedPayload(name, 'results', res.redactedValue);
                    }
                    return res.part;
                });
            }
        }

        // 2. Replace matching tool blocks in thought with expandable placeholders
        let replacedInThought = 0;
        if (updatedThought) {
            const replaced = replaceToolBlocksWithPlaceholders(updatedThought, toolIdentifier.toolName, redactedPayloadsByTool);
            updatedThought = replaced.thought || undefined;
            replacedInThought = replaced.replacedCount;
        }

        // If rawParts were redacted with no matching thought HTML block (e.g. code execution),
        // append an expandable placeholder so the removed tool call remains inspectable in UI.
        if (redactedInRawParts && replacedInThought === 0) {
            const queued = redactedPayloadsByTool.get(toolIdentifier.toolName);
            const marker = formatRemovedToolPlaceholder(
                toolIdentifier.toolName,
                queued?.args.shift(),
                queued?.results.shift()
            ).trim();
            updatedThought = updatedThought ? `${updatedThought}\n\n${marker}` : marker;
        }

        // 3. Update thoughtHtml
        if (updatedThought) {
            updatedThoughtHtml = (await loadMarkdown()).renderMarkdown(updatedThought);
        } else {
            updatedThoughtHtml = undefined;
        }

        const updatedMsg: Message = {
            ...msg,
            rawParts: updatedRawParts,
            thought: updatedThought,
            thoughtHtml: updatedThoughtHtml
        };

        newMsgs[msgIndex] = updatedMsg;
        sessionStore.currentMessages = newMsgs;
        await db.putMessage(updatedMsg);

        sessionStore.touchSession(sessionStore.currentSession.id);
        updateSessionTokens();
    }

    /**
     * Remove all tool calls, function responses, and code execution blocks from all messages in the current session.
     */
    async function clearAllTools() {
        if (!sessionStore.currentSession) return;
        const sessionId = sessionStore.currentSession.id;

        const newMsgs = [...sessionStore.currentMessages];
        let changed = false;

        for (let i = 0; i < newMsgs.length; i++) {
            const msg = newMsgs[i];
            let hasToolData = false;

            let newRawParts = msg.rawParts;
            const redactedToolNames: string[] = [];
            const redactedPayloadsByTool = new Map<string, { args: string[]; results: string[] }>();
            if (newRawParts && newRawParts.length > 0) {
                let anyRedacted = false;
                const mapped = newRawParts.map(p => {
                    if (!p || typeof p !== 'object') return p;
                    const isToolPart = Boolean(p.functionCall || p.functionResponse || p.executableCode || p.codeExecutionResult);
                    if (!isToolPart || isRawPartRedacted(p)) return p;
                    const res = redactToolRawPart(p);
                    if (res.redacted) {
                        anyRedacted = true;
                        const name = res.toolName || 'tool';
                        redactedToolNames.push(name);
                        if (!redactedPayloadsByTool.has(name)) {
                            redactedPayloadsByTool.set(name, { args: [], results: [] });
                        }
                        if (p.functionCall || p.executableCode) {
                            redactedPayloadsByTool.get(name)!.args.push(formatPayloadForDisplay(res.redactedValue));
                        }
                        if (p.functionResponse || p.codeExecutionResult) {
                            redactedPayloadsByTool.get(name)!.results.push(formatPayloadForDisplay(res.redactedValue));
                        }
                    }
                    return res.part;
                });
                if (anyRedacted) {
                    newRawParts = mapped;
                    hasToolData = true;
                }
            }

            let newThought = msg.thought;
            let replacedInThought = 0;
            if (newThought) {
                const replaced = replaceToolBlocksWithPlaceholders(newThought, undefined, redactedPayloadsByTool);
                if (replaced.replacedCount > 0) {
                    newThought = replaced.thought || undefined;
                    replacedInThought = replaced.replacedCount;
                    hasToolData = true;
                }
            }

            if (redactedToolNames.length > 0 && replacedInThought === 0) {
                const uniqueNames = Array.from(new Set(redactedToolNames));
                const markers = uniqueNames.map(name => {
                    const queued = redactedPayloadsByTool.get(name);
                    return formatRemovedToolPlaceholder(name, queued?.args.shift(), queued?.results.shift()).trim();
                }).join('\n\n');
                newThought = newThought ? `${newThought}\n\n${markers}` : markers;
            }

            if (hasToolData) {
                changed = true;
                const updatedMsg: Message = {
                    ...msg,
                    rawParts: newRawParts,
                    thought: newThought,
                    thoughtHtml: newThought ? (await loadMarkdown()).renderMarkdown(newThought) : undefined
                };
                newMsgs[i] = updatedMsg;
                await db.putMessage(updatedMsg);
            }
        }

        if (changed) {
            sessionStore.currentMessages = newMsgs;
            sessionStore.touchSession(sessionId);
            updateSessionTokens();
        }
    }

    return {
        editMessage,
        deleteMessage,
        updateAttachment,
        deleteAttachment,
        deleteToolCall,
        clearAllTools,
        branchChat
    };
}