// src/composables/chat/useChatScroll.ts
//
// useChatScroll — smart scrolling for the virtualized message list.
//
// ── The central state ──────────────────────────────────────────────────────────
// `stickToBottom` is the heart of this composable: while true, the view is glued to
// the bottom and new content keeps it pinned there; while false, the view is free and
// a "scroll to bottom" button appears. The whole file is essentially the state machine
// that flips this flag correctly across four interacting forces:
//   1. the user physically scrolling (wheel / touch / scrollbar),
//   2. streaming generation continuously growing the content height,
//   3. programmatic jumps (teleport / restore), which must NOT be read as user intent,
//   4. browser quirks (macOS/iOS overscroll bounce, virtualizer re-measure).
//
// ── Two scroll authorities ─────────────────────────────────────────────────────
// The virtualizer corrects row heights asynchronously, so a single `scrollTop` write can be
// undone. Every programmatic jump therefore goes through `settleAt`, which re-applies the
// target whenever the list height changes and stops as soon as the layout is still (or the
// user scrolls). `isTeleporting`/`isRestoring` gate the scroll handler so these
// programmatic moves don't get misread as the user scrolling away.
//
// ── Behavioural highlights ─────────────────────────────────────────────────────
// • 30px stick threshold (detach is instant, re-stick needs the very bottom);
// • during generation, auto-scroll stops once the response's top edge reaches the
//   screen top, so the user can read from the start while the rest streams;
// • scrolling inside nested scrollables (code/tables/thoughts/textarea) is ignored;
// • scroll position is saved per session (debounced ~200ms) and restored on reopen;
// • unread tracking + a scroll-down button that hides after ~2.5s idle.
import { ref, computed, watch, nextTick, onMounted, onBeforeUnmount, type Ref } from 'vue';

/**
 * @param containerRef            The scrollable chat viewport element.
 * @param virtualizer             The @tanstack/vue-virtual instance for the list.
 * @param chatStore               The chat store (messages, session, generating flag, unread).
 * @param updateActiveMessageIndex Callback to recompute the in-view message (timeline sync).
 * @param isTeleporting           Shared flag (also read by the timeline) marking a
 *                                programmatic scroll in progress, so scroll events are ignored.
 * @param totalSize               Total height of the virtual list; it changes when rows get
 *                                their real heights, which is when a jump must be re-applied.
 */
export function useChatScroll(
    containerRef: Ref<HTMLDivElement | null>,
    virtualizer: Ref<any>,
    chatStore: any,
    updateActiveMessageIndex: () => void,
    isTeleporting: Ref<boolean>,
    totalSize: Ref<number>
) {
    // True = view is pinned to the bottom and follows new content; false = view is free.
    const stickToBottom = ref(true);

    // === IDLE TIMER FOR THE SCROLL-DOWN BUTTON ===
    const showScrollDownBtnInternal = ref(false);
    const isUserIdle = ref(false);
    let idleTimer: ReturnType<typeof setTimeout> | null = null;

    const resetIdleTimer = () => {
        isUserIdle.value = false;
        if (idleTimer) clearTimeout(idleTimer);
        // After 2.5 seconds of inactivity, hide the button
        idleTimer = setTimeout(() => {
            isUserIdle.value = true;
        }, 2500);
    };

    // Final state: the button is visible when not at the bottom and (there are unread messages or the user is active)
    const showScrollDownBtn = computed(() => {
        if (stickToBottom.value) return false;
        
        const hasUnread = chatStore.currentSession?.unreadCount > 0;
        return hasUnread || (!isUserIdle.value && showScrollDownBtnInternal.value);
    });

    const isAutoScrolling = computed(() => stickToBottom.value);
    const isPinningAvatar = ref(false);

    // Per-session index of the first unread message, so "scroll to bottom" can jump to
    // the first unread rather than the very end when there are unread messages.
    const firstUnreadIndices = ref<Record<string, number>>({});
    const isRestoring = ref(false);       // true while a saved position is being re-applied
    let scrollSaveTimer: ReturnType<typeof setTimeout> | null = null;  // debounces position save
    let ignoreScrollTimer: ReturnType<typeof setTimeout> | null = null; // clears isRestoring
    let scrollTicking = false;            // rAF throttle guard for handleScroll
    let timerFrame: number;               // rAF id for the during-generation follow loop
    let hasAutoStoppedThisGeneration = false; // ensures the "stop at top" trigger fires once per response
    let justAutoStopped = false;          // brief guard so the auto-stop doesn't immediately re-stick

    let isPointerDown = false;            // don't force-scroll while the user holds the pointer
    let lastTouchY = 0;                   // last touch Y, to detect downward swipes

    const handlePointerDown = () => { isPointerDown = true; };
    const handlePointerUp = () => { isPointerDown = false; };

    /** Walk up from `el` to the container: return true only if the scroll happened inside a
     *  nested scrollable region (code block, table, thought box, live tool preview, etc.) that
     *  can ACTUALLY still scroll in the requested direction. If the sub-element is already at
     *  its boundary (e.g. at the top when swiping down), it allows detaching and scrolling the chat. */
    const canScrollInDirection = (el: HTMLElement | null, direction: 'up' | 'down'): boolean => {
        let curr: HTMLElement | null = el;
        while (curr && curr !== containerRef.value) {
            if (curr.scrollHeight > curr.clientHeight + 1) {
                const style = window.getComputedStyle(curr);
                const isScrollableY = style.overflowY === 'auto' || style.overflowY === 'scroll';
                if (isScrollableY) {
                    if (direction === 'up' && curr.scrollTop > 1) {
                        return true;
                    }
                    if (direction === 'down' && curr.scrollTop + curr.clientHeight < curr.scrollHeight - 1) {
                        return true;
                    }
                }
            }
            curr = curr.parentElement;
        }
        return false;
    };

    /** Detect genuine user intent to leave the bottom from raw input events: a wheel-up
     *  or a downward touch-swipe (outside nested scrollables that can still scroll) clears `stickToBottom`.
     *  Synthetic events (`!isTrusted`) are ignored. */
    const handleInteraction = (e: Event) => {
        if (!e.isTrusted) return;
        if (e.type !== 'touchstart') cancelSettle(); // the user takes over from a jump in progress

        if (e.type === 'wheel') {
            const wheelEvent = e as WheelEvent;
            if (wheelEvent.deltaY < 0) {
                if (!canScrollInDirection(e.target as HTMLElement, 'up')) {
                    stickToBottom.value = false;
                }
            }
        } else if (e.type === 'touchstart') {
            lastTouchY = (e as TouchEvent).touches[0].clientY;
        } else if (e.type === 'touchmove') {
            const currentY = (e as TouchEvent).touches[0].clientY;
            // If swiping down (finger moves down, content scrolls up)
            if (currentY - lastTouchY > 2) {
                if (!canScrollInDirection(e.target as HTMLElement, 'up')) {
                    stickToBottom.value = false;
                }
            }
            lastTouchY = currentY;
        }
    };

    /** Suppress position-saving (and scroll-handling) for ~600ms while we move the view
     *  programmatically, so a teleport/restore isn't persisted as the user's position. */
    const lockScrollSaving = () => {
        isRestoring.value = true;
        if (ignoreScrollTimer) clearTimeout(ignoreScrollTimer);
        ignoreScrollTimer = setTimeout(() => { isRestoring.value = false; }, 600);
    };

    // Last position seen by the scroll handler, as pixels and as "message + offset inside it".
    // The latter survives rows above it having other heights the next time (estimates, resized
    // window), and it is taken while the messages on screen still belong to this session.
    let lastPosition: { sessionId: string; top: number; anchor?: { id: string; offset: number } } | null = null;

    const capturePosition = (sessionId: string, top: number) => {
        const row = virtualizer.value.getVirtualItems().find((item: any) => item.end > top);
        const msg = row && chatStore.messages[row.index];
        lastPosition = {
            sessionId,
            top,
            anchor: msg ? { id: msg.id, offset: Math.round(top - row.start) } : undefined
        };
    };

    /** Persist the last seen position to the session (skipped during restore/teleport). */
    const saveCurrentScroll = (sessionId: string) => {
        if (lastPosition?.sessionId === sessionId && !isRestoring.value && !isTeleporting.value) {
            chatStore.saveSessionScroll(sessionId, lastPosition.top, lastPosition.anchor);
        }
    };

    // --- Programmatic jumps ---
    // Rows get their real heights only once they are rendered, so a jump target moves while
    // the list settles. `applyJump` is re-applied right after every height change (same frame,
    // so nothing flickers) and once per frame until the layout has been still for two frames.
    let applyJump: (() => void) | null = null;
    let jumpFrame = 0;

    const cancelSettle = () => {
        isRestoring.value = false;
        if (!applyJump) return;
        applyJump = null;
        cancelAnimationFrame(jumpFrame);
        isTeleporting.value = false;
    };

    const settleAt = (apply: () => void) => {
        cancelAnimationFrame(jumpFrame);
        isTeleporting.value = true;
        applyJump = apply;
        let lastHeight = -1;
        let stillFrames = 0;
        let frames = 0;
        const step = () => {
            const el = containerRef.value;
            if (!el || applyJump !== apply) return;
            apply();
            stillFrames = el.scrollHeight === lastHeight ? stillFrames + 1 : 0;
            lastHeight = el.scrollHeight;
            if (stillFrames >= 2 || ++frames > 40) {
                applyJump = null;
                isTeleporting.value = false;
                isRestoring.value = false;
                stickToBottom.value = isNearBottom();
                updateActiveMessageIndex();
                return;
            }
            jumpFrame = requestAnimationFrame(step);
        };
        step();
    };

    watch(totalSize, () => applyJump?.(), { flush: 'post' });

    const setScrollTop = (top: number) => {
        const el = containerRef.value;
        if (el && Math.abs(el.scrollTop - top) >= 1) el.scrollTop = top;
    };

    /** Jump to a message by index: its top edge (`start`) or the very bottom (`end`). */
    const teleportToIndex = (index: number, align: 'start' | 'end' = 'start') => {
        settleAt(() => {
            const el = containerRef.value;
            if (!el) return;
            if (align === 'end') setScrollTop(el.scrollHeight - el.clientHeight);
            else setScrollTop(virtualizer.value.measurementsCache[index]?.start ?? 0);
        });
    };

    /** Re-stick to the bottom and jump to the last message. */
    const teleportToBottom = () => {
        if (!containerRef.value) return;
        stickToBottom.value = true;
        showScrollDownBtnInternal.value = false;
        const count = virtualizer.value.options.count;
        if (count > 0) teleportToIndex(count - 1, 'end');
    };

    /** Restore the saved position when a session is reopened: by message when it is known
     *  (and still exists), otherwise by the raw pixel offset. */
    const restoreScrollPosition = (targetPos: number, anchor?: { id: string; offset: number }) => {
        lockScrollSaving();
        const index = anchor ? chatStore.messages.findIndex((m: any) => m.id === anchor.id) : -1;
        settleAt(() => {
            const row = index !== -1 ? virtualizer.value.measurementsCache[index] : undefined;
            setScrollTop(row ? row.start + anchor!.offset : targetPos);
        });
    };

    /** Per-frame follow loop active during generation: keeps the view pinned to the
     *  growing content, and — once the new response actually has content — disables
     *  auto-scroll the moment the response's top edge reaches the screen top (see the
     *  20px check), so the user reads from the start while the rest is written. */
    const loopDuringGeneration = () => {
        if (chatStore.isGenerating && containerRef.value) {
            // Check whether the start of the new response has reached the top of the screen.
            // We only do this once the message actually has content (text or thoughts),
            // to avoid false triggers on an empty message during the loading/waiting phase.
            const watchTop = stickToBottom.value && !hasAutoStoppedThisGeneration;
            const activeItem = watchTop ? containerRef.value.querySelector('.active-generation-item') : null;
            const lastMsg = chatStore.messages[chatStore.messages.length - 1];
            const hasContent = lastMsg && 
                               lastMsg.role === 'model' && 
                               (lastMsg.text?.trim() || lastMsg.thought?.trim() || (lastMsg.attachments && lastMsg.attachments.length > 0));

            if (activeItem && stickToBottom.value && !hasAutoStoppedThisGeneration && hasContent) {
                const containerRect = containerRef.value.getBoundingClientRect();
                const itemRect = activeItem.getBoundingClientRect();
                const relativeTop = itemRect.top - containerRect.top;

                // 20px corresponds to padding-top: 1.25rem on .chat-window.
                // Once the top edge of the response reaches the top of the screen, disable auto-scroll
                // so the user can read from the beginning while the rest is still being written.
                if (relativeTop <= 20) {
                    stickToBottom.value = false;
                    hasAutoStoppedThisGeneration = true;
                    justAutoStopped = true;
                    setTimeout(() => { justAutoStopped = false; }, 100);
                }
            }

            // If the user is holding down the mouse/finger, don't interfere (don't force a scroll)
            if (stickToBottom.value && !isTeleporting.value && !isPointerDown) {
                setScrollTop(containerRef.value.scrollHeight - containerRef.value.clientHeight);
            }
            timerFrame = requestAnimationFrame(loopDuringGeneration);
        }
    };

    /** Whether the view is within 30px of the bottom (the stick/unstick threshold). */
    const isNearBottom = () => {
        if (!containerRef.value) return true;
        const { scrollTop, scrollHeight, clientHeight } = containerRef.value;
        const distanceToBottom = scrollHeight - scrollTop - clientHeight;
        // A strict 30px threshold lets the view detach from the bottom instantly
        return distanceToBottom <= 30;
    };

    /** Bound to user-driven scroll affordances: if the user ends up away from the
     *  bottom, detach and show the scroll-down button. */
    const handleUserInteraction = () => {
        if (isTeleporting.value || isRestoring.value) return;
        const nearBottom = isNearBottom();
        if (!nearBottom) {
            stickToBottom.value = false;
            showScrollDownBtnInternal.value = true;
        }
    };

    let previousScrollTop = 0;

    /**
     * The main scroll-event handler (rAF-throttled). It updates the in-view message,
     * flips `stickToBottom` based on scroll DIRECTION rather than position (so that
     * content growth during generation — which only increases scrollTop — never causes
     * a false detach), re-sticks only at the very bottom, ignores the macOS/iOS
     * overscroll bounce, clears unread once back at the bottom, and schedules a
     * debounced (~200ms) position save. No-ops during teleport/restore.
     */
    const handleScroll = () => {
        if (!scrollTicking) {
            scrollTicking = true;
            window.requestAnimationFrame(() => {
                scrollTicking = false;

                if (!containerRef.value) return;

                const { scrollTop, scrollHeight, clientHeight } = containerRef.value;

                if (chatStore.messages.length === 0) {
                    showScrollDownBtnInternal.value = false;
                    stickToBottom.value = true;
                    previousScrollTop = scrollTop;
                    return;
                }

                // Ignore scroll events while we are programmatically teleporting the user
                if (isTeleporting.value || isRestoring.value) {
                    previousScrollTop = scrollTop;
                    return;
                }

                updateActiveMessageIndex();

                const distanceToBottom = scrollHeight - scrollTop - clientHeight;
                const maxScroll = scrollHeight - clientHeight;
                const hasUnread = chatStore.currentSession?.unreadCount > 0;

                const isScrollingUp = scrollTop < previousScrollTop;
                // Guard against the system overscroll bounce on macOS/iOS
                const isSystemBounce = previousScrollTop >= maxScroll - 1;

                if (isScrollingUp && !isSystemBounce && (previousScrollTop - scrollTop > 3)) {
                    window.dispatchEvent(new CustomEvent('chat-scrolled-up'));
                }

                if (stickToBottom.value) {
                    // Detach from the bottom only if the user PHYSICALLY scrolled up.
                    // During text generation scrollTop never decreases (it only grows),
                    // so generation alone won't cause a false detach.
                    if (isScrollingUp && !isSystemBounce) {
                        stickToBottom.value = false;
                    }
                } else {
                    // If detached from the bottom, re-stick only when scrolled all the way down
                    // (2px accounts for fractional pixels at non-100% browser zoom).
                    // Don't re-stick if we just auto-stopped scrolling at the top of the screen.
                    if (distanceToBottom <= 2 && !justAutoStopped) {
                        stickToBottom.value = true;
                    }
                }

                previousScrollTop = scrollTop;

                showScrollDownBtnInternal.value = !stickToBottom.value || hasUnread;

                if (stickToBottom.value) {
                    if (chatStore.currentSessionId && hasUnread) {
                        chatStore.clearUnreadCount(chatStore.currentSessionId);
                        delete firstUnreadIndices.value[chatStore.currentSessionId];
                    }
                }

                const activeId = chatStore.currentSessionId;
                if (activeId) {
                    capturePosition(activeId, scrollTop);
                    if (scrollSaveTimer) clearTimeout(scrollSaveTimer);
                    scrollSaveTimer = setTimeout(() => saveCurrentScroll(activeId), 200);
                }
            });
        }
    };

    /**
     * Public "scroll to bottom" action. Behaviour depends on state: while generating
     * it jumps to the end and re-sticks; with unread messages it jumps to the FIRST
     * unread (not the very end); otherwise it sticks and teleports to the bottom.
     * Clears the unread count when appropriate.
     */
    const scrollToBottom = async () => {
        if (!containerRef.value || chatStore.messages.length === 0) return;
        lockScrollSaving();

        const currentId = chatStore.currentSessionId;
        const unreadCount = currentId ? (chatStore.currentSession?.unreadCount || 0) : 0;

        let targetIndex = currentId ? firstUnreadIndices.value[currentId] : undefined;
        if (targetIndex === undefined && unreadCount > 0) {
            targetIndex = Math.max(0, chatStore.messages.length - unreadCount);
        }

        if (currentId && unreadCount > 0) {
            chatStore.clearUnreadCount(currentId);
            delete firstUnreadIndices.value[currentId];
        }

        if (chatStore.isGenerating) {
            stickToBottom.value = true;
            teleportToBottom();
        } else if (unreadCount > 0 && targetIndex !== undefined) {
            stickToBottom.value = false;
            teleportToIndex(targetIndex, 'start');
        } else {
            stickToBottom.value = true;
            await nextTick();
            teleportToBottom();
        }

        showScrollDownBtnInternal.value = false;

        setTimeout(() => {
            if (containerRef.value && !isNearBottom()) {
                 showScrollDownBtnInternal.value = true;
            }
        }, 200);
    };

    // Trackers used by the messages watcher to tell apart "switched session",
    // "a new message was appended", and "the last message was merely updated (streaming)".
    const lastRenderedSessionId = ref<string | null>(null);
    const lastMessageId = ref<string | null>(null);
    const lastMessageCount = ref(0);

    // On session switch: save the outgoing session's position, reset to stick-bottom,
    // and re-run the scroll handler once the new list has rendered.
    watch(() => chatStore.currentSessionId, async (newId, oldId) => {
        if (oldId && oldId !== newId && !isRestoring.value && !isTeleporting.value) {
            saveCurrentScroll(oldId);
        }

        stickToBottom.value = true;
        showScrollDownBtnInternal.value = false;

        await nextTick();
        setTimeout(() => handleScroll(), 50);
    });

    // React to message-list changes. Three cases: (a) first render of a session →
    // restore saved position or go to bottom; (b) a genuinely new message appended →
    // either follow it (if stuck) or bump the unread count + show the button; (c) the
    // last message merely updated (streaming token) → do nothing here (the follow loop
    // handles it).
    watch(() => chatStore.messages, async (newMsgs) => {
        const currentId = chatStore.currentSessionId;

        if (!currentId || newMsgs.length === 0) {
            showScrollDownBtnInternal.value = false;
            return;
        }

        const currentCount = newMsgs.length;
        const lastMsg = newMsgs[newMsgs.length - 1];

        if (lastRenderedSessionId.value !== currentId) {
            lastRenderedSessionId.value = currentId;
            lastMessageId.value = lastMsg.id;
            lastMessageCount.value = currentCount;

            stickToBottom.value = false;
            lockScrollSaving();
            await nextTick();

            const session = chatStore.sessions.find((s: any) => s.id === currentId);
            if (session && session.lastScrollTop !== undefined) {
                restoreScrollPosition(session.lastScrollTop, session.lastScrollAnchor);
            } else {
                teleportToBottom();
            }
        }
        else if (lastMessageId.value !== lastMsg.id) {
            const isActuallyAdded = currentCount > lastMessageCount.value;
            lastMessageId.value = lastMsg.id;
            lastMessageCount.value = currentCount;

            if (isActuallyAdded) {
                if (stickToBottom.value) {
                    lockScrollSaving();
                    await nextTick();
                    if (!chatStore.isGenerating) teleportToBottom();
                } else {
                    if (currentId) {
                        if (!chatStore.currentSession?.unreadCount) {
                            firstUnreadIndices.value[currentId] = currentCount - 1;
                        }
                        chatStore.incrementUnreadCount(currentId);
                        showScrollDownBtnInternal.value = true;
                        resetIdleTimer();
                    }
                }
            }
        }
        else {
            lastMessageCount.value = currentCount;
        }
    }, { flush: 'post', immediate: true });

    // Start/stop the during-generation follow loop. On start: if the user is within
    // 150px of the bottom, snap to bottom and follow. On finish: re-anchor the view —
    // teleport to bottom if we were stuck, otherwise pin back to the exact offset
    // (re-applied a few frames to survive the virtualizer's final re-measure).
    watch(() => chatStore.isGenerating, (isGen, oldIsGen) => {
        if (isGen) {
             hasAutoStoppedThisGeneration = false;
             
             // If the user is near the bottom (within 150px) when generation starts,
             // force-stick to the bottom and scroll down
             if (containerRef.value) {
                 const { scrollTop, scrollHeight, clientHeight } = containerRef.value;
                 const distanceToBottom = scrollHeight - scrollTop - clientHeight;
                 if (distanceToBottom <= 150) {
                     stickToBottom.value = true;
                     teleportToBottom();
                 }
             }

             if (timerFrame) cancelAnimationFrame(timerFrame);
             timerFrame = requestAnimationFrame(loopDuringGeneration);
        } else if (oldIsGen) {
            if (timerFrame) cancelAnimationFrame(timerFrame);

            const wasBottom = stickToBottom.value;
            const oldScrollTop = containerRef.value?.scrollTop || 0;

            if (containerRef.value) {
                lockScrollSaving();
                isTeleporting.value = true;
                nextTick(() => {
                    if (wasBottom) teleportToBottom();
                    else settleAt(() => setScrollTop(oldScrollTop));
                });
            }
        }
    }, { immediate: true });

    // Wire up listeners: intent-detection on the container (wheel/touch), pointer
    // up/down globally (to avoid fighting a held pointer), and any input resets the
    // idle timer that controls the scroll-down button's auto-hide.
    onMounted(() => {
        if (containerRef.value) {
            containerRef.value.addEventListener('wheel', handleInteraction, { passive: true });
            containerRef.value.addEventListener('touchstart', handleInteraction, { passive: true });
            containerRef.value.addEventListener('touchmove', handleInteraction, { passive: true });
        }
        window.addEventListener('pointerdown', handlePointerDown, { passive: true });
        window.addEventListener('pointerup', handlePointerUp, { passive: true });
        window.addEventListener('pointercancel', handlePointerUp, { passive: true });

        window.addEventListener('mousemove', resetIdleTimer, { passive: true });
        window.addEventListener('touchstart', resetIdleTimer, { passive: true });
        window.addEventListener('keydown', resetIdleTimer, { passive: true });
        window.addEventListener('wheel', resetIdleTimer, { passive: true });
        resetIdleTimer();
    });

    // Tear down all timers/listeners and persist the final scroll position.
    onBeforeUnmount(() => {
        if (timerFrame) cancelAnimationFrame(timerFrame);
        cancelAnimationFrame(jumpFrame);
        if (scrollSaveTimer) clearTimeout(scrollSaveTimer);
        if (ignoreScrollTimer) clearTimeout(ignoreScrollTimer);
        if (idleTimer) clearTimeout(idleTimer);

        if (containerRef.value) {
            containerRef.value.removeEventListener('wheel', handleInteraction);
            containerRef.value.removeEventListener('touchstart', handleInteraction);
            containerRef.value.removeEventListener('touchmove', handleInteraction);
        }
        window.removeEventListener('pointerdown', handlePointerDown);
        window.removeEventListener('pointerup', handlePointerUp);
        window.removeEventListener('pointercancel', handlePointerUp);

        window.removeEventListener('mousemove', resetIdleTimer);
        window.removeEventListener('touchstart', resetIdleTimer);
        window.removeEventListener('keydown', resetIdleTimer);
        window.removeEventListener('wheel', resetIdleTimer);

        if (chatStore.currentSessionId && !isRestoring.value && !isTeleporting.value) {
            saveCurrentScroll(chatStore.currentSessionId);
        }
    });

    return {
        isAutoScrolling,
        isPinningAvatar,
        showScrollDownBtn,
        handleUserInteraction,
        handleScroll,
        scrollToBottom,
        restoreScrollPosition,
        teleportToIndex
    };
}
