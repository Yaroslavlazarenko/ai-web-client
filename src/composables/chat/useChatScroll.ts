import { ref, watch, nextTick, onBeforeUnmount, type Ref } from 'vue';

export function useChatScroll(
    containerRef: Ref<HTMLDivElement | null>,
    virtualizer: Ref<any>,
    chatStore: any,
    updateActiveMessageIndex: () => void,
    isTeleporting: Ref<boolean> // Флаг заморозки расчетов
) {
    const isAutoScrolling = ref(false);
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

    // Мгновенный прыжок без рендера промежуточных блоков
    const teleportToIndex = (index: number, align: 'start' | 'end' = 'start') => {
        isTeleporting.value = true;

        virtualizer.value.scrollToIndex(index, { align, behavior: 'auto' });

        requestAnimationFrame(() => {
            virtualizer.value.scrollToIndex(index, { align, behavior: 'auto' });

            // Если идем в самый низ — дублируем нативным скроллом для страховки
            if (align === 'end') {
                requestAnimationFrame(() => {
                    if (containerRef.value) {
                        containerRef.value.scrollTop = containerRef.value.scrollHeight;
                    }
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
        isTeleporting.value = true; // Отключаем лишний рендер во время удержания позиции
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
                handleScroll();
            }
        }, 20);
    };

    const loopDuringGeneration = () => {
        if (chatStore.isGenerating && containerRef.value) {
            const container = containerRef.value;
            // Не скроллим принудительно, если работает телепорт
            if (isAutoScrolling.value && !isTeleporting.value) {
                const maxScroll = container.scrollHeight - container.clientHeight;
                if (isPinningAvatar.value) {
                    const activeEl = document.querySelector('.active-generation-item');
                    if (activeEl) {
                        const containerRect = container.getBoundingClientRect();
                        const elRect = activeEl.getBoundingClientRect();
                        const currentDistanceToTop = elRect.top - containerRect.top;
                        const desiredScrollTop = container.scrollTop + currentDistanceToTop - 20;
                        container.scrollTop = maxScroll >= desiredScrollTop ? desiredScrollTop : maxScroll;
                    } else {
                        container.scrollTop = maxScroll;
                    }
                } else {
                    container.scrollTop = maxScroll;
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

                // БЛОКИРУЕМ ПЕРЕСЧЕТЫ И ПРОВЕРКИ ВО ВРЕМЯ ТЕЛЕПОРТАЦИИ
                if (isTeleporting.value || isRestoring.value) return;

                updateActiveMessageIndex();

                const { scrollTop, scrollHeight, clientHeight } = containerRef.value;
                const distanceToBottom = scrollHeight - scrollTop - clientHeight;
                const threshold = Math.max(50, clientHeight * 0.1);

                isUserReadingHistory.value = distanceToBottom > threshold;
                showScrollDownBtn.value = isUserReadingHistory.value;

                if (!isUserReadingHistory.value) {
                    hasUnread.value = false;
                    unreadMessageIndex.value = null;
                } else {
                    if (!isPinningAvatar.value) isAutoScrolling.value = false;
                }

                const activeId = chatStore.currentSessionId;
                if (activeId) {
                    if (scrollSaveTimer) clearTimeout(scrollSaveTimer);
                    scrollSaveTimer = setTimeout(() => saveCurrentScroll(activeId), 200);
                }
            });
        }
    };

    const handleUserInteraction = (e: Event) => {
        if (!e.isTrusted) return;
        isAutoScrolling.value = false;
        isPinningAvatar.value = false;
    };

    const scrollToBottom = async () => {
        if (!containerRef.value || chatStore.messages.length === 0) return;
        lockScrollSaving();

        if (chatStore.isGenerating) {
            isAutoScrolling.value = true;
            isPinningAvatar.value = true;

            // ИСПОЛЬЗУЕМ ТЕЛЕПОРТАЦИЮ вместо плавного скролла
            isTeleporting.value = true;
            await nextTick();
            const activeEl = document.querySelector('.active-generation-item') as HTMLElement;
            if (activeEl) {
                containerRef.value.scrollTo({ top: activeEl.offsetTop - 20, behavior: 'auto' });
                setTimeout(() => {
                    isTeleporting.value = false;
                    updateActiveMessageIndex();
                }, 150);
            } else {
                teleportToBottom();
            }
        } else if (hasUnread.value && unreadMessageIndex.value !== null) {
            isAutoScrolling.value = false;
            isPinningAvatar.value = false;
            teleportToIndex(unreadMessageIndex.value, 'start');
        } else {
            isAutoScrolling.value = true;
            isPinningAvatar.value = false;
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

            isAutoScrolling.value = false;
            isPinningAvatar.value = false;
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
                    isAutoScrolling.value = true;
                    isPinningAvatar.value = true;
                    await nextTick();
                    teleportToBottom();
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

    // --- ЖЕСТКАЯ ЗАЩИТА ОТ ПРЫЖКОВ ВНИЗ ПОСЛЕ ОТВЕТА МОДЕЛИ ---
    watch(() => chatStore.isGenerating, async (isGen) => {
        if (isGen) {
            if (timerFrame) cancelAnimationFrame(timerFrame);
            timerFrame = requestAnimationFrame(loopDuringGeneration);
        } else {
            if (timerFrame) cancelAnimationFrame(timerFrame);

            if (containerRef.value) {
                const currentScrollTop = containerRef.value.scrollTop;
                const distanceToBottom = containerRef.value.scrollHeight - containerRef.value.scrollTop - containerRef.value.clientHeight;

                isAutoScrolling.value = false;
                isPinningAvatar.value = false;

                await nextTick(); // Ждем подмену активного элемента на обычный элемент виртуального списка

                // Если юзер был не на дне чата (читал выше)
                if (distanceToBottom > 20) {
                    restoreScrollPosition(currentScrollTop);
                } else {
                    teleportToBottom();
                }
            } else {
                isAutoScrolling.value = false;
                isPinningAvatar.value = false;
            }
        }
    }, { immediate: true });

    onBeforeUnmount(() => {
        if (timerFrame) cancelAnimationFrame(timerFrame);
        if (scrollSaveTimer) clearTimeout(scrollSaveTimer);
        if (ignoreScrollTimer) clearTimeout(ignoreScrollTimer);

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