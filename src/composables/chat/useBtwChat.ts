// useBtwChat — state and message operations of the floating "by the way" side chat
// (BtwChatWindow). A Btw chat is a hidden, in-memory session (ChatSession.isBtw) seeded
// with a copy of the current chat's history (sessions.createBtwSession); the window shows
// only the messages added after that copy. Generation goes through the regular engine
// (sendMessage / retry with an explicit session id), so models, reasoning, tools and MCP
// behave as in the main chat. Nothing is persisted: utils/db.ts keeps temporary sessions
// in memory, and close() deletes the session. If the session disappears from outside
// (e.g. "delete all chats"), the local state resets so the window closes itself.
import { ref, computed, watch } from 'vue';
import { useChatStore } from '../../stores/chat';
import { useSessionStore } from '../../stores/sessions';
import { useConfigStore } from '../../stores/config';
import * as db from '../../utils/db';
import type { Attachment, Message } from '../../types/chat';

export function useBtwChat() {
    const chat = useChatStore();
    const sessionStore = useSessionStore();
    const config = useConfigStore();

    const sessionId = ref<string | null>(null);
    const historyCount = ref(0);          // copied source messages (hidden in the window)
    const messages = ref<Message[]>([]);  // the side chat's own messages

    const session = computed(() => sessionStore.sessions.find(s => s.id === sessionId.value) || null);
    const modelId = computed(() => session.value?.model || config.selectedModelId || '');
    const isGenerating = computed(() => !!sessionId.value && chat.isSessionGenerating(sessionId.value));
    const liveMessage = computed(() => (sessionId.value ? chat.getGeneratingMessage(sessionId.value) : null));

    /** Stored messages plus the in-flight (streaming) one. */
    const visibleMessages = computed(() => {
        const list = [...messages.value];
        const live = liveMessage.value;
        if (live && !list.some(m => m.id === live.id)) list.push(live);
        return list;
    });

    const isWaitingForFirstToken = computed(() => {
        const live = liveMessage.value;
        return isGenerating.value && (!live || (!live.text && !live.thought));
    });

    /** Re-read the side chat's own messages from the (in-memory) store. */
    const reload = async () => {
        if (!sessionId.value) return;
        const all = await db.getMessagesBySession(sessionId.value);
        messages.value = all.slice(historyCount.value);
    };

    // Generation start stores the user message, generation end the final answer
    watch(isGenerating, () => { reload(); });

    const reset = () => {
        sessionId.value = null;
        historyCount.value = 0;
        messages.value = [];
    };

    // The session was removed from outside (e.g. all chats deleted) → close the window
    watch(session, (s) => {
        if (sessionId.value && !s) reset();
    });

    /** Create the side chat from a snapshot of the current chat (minus a still-streaming
     *  answer and error entries). No-op if one is already open. */
    const start = async () => {
        if (sessionId.value) return;
        const history = chat.messages.filter(m => m.id !== chat.generatingMessageId && m.role !== 'error');
        historyCount.value = history.length;
        messages.value = [];
        sessionId.value = await sessionStore.createBtwSession(chat.currentSession || null, history);
    };

    /** Discard the side chat (stops a running generation first). */
    const close = () => {
        const id = sessionId.value;
        if (!id) return;
        if (chat.isSessionGenerating(id)) chat.stopGeneration(id);
        reset();
        sessionStore.deleteSession(id, true); // in-memory only, nothing to delete remotely
    };

    /** Delete `messageId` and everything after it. */
    const truncateFrom = async (messageId: string) => {
        if (!sessionId.value) return;
        const all = await db.getMessagesBySession(sessionId.value);
        const idx = all.findIndex(m => m.id === messageId);
        if (idx !== -1) await db.deleteMessagesBulk(all.slice(idx).map(m => m.id));
    };

    /**
     * Send a question. With `replacingMessageId` (an edited question) the old question and
     * the answers after it are replaced; an edit emptied down to nothing just deletes that
     * question, like editing a message to empty in the main chat.
     */
    const send = async (
        text: string,
        attachments: Attachment[],
        useAltModel: boolean = false,
        replacingMessageId: string | null = null
    ) => {
        const id = sessionId.value;
        if (!id || isGenerating.value) return;

        if (!text.trim() && attachments.length === 0) {
            if (replacingMessageId) {
                await db.deleteMessage(replacingMessageId);
                await reload();
            }
            return;
        }

        if (replacingMessageId) await truncateFrom(replacingMessageId);
        await chat.sendMessage(text, attachments.length ? attachments : undefined, useAltModel, id);
        await reload();
    };

    /** Regenerate from a message (same semantics as the main chat's retry). */
    const regenerate = async (messageId: string, useAltModel: boolean = false) => {
        if (!sessionId.value || isGenerating.value) return;
        await chat.retry(messageId, useAltModel, sessionId.value);
        await reload();
    };

    const regenerateLast = (useAltModel: boolean = false) => {
        const last = messages.value[messages.value.length - 1];
        return last ? regenerate(last.id, useAltModel) : Promise.resolve();
    };

    const stop = () => {
        if (sessionId.value) chat.stopGeneration(sessionId.value);
    };

    /** The side chat's latest own question (for ArrowUp editing). */
    const lastQuestion = () => [...messages.value].reverse().find(m => m.role === 'user') || null;

    return {
        sessionId,
        historyCount,
        modelId,
        isGenerating,
        liveMessage,
        visibleMessages,
        isWaitingForFirstToken,
        start,
        close,
        send,
        regenerate,
        regenerateLast,
        stop,
        lastQuestion
    };
}
