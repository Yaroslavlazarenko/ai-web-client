// useChatGenerator — the core message-generation engine and the heaviest of the three
// chat composables (façaded by the chat store). Responsibilities:
//  • a SEQUENTIAL pending queue — sends while the model is busy are queued (not merged)
//    and can be edited/deleted before they run;
//  • provider resolution — Gemini vs OpenAI, custom `providerId::modelName` providers,
//    and MCP proxy headers when MCP servers are enabled;
//  • streaming with a requestAnimationFrame "typewriter" that reveals ~1/4 of the
//    not-yet-shown buffer per frame, renders Markdown live, and fires haptics;
//  • attachments — awaits attachment processing and compresses model-generated images;
//  • robust error/abort handling (empty aborted messages are removed); and
//  • post-generation token calibration + cost accounting via injected callbacks.
// src/composables/chat/useChatGenerator.ts
//
// ── Concurrency model ──────────────────────────────────────────────────────────
// Generation is tracked PER SESSION in `activeGenerations` (keyed by sessionId), so a
// background session can finish generating while the user views another chat. Each run
// gets a fresh `runId`; every async step re-checks that the session's current run is
// still `currentRunId` and bails otherwise — this is how stop/retry/new-send abort an
// in-flight stream without race conditions (there is no per-promise cancellation beyond
// the AbortController + this guard).
//
// ── The typewriter buffer split ────────────────────────────────────────────────
// Streamed text accumulates into `targetText`/`targetThought` (everything received so
// far), while `newMsg.text`/`newMsg.thought` is what's actually DISPLAYED. A rAF loop
// (`typewriterLoop`) closes the gap a quarter at a time, so the UI animates smoothly
// regardless of how bursty the network chunks are.
import { ref, computed, reactive, watch, nextTick } from 'vue';
import { useAuthStore } from '../../stores/auth';
import { useConfigStore } from '../../stores/config';
import { useSessionStore, registerLiveGeneratingMessageResolver } from '../../stores/sessions';
import { useMcpStore } from '../../stores/mcp';
import { useUIStore } from '../../stores/ui';
import { generateResponseStream, generateResponseStreamWebSocket } from '../../api/gemini';
import { generateOpenAIResponseStream, generateOpenAIResponseStreamWebSocket } from '../../api/openai';
import { generateHermesResponseStream } from '../../api/hermes';
import { generateAnthropicResponseStream, generateAnthropicResponseStreamWebSocket } from '../../api/anthropic';
import { cancelMcpRelayRequest } from '../../api/mcpRelay';
import { getModelCapabilities, resolveProviderForModel } from '../../utils/modelUtils';
import { loadMarkdown, renderMarkdownNow, isCodeFenceOpen } from '../../utils/markdownLoader';
import * as db from '../../utils/db';
import type { Message, Attachment } from '../../types/chat';
import { compressImageBase64 } from '../../utils/attachmentUtils';
import { closeOrphanedToolCalls, hasPendingToolCalls } from '../../utils/toolSanitizer';
import { safeBtoa } from '../../utils/textUtils';
import { plainCopy } from '../../utils/plainCopy';

const LS_IN_FLIGHT_TASKS = 'gemini_in_flight_tasks';

interface InFlightTaskInfo {
    taskId: string;
    sessionId: string;
    messageId: string;
    modelId: string;
    startTime: number;
    relayWsUrl: string;
    providerType?: 'gemini' | 'openai' | 'anthropic';
}

function saveInFlightTask(task: InFlightTaskInfo) {
    try {
        const raw = localStorage.getItem(LS_IN_FLIGHT_TASKS);
        const map: Record<string, InFlightTaskInfo> = raw ? JSON.parse(raw) : {};
        map[task.sessionId] = task;
        localStorage.setItem(LS_IN_FLIGHT_TASKS, JSON.stringify(map));
    } catch (e) {}
}

function removeInFlightTask(sessionId: string) {
    try {
        const raw = localStorage.getItem(LS_IN_FLIGHT_TASKS);
        if (!raw) return;
        const map: Record<string, InFlightTaskInfo> = JSON.parse(raw);
        delete map[sessionId];
        localStorage.setItem(LS_IN_FLIGHT_TASKS, JSON.stringify(map));
    } catch (e) {}
}

function getInFlightTask(sessionId: string): InFlightTaskInfo | null {
    try {
        const raw = localStorage.getItem(LS_IN_FLIGHT_TASKS);
        if (!raw) return null;
        const map: Record<string, InFlightTaskInfo> = JSON.parse(raw);
        return map[sessionId] || null;
    } catch (e) {
        return null;
    }
}

// The typewriter pauses until this timestamp. Other components dispatch a
// `pause-typewriter` CustomEvent (e.g. while the user interacts) to briefly hold the
// animation so it doesn't fight with them; the detail is the pause duration in ms.
let pauseUntil = 0;
if (typeof window !== 'undefined') {
    window.addEventListener('pause-typewriter', (e: Event) => {
        const customEvent = e as CustomEvent;
        pauseUntil = Date.now() + (customEvent.detail || 1500);
    });
}

/** One in-flight generation. `runId` is the abort token: if a session's active run no
 *  longer matches the one a loop captured, that loop stops. */
interface GenerationState {
    runId: string;
    startTime: number;
    generatingMessage: Message;
    abortController: AbortController;
    steerController: AbortController;
    isSteering?: boolean;
    isWaitingForTool?: boolean;
    mcpCancelTarget?: {
        relayUrl: string;
        requestId: string;
        relayApiKey?: string;
    };
    /** Returns a cloned snapshot containing all received text/thought so far (before typewriter lag). */
    getSnapshot?: () => Message;
}

/** A user message waiting in the sequential queue (submitted while busy). `isEditing`
 *  pauses queue processing while the user edits it inline. `isSteer` marks a message
 *  that requested the current generation to stop at the next logical boundary. */
export interface QueuedItem {
    id: string;
    sessionId: string;
    text: string;
    attachments?: Attachment[];
    useAltModel: boolean;
    isEditing?: boolean;
    isSteer?: boolean;
}

/**
 * @param callbacks Injected by the chat store to keep this composable store-agnostic:
 *   - `onTokensUpdate` — after a successful generation, deliver exact usage so the store
 *     records cost (stats + session) and the live token total.
 *   - `onPromptReset` — clear the composer input (called the instant a send is accepted);
 *     receives the sent message's token estimate when known.
 *   - `onTokensRefresh` — recount tokens when the API returned no usage metadata.
 *   - `estimateMessageTokens` — local estimate for the outgoing user message.
 */
export function useChatGenerator(
    callbacks: {
        onTokensUpdate: (
            sessionId: string, 
            historyTokens: number, 
            billedInput: number, 
            billedOutput: number, 
            newUserTokens: number,
            cachedTokens?: number
        ) => void;
        onPromptReset: (sentTokens?: number) => void;
        onTokensRefresh: () => void;
        estimateMessageTokens: (text: string, attachments?: Attachment[]) => number;
    }
) {
    const auth = useAuthStore();
    const config = useConfigStore();
    const sessionStore = useSessionStore();
    const ui = useUIStore();

    // sessionId → in-flight generation. Presence of a key means that session is busy.
    const activeGenerations = ref<Record<string, GenerationState>>({});
    // sessionId → list of queued items for that specific session.
    const sessionQueues = ref<Record<string, Array<QueuedItem>>>({});
    // Guard against concurrent resumeInFlightTasks() calls while async DB read is in progress.
    const resumingSessions = new Set<string>();

    // The pending queue for the currently active session (reactive for the UI).
    const pendingQueue = computed<Array<QueuedItem>>(() => {
        const currentId = sessionStore.currentSessionId;
        if (!currentId) return [];
        return sessionQueues.value[currentId] || [];
    });

    // Safety net: if the generating message gets dropped from the list (e.g. a list
    // re-assign during an async gap), re-append it so the loader/streaming stays visible.
    watch(() => sessionStore.currentMessages, (newMsgs) => {
        const currentId = sessionStore.currentSessionId;
        if (!currentId) return;

        const genState = activeGenerations.value[currentId];
        if (genState) {
            const hasMsg = newMsgs.some(m => m.id === genState.generatingMessage.id);
            if (!hasMsg) {
                // Restore the message in the UI unconditionally, even if empty (so the loader stays visible)
                sessionStore.currentMessages = [...newMsgs, genState.generatingMessage];
            }
        }
    });

    // Clean up queues and active generations for deleted sessions
    watch(() => sessionStore.sessions, (newSessions) => {
        const sessionIds = new Set(newSessions.map(s => s.id));
        for (const sid in sessionQueues.value) {
            if (!sessionIds.has(sid)) {
                delete sessionQueues.value[sid];
            }
        }
        for (const sid in activeGenerations.value) {
            if (!sessionIds.has(sid)) {
                activeGenerations.value[sid]?.abortController?.abort();
                delete activeGenerations.value[sid];
            }
        }
    });

    const isGenerating = computed(() => {
        if (!sessionStore.currentSessionId) return false;
        return !!activeGenerations.value[sessionStore.currentSessionId];
    });

    const isSteering = computed(() => {
        if (!sessionStore.currentSessionId) return false;
        return !!activeGenerations.value[sessionStore.currentSessionId]?.isSteering;
    });

    const isWaitingForTool = computed(() => {
        if (!sessionStore.currentSessionId) return false;
        return !!activeGenerations.value[sessionStore.currentSessionId]?.isWaitingForTool;
    });

    const generatingMessageId = computed(() => {
        if (!sessionStore.currentSessionId) return null;
        return activeGenerations.value[sessionStore.currentSessionId]?.generatingMessage?.id || null;
    });

    const generationStartTime = computed(() => {
        if (!sessionStore.currentSessionId) return 0;
        return activeGenerations.value[sessionStore.currentSessionId]?.startTime || 0;
    });

    /** Whether a specific session (not necessarily the current one) is generating. */
    function isSessionGenerating(sessionId: string): boolean {
        return !!activeGenerations.value[sessionId];
    }

    /** Whether this message is being written right now, in any session. */
    function isMessageLive(messageId: string): boolean {
        return Object.values(activeGenerations.value).some(g => g.generatingMessage.id === messageId);
    }

    /** The live (reactive, streaming) model message of a session's in-flight generation,
     *  or null — lets views of non-current sessions (e.g. the Btw window) show streaming. */
    function getGeneratingMessage(sessionId: string): Message | null {
        const msg = activeGenerations.value[sessionId]?.generatingMessage;
        return msg && msg.role !== 'user' ? msg : null;
    }

    /** A cloned snapshot of a session's in-flight model message with full received
     *  buffers (bypassing typewriter lag), safe for read-only consumers like token counting. */
    function getGeneratingMessageSnapshot(sessionId: string): Message | null {
        const genState = activeGenerations.value[sessionId];
        if (!genState || genState.generatingMessage.role === 'user') return null;
        if (genState.getSnapshot) return genState.getSnapshot();
        const msg = genState.generatingMessage;
        return {
            ...msg,
            rawParts: msg.rawParts ? plainCopy(msg.rawParts) : undefined,
            attachments: msg.attachments ? [...msg.attachments] : undefined
        };
    }

    // Connect sessions store so loading a generating session preserves its live in-flight message instance
    registerLiveGeneratingMessageResolver(getGeneratingMessage);

    /** Abort a session's generation: signal the AbortController, delete the
     *  in-progress model message if it's still empty, and clear that session's queue. */
    function stopGeneration(sessionId?: string) {
        const targetId = sessionId || sessionStore.currentSessionId;
        if (!targetId) return;

        const genState = activeGenerations.value[targetId];
        if (genState) {
            if (genState.mcpCancelTarget) {
                cancelMcpRelayRequest(
                    genState.mcpCancelTarget.relayUrl,
                    genState.mcpCancelTarget.requestId,
                    genState.mcpCancelTarget.relayApiKey
                );
            }
            genState.abortController.abort();

            const msg = genState.generatingMessage;
            // Cleanly close any pending tool calls so request-response schema never breaks
            closeOrphanedToolCalls(msg, { reason: 'Користувач зупинив генерацію', updateThought: true });
            if (msg.thought) {
                msg.thoughtHtml = renderMarkdownNow(msg.thought);
            }
            // While streaming, the view renders from `text`; from here on it uses `html`
            msg.html = renderMarkdownNow(msg.text);

            const isEmpty = !msg.text.trim() && (!msg.thought || !msg.thought.trim()) && (!msg.attachments || msg.attachments.length === 0);

            if (isEmpty) {
                if (sessionStore.currentSessionId === targetId) {
                    sessionStore.currentMessages = sessionStore.currentMessages.filter(m => m.id !== msg.id);
                }
                sessionStore.recordDeletedMessages(targetId, [msg.id]);
                db.deleteMessage(msg.id).catch(console.error);
            } else {
                db.putMessage(msg).catch(console.error);
            }

            delete activeGenerations.value[targetId];
            removeInFlightTask(targetId);
        }

        // Clear the queue of pending messages for this specific session on manual stop
        if (sessionQueues.value[targetId]) {
            delete sessionQueues.value[targetId];
        }
    }

    /** Drain one item from the session's queue, if it's safe to: nothing generating for
     *  that session and nothing being edited. Called after generation finishes and after queue edits. */
    function checkAndProcessQueue(sessionId?: string) {
        const targetId = sessionId || sessionStore.currentSessionId;
        if (!targetId) return;

        if (activeGenerations.value[targetId]) return; // Still generating for this session
        const queue = sessionQueues.value[targetId];
        if (!queue || queue.length === 0) return; // Queue is empty
        if (queue.some(item => item.isEditing)) return; // Something is being edited in this queue, wait

        // Send the first message from this session's queue!
        const item = queue.shift();
        // Reset steer badges on any remaining items so they wait normally behind the new turn
        for (const remaining of queue) {
            remaining.isSteer = false;
        }
        if (queue.length === 0) {
            delete sessionQueues.value[targetId];
        }
        if (item) {
            nextTick(() => {
                sendMessage(item.text, item.attachments, item.useAltModel, targetId);
            });
        }
    }

    // --- Inline editing of queued items (blocks queue processing while open) ---

    function findQueuedItem(id: string): QueuedItem | undefined {
        for (const sid in sessionQueues.value) {
            const item = sessionQueues.value[sid]?.find(i => i.id === id);
            if (item) return item;
        }
        return undefined;
    }

    /** Put a queued item into edit mode (pauses queue draining). */
    function startEditQueuedItem(id: string) {
        const item = findQueuedItem(id);
        if (item) item.isEditing = true;
    }

    /** Discard the edit and resume queue processing. */
    function cancelEditQueuedItem(id: string) {
        const item = findQueuedItem(id);
        if (item) {
            item.isEditing = false;
            checkAndProcessQueue(item.sessionId);
        }
    }

    /** Save the edited text and resume queue processing. */
    function saveEditQueuedItem(id: string, newText: string) {
        const item = findQueuedItem(id);
        // Edited down to nothing (no text, no attachments) → drop it from the queue
        if (item && !newText.trim() && !item.attachments?.length) {
            deleteQueuedItem(id); // also resumes the queue
            return;
        }
        if (item) {
            item.text = newText;
            item.isEditing = false;
            checkAndProcessQueue(item.sessionId);
        }
    }

    /** Request the active generation in `targetId` to stop at the next logical boundary
     *  (after any in-flight tool calls complete, or immediately if streaming text). */
    function triggerSteerOnSession(targetId: string) {
        const genState = activeGenerations.value[targetId];
        if (!genState) return;
        genState.isSteering = true;
        genState.isWaitingForTool = hasPendingToolCalls(genState.generatingMessage.rawParts);
        if (!genState.steerController.signal.aborted) {
            genState.steerController.abort();
        }
    }

    /** Insert a steered item right after any already-steered items (ahead of normal queue items). */
    function insertSteerItem(targetId: string, item: QueuedItem) {
        if (!sessionQueues.value[targetId]) {
            sessionQueues.value[targetId] = [];
        }
        const queue = sessionQueues.value[targetId];
        let insertIdx = 0;
        while (insertIdx < queue.length && queue[insertIdx].isSteer) {
            insertIdx++;
        }
        queue.splice(insertIdx, 0, item);
    }

    /** Promote an already-queued message to steer the current generation immediately. */
    function promoteQueuedItemToSteer(id: string) {
        for (const sid in sessionQueues.value) {
            const queue = sessionQueues.value[sid];
            if (!queue) continue;
            const idx = queue.findIndex(i => i.id === id);
            if (idx !== -1) {
                const [item] = queue.splice(idx, 1);
                item.isSteer = true;
                item.isEditing = false;
                insertSteerItem(sid, item);
                triggerSteerOnSession(sid);
                break;
            }
        }
    }

    /** Send a clarifying/follow-up message while generating: stops the active request at
     *  the next logical boundary (letting in-flight tools finish) and dispatches this message
     *  immediately afterward. If idle, sends normally. */
    async function steerMessage(
        text: string,
        attachments?: Attachment[],
        useAltModel: boolean = false,
        explicitSessionId?: string
    ) {
        const targetSessionId = explicitSessionId || sessionStore.currentSessionId;
        if (!targetSessionId || !activeGenerations.value[targetSessionId]) {
            return sendMessage(text, attachments, useAltModel, explicitSessionId);
        }
        if (!text.trim() && (!attachments || attachments.length === 0)) return;

        const currentGen = activeGenerations.value[targetSessionId];
        const isStale = (currentGen.runId === '0' && Date.now() - currentGen.startTime > 30000);
        if (isStale) {
            console.warn(`[useChatGenerator] Cleaning up stale generation run for session ${targetSessionId}`);
            currentGen.abortController?.abort();
            delete activeGenerations.value[targetSessionId];
            return sendMessage(text, attachments, useAltModel, explicitSessionId);
        }

        insertSteerItem(targetSessionId, {
            id: crypto.randomUUID(),
            sessionId: targetSessionId,
            text,
            attachments,
            useAltModel,
            isEditing: false,
            isSteer: true
        });
        if (!explicitSessionId || explicitSessionId === sessionStore.currentSessionId) {
            callbacks.onPromptReset();
        }
        triggerSteerOnSession(targetSessionId);
    }

    /** Remove a queued item and resume queue processing. */
    function deleteQueuedItem(id: string) {
        for (const sid in sessionQueues.value) {
            const queue = sessionQueues.value[sid];
            if (queue) {
                const idx = queue.findIndex(i => i.id === id);
                if (idx !== -1) {
                    queue.splice(idx, 1);
                    if (queue.length === 0) {
                        delete sessionQueues.value[sid];
                    }
                    checkAndProcessQueue(sid);
                    break;
                }
            }
        }
    }

    /**
     * The generation core. Creates the model message, streams the response, animates it,
     * and finalizes — all guarded by `currentRunId` so a superseded run aborts cleanly.
     *
     * Phases:
     *  1. **Setup** — create the reactive model message, register the run in
     *     `activeGenerations`, snapshot the history (current list or DB for a background
     *     session), and add the placeholder message to the UI.
     *  2. **Pre-flight** — inject current time and per-message timestamps if configured.
     *  3. **Provider resolution** — pick MCP proxy + headers, the (alt) model and thinking
     *     settings, and a custom `providerId::model` provider; choose Gemini vs OpenAI.
     *  4. **Stream** — accumulate text/thought/usage/sources/rawParts; for model-generated
     *     images, keep the original and compress for storage; the rAF
     *     typewriter animates the buffered text into the message.
     *  5. **Finalize** (`finally`) — drop empty aborted/errored messages; otherwise persist,
     *     emit cost via `onTokensUpdate`, trigger calibration, swap the reactive message for
     *     a plain object (avoids races), clear the run, and drain the queue.
     *
     * @param targetSessionId Session to generate into (may not be the visible one).
     * @param newUserTokens   Local token estimate of the triggering user message (for stats).
     * @param useAltModel     Use the configured alternate model + thinking settings.
     */
    async function _executeAI(targetSessionId: string, newUserTokens: number = 0, useAltModel: boolean = false) {
        const session = sessionStore.sessions.find(s => s.id === targetSessionId);
        if (!session) return;

        const currentRunId = crypto.randomUUID();
        const startTime = Date.now();
        const abortController = new AbortController();
        const steerController = new AbortController();
        let wasSteered = false;
        let isUsingMcpRelayWs = false;
        let steerToolTimeoutTimer: ReturnType<typeof setTimeout> | null = null;

        const initialModelId = useAltModel
            ? config.altModelId
            : ((targetSessionId === sessionStore.currentSessionId && config.selectedModelId) ? config.selectedModelId : (session.model || config.selectedModelId || 'gemini-smartest'));

        const newMsg = reactive<Message>({
            id: crypto.randomUUID(),
            sessionId: targetSessionId,
            role: 'model',
            text: '',
            thought: '',
            thoughtSignature: '',
            html: '',
            thoughtHtml: '',
            timestamp: startTime,
            generationTime: 0,
            model: initialModelId,
            attachments: []
        });

        let targetText = '';
        let targetThought = '';
        let isUnloading = false;

        activeGenerations.value[targetSessionId] = {
            runId: currentRunId,
            startTime: startTime,
            generatingMessage: newMsg,
            abortController: abortController,
            steerController: steerController,
            isSteering: false,
            isWaitingForTool: false,
            getSnapshot: () => ({
                ...newMsg,
                text: targetText,
                thought: targetThought,
                rawParts: newMsg.rawParts ? plainCopy(newMsg.rawParts) : undefined,
                attachments: newMsg.attachments ? [...newMsg.attachments] : undefined
            })
        };

        const handleSteerAbort = () => {
            wasSteered = true;
            const genState = activeGenerations.value[targetSessionId];
            if (genState?.runId === currentRunId) {
                genState.isSteering = true;
                genState.isWaitingForTool = hasPendingToolCalls(newMsg.rawParts);
            }
            // For direct HTTP/SSE streams (no relay-side stop control), abort immediately
            // if no tool call is in-flight; otherwise wait for the tool response (capped at 60s).
            if (!isUsingMcpRelayWs) {
                if (!hasPendingToolCalls(newMsg.rawParts)) {
                    abortController.abort();
                } else if (!steerToolTimeoutTimer) {
                    steerToolTimeoutTimer = setTimeout(() => {
                        steerToolTimeoutTimer = null;
                        if (activeGenerations.value[targetSessionId]?.runId === currentRunId) {
                            abortController.abort();
                        }
                    }, 60000);
                }
            }
        };
        steerController.signal.addEventListener('abort', handleSteerAbort, { once: true });
        let isAnimating = false;
        let animationFrameId: number = 0;
        let lastThoughtRenderTime = 0;
        let finalUsage: any = undefined;
        let hasError = false;

        // Joined HTML of the growing texts; unchanged blocks come from the renderers' caches
        let renderText: (text: string, isCodeBlockOpen: boolean) => string = text => renderMarkdownNow(text);
        let renderThought = renderText;

        let isPersisting = false;
        let pendingPersist = false;
        let lastPersistTime = 0;
        let persistTimer: ReturnType<typeof setTimeout> | null = null;

        const persistIncremental = async (immediate = false) => {
            if (activeGenerations.value[targetSessionId]?.runId !== currentRunId) {
                return;
            }

            // Don't persist if there's literally no content yet
            if (!targetText.trim() && !targetThought.trim() && (!newMsg.attachments || newMsg.attachments.length === 0)) {
                return;
            }

            const now = Date.now();
            const MIN_INTERVAL = 1500; // 1.5s throttle for normal streaming text

            if (!immediate && now - lastPersistTime < MIN_INTERVAL) {
                if (!persistTimer) {
                    persistTimer = setTimeout(() => {
                        persistTimer = null;
                        persistIncremental(false);
                    }, MIN_INTERVAL - (now - lastPersistTime));
                }
                return;
            }

            if (persistTimer) {
                clearTimeout(persistTimer);
                persistTimer = null;
            }

            if (isPersisting) {
                pendingPersist = true;
                return;
            }

            isPersisting = true;
            lastPersistTime = Date.now();

            try {
                // Snapshot current state with the accumulated buffers
                const snapshot: Message = {
                    ...plainCopy(newMsg),
                    text: targetText,
                    thought: targetThought,
                    html: renderText(targetText, true),
                    thoughtHtml: targetThought ? renderThought(targetThought, false) : '',
                    generationTime: Date.now() - startTime
                };

                await db.putMessage(snapshot);
                sessionStore.touchSession(targetSessionId, true);
            } catch (err) {
                console.warn('Incremental message persist failed:', err);
            } finally {
                isPersisting = false;
                if (pendingPersist) {
                    pendingPersist = false;
                    persistIncremental(false);
                }
            }
        };

        const handleBeforeUnload = () => {
            isUnloading = true;
            persistIncremental(true);
        };
        const handleVisibilityChange = () => {
            persistIncremental(true);
        };
        window.addEventListener('beforeunload', handleBeforeUnload);
        document.addEventListener('visibilitychange', handleVisibilityChange);

        try {
            const messagesForGeneration = sessionStore.currentSessionId === targetSessionId
                ? [...sessionStore.currentMessages]
                : await db.getMessagesBySession(targetSessionId);

            await new Promise(resolve => setTimeout(resolve, 10));
            loadMarkdown().then(markdown => {
                const forGrowingText = () => {
                    const render = markdown.createBlockRenderer();
                    return (text: string, isCodeBlockOpen: boolean) =>
                        render(text, { isCodeBlockOpen }).map(b => b.html).join('');
                };
                renderText = forGrowingText();
                renderThought = forGrowingText();
            }).catch(err => console.warn('Markdown renderer failed to load:', err));

            if (sessionStore.currentSessionId === targetSessionId) {
                const exists = sessionStore.currentMessages.some(m => m.id === newMsg.id);
                if (!exists) {
                    sessionStore.currentMessages = [...sessionStore.currentMessages, newMsg as Message];
                }
            } else {
                sessionStore.incrementUnreadCount(targetSessionId);
            }

            // Immediately persist message placeholder in DB so that even if the connection
            // drops before any chunk or tool call arrives, the message exists and can be resumed!
            await db.putMessage(plainCopy(newMsg));
            sessionStore.touchSession(targetSessionId, true);

            // rAF loop that closes the gap between the received buffer (targetText/
            // targetThought) and what's displayed (newMsg.text/thought), a quarter at a
            // time. Pauses while the user has a text selection or a `pause-typewriter` is
            // active; stops when fully caught up. The answer itself is rendered by the view
            // (StreamingMarkdown), only the thoughts get their HTML here.
            const typewriterLoop = () => {
                if (activeGenerations.value[targetSessionId]?.runId !== currentRunId) {
                    return;
                }

                const selection = window.getSelection();
                // `toString()` serializes the selection and forces a layout: only for a real range
                const hasSelection = selection && !selection.isCollapsed && selection.toString().trim().length > 0;
                const isForcedPause = Date.now() < pauseUntil;

                if (hasSelection || isForcedPause) {
                    animationFrameId = requestAnimationFrame(typewriterLoop);
                    return;
                }

                let addedChars = false;

                if (newMsg.text.length < targetText.length) {
                    const diff = targetText.length - newMsg.text.length;
                    const charsToAdd = Math.max(1, Math.ceil(diff / 4));
                    newMsg.text += targetText.substring(newMsg.text.length, newMsg.text.length + charsToAdd);
                    addedChars = true;
                }

                const currentThoughtLen = newMsg.thought?.length || 0;
                if (currentThoughtLen < targetThought.length) {
                    const hasToolBlocks = targetThought.includes('<details class="tool-') || targetThought.includes('<div class="tool-');
                    if (hasToolBlocks) {
                        newMsg.thought = targetThought;
                    } else {
                        const diff = targetThought.length - currentThoughtLen;
                        const charsToAdd = Math.max(1, Math.ceil(diff / 4));
                        newMsg.thought = (newMsg.thought || '') + targetThought.substring(currentThoughtLen, currentThoughtLen + charsToAdd);
                    }
                    addedChars = true;

                    const now = performance.now();
                    const isFullyCaughtUp = (newMsg.thought?.length || 0) >= targetThought.length;
                    if (now - lastThoughtRenderTime > 120 || isFullyCaughtUp) {
                        lastThoughtRenderTime = now;
                        try {
                            newMsg.thoughtHtml = renderThought(newMsg.thought, isCodeFenceOpen(newMsg.thought));
                        } catch (e) {}
                    }
                }

                // --- PRECISE HAPTIC CLICK ON EVERY TYPED CHARACTER (LIKE A TYPEWRITER) ---
                if (addedChars && ui.isHapticFeedbackEnabled && typeof navigator !== 'undefined' && navigator.vibrate) {
                    navigator.vibrate(2); // A crisp, short keyboard-like click of 2 milliseconds
                }

                if (newMsg.text.length < targetText.length || currentThoughtLen < targetThought.length) {
                    animationFrameId = requestAnimationFrame(typewriterLoop);
                } else {
                    isAnimating = false;
                }
            };
            let effectiveSystemInstruction = session.systemInstruction || '';

            // Append enabled skills to system instruction
            const skillsText = config.enabledSkillsText;
            if (skillsText) {
                effectiveSystemInstruction = effectiveSystemInstruction
                    ? `${effectiveSystemInstruction}\n\n${skillsText}`
                    : skillsText;
            }
            
            const getCountryInfo = () => {
                let timeZoneName = 'Unknown';
                try {
                    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
                    timeZoneName = tz;
                } catch(e) {}
                return { timeZoneName };
            };

            if (config.includeCurrentTime) {
                const now = new Date();
                const dateStr = now.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric' });
                const { timeZoneName } = getCountryInfo();
                const timePrefix = `Current date: ${dateStr}, Timezone: ${timeZoneName}. Please take this date and timezone into account in your responses if the user's request depends on the current date or their location.`;
                effectiveSystemInstruction = effectiveSystemInstruction
                    ? `${timePrefix}\n\n${effectiveSystemInstruction}`
                    : timePrefix;
            }

            let finalMessagesForGeneration = messagesForGeneration;
            if (config.includeMessageTime) {
                finalMessagesForGeneration = messagesForGeneration.map(m => {
                    if (m.role !== 'user') return m;
                    const clone = { ...m };
                    const mDate = new Date(m.timestamp);
                    const dateStr = mDate.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric' });
                    const timeStr = mDate.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
                    const timePrefix = `[Sent: ${dateStr} ${timeStr}]`;
                    clone.text = clone.text ? `${clone.text}\n\n${timePrefix}` : timePrefix;
                    return clone;
                });
            }

            const mcp = useMcpStore();
            const customHeaders: Record<string, string> = {};

            const isCurrentSessionForGen = targetSessionId === sessionStore.currentSessionId;
            const modelIdToUse = useAltModel
                ? config.altModelId
                : ((isCurrentSessionForGen && config.selectedModelId) ? config.selectedModelId : (session.model || config.selectedModelId));

            if (isCurrentSessionForGen && config.selectedModelId && session.model !== config.selectedModelId) {
                session.model = config.selectedModelId;
            }

            const thinkingLevelToUse = useAltModel ? config.altThinkingLevel : (session.thinkingLevel ?? config.thinkingLevel);
            const thinkingBudgetToUse = useAltModel ? config.altThinkingBudget : (session.thinkingBudget ?? config.thinkingBudget);

            let finalApiKey = auth.apiKey;
            let finalBaseUrl = auth.baseUrl;
            let finalModelId = modelIdToUse;
            let providerType = 'gemini';
            let isCustomProvider = false;

            // For TTS/Speech models (like gemini-*-tts or gemini-audio):
            // 1. Google TTS models have a tiny input limit (max 8192 tokens) and only accept text to synthesize.
            // 2. Previous assistant audio blobs in history quickly exceed 8192 tokens.
            // Therefore, send ONLY the latest user message without prior conversation history.
            const targetModelInfo = config.sortedModels.find(m => m.name === finalModelId || m.name === `models/${finalModelId}`);
            const modelCapabilities = getModelCapabilities(finalModelId, targetModelInfo?.supportedActions);
            if (modelCapabilities.isAudioOutput) {
                const lastUserMsg = messagesForGeneration[messagesForGeneration.length - 1];
                if (lastUserMsg) {
                    finalMessagesForGeneration = [lastUserMsg];
                }
            }

            if (modelIdToUse && modelIdToUse.includes('::')) {
                const [providerId, rawModelName] = modelIdToUse.split('::');
                const provider = config.customProviders.find(p => p.id === providerId);
                if (provider) {
                    isCustomProvider = true;
                    finalApiKey = provider.apiKey;
                    finalBaseUrl = provider.baseUrl;
                    finalModelId = rawModelName;
                    newMsg.model = finalModelId;
                    providerType = provider.type;
                    
                    if (provider.customHeaders) {
                        try {
                            const parsed = JSON.parse(provider.customHeaders);
                            Object.assign(customHeaders, parsed);
                        } catch (e) {
                            console.error("Failed to parse provider custom headers:", e);
                        }
                    }
                }
            }

            // When MCP is enabled, route through the MCP relay (or base proxy) for Gemini,
            // OpenAI-compatible, and Anthropic providers. Pass the provider's original URL in
            // x-base-url so the relay knows where to forward upstream requests.
            if (mcp.isAnyServerEnabled && mcp.mcpHeaderValue && (providerType === 'gemini' || providerType === 'openai' || providerType === 'anthropic')) {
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

                // 2. Базова посилання моделі (куди MCP релей буде пересилати запити до моделі)
                const defaultUpstreamUrl = providerType === 'openai'
                    ? 'https://api.openai.com/v1'
                    : (providerType === 'anthropic'
                        ? 'https://api.anthropic.com'
                        : 'https://generativelanguage.googleapis.com');
                const targetBaseUrl = (finalBaseUrl || (isCustomProvider ? '' : auth.baseUrl) || defaultUpstreamUrl)
                    .trim()
                    .replace(/\/+$/, '');
                if (targetBaseUrl) {
                    customHeaders['x-base-url'] = safeBtoa(targetBaseUrl);
                    customHeaders['x-target-base-url'] = targetBaseUrl;
                }

                // 3. Ключ від базової посилання моделі
                const targetApiKey = (finalApiKey || (isCustomProvider ? '' : auth.apiKey) || '').trim();
                if (targetApiKey) {
                    customHeaders['x-base-api-key'] = targetApiKey;
                    customHeaders['x-target-api-key'] = targetApiKey;
                    if (providerType === 'gemini') {
                        customHeaders['x-goog-api-key'] = targetApiKey;
                    }
                }

                // 4. Адреса самого MCP релея (куди направляти первинний запит клієнта)
                const defaultRelayFallback = (import.meta.env.VITE_MCP_RELAY_URL || '').trim();
                const proxyUrl = (
                    mcp.customProxyUrl ||
                    mcp.relayUrl ||
                    ((providerType === 'openai' || providerType === 'anthropic') ? defaultRelayFallback : auth.baseUrl) ||
                    ''
                ).trim().replace(/\/+$/, '');
                if (proxyUrl) {
                    if (providerType === 'openai') {
                        finalBaseUrl = /\/v\d+(?:beta)?$/i.test(proxyUrl) ? proxyUrl : `${proxyUrl}/v1`;
                    } else {
                        finalBaseUrl = proxyUrl;
                    }
                }

                // Tag this request with a deterministic ID so an explicit Stop can cancel
                // background tool loops immediately even over HTTP/SSE or behind proxies.
                const mcpRequestId = `task_${newMsg.id}`;
                customHeaders['x-request-id'] = mcpRequestId;
                const cancelRelayBase = (proxyUrl || finalBaseUrl || '').trim();
                const genState = activeGenerations.value[targetSessionId];
                if (cancelRelayBase && genState?.runId === currentRunId) {
                    genState.mcpCancelTarget = {
                        relayUrl: cancelRelayBase,
                        requestId: mcpRequestId,
                        relayApiKey: mcpRelayKey || undefined,
                    };
                }
            }

            const createStream = () => {
                const hdrs = Object.keys(customHeaders).length > 0 ? customHeaders : undefined;
                if (providerType === 'hermes') {
                    return generateHermesResponseStream(
                        finalApiKey, finalBaseUrl, finalMessagesForGeneration,
                        finalModelId, effectiveSystemInstruction,
                        targetSessionId, abortController.signal, hdrs
                    );
                } else if (providerType === 'openai') {
                    const isMcpRelayConfigured = Boolean(customHeaders?.['x-mcp-servers'] && (mcp.customProxyUrl || mcp.relayUrl));
                    if (isMcpRelayConfigured) {
                        isUsingMcpRelayWs = true;
                        const relayWsUrl = (mcp.customProxyUrl || mcp.relayUrl).trim();
                        const stableTaskId = `task_${newMsg.id}`;
                        saveInFlightTask({
                            taskId: stableTaskId,
                            sessionId: targetSessionId,
                            messageId: newMsg.id,
                            modelId: modelIdToUse,
                            startTime: startTime,
                            relayWsUrl: relayWsUrl,
                            providerType: 'openai'
                        });
                        return generateOpenAIResponseStreamWebSocket(
                            finalApiKey, relayWsUrl, finalMessagesForGeneration,
                            finalModelId, effectiveSystemInstruction,
                            abortController.signal, hdrs,
                            config.includeThoughtsInContext,
                            stableTaskId,
                            false,
                            steerController.signal
                        );
                    }
                    return generateOpenAIResponseStream(
                        finalApiKey, finalBaseUrl, finalMessagesForGeneration,
                        finalModelId, effectiveSystemInstruction,
                        abortController.signal, hdrs,
                        config.includeThoughtsInContext
                    );
                } else if (providerType === 'anthropic') {
                    const isMcpRelayConfigured = Boolean(customHeaders?.['x-mcp-servers'] && (mcp.customProxyUrl || mcp.relayUrl));
                    if (isMcpRelayConfigured) {
                        isUsingMcpRelayWs = true;
                        const relayWsUrl = (mcp.customProxyUrl || mcp.relayUrl).trim();
                        const stableTaskId = `task_${newMsg.id}`;
                        saveInFlightTask({
                            taskId: stableTaskId,
                            sessionId: targetSessionId,
                            messageId: newMsg.id,
                            modelId: modelIdToUse,
                            startTime: startTime,
                            relayWsUrl: relayWsUrl,
                            providerType: 'anthropic'
                        });
                        return generateAnthropicResponseStreamWebSocket(
                            finalApiKey, relayWsUrl, finalMessagesForGeneration,
                            finalModelId, effectiveSystemInstruction,
                            thinkingLevelToUse, thinkingBudgetToUse,
                            abortController.signal, hdrs,
                            config.includeThoughtsInContext,
                            stableTaskId,
                            false,
                            steerController.signal
                        );
                    }
                    return generateAnthropicResponseStream(
                        finalApiKey, finalBaseUrl, finalMessagesForGeneration,
                        finalModelId, effectiveSystemInstruction,
                        thinkingLevelToUse, thinkingBudgetToUse,
                        abortController.signal, hdrs,
                        config.includeThoughtsInContext
                    );
                } else {
                    const isMcpRelayConfigured = Boolean(customHeaders?.['x-mcp-servers'] && (mcp.customProxyUrl || mcp.relayUrl));
                    if (isMcpRelayConfigured) {
                        isUsingMcpRelayWs = true;
                        const relayWsUrl = (mcp.customProxyUrl || mcp.relayUrl).trim();
                        // Tie stable task ID to the target message ID so it survives page refresh!
                        const stableTaskId = `task_${newMsg.id}`;
                        saveInFlightTask({
                            taskId: stableTaskId,
                            sessionId: targetSessionId,
                            messageId: newMsg.id,
                            modelId: modelIdToUse,
                            startTime: startTime,
                            relayWsUrl: relayWsUrl,
                            providerType: 'gemini'
                        });
                        return generateResponseStreamWebSocket(
                            finalApiKey, relayWsUrl, finalMessagesForGeneration,
                            finalModelId, effectiveSystemInstruction,
                            thinkingLevelToUse, thinkingBudgetToUse,
                            abortController.signal, hdrs,
                            config.geminiSpeechVoice,
                            stableTaskId,
                            config.includeThoughtsInContext,
                            false,
                            steerController.signal
                        );
                    }
                    return generateResponseStream(
                        finalApiKey, finalBaseUrl, finalMessagesForGeneration,
                        finalModelId, effectiveSystemInstruction,
                        thinkingLevelToUse, thinkingBudgetToUse,
                        abortController.signal, hdrs,
                        config.geminiSpeechVoice,
                        (headerModel: string) => {
                            if (headerModel) newMsg.model = headerModel;
                        },
                        config.includeThoughtsInContext
                    );
                }
            };

            const isNetworkError = (err: any): boolean => {
                const msg = err?.message || '';
                return (
                    err instanceof TypeError ||
                    msg.includes('NetworkError') ||
                    msg.includes('Failed to fetch') ||
                    msg.includes('Error in input stream') ||
                    msg.includes('network') ||
                    msg.includes('ERR_NETWORK') ||
                    msg.includes('ECONNRESET') ||
                    msg.includes('fetch')
                );
            };

            const MAX_STREAM_RETRIES = 3;
            const RETRY_DELAYS = [2000, 4000, 8000];
            let streamRetries = 0;
            let streamCompleted = false;
            let hasToolActivity = false;

            while (!streamCompleted) {
                try {
                    const stream = createStream();

            for await (const chunk of (stream as any)) {
                if (activeGenerations.value[targetSessionId]?.runId !== currentRunId) {
                    break;
                }

                if (chunk.text) targetText += chunk.text;
                if (chunk.model) {
                    newMsg.model = chunk.model;
                }
                if (chunk.thought) {
                    targetThought += chunk.thought;
                    if (chunk.thought.includes('tool-') || chunk.thought.includes('Using ') || chunk.thought.includes('Calling ')) {
                        hasToolActivity = true;
                    }
                }
                if (chunk.thoughtSignature) newMsg.thoughtSignature = chunk.thoughtSignature;
                if (chunk.usage) finalUsage = chunk.usage;

                if (chunk.sources && chunk.sources.length > 0) {
                    newMsg.sources = chunk.sources;
                }

                if (chunk.rawParts && chunk.rawParts.length > 0) {
                    newMsg.rawParts = plainCopy(chunk.rawParts);
                    if (chunk.rawParts.some((p: any) => 'functionCall' in p || 'functionResponse' in p || 'codeExecutionResult' in p)) {
                        hasToolActivity = true;
                    }
                }

                if (chunk.attachments && chunk.attachments.length > 0) {
                    if (!newMsg.attachments) newMsg.attachments = [];

                    for (const att of chunk.attachments) {
                        if (att.content && att.type === 'image') {
                            try {
                                // 1. Keep the original locally for viewing/downloading
                                att.originalContent = att.content;

                                // 2. Compress the image for the local DB (content) and for sending to the model
                                att.content = await compressImageBase64(att.content, att.mimeType || 'image/jpeg');
                                att.mimeType = 'image/jpeg';
                                att.name = att.name.replace(/\.[^/.]+$/, "") + ".jpg";

                                // Trigger immediate reactivity so UI sees the image instantly
                                if (sessionStore.currentSessionId === targetSessionId) {
                                    const idx = sessionStore.currentMessages.findIndex(m => m.id === newMsg.id);
                                    if (idx !== -1) {
                                        sessionStore.currentMessages[idx] = { ...newMsg };
                                        sessionStore.currentMessages = [...sessionStore.currentMessages];
                                    }
                                }
                            } catch (e) {
                                console.warn('Failed to compress model generated attachment:', e);
                            }
                        }
                        newMsg.attachments.push(att);
                    }
                }

                if (!isAnimating) {
                    isAnimating = true;
                    typewriterLoop();
                }

                // Check for tool execution milestones or attachments to persist immediately
                let isToolEvent = false;
                if (chunk.thought && (chunk.thought.includes('tool-completed') || chunk.thought.includes('tool-call'))) {
                    isToolEvent = true;
                }
                if (chunk.rawParts && chunk.rawParts.some((p: any) => 'functionResponse' in p || 'codeExecutionResult' in p)) {
                    isToolEvent = true;
                }

                if (isToolEvent || (chunk.attachments && chunk.attachments.length > 0)) {
                    persistIncremental(true);
                } else if (chunk.text || chunk.thought) {
                    persistIncremental(false);
                }

                if (chunk.attachments && chunk.attachments.length > 0) {
                    if (sessionStore.currentSessionId === targetSessionId) {
                        const idx = sessionStore.currentMessages.findIndex(m => m.id === newMsg.id);
                        if (idx !== -1) {
                            sessionStore.currentMessages[idx] = { ...newMsg };
                            sessionStore.currentMessages = [...sessionStore.currentMessages];
                        }
                    }
                }

                // Update tool-wait indicator while steering and stop direct streams as soon as
                // no tool call is pending. (MCP Relay WS stops server-side via steerSignal.)
                const activeState = activeGenerations.value[targetSessionId];
                if (activeState?.runId === currentRunId && activeState.isSteering) {
                    const pendingTools = hasPendingToolCalls(newMsg.rawParts);
                    activeState.isWaitingForTool = pendingTools;
                    if (!isUsingMcpRelayWs) {
                        if (!pendingTools) {
                            wasSteered = true;
                            if (steerToolTimeoutTimer) {
                                clearTimeout(steerToolTimeoutTimer);
                                steerToolTimeoutTimer = null;
                            }
                            abortController.abort();
                            break;
                        } else if (!steerToolTimeoutTimer) {
                            steerToolTimeoutTimer = setTimeout(() => {
                                steerToolTimeoutTimer = null;
                                if (activeGenerations.value[targetSessionId]?.runId === currentRunId) {
                                    abortController.abort();
                                }
                            }, 60000);
                        }
                    }
                }
            }

                    streamCompleted = true;

                } catch (streamError: any) {
                    if (streamError.name === 'AbortError' || streamError.message?.includes('aborted')) {
                        throw streamError;
                    }
                    if (steerController.signal.aborted) {
                        wasSteered = true;
                        streamCompleted = true;
                        break;
                    }

                    // CRITICAL: Do NOT perform blind stream retries if:
                    // 1. Tool calls or tool results already occurred in this generation (hasToolActivity).
                    //    Retrying blindly re-submits the prompt to the model, causing it to re-execute
                    //    all tools (calling Grok, Gemini, web search or sandbox tools repeatedly) and locking up servers.
                    // 2. No partial text was generated yet (prevText is empty).
                    //    Retrying with an empty partial text sends the identical prompt again from scratch!
                    const hasToolCalls = hasToolActivity ||
                        Boolean(newMsg.rawParts && newMsg.rawParts.some((p: any) => 'functionCall' in p || 'functionResponse' in p || 'codeExecutionResult' in p)) ||
                        Boolean(targetThought && (targetThought.includes('tool-') || targetThought.includes('Using ') || targetThought.includes('Calling ')));

                    if (hasToolCalls) {
                        console.warn('Stream interrupted during/after tool execution. Skipping retry to prevent duplicate tool executions:', streamError.message);
                        throw streamError;
                    }

                    // Only retry if we have partial text generated that can actually be continued:
                    if (isNetworkError(streamError) && streamRetries < MAX_STREAM_RETRIES &&
                        activeGenerations.value[targetSessionId]?.runId === currentRunId &&
                        targetText.trim().length > 0) {
                        streamRetries++;
                        const delay = RETRY_DELAYS[streamRetries - 1] || 8000;
                        console.warn(`Stream interrupted (attempt ${streamRetries}/${MAX_STREAM_RETRIES}), retrying in ${delay}ms...`, streamError.message);

                        // Append the partial text accumulated so far to the model message
                        // and show a reconnecting notice in the response
                        const prevText = targetText;
                        const prevThought = targetThought;

                        // Build a temporary model message with the partial response +
                        // the accumulated text as the model's partial answer so the
                        // retry request can continue from where it left off.
                        if (prevText.trim()) {
                            // Add the partial model response to history so the model
                            // can continue from where it stopped
                            finalMessagesForGeneration = [
                                ...finalMessagesForGeneration,
                                {
                                    id: newMsg.id + '_partial',
                                    role: 'model' as const,
                                    text: prevText,
                                    timestamp: Date.now(),
                                },
                                {
                                    id: newMsg.id + '_continue',
                                    role: 'user' as const,
                                    text: 'Continue exactly where you left off. Do not repeat any text you already wrote.',
                                    timestamp: Date.now(),
                                }
                            ] as Message[];
                        }

                        await new Promise(resolve => setTimeout(resolve, delay));

                        if (activeGenerations.value[targetSessionId]?.runId !== currentRunId) {
                            throw streamError;
                        }

                        continue;
                    }

                    throw streamError;
                }
            }

            // The stream is done, but the typewriter may still be catching up — wait for
            // it to drain (capped at 3s so a stuck animation can't hang finalization).
            // Skip draining when steered so the follow-up sends immediately.
            let safetyTimeout = 0;
            while (!wasSteered && isAnimating && activeGenerations.value[targetSessionId]?.runId === currentRunId) {
                await new Promise(resolve => setTimeout(resolve, 50));
                safetyTimeout += 50;

                if (safetyTimeout > 3000) {
                    isAnimating = false;
                    break;
                }
            }

        } catch (error: any) {
            cancelAnimationFrame(animationFrameId);

            if (error.name === 'AbortError' || error.message?.includes('aborted')) {
                console.log(wasSteered ? 'Stream steered by user at logical boundary' : 'Stream aborted by user');
                return;
            }

            if (isUnloading) {
                console.log('Page unloading — keeping in-flight task for resume');
                return;
            }

            if (activeGenerations.value[targetSessionId]?.runId === currentRunId) {
                hasError = true;

                // Extract a human-readable message from the SDK error object
                let userMessage = error.message || '';
                // Gemini SDK may nest the real message inside error.error or errorDetails
                if (!userMessage && error.error?.message) userMessage = error.error.message;
                if (!userMessage && error.statusText) userMessage = error.statusText;
                if (!userMessage) userMessage = 'Unknown error';

                if (userMessage.includes('NetworkError') || userMessage.includes('Failed to fetch') || userMessage.includes('CORS')) {
                    userMessage = 'Network or CORS error. Please check your proxy or API URL configuration.';
                } else if (userMessage.includes('Error in input stream')) {
                    userMessage = 'Connection lost while receiving the response. Please check your internet connection.';
                }

                // Preserve any thoughts and tool executions that already ran so progress is not lost!
                if (targetThought) {
                    newMsg.thought = targetThought;
                    newMsg.thoughtHtml = renderMarkdownNow(targetThought);
                }

                // If partial text was already generated, append the error notice; otherwise set it
                if (targetText.trim()) {
                    newMsg.text = `${targetText.trim()}\n\n⚠️ ${userMessage}`;
                } else {
                    newMsg.text = `⚠️ ${userMessage}`;
                }
                newMsg.html = renderMarkdownNow(newMsg.text);
                newMsg.role = 'error';
                targetText = newMsg.text;
            }
        } finally {
            cancelAnimationFrame(animationFrameId);
            window.removeEventListener('beforeunload', handleBeforeUnload);
            document.removeEventListener('visibilitychange', handleVisibilityChange);
            steerController.signal.removeEventListener('abort', handleSteerAbort);
            if (steerToolTimeoutTimer) {
                clearTimeout(steerToolTimeoutTimer);
                steerToolTimeoutTimer = null;
            }
            if (persistTimer) {
                clearTimeout(persistTimer);
                persistTimer = null;
            }

            if (isUnloading) {
                if (activeGenerations.value[targetSessionId]?.runId === currentRunId) {
                    delete activeGenerations.value[targetSessionId];
                }
                return;
            }

            // The stored HTML must be the full rendering, so wait for the renderer and for any
            // rarely used highlighting language (both are normally here already)
            await loadMarkdown()
                .then(markdown => markdown.ensureLanguages(`${targetText}\n\n${targetThought}`))
                .catch(() => {});

            const isAborted = activeGenerations.value[targetSessionId]?.runId !== currentRunId;

            // Ensure any orphaned tool calls are closed so next turns never break API schema.
            // (On a clean steer after tools finish, closeOrphanedToolCalls is a no-op.)
            if (isAborted || hasError || wasSteered) {
                const abortReason = isAborted
                    ? 'Користувач перервав генерацію під час очікування інструменту'
                    : (wasSteered
                        ? 'Зупинено для відправки уточнення користувача під час очікування інструменту'
                        : 'З’єднання обірвалося під час очікування інструменту');
                const didClose = closeOrphanedToolCalls(newMsg, { reason: abortReason, updateThought: true });
                if (didClose && newMsg.thought) {
                    targetThought = newMsg.thought;
                }
            }

            const isEmpty = !targetText.trim() && !targetThought.trim() && (!newMsg.attachments || newMsg.attachments.length === 0);

            // For error messages the text and html were already set in the catch block;
            // only apply markdown rendering for normal model responses.
            if (!hasError) {
                newMsg.text = targetText;
                newMsg.html = renderText(targetText, false);
                if (targetThought) {
                    newMsg.thought = targetThought;
                    newMsg.thoughtHtml = renderThought(targetThought, false);
                }
            }

            try {
                // Never persist an empty placeholder message (whether aborted, errored, or completed empty).
                if (isEmpty) {
                    if (sessionStore.currentSessionId === targetSessionId) {
                        sessionStore.currentMessages = sessionStore.currentMessages.filter(m => m.id !== newMsg.id);
                    }
                    sessionStore.recordDeletedMessages(targetSessionId, [newMsg.id]);
                    await db.deleteMessage(newMsg.id);
                    if (!isAborted && !hasError && !wasSteered) {
                        ui.showError('Model returned an empty response. Please try again.');
                    }
                } else {
                    newMsg.generationTime = Date.now() - startTime;

                    await db.putMessage(newMsg);
                    sessionStore.touchSession(targetSessionId, false);

                    // Index any html:artifact blocks in the completed message
                    if (newMsg.role === 'model' && newMsg.text?.includes('html:artifact')) {
                        try {
                            const { useArtifactStore } = await import('../../stores/artifacts');
                            const session = sessionStore.sessions.find(s => s.id === targetSessionId);
                            useArtifactStore().addArtifactFromMessage(newMsg, session?.title || 'Unknown');
                        } catch {}
                    }

                    if (!isAborted && !hasError && !wasSteered) {
                        // --- RICH HAPTIC CLICK AT THE END OF A SUCCESSFUL GENERATION (LIKE A FINAL FULL STOP) ---
                        if (ui.isHapticFeedbackEnabled && typeof navigator !== 'undefined' && navigator.vibrate) {
                            navigator.vibrate(40); // A rich closing vibration of 40 milliseconds
                        }

                        if (finalUsage) {
                            // historyTokens = full conversation size after this turn (prompt +
                            // response). billedInput/billedOutput split it for cost (tool tokens
                            // count as input, thought tokens as output).
                            const historyTokens = finalUsage.historyPrompt + finalUsage.historyResponse;
                            const billedInput = finalUsage.historyPrompt + finalUsage.toolTokens;
                            const billedOutput = finalUsage.historyResponse + finalUsage.thoughtTokens; // In Gemini the response tokens already include the thought tokens, so we don't add them into historyTokens again!
                            const cachedTokens = (finalUsage as any).cachedPromptTokens || 0;

                            callbacks.onTokensUpdate(targetSessionId, historyTokens, billedInput, billedOutput, newUserTokens, cachedTokens);
                            
                            // Retroactively calibrate text-attachment token estimates
                            if (sessionStore.currentSessionId === targetSessionId) {
                                const { useChatStore } = await import('../../stores/chat');
                                useChatStore().calibrateSessionTokens(finalUsage.historyPrompt);
                            }
                        } else {
                            if (sessionStore.currentSessionId === targetSessionId) {
                                callbacks.onTokensRefresh();
                            }
                        }
                    }
                }
            } catch (persistErr) {
                console.error('Error persisting message in DB during generation finalization:', persistErr);
            }

            if (sessionStore.currentSessionId === targetSessionId) {
                // Replace the reactive message object with a plain object.
                // This prevents a race condition with the asynchronous
                // db.getMessagesBySession() if the user managed to send a new message in the meantime.
                const idx = sessionStore.currentMessages.findIndex(m => m.id === newMsg.id);
                if (idx !== -1) {
                    const newMsgs = [...sessionStore.currentMessages];
                    newMsgs[idx] = plainCopy(newMsg);
                    sessionStore.currentMessages = newMsgs;
                }
            }

            if (activeGenerations.value[targetSessionId]?.runId === currentRunId) {
                delete activeGenerations.value[targetSessionId];
                removeInFlightTask(targetSessionId);
            }

            // Once generation finishes, check whether there are queued messages for this session
            checkAndProcessQueue(targetSessionId);
        }
    }

    /**
     * Public entry point for sending a user message. If the session is busy it enqueues
     * the request (sequential queue) and returns. Otherwise it: creates a session if
     * needed, auto-titles the first message, adds the user message to the UI optimistically,
     * marks the session busy (placeholder run), awaits any attachment uploads (dropping
     * failed ones), recomputes the token estimate, and kicks off `_executeAI`. The Notes
     * session is a special case — messages are stored but never generated against.
     *
     * @param useAltModel Send with the configured alternate model (e.g. long-press-send).
     * @param explicitSessionId Target a specific session instead of the current one.
     */
    async function sendMessage(
        text: string, 
        attachments?: Attachment[], 
        useAltModel: boolean = false, 
        explicitSessionId?: string
    ) {
        let targetSessionId = explicitSessionId || sessionStore.currentSessionId;

        if (targetSessionId && activeGenerations.value[targetSessionId]) {
            const currentGen = activeGenerations.value[targetSessionId];
            const isStale = (currentGen.runId === '0' && Date.now() - currentGen.startTime > 30000);
            if (isStale) {
                console.warn(`[useChatGenerator] Cleaning up stale generation run for session ${targetSessionId}`);
                currentGen.abortController?.abort();
                delete activeGenerations.value[targetSessionId];
            } else {
                // If the AI is busy generating for this session, add the request to this session's queue!
                if (!sessionQueues.value[targetSessionId]) {
                    sessionQueues.value[targetSessionId] = [];
                }
                sessionQueues.value[targetSessionId].push({ 
                    id: crypto.randomUUID(),
                    sessionId: targetSessionId,
                    text, 
                    attachments, 
                    useAltModel,
                    isEditing: false
                });
                if (!explicitSessionId || explicitSessionId === sessionStore.currentSessionId) {
                    callbacks.onPromptReset(); // Clear the input in the UI so the user can keep typing
                }
                return;
            }
        }
        if ((!text.trim() && (!attachments || attachments.length === 0))) return;

        if (!targetSessionId) {
            targetSessionId = sessionStore.createSession(
                config.selectedModelId,
                config.systemPrompt,
                config.thinkingLevel,
                config.thinkingBudget,
                undefined,
                false
            );
        }

        const session = sessionStore.sessions.find(s => s.id === targetSessionId);
        if (!session) return;

        const isCurrentSession = sessionStore.currentSessionId === targetSessionId;

        const currentMsgCount = isCurrentSession 
            ? sessionStore.currentMessages.length 
            : (await db.getMessagesBySession(targetSessionId)).length;

        if (currentMsgCount === 0) {
            const titleText = text || (attachments ? attachments[0].name : 'New Chat');
            session.title = titleText.length > 30 ? titleText.substring(0, 30) + '...' : titleText;
        }

        // Clone the attachments. We keep the 'uploading' status so the UI (FilePreview) keeps spinning
        const cleanAttachments = attachments ? plainCopy(attachments) : undefined;
        let newUserInputTokens = callbacks.estimateMessageTokens(text, cleanAttachments);

        const newMsg: Message = {
            id: crypto.randomUUID(),
            sessionId: session.id,
            role: 'user',
            text,
            attachments: cleanAttachments,
            timestamp: Date.now()
        };

        if (isCurrentSession) {
            // Add the message to the UI instantly (even if the files are still uploading)
            sessionStore.currentMessages = [...sessionStore.currentMessages, newMsg];
        }

        try {
            await db.putMessage(newMsg);
        } catch (dbErr) {
            console.error('Failed to persist user message to IndexedDB initially:', dbErr);
            setTimeout(() => {
                db.putMessage(newMsg).catch(e => console.error('Background message persist retry failed:', e));
            }, 500);
        }

        config.recordModelUsage(session.model || config.selectedModelId);
        if (isCurrentSession) {
            callbacks.onPromptReset(newUserInputTokens);
        }

        if (session.isNotes) {
            sessionStore.touchSession(session.id, false);
            return;
        }

        sessionStore.touchSession(session.id, true);
        
        // Mark generation as started to lock the input (create an empty placeholder state)
        activeGenerations.value[session.id] = {
            runId: '0',
            startTime: Date.now(),
            generatingMessage: newMsg,
            abortController: new AbortController(),
            steerController: new AbortController(),
            isSteering: false,
            isWaitingForTool: false
        };

        // Wait for all attachments to finish uploading, if any are still in progress, before calling the AI
        if (attachments && attachments.length > 0) {
            const promises = attachments.map(a => a.uploadPromise).filter(Boolean);
            if (promises.length > 0) {
                console.log(`Waiting for ${promises.length} attachments to finish uploading...`);
                let timeoutTimer: any;
                const timeoutPromise = new Promise(resolve => {
                    timeoutTimer = setTimeout(resolve, 20000);
                });
                await Promise.race([
                    Promise.allSettled(promises),
                    timeoutPromise
                ]);
                if (timeoutTimer) clearTimeout(timeoutTimer);
            }

            // If generation was canceled (or removed) during upload, abort the process
            if (!activeGenerations.value[session.id]) {
                return;
            }

            // Update newMsg.attachments from the original objects (since they were mutated)
            const resolvedAttachments = plainCopy(attachments.filter(a => a.uploadStatus !== 'error' && (a.content || a.url)));
            resolvedAttachments.forEach((a: any) => {
                delete a.uploadStatus;
                delete a.uploadPromise;
            });
            
            // Update the original object directly to ensure the changes stay in sync
            newMsg.attachments = resolvedAttachments;
            
            // Persist the message in the DB with the final URLs and the upload statuses removed
            try {
                await db.putMessage(newMsg);
            } catch (dbErr) {
                console.error('Failed to update message with resolved attachments in IndexedDB:', dbErr);
            }
            
            if (sessionStore.currentSessionId === session.id) {
                const msgIndex = sessionStore.currentMessages.findIndex(m => m.id === newMsg.id);
                if (msgIndex !== -1) {
                    const updatedMsgs = [...sessionStore.currentMessages];
                    // Create a new message object so Vue detects the prop change
                    updatedMsgs[msgIndex] = {
                        ...updatedMsgs[msgIndex],
                        attachments: resolvedAttachments
                    };
                    sessionStore.currentMessages = updatedMsgs;
                } else {
                    // Fallback in case the array changed unexpectedly during the async wait
                    sessionStore.currentMessages = [...sessionStore.currentMessages];
                }
            }
            
            if (!text.trim() && (!newMsg.attachments || newMsg.attachments.length === 0)) {
                delete activeGenerations.value[session.id];
                return;
            }
            
            // Also recompute newUserInputTokens with the up-to-date file data
            newUserInputTokens = callbacks.estimateMessageTokens(text, newMsg.attachments);
        }

        // If the user steered while attachments were still uploading, skip generating
        // for this message alone and immediately proceed with the steered follow-up.
        if (activeGenerations.value[session.id]?.steerController?.signal.aborted) {
            delete activeGenerations.value[session.id];
            checkAndProcessQueue(session.id);
            return;
        }

        // Call the AI
        _executeAI(session.id, newUserInputTokens, useAltModel);
    }

    /**
     * Regenerate from a message: delete everything after it (for a user message) or from
     * it onward (for a model/error message), then re-run generation. `useAltModel` retries
     * with the alternate model. `sessionId` targets a non-current session (Btw window).
     */
    async function retry(messageId: string, useAltModel: boolean = false, sessionId?: string) {
        // A session other than the current one (e.g. a Btw side chat): same semantics,
        // but its messages come from the db layer instead of `currentMessages`.
        if (sessionId && sessionId !== sessionStore.currentSessionId) {
            const session = sessionStore.sessions.find(s => s.id === sessionId);
            if (!session || session.isNotes || activeGenerations.value[sessionId]) return;
            const msgs: Message[] = await db.getMessagesBySession(sessionId);
            const idx = msgs.findIndex(m => m.id === messageId);
            if (idx === -1) return;
            const toDelete = msgs.slice(msgs[idx].role === 'user' ? idx + 1 : idx).map(m => m.id);
            await db.deleteMessagesBulk(toDelete);
            sessionStore.recordDeletedMessages(sessionId, toDelete);
            config.recordModelUsage(session.model || config.selectedModelId);
            sessionStore.touchSession(sessionId, true);
            _executeAI(sessionId, undefined, useAltModel);
            return;
        }

        if (!sessionStore.currentSession || activeGenerations.value[sessionStore.currentSession.id]) return;
        if (sessionStore.currentSession.isNotes) return;

        const idx = sessionStore.currentMessages.findIndex(m => m.id === messageId);
        if (idx === -1) return;

        const message = sessionStore.currentMessages[idx];
        const messagesToDelete = sessionStore.currentMessages.slice(message.role === 'user' ? idx + 1 : idx);

        const newMsgs = [...sessionStore.currentMessages];
        newMsgs.splice(message.role === 'user' ? idx + 1 : idx);
        sessionStore.currentMessages = newMsgs;

        const idsToDelete = messagesToDelete.map(m => m.id);
        await db.deleteMessagesBulk(idsToDelete);
        sessionStore.recordDeletedMessages(sessionStore.currentSession.id, idsToDelete);

        config.recordModelUsage(sessionStore.currentSession.model || config.selectedModelId);
        sessionStore.touchSession(sessionStore.currentSession.id, true);

        _executeAI(sessionStore.currentSession.id, undefined, useAltModel);
    }

    /** Convenience: retry from the last message in the current session, optionally
     *  with the alternative model. */
    function retryLastMessage(useAltModel: boolean = false) {
        if (!sessionStore.currentSession || isGenerating.value || sessionStore.currentMessages.length === 0) return;
        const lastMsg = sessionStore.currentMessages[sessionStore.currentMessages.length - 1];
        retry(lastMsg.id, useAltModel);
    }

    /**
     * Reconnect to any background tasks running on MCP Relay that were left in-flight
     * when the page was refreshed or closed.
     */
    async function resumeInFlightTasks() {
        const currentSessionId = sessionStore.currentSessionId;
        if (!currentSessionId) return;
        if (activeGenerations.value[currentSessionId] || resumingSessions.has(currentSessionId)) return;

        const taskInfo = getInFlightTask(currentSessionId);
        if (!taskInfo) return;

        // Verify task age: if older than 1 hour (3600s), discard it
        if (Date.now() - taskInfo.startTime > 3600 * 1000) {
            removeInFlightTask(currentSessionId);
            return;
        }

        resumingSessions.add(currentSessionId);
        try {
            let sessionMessages = await db.getMessagesBySession(currentSessionId);
            // Re-check concurrency after async DB fetch
            if (activeGenerations.value[currentSessionId]) return;

            let existingMsg = sessionMessages.find(m => m.id === taskInfo.messageId);

            // If message was not flushed to DB yet before disconnect, recreate it in-place
            if (!existingMsg) {
                existingMsg = {
                    id: taskInfo.messageId,
                    sessionId: currentSessionId,
                    role: 'model',
                    text: '',
                    thought: '',
                    thoughtSignature: '',
                    html: '',
                    thoughtHtml: '',
                    timestamp: taskInfo.startTime,
                    generationTime: 0,
                    attachments: []
                };
                await db.putMessage(existingMsg);
                if (sessionStore.currentSessionId === currentSessionId) {
                    sessionStore.currentMessages = [...sessionStore.currentMessages, existingMsg];
                }
                sessionMessages = await db.getMessagesBySession(currentSessionId);
            }

            console.log(`🔌 [MCP Relay] Resuming in-flight task '${taskInfo.taskId}' for session '${currentSessionId}'...`);

            const currentRunId = crypto.randomUUID();
            const abortController = new AbortController();
            const steerController = new AbortController();

            const targetMessage = reactive(existingMsg);
            if (sessionStore.currentSessionId === currentSessionId) {
                const idx = sessionStore.currentMessages.findIndex(m => m.id === existingMsg!.id);
                if (idx !== -1) {
                    const updated = [...sessionStore.currentMessages];
                    updated[idx] = targetMessage;
                    sessionStore.currentMessages = updated;
                }
            }

            let accumulatedText = targetMessage.text || '';
            let accumulatedThought = targetMessage.thought || '';

            activeGenerations.value[currentSessionId] = {
                runId: currentRunId,
                startTime: taskInfo.startTime,
                generatingMessage: targetMessage,
                abortController: abortController,
                steerController: steerController,
                isSteering: false,
                isWaitingForTool: false,
                getSnapshot: () => ({
                    ...targetMessage,
                    text: accumulatedText,
                    thought: accumulatedThought,
                    rawParts: targetMessage.rawParts ? plainCopy(targetMessage.rawParts) : undefined,
                    attachments: targetMessage.attachments ? [...targetMessage.attachments] : undefined
                })
            };
            let finalUsage: any = undefined;
            let hasError = false;

            try {
                const auth = useAuthStore();
                const config = useConfigStore();
                const mcp = useMcpStore();

                const resolved = resolveProviderForModel(taskInfo.modelId, config.customProviders, auth.apiKey, auth.baseUrl);
                const effectiveProviderType: 'gemini' | 'openai' | 'anthropic' =
                    taskInfo.providerType ||
                    (resolved?.providerType === 'openai'
                        ? 'openai'
                        : (resolved?.providerType === 'anthropic' ? 'anthropic' : 'gemini'));
                const effectiveModelName = resolved?.modelName || taskInfo.modelId;
                const effectiveApiKey = (resolved?.apiKey || auth.apiKey || '').trim();
                const defaultUpstreamUrl = effectiveProviderType === 'openai'
                    ? 'https://api.openai.com/v1'
                    : (effectiveProviderType === 'anthropic'
                        ? 'https://api.anthropic.com'
                        : (import.meta.env.VITE_GEMINI_API_BASE_URL || ''));
                const effectiveBaseUrl = (resolved?.baseUrl || auth.baseUrl || defaultUpstreamUrl).trim().replace(/\/+$/, '');

                const customHeaders: Record<string, string> = {};
                if (mcp.mcpHeaderValue) {
                    customHeaders['x-mcp-servers'] = mcp.mcpHeaderValue;
                }
                if (mcp.mcpExcludedToolsHeaderValue) {
                    customHeaders['x-mcp-excluded-tools'] = mcp.mcpExcludedToolsHeaderValue;
                }
                const mcpRelayKey = (mcp.customApiKey || mcp.relayApiKey || '').trim();
                if (mcpRelayKey) {
                    customHeaders['x-mcp-api-key'] = mcpRelayKey;
                }
                customHeaders['x-target-base-url'] = effectiveBaseUrl;
                customHeaders['x-target-api-key'] = effectiveApiKey;
                customHeaders['x-base-url'] = safeBtoa(effectiveBaseUrl);
                customHeaders['x-request-id'] = taskInfo.taskId;

                const resumedGenState = activeGenerations.value[currentSessionId];
                if (resumedGenState?.runId === currentRunId && taskInfo.relayWsUrl) {
                    resumedGenState.mcpCancelTarget = {
                        relayUrl: taskInfo.relayWsUrl,
                        requestId: taskInfo.taskId,
                        relayApiKey: mcpRelayKey || undefined,
                    };
                }

                const stream: AsyncGenerator<any> = effectiveProviderType === 'openai'
                    ? generateOpenAIResponseStreamWebSocket(
                        effectiveApiKey,
                        taskInfo.relayWsUrl,
                        sessionMessages,
                        effectiveModelName,
                        config.systemPrompt,
                        abortController.signal,
                        customHeaders,
                        config.includeThoughtsInContext,
                        taskInfo.taskId,
                        true,
                        steerController.signal
                    )
                    : (effectiveProviderType === 'anthropic'
                        ? generateAnthropicResponseStreamWebSocket(
                            effectiveApiKey,
                            taskInfo.relayWsUrl,
                            sessionMessages,
                            effectiveModelName,
                            config.systemPrompt,
                            config.thinkingLevel,
                            config.thinkingBudget,
                            abortController.signal,
                            customHeaders,
                            config.includeThoughtsInContext,
                            taskInfo.taskId,
                            true,
                            steerController.signal
                        )
                        : generateResponseStreamWebSocket(
                            effectiveApiKey,
                            taskInfo.relayWsUrl,
                            sessionMessages,
                            effectiveModelName,
                            config.systemPrompt,
                            config.thinkingLevel,
                            config.thinkingBudget,
                            abortController.signal,
                            customHeaders,
                            config.geminiSpeechVoice,
                            taskInfo.taskId,
                            config.includeThoughtsInContext,
                            true,
                            steerController.signal
                        ));

                let hasReplayed = false;
                let renderTimer: number | null = null;
                let lastFlushTime = 0;

                const markdown = await loadMarkdown().catch(() => null);
                const forGrowingText = () => {
                    const render = markdown?.createBlockRenderer();
                    return (text: string) => render
                        ? render(text, { isCodeBlockOpen: isCodeFenceOpen(text) }).map(b => b.html).join('')
                        : renderMarkdownNow(text);
                };
                const renderText = forGrowingText();
                const renderThought = forGrowingText();

                const flushResumedRender = () => {
                    if (renderTimer !== null) {
                        clearTimeout(renderTimer);
                        renderTimer = null;
                    }
                    lastFlushTime = performance.now();
                    targetMessage.text = accumulatedText;
                    targetMessage.html = renderText(accumulatedText);
                    if (accumulatedThought) {
                        targetMessage.thought = accumulatedThought;
                        targetMessage.thoughtHtml = renderThought(accumulatedThought);
                    }
                    if (sessionStore.currentSessionId === currentSessionId) {
                        const idx = sessionStore.currentMessages.findIndex(m => m.id === existingMsg!.id);
                        if (idx !== -1) {
                            sessionStore.currentMessages[idx] = { ...targetMessage };
                            sessionStore.currentMessages = [...sessionStore.currentMessages];
                        }
                    }
                };

                try {
                    for await (const chunk of stream) {
                        if (activeGenerations.value[currentSessionId]?.runId !== currentRunId) break;

                        // Replay starts from chunk index 0 on the relay, so reset buffers once on the first chunk
                        // to avoid duplicating content already persisted in IndexedDB before reload.
                        const isFirstReplayChunk = !hasReplayed;
                        if (isFirstReplayChunk) {
                            hasReplayed = true;
                            accumulatedText = '';
                            accumulatedThought = '';
                            targetMessage.attachments = [];
                        }

                        if (chunk.text) accumulatedText += chunk.text;
                        if (chunk.model) targetMessage.model = chunk.model;
                        if (chunk.thought) {
                            accumulatedThought += chunk.thought;
                        }
                        if (chunk.thoughtSignature) targetMessage.thoughtSignature = chunk.thoughtSignature;
                        if (chunk.usage) finalUsage = chunk.usage;
                        if (chunk.rawParts) targetMessage.rawParts = chunk.rawParts;
                        if (chunk.attachments && chunk.attachments.length > 0) {
                            if (!targetMessage.attachments) targetMessage.attachments = [];
                            targetMessage.attachments.push(...chunk.attachments);
                        }

                        // Render the first coalesced replay batch immediately, then throttle subsequent
                        // updates so remaining backlog batches or rapid live chunks don't re-parse
                        // full Markdown on every single delta.
                        const elapsed = performance.now() - lastFlushTime;
                        if (isFirstReplayChunk || elapsed >= 80) {
                            flushResumedRender();
                        } else if (renderTimer === null) {
                            renderTimer = window.setTimeout(flushResumedRender, 80 - elapsed);
                        }
                    }
                } finally {
                    if (renderTimer !== null) {
                        clearTimeout(renderTimer);
                        renderTimer = null;
                    }
                }
            } catch (e) {
                hasError = true;
                console.warn(`[MCP Relay] Failed to resume in-flight task '${taskInfo.taskId}':`, e);
            } finally {
                const isAborted = activeGenerations.value[currentSessionId]?.runId !== currentRunId;
                const isEmpty = !accumulatedText.trim() && !accumulatedThought.trim() && (!targetMessage.attachments || targetMessage.attachments.length === 0);

                if (isEmpty) {
                    if (sessionStore.currentSessionId === currentSessionId) {
                        sessionStore.currentMessages = sessionStore.currentMessages.filter(m => m.id !== existingMsg!.id);
                    }
                    sessionStore.recordDeletedMessages(currentSessionId, [existingMsg!.id]);
                    await db.deleteMessage(existingMsg!.id).catch(console.error);
                    if (!isAborted && !hasError) {
                        ui.showError('Model returned an empty response. Please try again.');
                    }
                } else if (!isAborted && !hasError) {
                    targetMessage.text = accumulatedText;
                    await loadMarkdown().then(markdown => markdown.ensureLanguages(`${accumulatedText}\n\n${accumulatedThought}`)).catch(() => {});
                    targetMessage.html = renderMarkdownNow(accumulatedText);
                    if (accumulatedThought) {
                        targetMessage.thought = accumulatedThought;
                        targetMessage.thoughtHtml = renderMarkdownNow(accumulatedThought);
                    }
                    targetMessage.generationTime = Date.now() - taskInfo.startTime;
                    if (!targetMessage.model) {
                        targetMessage.model = taskInfo.modelId;
                    }
                    await db.putMessage(plainCopy(targetMessage));
                    if (sessionStore.currentSessionId === currentSessionId) {
                        const idx = sessionStore.currentMessages.findIndex(m => m.id === existingMsg!.id);
                        if (idx !== -1) {
                            sessionStore.currentMessages[idx] = { ...targetMessage };
                            sessionStore.currentMessages = [...sessionStore.currentMessages];
                        }
                    }
                    sessionStore.touchSession(currentSessionId, false);
                    if (finalUsage) {
                        const historyTokens = finalUsage.historyPrompt + finalUsage.historyResponse;
                        const billedInput = finalUsage.historyPrompt + finalUsage.toolTokens;
                        const billedOutput = finalUsage.historyResponse + finalUsage.thoughtTokens;
                        const cachedTokens = (finalUsage as any).cachedPromptTokens || 0;
                        callbacks.onTokensUpdate(currentSessionId, historyTokens, billedInput, billedOutput, 0, cachedTokens);
                    } else if (sessionStore.currentSessionId === currentSessionId) {
                        callbacks.onTokensRefresh();
                    }
                    console.log(`✅ [MCP Relay] In-flight task '${taskInfo.taskId}' recovered successfully!`);
                }

                if (activeGenerations.value[currentSessionId]?.runId === currentRunId) {
                    delete activeGenerations.value[currentSessionId];
                }
                removeInFlightTask(currentSessionId);
                checkAndProcessQueue(currentSessionId);
            }
        } finally {
            resumingSessions.delete(currentSessionId);
        }
    }

    return {
        isGenerating,
        isSteering,
        isMessageLive,
        isWaitingForTool,
        generatingMessageId,
        generationStartTime,
        isSessionGenerating,
        getGeneratingMessage,
        getGeneratingMessageSnapshot,
        sendMessage,
        steerMessage,
        promoteQueuedItemToSteer,
        retry,
        retryLastMessage,
        stopGeneration,
        pendingQueue,
        startEditQueuedItem,
        cancelEditQueuedItem,
        saveEditQueuedItem,
        deleteQueuedItem,
        checkAndProcessQueue,
        resumeInFlightTasks
    };
}