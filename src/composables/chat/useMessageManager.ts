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
                updatedMsg.attachments = JSON.parse(JSON.stringify(newAttachments));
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
        const historyToCopy = JSON.parse(JSON.stringify(sessionStore.currentMessages.slice(0, currentIndex + 1)));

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
        const oldMessages = await db.getMessagesBySession(oldSessionId);
        if (oldMessages) {
            const oldMsgToUpdate = oldMessages.find(m => m.id === messageId);
            if (oldMsgToUpdate) {
                if (!oldMsgToUpdate.branchedTo) oldMsgToUpdate.branchedTo = [];
                if (!oldMsgToUpdate.branchedTo.includes(newSessionId)) {
                    oldMsgToUpdate.branchedTo.push(newSessionId);
                    await db.putMessage(oldMsgToUpdate);
                }
            }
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

        // 1. Clean rawParts
        if (updatedRawParts && updatedRawParts.length > 0) {
            if (toolIdentifier.rawPartIndices && toolIdentifier.rawPartIndices.length > 0) {
                const indicesToRemove = new Set(toolIdentifier.rawPartIndices);
                updatedRawParts = updatedRawParts.filter((_, idx) => !indicesToRemove.has(idx));
            } else {
                updatedRawParts = updatedRawParts.filter(p => {
                    if (p.functionCall && p.functionCall.name === toolIdentifier.toolName) return false;
                    if (p.functionResponse && p.functionResponse.name === toolIdentifier.toolName) return false;
                    return true;
                });
            }
            if (updatedRawParts.length === 0) updatedRawParts = undefined;
        }

        // 2. Clean thought
        if (updatedThought) {
            const escapedTool = toolIdentifier.toolName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const regexDetails = new RegExp(`<details class="(?:tool-call|tool-completed|tool-running)" data-tool="${escapedTool}">[\\s\\S]*?<\\/details>`, 'gi');
            updatedThought = updatedThought.replace(regexDetails, '');

            const regexLegacy = new RegExp(`> (?:⚙️ \\*\\*Using tool ${escapedTool}\\.\\.\\.\\*\\*|✅ \\*\\*Tool ${escapedTool} returned a result:\\*\\*)[\\s\\S]*?(?=(?:\\n\\n|> ⚙️|> ✅|$))`, 'gi');
            updatedThought = updatedThought.replace(regexLegacy, '');

            updatedThought = updatedThought.replace(/\n{3,}/g, '\n\n').trim();
            if (!updatedThought) updatedThought = undefined;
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
            if (newRawParts && newRawParts.length > 0) {
                const filtered = newRawParts.filter(p => !p.functionCall && !p.functionResponse && !p.executableCode && !p.codeExecutionResult);
                if (filtered.length !== newRawParts.length) {
                    newRawParts = filtered.length > 0 ? filtered : undefined;
                    hasToolData = true;
                }
            }

            let newThought = msg.thought;
            if (newThought && (newThought.includes('class="tool-') || newThought.includes('**Using tool') || newThought.includes('returned a result'))) {
                newThought = newThought
                    .replace(/<details class="(?:tool-call|tool-completed|tool-running)"[^>]*>[\s\S]*?<\/details>/gi, '')
                    .replace(/<div class="tool-running"[^>]*>[\s\S]*?<\/div>/gi, '')
                    .replace(/> (?:⚙️ \*\*Using tool .*?\.\.\.\*\*|✅ \*\*Tool .*? returned a result:\*\*)[\s\S]*?(?=(?:\n\n|> ⚙️|> ✅|$))/gi, '')
                    .replace(/\n{3,}/g, '\n\n')
                    .trim();
                if (!newThought) newThought = undefined;
                hasToolData = true;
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