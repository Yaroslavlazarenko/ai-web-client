import { ref, type Ref } from 'vue';

export function useTimeline(
    containerRef: Ref<HTMLDivElement | null>,
    virtualizer: Ref<any>,
    chatStore: any,
    isTeleporting: Ref<boolean> // <--- Флаг заморозки
) {
    const activeMessageIndex = ref(0);
    const previewIndex = ref<number | null>(null);

    const updateActiveMessageIndex = () => {
        if (!containerRef.value || chatStore.messages.length === 0) return;

        const scrollTop = containerRef.value.scrollTop;
        const clientHeight = containerRef.value.clientHeight;
        const targetY = scrollTop + (clientHeight * 0.3);

        const items = virtualizer.value.getVirtualItems();
        let foundIndex = -1;

        for (const item of items) {
            if (item.start <= targetY && item.end > targetY) {
                foundIndex = item.index;
                break;
            }
        }

        if (chatStore.isGenerating && chatStore.messages.length > 0) {
            const activeEl = document.querySelector('.active-generation-item') as HTMLElement;
            if (activeEl) {
                const elTop = activeEl.offsetTop;
                const elBottom = elTop + activeEl.offsetHeight;
                if (elTop <= targetY && elBottom > targetY) {
                    foundIndex = chatStore.messages.length - 1;
                }
            }
        }

        if (foundIndex !== -1) {
            activeMessageIndex.value = foundIndex;
        }
    };

    const handleTimelinePreview = (idx: number) => {
        previewIndex.value = idx;
    };

    const handleTimelinePreviewEnd = () => {
        previewIndex.value = null;
    };

    // ТЕЛЕПОРТАЦИЯ: Мгновенный прыжок без прогрузки промежуточных элементов
    const handleTimelineScroll = (idx: number) => {
        previewIndex.value = null;
        activeMessageIndex.value = idx;

        isTeleporting.value = true;

        // Первый прыжок (черновой, чтобы браузер понял примерную зону)
        virtualizer.value.scrollToIndex(idx, { align: 'start', behavior: 'auto' });

        // Ждем отрисовки DOM, затем делаем точный контрольный выстрел
        requestAnimationFrame(() => {
            virtualizer.value.scrollToIndex(idx, { align: 'start', behavior: 'auto' });

            setTimeout(() => {
                isTeleporting.value = false;
                updateActiveMessageIndex();
            }, 150);
        });
    };

    const handleScrollToPrev = () => {
        handleTimelinePreviewEnd();
        for (let i = activeMessageIndex.value - 1; i >= 0; i--) {
            if (chatStore.messages[i].role === 'user') {
                handleTimelineScroll(i);
                return;
            }
        }
    };

    const handleScrollToNext = () => {
        handleTimelinePreviewEnd();
        for (let i = activeMessageIndex.value + 1; i < chatStore.messages.length; i++) {
            if (chatStore.messages[i].role === 'user') {
                handleTimelineScroll(i);
                return;
            }
        }
    };

    return {
        activeMessageIndex,
        previewIndex,
        updateActiveMessageIndex,
        handleTimelinePreview,
        handleTimelinePreviewEnd,
        handleTimelineScroll,
        handleScrollToPrev,
        handleScrollToNext
    };
}