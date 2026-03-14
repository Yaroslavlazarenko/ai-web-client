// src/composables/chat/useChatScroll.ts
import { ref, computed, watch, nextTick, onMounted, onBeforeUnmount, type Ref } from 'vue';

export function useChatScroll(
    containerRef: Ref<HTMLDivElement | null>,
    virtualizer: Ref<any>,
    chatStore: any,
    updateActiveMessageIndex: () => void,
    isTeleporting: Ref<boolean>
) {
    const scrollMode = ref<'free' | 'bottom'>('bottom');

    let isSnappingToTop = false;
    let isParkedAtMessageTop = false;

    let isEscaping = false;
    let escapeTimer: ReturnType<typeof setTimeout> | null = null;
    let lastTouchY = 0;

    // === ТАЙМЕР БЕЗДЕЙСТВИЯ ДЛЯ КНОПКИ СКРОЛЛА ===
    const showScrollDownBtnInternal = ref(false);
    const isUserIdle = ref(false);
    let idleTimer: ReturnType<typeof setTimeout> | null = null;

    const resetIdleTimer = () => {
        isUserIdle.value = false;
        if (idleTimer) clearTimeout(idleTimer);
        // Через 2.5 секунды бездействия скрываем кнопку
        idleTimer = setTimeout(() => {
            isUserIdle.value = true;
        }, 2500);
    };

    // Итоговое состояние: кнопка активна И пользователь не AFK
    const showScrollDownBtn = computed(() => showScrollDownBtnInternal.value && !isUserIdle.value);

    const triggerEscape = () => {
        scrollMode.value = 'free';
        isEscaping = true;
        if (escapeTimer) clearTimeout(escapeTimer);
        escapeTimer = setTimeout(() => { isEscaping = false; }, 1500);
    };

    const isAutoScrolling = computed(() => scrollMode.value === 'bottom');
    const isPinningAvatar = ref(false);
    const isUserReadingHistory = ref(false);

    const firstUnreadIndices = ref<Record<string, number>>({});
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

                if (!containerRef.value) return;

                if (chatStore.messages.length === 0) {
                    showScrollDownBtnInternal.value = false;
                    isUserReadingHistory.value = false;
                    return;
                }

                if (isTeleporting.value || isRestoring.value) return;

                updateActiveMessageIndex();

                const { scrollTop, scrollHeight, clientHeight } = containerRef.value;

                if (scrollHeight <= clientHeight + 10) {
                    isUserReadingHistory.value = false;
                } else {
                    const distanceToBottom = scrollHeight - scrollTop - clientHeight;
                    const gravityZone = Math.max(80, clientHeight * 0.1);
                    isUserReadingHistory.value = distanceToBottom > gravityZone;
                }

                const hasUnread = chatStore.currentSession?.unreadCount > 0;
                showScrollDownBtnInternal.value = isUserReadingHistory.value || hasUnread || (chatStore.isGenerating && scrollMode.value === 'free' && isUserReadingHistory.value);

                if (!isUserReadingHistory.value) {
                    if (chatStore.currentSessionId && hasUnread) {
                        chatStore.clearUnreadCount(chatStore.currentSessionId);
                        delete firstUnreadIndices.value[chatStore.currentSessionId];
                    }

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
        if (isParkedAtMessageTop) isParkedAtMessageTop = false;

        if (e.type === 'mousedown') triggerEscape();
        else if (e.type === 'touchstart') lastTouchY = (e as TouchEvent).touches[0].clientY;
        else if (e.type === 'touchmove') {
            const currentY = (e as TouchEvent).touches[0].clientY;
            if (lastTouchY - currentY < 0) triggerEscape();
            lastTouchY = currentY;
        }
        else if (e.type === 'wheel' && (e as WheelEvent).deltaY < 0) triggerEscape();
    };

    const handleUserInteraction = () => {};

    const scrollToBottom = async () => {
        if (!containerRef.value || chatStore.messages.length === 0) return;
        lockScrollSaving();

        const currentId = chatStore.currentSessionId;
        // Запоминаем кол-во непрочитанных ДО очистки, чтобы правильно отработала логика прыжков
        const unreadCount = currentId ? (chatStore.currentSession?.unreadCount || 0) : 0;

        let targetIndex = currentId ? firstUnreadIndices.value[currentId] : undefined;
        if (targetIndex === undefined && unreadCount > 0) {
            targetIndex = Math.max(0, chatStore.messages.length - unreadCount);
        }

        // === ИСПРАВЛЕНИЕ ТУТ ===
        // Безусловно и мгновенно сбрасываем счетчик непрочитанных при клике на кнопку,
        // не дожидаясь окончания анимации и ручного сдвига колесиком.
        if (currentId && unreadCount > 0) {
            chatStore.clearUnreadCount(currentId);
            delete firstUnreadIndices.value[currentId];
        }

        if (chatStore.isGenerating) {
            scrollMode.value = 'bottom';
            isEscaping = false;
            isSnappingToTop = false;
            isParkedAtMessageTop = false;
            if (escapeTimer) clearTimeout(escapeTimer);
            teleportToBottom();
        } else if (unreadCount > 0 && targetIndex !== undefined) {
            scrollMode.value = 'free';
            teleportToIndex(targetIndex, 'start');
        } else {
            scrollMode.value = 'free';
            await nextTick();
            teleportToBottom();
        }

        showScrollDownBtnInternal.value = false;

        // После того как телепортация (анимация) завершится, принудительно проверяем,
        // на каком месте скролла мы оказались. Это нужно, если мы прыгнули к первому непрочитанному
        // где-то в середине чата, чтобы кнопка "вниз" снова появилась (но уже без цифры).
        setTimeout(() => {
            if (containerRef.value) {
                const { scrollTop, scrollHeight, clientHeight } = containerRef.value;
                const distanceToBottom = scrollHeight - scrollTop - clientHeight;
                isUserReadingHistory.value = distanceToBottom > Math.max(80, clientHeight * 0.1);

                if (isUserReadingHistory.value) {
                    showScrollDownBtnInternal.value = true;
                }
            }
        }, 200); // 200ms достаточно, чтобы перекрыть 150ms анимации teleportToIndex
    };

    const lastRenderedSessionId = ref<string | null>(null);
    const lastMessageId = ref<string | null>(null);
    const lastMessageCount = ref(0);

    watch(() => chatStore.currentSessionId, async (newId, oldId) => {
        if (oldId && oldId !== newId && !isRestoring.value && !isTeleporting.value) {
            saveCurrentScroll(oldId);
        }

        isUserReadingHistory.value = false;
        scrollMode.value = 'bottom';
        isSnappingToTop = false;
        isParkedAtMessageTop = false;
        showScrollDownBtnInternal.value = false;

        await nextTick();
        setTimeout(() => handleScroll(), 50);
    });

    watch(() => chatStore.messages, async (newMsgs) => {
        const currentId = chatStore.currentSessionId;

        if (!currentId || newMsgs.length === 0) {
            showScrollDownBtnInternal.value = false;
            isUserReadingHistory.value = false;
            return;
        }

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
                    if (currentId) {
                        if (!chatStore.currentSession?.unreadCount) {
                            firstUnreadIndices.value[currentId] = currentCount - 1;
                        }
                        chatStore.incrementUnreadCount(currentId);
                        showScrollDownBtnInternal.value = true;
                        resetIdleTimer(); // Будим кнопку при новом сообщении!
                    }
                }
            }
        }
        else {
            lastMessageCount.value = currentCount;
        }
    }, { flush: 'post', immediate: true });

    watch(() => chatStore.isGenerating, (isGen, oldIsGen) => {
        if (isGen) {
            scrollMode.value = 'free';
            isSnappingToTop = true;
            isParkedAtMessageTop = true;
            isEscaping = false;
            let attempts = 0;

            const findAndPark = () => {
                if (!chatStore.isGenerating || isEscaping) {
                    isSnappingToTop = false;
                    isParkedAtMessageTop = false;
                    return;
                }
                const activeEl = document.querySelector('.active-generation-item') as HTMLElement;
                const container = containerRef.value;

                if (activeEl && container) {
                    const { scrollTop, scrollHeight, clientHeight } = container;
                    const distanceToBottom = scrollHeight - scrollTop - clientHeight;

                    if (distanceToBottom > Math.max(200, clientHeight * 0.5)) {
                        isSnappingToTop = false;
                        isParkedAtMessageTop = false;
                        if (timerFrame) cancelAnimationFrame(timerFrame);
                        timerFrame = requestAnimationFrame(loopDuringGeneration);
                        return;
                    }

                    const targetY = Math.max(0, activeEl.offsetTop - 100);
                    container.scrollTo({ top: targetY, behavior: 'smooth' });
                    setTimeout(() => { isSnappingToTop = false; }, 800);

                    if (timerFrame) cancelAnimationFrame(timerFrame);
                    timerFrame = requestAnimationFrame(loopDuringGeneration);
                } else {
                    attempts++;
                    if (attempts < 15) requestAnimationFrame(findAndPark);
                    else { isSnappingToTop = false; isParkedAtMessageTop = false; }
                }
            };
            requestAnimationFrame(findAndPark);
        } else if (oldIsGen) {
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
                    if (wasBottom) teleportToBottom();
                    else if (wasParked && lastIdx >= 0) {
                        let attempts = 0;
                        const fixScroll = () => {
                            attempts++;
                            virtualizer.value.scrollToIndex(lastIdx, { align: 'start' });
                            const el = containerRef.value?.querySelector(`[data-index="${lastIdx}"]`) as HTMLElement;
                            if (el && containerRef.value) containerRef.value.scrollTop = Math.max(0, el.offsetTop - 100);
                            if (attempts < 4) requestAnimationFrame(fixScroll);
                            else setTimeout(() => { isTeleporting.value = false; }, 50);
                        };
                        requestAnimationFrame(fixScroll);
                    } else {
                        let attempts = 0;
                        const fixOffset = () => {
                            attempts++;
                            virtualizer.value.scrollToOffset(oldScrollTop);
                            if (containerRef.value) containerRef.value.scrollTop = oldScrollTop;
                            if (attempts < 4) requestAnimationFrame(fixOffset);
                            else setTimeout(() => { isTeleporting.value = false; }, 50);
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

        // Слушатели активности для таймера простоя кнопки (глобальные, чтобы ловить движение везде)
        window.addEventListener('mousemove', resetIdleTimer, { passive: true });
        window.addEventListener('touchstart', resetIdleTimer, { passive: true });
        window.addEventListener('keydown', resetIdleTimer, { passive: true });
        window.addEventListener('wheel', resetIdleTimer, { passive: true });
        resetIdleTimer();
    });

    onBeforeUnmount(() => {
        if (timerFrame) cancelAnimationFrame(timerFrame);
        if (scrollSaveTimer) clearTimeout(scrollSaveTimer);
        if (ignoreScrollTimer) clearTimeout(ignoreScrollTimer);
        if (escapeTimer) clearTimeout(escapeTimer);
        if (idleTimer) clearTimeout(idleTimer);

        if (containerRef.value) {
            const el = containerRef.value;
            el.removeEventListener('wheel', handleInteraction);
            el.removeEventListener('touchstart', handleInteraction);
            el.removeEventListener('touchmove', handleInteraction);
            el.removeEventListener('mousedown', handleInteraction);
        }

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
        handleScroll,
        handleUserInteraction,
        scrollToBottom,
        restoreScrollPosition
    };
}