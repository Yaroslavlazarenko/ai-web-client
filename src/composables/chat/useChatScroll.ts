// src/composables/chat/useChatScroll.ts
import { ref, computed, watch, nextTick, onMounted, onBeforeUnmount, type Ref } from 'vue';

export function useChatScroll(
    containerRef: Ref<HTMLDivElement | null>,
    virtualizer: Ref<any>,
    chatStore: any,
    updateActiveMessageIndex: () => void,
    isTeleporting: Ref<boolean>
) {
    const stickToBottom = ref(true);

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

    // Итоговое состояние: кнопка видна, если мы не в самом низу и (есть непрочитанные или юзер активен)
    const showScrollDownBtn = computed(() => {
        if (stickToBottom.value) return false;
        
        const hasUnread = chatStore.currentSession?.unreadCount > 0;
        return hasUnread || (!isUserIdle.value && showScrollDownBtnInternal.value);
    });

    const isAutoScrolling = computed(() => stickToBottom.value);
    const isPinningAvatar = ref(false);

    const firstUnreadIndices = ref<Record<string, number>>({});
    const isRestoring = ref(false);
    let scrollSaveTimer: ReturnType<typeof setTimeout> | null = null;
    let ignoreScrollTimer: ReturnType<typeof setTimeout> | null = null;
    let scrollTicking = false;
    let timerFrame: number;
    let hasAutoStoppedThisGeneration = false;
    let justAutoStopped = false;

    let isPointerDown = false;
    let lastTouchY = 0;

    const handlePointerDown = () => { isPointerDown = true; };
    const handlePointerUp = () => { isPointerDown = false; };

    const isInsideScrollableSubElement = (el: HTMLElement | null): boolean => {
        while (el && el !== containerRef.value) {
            if (
                el.classList.contains('thought-content') ||
                el.classList.contains('live-preview-box') ||
                el.classList.contains('code-scroll-container') ||
                el.classList.contains('table-scroll-area') ||
                el.tagName === 'PRE' ||
                el.tagName === 'CODE' ||
                el.tagName === 'TEXTAREA'
            ) {
                return true;
            }
            
            const style = window.getComputedStyle(el);
            if (
                (el.scrollHeight > el.clientHeight && (style.overflowY === 'auto' || style.overflowY === 'scroll')) ||
                (el.scrollWidth > el.clientWidth && (style.overflowX === 'auto' || style.overflowX === 'scroll'))
            ) {
                return true;
            }
            
            el = el.parentElement;
        }
        return false;
    };

    const handleInteraction = (e: Event) => {
        if (!e.isTrusted) return;

        if (isInsideScrollableSubElement(e.target as HTMLElement)) {
            return;
        }

        if (e.type === 'wheel') {
            if ((e as WheelEvent).deltaY < 0) {
                stickToBottom.value = false;
            }
        } else if (e.type === 'touchstart') {
            lastTouchY = (e as TouchEvent).touches[0].clientY;
        } else if (e.type === 'touchmove') {
            const currentY = (e as TouchEvent).touches[0].clientY;
            // Если свайп вниз (палец идет вниз, экран прокручивается вверх)
            if (currentY - lastTouchY > 2) {
                stickToBottom.value = false;
            }
            lastTouchY = currentY;
        }
    };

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
                if (containerRef.value) {
                    stickToBottom.value = isNearBottom();
                }
                updateActiveMessageIndex();
            }, 150);
        });
    };

    const teleportToBottom = () => {
        if (!containerRef.value) return;
        stickToBottom.value = true;
        showScrollDownBtnInternal.value = false;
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
                if (containerRef.value) {
                    stickToBottom.value = isNearBottom();
                }
                updateActiveMessageIndex();
            }
        }, 20);
    };

    const loopDuringGeneration = () => {
        if (chatStore.isGenerating && containerRef.value) {
            // Проверяем, не заняло ли начало нового ответа весь экран.
            // Делаем это только когда в сообщении действительно появился контент (текст или мысли),
            // чтобы избежать ложных срабатываний на пустом сообщении во время фазы ожидания (loading).
            const activeItem = containerRef.value.querySelector('.active-generation-item');
            const lastMsg = chatStore.messages[chatStore.messages.length - 1];
            const hasContent = lastMsg && 
                               lastMsg.role === 'model' && 
                               (lastMsg.text?.trim() || lastMsg.thought?.trim() || (lastMsg.attachments && lastMsg.attachments.length > 0));

            if (activeItem && stickToBottom.value && !hasAutoStoppedThisGeneration && hasContent) {
                const containerRect = containerRef.value.getBoundingClientRect();
                const itemRect = activeItem.getBoundingClientRect();
                const relativeTop = itemRect.top - containerRect.top;

                // 20px соответствует padding-top: 1.25rem у .chat-window.
                // Если верхняя граница ответа поднялась до верха экрана, отключаем автоскролл,
                // чтобы пользователь мог спокойно читать с начала, пока пишется продолжение.
                if (relativeTop <= 20) {
                    stickToBottom.value = false;
                    hasAutoStoppedThisGeneration = true;
                    justAutoStopped = true;
                    setTimeout(() => { justAutoStopped = false; }, 100);
                }
            }

            // Если пользователь зажал мышку/палец, не мешаем ему (не форсируем скролл)
            if (stickToBottom.value && !isTeleporting.value && !isPointerDown) {
                containerRef.value.scrollTop = containerRef.value.scrollHeight;
            }
            timerFrame = requestAnimationFrame(loopDuringGeneration);
        }
    };

    const isNearBottom = () => {
        if (!containerRef.value) return true;
        const { scrollTop, scrollHeight, clientHeight } = containerRef.value;
        const distanceToBottom = scrollHeight - scrollTop - clientHeight;
        // Строгий порог в 30px позволяет моментально оторваться ото дна
        return distanceToBottom <= 30;
    };

    const handleUserInteraction = () => {
        if (isTeleporting.value || isRestoring.value) return;
        const nearBottom = isNearBottom();
        if (!nearBottom) {
            stickToBottom.value = false;
            showScrollDownBtnInternal.value = true;
        }
    };

    let previousScrollTop = 0;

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

                // Игнорируем события скролла, если мы сами телепортируем юзера
                if (isTeleporting.value || isRestoring.value) {
                    previousScrollTop = scrollTop;
                    return;
                }

                updateActiveMessageIndex();

                const distanceToBottom = scrollHeight - scrollTop - clientHeight;
                const maxScroll = scrollHeight - clientHeight;
                const hasUnread = chatStore.currentSession?.unreadCount > 0;

                const isScrollingUp = scrollTop < previousScrollTop;
                // Защита от системного "отскока" (overscroll bounce) на macOS/iOS
                const isSystemBounce = previousScrollTop >= maxScroll - 1;

                if (stickToBottom.value) {
                    // Отключаем прилипание только если пользователь ФИЗИЧЕСКИ прокрутил вверх.
                    // Во время генерации текста scrollTop не уменьшается (а только растет), 
                    // поэтому генерация не вызовет ложного отключения.
                    if (isScrollingUp && !isSystemBounce) {
                        stickToBottom.value = false;
                    }
                } else {
                    // Если мы оторваны от дна, прилипаем обратно только если докрутили в самый-самый низ
                    // (2px - поправка на дробные пиксели при масштабировании в браузере).
                    // Не прилипаем обратно, если мы только что автоматически остановили скролл на верху экрана.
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
                    if (scrollSaveTimer) clearTimeout(scrollSaveTimer);
                    scrollSaveTimer = setTimeout(() => saveCurrentScroll(activeId), 200);
                }
            });
        }
    };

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

    const lastRenderedSessionId = ref<string | null>(null);
    const lastMessageId = ref<string | null>(null);
    const lastMessageCount = ref(0);

    watch(() => chatStore.currentSessionId, async (newId, oldId) => {
        if (oldId && oldId !== newId && !isRestoring.value && !isTeleporting.value) {
            saveCurrentScroll(oldId);
        }

        stickToBottom.value = true;
        showScrollDownBtnInternal.value = false;

        await nextTick();
        setTimeout(() => handleScroll(), 50);
    });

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

    watch(() => chatStore.isGenerating, (isGen, oldIsGen) => {
        if (isGen) {
             hasAutoStoppedThisGeneration = false;
             
             // Если при начале генерации пользователь находится близко к низу (в пределах 150px),
             // принудительно фиксируем скролл внизу и прокручиваем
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
                    if (wasBottom) {
                         teleportToBottom();
                    } else {
                        let attempts = 0;
                        const fixOffset = () => {
                            attempts++;
                            virtualizer.value.scrollToOffset(oldScrollTop);
                            if (containerRef.value) containerRef.value.scrollTop = oldScrollTop;
                            if (attempts < 4) requestAnimationFrame(fixOffset);
                            else setTimeout(() => { 
                                isTeleporting.value = false; 
                                stickToBottom.value = isNearBottom();
                            }, 50);
                        };
                        requestAnimationFrame(fixOffset);
                    }
                });
            }
        }
    }, { immediate: true });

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

    onBeforeUnmount(() => {
        if (timerFrame) cancelAnimationFrame(timerFrame);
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
