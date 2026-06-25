// useMessageManager — CRUD over the current session's messages and attachments,
// plus chat-level operations (clear, branch). One of the three composables the
// `chat` store façades. Every mutation rebuilds the array/objects (never mutates in
// place) so the `sessions` store's shallowRef reactivity fires, persists to
// IndexedDB, touches the session, and asks for a token recount via the injected
// `updateSessionTokens` callback.
import { useSessionStore } from '../../stores/sessions';
import { useConfigStore } from '../../stores/config';
import * as db from '../../utils/db';
import { renderMarkdown } from '../../utils/markdown'; // <--- IMPORTANT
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
            // Create a new message object
            const updatedMsg = { ...newMsgs[msgIndex], text: newText };

            if (newAttachments !== undefined) {
                updatedMsg.attachments = JSON.parse(JSON.stringify(newAttachments));
            }

            if (updatedMsg.role === 'model') {
                updatedMsg.html = renderMarkdown(newText);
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

        const newMsgs = [...sessionStore.currentMessages];
        const idx = newMsgs.findIndex(m => m.id === messageId);
        if (idx !== -1) {
            newMsgs.splice(idx, 1);
            sessionStore.currentMessages = newMsgs;
            await db.deleteMessage(messageId);

            sessionStore.touchSession(sessionStore.currentSession.id);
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
            // Create a NEW message object so Vue reactivity is triggered
            const updatedMsg = {
                ...newMsgs[msgIndex],
                attachments: newMsgs[msgIndex].attachments.filter(a => a.id !== attachmentId)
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

    /** Wipe all messages from the current session, reset its title and token count. */
    async function clearChat() {
        if (sessionStore.currentSession) {
            const id = sessionStore.currentSession.id;
            sessionStore.currentMessages = [];
            sessionStore.currentSession.title = 'New Chat';
            sessionStore.updateSessionTokenCount(id, 0);
            sessionStore.touchSession(id);

            await db.deleteMessagesBySession(id);
            updateSessionTokens();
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

        const currentIndex = sessionStore.currentMessages.findIndex(m => m.id === messageId);
        if (currentIndex === -1) return;

        // Copy the history up to and including the selected message
        const historyToCopy = JSON.parse(JSON.stringify(sessionStore.currentMessages.slice(0, currentIndex + 1)));

        // Create a new session
        const newSessionId = sessionStore.createSession(oldModel, oldSystem);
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

    return {
        editMessage,
        deleteMessage,
        updateAttachment,
        deleteAttachment,
        clearChat,
        branchChat
    };
}