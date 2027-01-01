// src/stores/chat.ts
//
// Chat store — the messaging façade. It owns almost no state itself; instead it
// composes three composables — token counting, message CRUD, and generation — and
// re-exports their refs/methods, while wiring them together and to the other stores:
//   • feeds the generator a local token-estimator and an `onTokensUpdate` callback
//     that records cost (stats + session) and recalibrates session tokens;
//   • mirrors config (model / system prompt / thinking) onto the active session,
//     skipping the special read-only Notes session;
//   • owns small bits of cross-cutting UI state (scroll target, search preview) and
//     a couple of actions (Notes, title generation).
// See docs/STATE.md#chat-store.
import { defineStore } from 'pinia';
import {computed, ref, watch} from 'vue';
import { useConfigStore } from './config';
import { useSessionStore } from './sessions';
import { useStatsStore } from './stats';
import { useAuthStore } from './auth';
import { useUIStore } from './ui';
import { generateResponseStream } from '../api/gemini';
import { generateOpenAIResponseStream } from '../api/openai';
import { generateHermesResponseStream } from '../api/hermes';
import { generateAnthropicResponseStream } from '../api/anthropic';
import type { Message } from '../types/chat';
import * as db from '../utils/db';

import { useTokenCounter } from '../composables/chat/useTokenCounter';
import { useMessageManager } from '../composables/chat/useMessageManager';
import { useChatGenerator } from '../composables/chat/useChatGenerator';
import {calculateCost} from "../utils/pricing";
import { plainCopy } from '../utils/plainCopy';

export const useChatStore = defineStore('chat', () => {
    const config = useConfigStore();
    const sessionStore = useSessionStore();
    const statsStore = useStatsStore();

    // 1. Tokens
    const tokenCounter = useTokenCounter();

    // 2. Message management (CRUD)
    const messageManager = useMessageManager(tokenCounter.updateSessionTokens);

    const targetScrollMessageId = ref<string | null>(null);
    const searchPreviewMessageId = ref<string | null>(null);
    const searchPreviewSessionId = ref<string | null>(null);

    /** Flag a message to scroll to; auto-cleared after 1 s so the same message can be
     *  targeted again on a repeat click. */
    function triggerScrollToMessage(messageId: string) {
        targetScrollMessageId.value = messageId;
        setTimeout(() => { targetScrollMessageId.value = null; }, 1000);
    }

    /** Set the (session, message) context used by the search-preview overlay. */
    function setPreviewContext(sessionId: string | null, messageId: string | null) {
        searchPreviewSessionId.value = sessionId;
        searchPreviewMessageId.value = messageId;
    }

    // 3. AI generation
    const chatGenerator = useChatGenerator({
        // --- WIRE UP OUR LOCAL TOKEN-COUNTING METHOD ---
        // Pure local estimate: must not touch the composer's live draft count or its
        // pending background count (a Btw side-chat send would otherwise disturb them).
        estimateMessageTokens: (text, attachments) => {
            return tokenCounter.estimateTokensForMessage(text, attachments || []);
        },

        // Single sink for post-generation accounting: update the live session-token
        // display, price the call (custom pricing) into both the session and the
        // global stats, and persist the new session token count.
        onTokensUpdate: (sessionId, historyTokens, billedInput, billedOutput, newUserTokens, cachedTokens) => {
            if (sessionStore.currentSessionId === sessionId) {
                tokenCounter.totalSessionTokens.value = historyTokens;
            }

            const session = sessionStore.sessions.find(s => s.id === sessionId);
            if (session) {
                const modelUsed = session.model || config.selectedModelId;

                // Pass the exact number of cached tokens from the API directly into the cost calculation
                const cost = calculateCost(modelUsed, billedInput, billedOutput, cachedTokens || 0);

                sessionStore.addSessionCost(sessionId, cost, historyTokens);
                statsStore.addCost(modelUsed, cost);
            }

            sessionStore.updateSessionTokenCount(sessionId, historyTokens);
        },
        onPromptReset: (sentTokens?: number) => {
            if (sessionStore.currentSessionId) {
                // Prefer the sent message's own estimate: the draft count lags typing by ~500ms
                const optimisticTotal = tokenCounter.totalSessionTokens.value + (sentTokens ?? tokenCounter.promptTokens.value);
                tokenCounter.totalSessionTokens.value = optimisticTotal;
                sessionStore.updateSessionTokenCount(sessionStore.currentSessionId, optimisticTotal);
            }
            tokenCounter.promptTokens.value = 0;
        },
        onTokensRefresh: () => {
            tokenCounter.updateSessionTokens();
        }
    });
    // Include in-flight received buffers (bypassing typewriter lag) when counting mid-stream
    tokenCounter.setLiveMessageSnapshotResolver(chatGenerator.getGeneratingMessageSnapshot);

    // On session switch, hydrate config from the session (model / prompt / thinking)
    // and the live token total — unless it's the Notes session, which is never driven
    // by config. The reverse direction (config → session) is handled by the watchers
    // below.
    watch([() => sessionStore.currentSessionId, () => sessionStore.isLoaded], ([newId, isLoaded]) => {
        if (!isLoaded) return;
        if (newId && sessionStore.currentSession) {
            // Skip syncing settings if this is the system "Notes" session
            if (!sessionStore.currentSession.isNotes) {
                if (sessionStore.currentSession.model && config.selectedModelId !== sessionStore.currentSession.model) {
                    config.selectedModelId = sessionStore.currentSession.model;
                } else if (config.selectedModelId && sessionStore.currentSession.model !== config.selectedModelId) {
                    sessionStore.currentSession.model = config.selectedModelId;
                }
                if (config.systemPrompt !== (sessionStore.currentSession.systemInstruction || '')) {
                    config.systemPrompt = sessionStore.currentSession.systemInstruction || '';
                }

                if (sessionStore.currentSession.thinkingLevel && config.thinkingLevel !== sessionStore.currentSession.thinkingLevel) {
                    config.thinkingLevel = sessionStore.currentSession.thinkingLevel;
                }
                if (sessionStore.currentSession.thinkingBudget !== undefined && config.thinkingBudget !== sessionStore.currentSession.thinkingBudget) {
                    config.thinkingBudget = sessionStore.currentSession.thinkingBudget;
                }
            }
            tokenCounter.totalSessionTokens.value = sessionStore.currentSession.tokenCount || 0;
        } else {
            tokenCounter.totalSessionTokens.value = 0;
        }
    }, { immediate: true });

    watch(() => config.thinkingLevel, (newVal) => {
        if (sessionStore.currentSession && !sessionStore.currentSession.isNotes && sessionStore.currentSession.thinkingLevel !== newVal) {
            sessionStore.currentSession.thinkingLevel = newVal;
            sessionStore.touchSession(sessionStore.currentSession.id);
        }
    });

    watch(() => config.thinkingBudget, (newVal) => {
        if (sessionStore.currentSession && !sessionStore.currentSession.isNotes && sessionStore.currentSession.thinkingBudget !== newVal) {
            sessionStore.currentSession.thinkingBudget = newVal;
            sessionStore.touchSession(sessionStore.currentSession.id);
        }
    });

    watch(() => config.includeThoughtsInContext, () => {
        if (sessionStore.currentSession && !sessionStore.currentSession.isNotes) {
            tokenCounter.updateSessionTokens();
        }
    });

    // Auto-save the model
    watch(() => config.selectedModelId, (newModel) => {
        if (sessionStore.currentSession && !sessionStore.currentSession.isNotes && newModel && sessionStore.currentSession.model !== newModel) {
            sessionStore.currentSession.model = newModel;
            sessionStore.touchSession(sessionStore.currentSession.id);
        }
    });

    // Auto-save the system prompt
    watch(() => config.systemPrompt, (newPrompt) => {
        if (sessionStore.currentSession && !sessionStore.currentSession.isNotes && sessionStore.currentSession.systemInstruction !== newPrompt) {
            sessionStore.currentSession.systemInstruction = newPrompt;
            sessionStore.touchSession(sessionStore.currentSession.id);
        }
    });

    const isNotesSession = computed(() => sessionStore.currentSession?.isNotes || false);

    async function openNotes() {
        const id = sessionStore.getOrCreateNotesSession();
        await sessionStore.switchSession(id);
    }

    /** Deep-copy a message into the Notes session as an independent record (new id,
     *  fresh timestamp, branch links stripped), updating unread/meta and the live view
     *  if Notes is open. */
    async function copyToNotes(originalMsg: Message) {
        const notesId = sessionStore.getOrCreateNotesSession();

        // Create a fully independent copy of the original message
        const newMsg: Message = plainCopy(originalMsg);

        // Reassign the system fields for the new session
        newMsg.id = crypto.randomUUID();
        newMsg.sessionId = notesId;
        newMsg.timestamp = Date.now(); // Set a fresh timestamp for the copy

        // Strip out unnecessary links (e.g. branches), which aren't needed in notes
        delete newMsg.branchedTo;

        // Save to the DB and update counters
        await db.putMessage(newMsg);
        sessionStore.incrementUnreadCount(notesId, 1);
        sessionStore.touchSession(notesId);

        // If the notes chat is currently open, show the message immediately
        if (sessionStore.currentSessionId === notesId) {
            sessionStore.currentMessages = [...sessionStore.currentMessages, newMsg];
        }
    }

    const isGeneratingTitle = ref(false);

    /** Auto-generate a concise chat title with the (cheap) title model. To save
     *  tokens on long chats, only the first 3 + last 3 messages are sent (with an
     *  elided middle). The result is sanitized, capped at 50 chars, saved, and synced. */
    async function generateChatTitle(sessionId: string) {
        const session = sessionStore.sessions.find(s => s.id === sessionId);
        if (!session) return;

        // Explicitly tell TypeScript that we receive an array of messages
        const msgs = (await db.getMessagesBySession(sessionId)) as Message[];
        if (!msgs || msgs.length === 0) return;

        isGeneratingTitle.value = true;
        const auth = useAuthStore();

        try {
            // Take the first 3 and last 3 messages to avoid wasting extra tokens
            let contextMsgs: Message[] = msgs;
            if (msgs.length > 6) {
                contextMsgs = [
                    ...msgs.slice(0, 3),
                    { id: '...', sessionId, role: 'user', text: '[...middle of the conversation omitted...]', timestamp: 0 } as Message,
                    ...msgs.slice(-3)
                ];
            }

            // Explicitly type (m: Message) to resolve the TS7006 error
            const textContext = contextMsgs.map((m: Message) => `${m.role === 'user' ? 'User' : 'AI'}: ${m.text}`).join('\n').substring(0, 8000);

            const prompt = `Provide a short, concise, and descriptive title for this conversation (maximum 3-5 words). Respond ONLY with the title. Do NOT wrap the title in quotes.\n\nConversation:\n${textContext}`;

            const dummyHistory: Message[] = [{
                id: 'dummy',
                sessionId: 'dummy',
                role: 'user',
                text: prompt,
                timestamp: Date.now()
            }];

            const modelId = config.titleModelId || config.selectedModelId;

            let finalApiKey = auth.apiKey;
            let finalBaseUrl = auth.baseUrl;
            let finalModelId = modelId;
            let providerType = 'gemini';
            const customHeaders: Record<string, string> = {};

            if (modelId && modelId.includes('::')) {
                const [providerId, rawModelName] = modelId.split('::');
                const provider = config.customProviders.find(p => p.id === providerId);
                if (provider) {
                    finalApiKey = provider.apiKey;
                    finalBaseUrl = provider.baseUrl;
                    finalModelId = rawModelName;
                    providerType = provider.type;
                    if (provider.customHeaders) {
                        try {
                            const parsed = JSON.parse(provider.customHeaders);
                            Object.assign(customHeaders, parsed);
                        } catch (e) {}
                    }
                }
            }

            let stream;
            if (providerType === 'hermes') {
                stream = generateHermesResponseStream(
                    finalApiKey,
                    finalBaseUrl,
                    dummyHistory,
                    finalModelId,
                    "You are an assistant that generates extremely concise chat titles.",
                    undefined,
                    undefined,
                    Object.keys(customHeaders).length > 0 ? customHeaders : undefined
                );
            } else if (providerType === 'openai') {
                stream = generateOpenAIResponseStream(
                    finalApiKey,
                    finalBaseUrl,
                    dummyHistory,
                    finalModelId,
                    "You are an assistant that generates extremely concise chat titles.",
                    undefined,
                    Object.keys(customHeaders).length > 0 ? customHeaders : undefined
                );
            } else if (providerType === 'anthropic') {
                stream = generateAnthropicResponseStream(
                    finalApiKey,
                    finalBaseUrl,
                    dummyHistory,
                    finalModelId,
                    "You are an assistant that generates extremely concise chat titles.",
                    undefined,
                    0,
                    undefined,
                    Object.keys(customHeaders).length > 0 ? customHeaders : undefined,
                    false,
                    { disableThinking: true }
                );
            } else {
                stream = generateResponseStream(
                    finalApiKey,
                    finalBaseUrl,
                    dummyHistory,
                    finalModelId,
                    "You are an assistant that generates extremely concise chat titles.",
                    undefined,
                    0,
                    undefined,
                    Object.keys(customHeaders).length > 0 ? customHeaders : undefined
                );
            }

            let generatedTitle = '';
            for await (const chunk of stream) {
                if (chunk.text) generatedTitle += chunk.text;
            }

            let cleanTitle = generatedTitle.replace(/^["']|["']$/g, '').trim();
            cleanTitle = cleanTitle.replace(/\.$/, ''); // strip a trailing period

            if (cleanTitle) {
                if (cleanTitle.length > 50) cleanTitle = cleanTitle.substring(0, 50) + '...';
                session.title = cleanTitle;
                sessionStore.sessions = [...sessionStore.sessions];
                sessionStore.triggerSave(sessionId);
                sessionStore.triggerCloudSync(sessionId);
            }

        } catch (e) {
            console.error("Failed to generate chat title", e);
        } finally {
            isGeneratingTitle.value = false;
        }
    }

    // Start a new regular or temporary (incognito) chat. It lands where the user is: in
    // the active folder (handled by createSession), and favorited if the sidebar shows
    // Favorites. Don't pile up empty chats: if this place (folder / Favorites / no folder)
    // already has an empty chat of the same kind (no messages, nothing typed), switch to
    // it instead. Each place keeps its own empty chat.
    const startNewChat = (temporary: boolean): string => {
        const ui = useUIStore();
        const inFavorites = ui.sidebarTab === 'favorites';
        const markFavorite = (id: string) => {
            const s = sessionStore.sessions.find(x => x.id === id);
            if (inFavorites && s && !s.isFavorite) sessionStore.toggleFavorite(id);
        };

        const emptySession = sessionStore.findEmptySession(ui.composerHasContent, temporary, {
            categoryId: sessionStore.activeCategoryId,
            favorite: inFavorites
        });
        if (emptySession) {
            if (emptySession.id !== sessionStore.currentSessionId) {
                sessionStore.switchSession(emptySession.id);
            }
            // Bring it to the top of the list, like a freshly created chat
            sessionStore.touchSession(emptySession.id, true);
            return emptySession.id;
        }

        // Guard against creating a chat with no real model (e.g. when the current
        // selection is the Notes pseudo-model): fall back to a Flash model.
        let modelId = config.selectedModelId;
        if (!modelId || modelId === 'notes') {
            const flashModel = config.models.find(m => m.name.includes('flash'))?.name;
            modelId = flashModel || config.selectedModelId;
        }

        const newId = sessionStore.createSession(
            modelId, config.systemPrompt,
            config.thinkingLevel, config.thinkingBudget,
            undefined, false, temporary
        );
        markFavorite(newId);
        return newId;
    };

    return {
        // Sessions
        // Hidden Btw side chats are never listed anywhere
        sessions: computed(() => sessionStore.sessions.filter(s => !s.isBtw)),
        categories: computed(() => sessionStore.categories),
        activeCategoryId: computed(() => sessionStore.activeCategoryId),
        currentSessionId: computed(() => sessionStore.currentSessionId),
        currentSession: computed(() => sessionStore.currentSession),
        messages: computed(() => sessionStore.currentMessages),
        isMessageLive: chatGenerator.isMessageLive,
        isLoadingMessages: computed(() => sessionStore.isLoadingMessages),
        createNewChat: () => startNewChat(false),
        createTemporaryChat: () => startNewChat(true),
        switchSession: sessionStore.switchSession,
        deleteSession: sessionStore.deleteSession,
        clearAllSessions: sessionStore.clearAllSessions,
        createCategory: sessionStore.createCategory,
        renameCategory: sessionStore.renameCategory,
        deleteCategory: sessionStore.deleteCategory,
        setSessionCategory: sessionStore.setSessionCategory,
        setActiveCategory: sessionStore.setActiveCategory,
        nextSession: sessionStore.nextSession,
        prevSession: sessionStore.prevSession,
        toggleCloudSync: sessionStore.toggleCloudSync,
        saveDraft: sessionStore.saveDraft,
        saveSessionScroll: sessionStore.saveSessionScroll,
        setCloudSync: sessionStore.setCloudSync,

        // Tokens
        totalSessionTokens: tokenCounter.totalSessionTokens,
        promptTokens: tokenCounter.promptTokens,
        isCountingTokens: tokenCounter.isCountingTokens,
        updateSessionTokens: tokenCounter.updateSessionTokens,
        updatePromptTokens: tokenCounter.updatePromptTokens,
        calibrateSessionTokens: tokenCounter.calibrateSessionTokens,

        // 3. AI generation
        editMessage: messageManager.editMessage,
        deleteMessage: messageManager.deleteMessage,
        updateAttachment: messageManager.updateAttachment,
        deleteAttachment: messageManager.deleteAttachment,
        deleteToolCall: messageManager.deleteToolCall,
        clearAllTools: messageManager.clearAllTools,
        branchChat: messageManager.branchChat,
        clearDriveFileId: sessionStore.clearDriveFileId,
        clearUnreadCount: sessionStore.clearUnreadCount,
        incrementUnreadCount: sessionStore.incrementUnreadCount,
        isSessionSaving: sessionStore.isSessionSaving,

        // Generator
        isGenerating: chatGenerator.isGenerating,
        isSteering: chatGenerator.isSteering,
        isWaitingForTool: chatGenerator.isWaitingForTool,
        generatingMessageId: chatGenerator.generatingMessageId,
        generationStartTime: chatGenerator.generationStartTime,
        isSessionGenerating: chatGenerator.isSessionGenerating,
        getGeneratingMessage: chatGenerator.getGeneratingMessage,
        sendMessage: chatGenerator.sendMessage,
        steerMessage: chatGenerator.steerMessage,
        promoteQueuedItemToSteer: chatGenerator.promoteQueuedItemToSteer,
        stopGeneration: chatGenerator.stopGeneration,
        retry: chatGenerator.retry,
        retryLastMessage: chatGenerator.retryLastMessage,
        pendingQueue: chatGenerator.pendingQueue,
        startEditQueuedItem: chatGenerator.startEditQueuedItem,
        cancelEditQueuedItem: chatGenerator.cancelEditQueuedItem,
        saveEditQueuedItem: chatGenerator.saveEditQueuedItem,
        deleteQueuedItem: chatGenerator.deleteQueuedItem,
        resumeInFlightTasks: chatGenerator.resumeInFlightTasks,

        targetScrollMessageId,
        searchPreviewMessageId,
        searchPreviewSessionId,
        triggerScrollToMessage,
        setPreviewContext,
        isGeneratingTitle,
        generateChatTitle,
        isNotesSession,
        openNotes,
        copyToNotes,
        toggleFavorite: sessionStore.toggleFavorite
    };
});