import { ref, type Ref } from 'vue';

export function useTimeline(
    containerRef: Ref<HTMLDivElement | null>,
    virtualizer: Ref<any>,
    chatStore: any,
    isAutoScrolling: Ref<boolean>,
    isPinningAvatar: Ref<boolean>
) {
    const activeMessageIndex = ref(0);
    const isTimelineScrolling = ref(false);
    let timelineScrollTimer: ReturnType<typeof setTimeout> | null = null;

    const previewOriginalScroll = ref<number | null>(null);
    const isTimelinePreviewing = ref(false);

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
        if (!containerRef.value) return;

        if (previewOriginalScroll.value === null) {
            previewOriginalScroll.value = containerRef.value.scrollTop;
        }

        isTimelinePreviewing.value = true;
        isAutoScrolling.value = false;
        isPinningAvatar.value = false;

        virtualizer.value.scrollToIndex(idx, { align: 'start', behavior: 'auto' });
    };

    const handleTimelinePreviewEnd = () => {
        if (!isTimelinePreviewing.value) return;

        if (previewOriginalScroll.value !== null && containerRef.value) {
            containerRef.value.scrollTo({ top: previewOriginalScroll.value, behavior: 'auto' });
        }

        isTimelinePreviewing.value = false;
        previewOriginalScroll.value = null;
        updateActiveMessageIndex();
    };

    const handleTimelineScroll = (idx: number) => {
        isTimelinePreviewing.value = false;
        previewOriginalScroll.value = null;

        isAutoScrolling.value = false;
        isPinningAvatar.value = false;

        activeMessageIndex.value = idx;
        isTimelineScrolling.value = true;

        // ИСПРАВЛЕНО: Меняем smooth на auto
        virtualizer.value.scrollToIndex(idx, { align: 'start', behavior: 'auto' });

        if (timelineScrollTimer) clearTimeout(timelineScrollTimer);
        timelineScrollTimer = setTimeout(() => {
            isTimelineScrolling.value = false;
            updateActiveMessageIndex();
        }, 800);
    };

    const handleScrollToPrev = () => {
        isTimelinePreviewing.value = false;
        previewOriginalScroll.value = null;

        for (let i = activeMessageIndex.value - 1; i >= 0; i--) {
            if (chatStore.messages[i].role === 'user') {
                handleTimelineScroll(i);
                return;
            }
        }
    };

    const handleScrollToNext = () => {
        isTimelinePreviewing.value = false;
        previewOriginalScroll.value = null;

        for (let i = activeMessageIndex.value + 1; i < chatStore.messages.length; i++) {
            if (chatStore.messages[i].role === 'user') {
                handleTimelineScroll(i);
                return;
            }
        }
    };

    return {
        activeMessageIndex,
        isTimelineScrolling,
        isTimelinePreviewing,
        updateActiveMessageIndex,
        handleTimelinePreview,
        handleTimelinePreviewEnd,
        handleTimelineScroll,
        handleScrollToPrev,
        handleScrollToNext
    };
}