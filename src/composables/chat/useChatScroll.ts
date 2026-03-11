// src/composables/chat/useChatScroll.ts
import { ref, computed, watch, nextTick, onMounted, onBeforeUnmount, type Ref } from 'vue';

export function useChatScroll(
    containerRef: Ref<HTMLDivElement | null>,
    virtualizer: Ref<any>,
    chatStore: any,
    updateActiveMessageIndex: () => void,
    isTeleporting: Ref<boolean>
) {
    const scrollMode = ref<'free' | 'bottom'>('free');

    // Блокировка: плавная поездка к началу сообщения
    let isSnappingToTop = false;

    // Активное удержание: привязывает экран к началу генерируемого ответа
    let isParkedAtMessageTop = false;

    // === ИММУНИТЕТ ===
    let isEscaping = false;
    let escapeTimer: ReturnType<typeof setTimeout> | null = null;
    let lastTouchY = 0;

    const triggerEscape = () => {
        scrollMode.value = 'free';
        isEscaping = true;
        if (escapeTimer) clearTimeout(escapeTimer);
        escapeTimer = setTimeout(() => { isEscaping = false; }, 1500);
    };

    const isAutoScrolling = computed(() => scrollMode.value === 'bottom');
    const isPinningAvatar = ref(false);
    const showScrollDownBtn = ref(false);

    const isUserReadingHistory = ref(false);
    const hasUnread = ref(false);
    const unreadMessageIndex = ref<number | null>(null);

    const isRestoring = ref(false);
    let scrollSaveTimer: ReturnType<typeof setTimeout> | null = null;
    let ignoreScrollTimer: ReturnType<typeof setTimeout> | null = null;
    let scrollTicking = false;
    let timerFrame: number;

    const lockScrollSaving = () => {
        isRestoring.value = true;
        if (ignoreScrollTimer) clearTimeout(ignoreScrollTimer);
        ignoreScrollTimer = setTimeout(() => { isRestoring.value = false; }, 600);
    };

    const saveCurrentScroll = (sessionId: string) => {
        if (containerRef.value && !isRestoring.value && !isTeleporting.value) {
            chatStore.saveSessionScroll(sessionId, containerRef.value.scrollTop);
        }
    };

    const teleportToIndex = (index: number, align: 'start' | 'end' = 'start') => {
        isTeleporting.value = true;
        virtualizer.value.scrollToIndex(index, { align, behavior: 'auto' });
        requestAnimationFrame(() => {
            virtualizer.value.scrollToIndex(index, { align, behavior: 'auto' });
            if (align === 'end') {
                requestAnimationFrame(() => {
                    if (containerRef.value) containerRef.value.scrollTop = containerRef.value.scrollHeight;
                });
            }
            setTimeout(() => {
                isTeleporting.value = false;
                updateActiveMessageIndex();
            }, 150);
        });
    };

    const teleportToBottom = () => {
        if (!containerRef.value) return;
        const count = virtualizer.value.options.count;
        if (count > 0) teleportToIndex(count - 1, 'end');
    };

    const restoreScrollPosition = (targetPos: number) => {
        lockScrollSaving();
        isTeleporting.value = true;
        let attempts = 0;
        const interval = setInterval(() => {
            if (containerRef.value) {
                virtualizer.value.scrollToOffset(targetPos);
                containerRef.value.scrollTop = targetPos;
            }
            attempts++;
            if (attempts > 15) {
                clearInterval(interval);
                isTeleporting.value = false;
                updateActiveMessageIndex();
            }
        }, 20);
    };

    // === ДВИГАТЕЛЬ ГЕНЕРАЦИИ ===
    const loopDuringGeneration = () => {
        if (chatStore.isGenerating && containerRef.value) {
            if (scrollMode.value === 'bottom' && !isTeleporting.value && !isEscaping && !isSnappingToTop) {
                containerRef.value.scrollTop = containerRef.value.scrollHeight;
            } else if (scrollMode.value === 'free' && isParkedAtMessageTop && !isEscaping && !isSnappingToTop) {
                const activeEl = document.querySelector('.active-generation-item') as HTMLElement
                    || containerRef.value.lastElementChild as HTMLElement;

                if (activeEl) {
                    const targetY = Math.max(0, activeEl.offsetTop - 100);
                    containerRef.value.scrollTop = targetY;
                }
            }
            timerFrame = requestAnimationFrame(loopDuringGeneration);
        }
    };

    const handleScroll = () => {
        if (!scrollTicking) {
            scrollTicking = true;
            window.requestAnimationFrame(() => {
                scrollTicking = false;

                if (!containerRef.value || chatStore.messages.length === 0) return;
                if (isTeleporting.value || isRestoring.value) return;

                updateActiveMessageIndex();

                const { scrollTop, scrollHeight, clientHeight } = containerRef.value;
                const distanceToBottom = scrollHeight - scrollTop - clientHeight;
                const gravityZone = Math.max(80, clientHeight * 0.1);

                isUserReadingHistory.value = distanceToBottom > gravityZone;
                showScrollDownBtn.value = isUserReadingHistory.value || (chatStore.isGenerating && scrollMode.value === 'free' && distanceToBottom > 80);

                if (!isUserReadingHistory.value) {
                    hasUnread.value = false;
                    unreadMessageIndex.value = null;

                    if (chatStore.isGenerating && !isEscaping && !isSnappingToTop && !isParkedAtMessageTop) {
                        scrollMode.value = 'bottom';
                    }
                }

                const activeId = chatStore.currentSessionId;
                if (activeId) {
                    if (scrollSaveTimer) clearTimeout(scrollSaveTimer);
                    scrollSaveTimer = setTimeout(() => saveCurrentScroll(activeId), 200);
                }
            });
        }
    };

    const handleInteraction = (e: Event) => {
        if (!e.isTrusted) return;

        if (isParkedAtMessageTop) {
            isParkedAtMessageTop = false;
        }

        if (e.type === 'mousedown') {
            triggerEscape();
        }
        else if (e.type === 'touchstart') {
            lastTouchY = (e as TouchEvent).touches[0].clientY;
        }
        else if (e.type === 'touchmove') {
            const currentY = (e as TouchEvent).touches[0].clientY;
            const deltaY = lastTouchY - currentY;
            lastTouchY = currentY;

            if (deltaY < 0) triggerEscape();
        }
        else if (e.type === 'wheel') {
            const wheelEv = e as WheelEvent;
            if (wheelEv.deltaY < 0) triggerEscape();
        }
    };

    const handleUserInteraction = () => {};

    const scrollToBottom = async () => {
        if (!containerRef.value || chatStore.messages.length === 0) return;
        lockScrollSaving();

        if (chatStore.isGenerating) {
            scrollMode.value = 'bottom';
            isEscaping = false;
            isSnappingToTop = false;
            isParkedAtMessageTop = false;
            if (escapeTimer) clearTimeout(escapeTimer);
            teleportToBottom();
        } else if (hasUnread.value && unreadMessageIndex.value !== null) {
            scrollMode.value = 'free';
            teleportToIndex(unreadMessageIndex.value, 'start');
        } else {
            scrollMode.value = 'free';
            await nextTick();
            teleportToBottom();
        }

        showScrollDownBtn.value = false;
        hasUnread.value = false;
        unreadMessageIndex.value = null;
    };

    const lastRenderedSessionId = ref<string | null>(null);
    const lastMessageId = ref<string | null>(null);
    const lastMessageCount = ref(0);

    watch(() => chatStore.currentSessionId, (newId, oldId) => {
        if (oldId && oldId !== newId && !isRestoring.value && !isTeleporting.value) {
            saveCurrentScroll(oldId);
        }
    });

    watch(() => chatStore.messages, async (newMsgs) => {
        const currentId = chatStore.currentSessionId;
        if (!currentId || newMsgs.length === 0) return;

        const currentCount = newMsgs.length;
        const lastMsg = newMsgs[newMsgs.length - 1];

        if (lastRenderedSessionId.value !== currentId) {
            lastRenderedSessionId.value = currentId;
            lastMessageId.value = lastMsg.id;
            lastMessageCount.value = currentCount;

            scrollMode.value = 'free';
            lockScrollSaving();
            await nextTick();

            const session = chatStore.sessions.find((s: any) => s.id === currentId);
            if (session && session.lastScrollTop !== undefined) {
                restoreScrollPosition(session.lastScrollTop);
            } else {
                teleportToBottom();
            }
        }
        else if (lastMessageId.value !== lastMsg.id) {
            const isActuallyAdded = currentCount > lastMessageCount.value;
            lastMessageId.value = lastMsg.id;
            lastMessageCount.value = currentCount;

            if (isActuallyAdded) {
                if (!isUserReadingHistory.value) {
                    lockScrollSaving();
                    await nextTick();
                    if (!chatStore.isGenerating) teleportToBottom();
                } else {
                    if (!hasUnread.value) unreadMessageIndex.value = currentCount - 1;
                    hasUnread.value = true;
                }
            }
        }
        else {
            lastMessageCount.value = currentCount;
        }
    }, { flush: 'post', immediate: true });

    // === СТАРТ И СТОП ГЕНЕРАЦИИ ===
    watch(() => chatStore.isGenerating, (isGen, oldIsGen) => {
        if (isGen) {
            scrollMode.value = 'free';
            isSnappingToTop = true;
            isParkedAtMessageTop = true;
            isEscaping = false;

            let attempts = 0;

            // Умный поллинг: ждем, пока DOM устаканится (особенно при Retry)
            const findAndPark = () => {
                if (!chatStore.isGenerating || isEscaping) {
                    isSnappingToTop = false;
                    isParkedAtMessageTop = false;
                    return;
                }

                const activeEl = document.querySelector('.active-generation-item') as HTMLElement;
                const container = containerRef.value;

                if (activeEl && container) {
                    // Вычисляем дистанцию до дна ПОСЛЕ перерисовки DOM
                    const { scrollTop, scrollHeight, clientHeight } = container;
                    const distanceToBottom = scrollHeight - scrollTop - clientHeight;

                    // Если юзер находится далеко вверху (читает историю), отменяем парковку.
                    // При Retry distanceToBottom будет ~0, поэтому парковка сработает успешно!
                    if (distanceToBottom > Math.max(200, clientHeight * 0.5)) {
                        isSnappingToTop = false;
                        isParkedAtMessageTop = false;
                        if (timerFrame) cancelAnimationFrame(timerFrame);
                        timerFrame = requestAnimationFrame(loopDuringGeneration);
                        return;
                    }

                    // Едем к сообщению
                    const targetY = Math.max(0, activeEl.offsetTop - 100);
                    container.scrollTo({ top: targetY, behavior: 'smooth' });

                    setTimeout(() => { isSnappingToTop = false; }, 800);

                    if (timerFrame) cancelAnimationFrame(timerFrame);
                    timerFrame = requestAnimationFrame(loopDuringGeneration);

                } else {
                    attempts++;
                    if (attempts < 15) { // Ищем элемент в течение ~250мс
                        requestAnimationFrame(findAndPark);
                    } else {
                        isSnappingToTop = false;
                        isParkedAtMessageTop = false;
                    }
                }
            };

            requestAnimationFrame(findAndPark);

        } else if (oldIsGen) {
            // === ПОЛЬЗОВАТЕЛЬ НАЖАЛ STOP ИЛИ ГЕНЕРАЦИЯ ЗАВЕРШИЛАСЬ ===
            if (timerFrame) cancelAnimationFrame(timerFrame);

            const wasParked = isParkedAtMessageTop;
            const wasBottom = scrollMode.value === 'bottom';
            const oldScrollTop = containerRef.value?.scrollTop || 0;

            isSnappingToTop = false;
            isParkedAtMessageTop = false;

            if (containerRef.value) {
                lockScrollSaving();
                isTeleporting.value = true;

                nextTick(() => {
                    const lastIdx = chatStore.messages.length - 1;

                    if (wasBottom) {
                        teleportToBottom();
                    } else if (wasParked && lastIdx >= 0) {
                        let attempts = 0;
                        const fixScroll = () => {
                            attempts++;
                            virtualizer.value.scrollToIndex(lastIdx, { align: 'start' });

                            const el = containerRef.value?.querySelector(`[data-index="${lastIdx}"]`) as HTMLElement;
                            if (el && containerRef.value) {
                                containerRef.value.scrollTop = Math.max(0, el.offsetTop - 100);
                            }

                            if (attempts < 4) {
                                requestAnimationFrame(fixScroll);
                            } else {
                                setTimeout(() => { isTeleporting.value = false; }, 50);
                            }
                        };
                        requestAnimationFrame(fixScroll);

                    } else {
                        let attempts = 0;
                        const fixOffset = () => {
                            attempts++;
                            virtualizer.value.scrollToOffset(oldScrollTop);
                            if (containerRef.value) containerRef.value.scrollTop = oldScrollTop;

                            if (attempts < 4) {
                                requestAnimationFrame(fixOffset);
                            } else {
                                setTimeout(() => { isTeleporting.value = false; }, 50);
                            }
                        };
                        requestAnimationFrame(fixOffset);
                    }
                });
            }
        }
    }, { immediate: true });

    onMounted(() => {
        if (containerRef.value) {
            const el = containerRef.value;
            el.addEventListener('wheel', handleInteraction, { passive: true });
            el.addEventListener('touchstart', handleInteraction, { passive: true });
            el.addEventListener('touchmove', handleInteraction, { passive: true });
            el.addEventListener('mousedown', handleInteraction, { passive: true });
        }
    });

    onBeforeUnmount(() => {
        if (timerFrame) cancelAnimationFrame(timerFrame);
        if (scrollSaveTimer) clearTimeout(scrollSaveTimer);
        if (ignoreScrollTimer) clearTimeout(ignoreScrollTimer);
        if (escapeTimer) clearTimeout(escapeTimer);

        if (containerRef.value) {
            const el = containerRef.value;
            el.removeEventListener('wheel', handleInteraction);
            el.removeEventListener('touchstart', handleInteraction);
            el.removeEventListener('touchmove', handleInteraction);
            el.removeEventListener('mousedown', handleInteraction);
        }

        if (chatStore.currentSessionId && !isRestoring.value && !isTeleporting.value) {
            saveCurrentScroll(chatStore.currentSessionId);
        }
    });

    return {
        isAutoScrolling,
        isPinningAvatar,
        showScrollDownBtn,
        hasUnread,
        handleScroll,
        handleUserInteraction,
        scrollToBottom,
        restoreScrollPosition
    };
}