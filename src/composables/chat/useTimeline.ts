// useTimeline — track which message is currently in view for the timeline mini-map
// and provide jump-to navigation between user messages. Bottom-sticks within ~10px
// (the last message stays active when scrolled to the bottom) and handles the
// actively-generating message via its DOM marker. Backed by the @tanstack/vue-virtual
// virtualizer and the chat store.
// src/composables/chat/useTimeline.ts
import { ref, type Ref } from 'vue';

export function useTimeline(
    containerRef: Ref<HTMLDivElement | null>,
    virtualizer: Ref<any>,
    chatStore: any,
    isTeleporting: Ref<boolean> // Freeze flag (suppresses scroll handling during a jump)
) {
    const activeMessageIndex = ref(0);
    const previewIndex = ref<number | null>(null);

    const updateActiveMessageIndex = () => {
        if (!containerRef.value || chatStore.messages.length === 0) return;

        const scrollTop = containerRef.value.scrollTop;
        const clientHeight = containerRef.value.clientHeight;
        const scrollHeight = containerRef.value.scrollHeight;

        // 1. If scrolled all the way to the bottom (within a 0.625rem tolerance),
        // the active message is strictly the last one
        if (Math.ceil(scrollTop + clientHeight) >= scrollHeight - 10) {
            activeMessageIndex.value = chatStore.messages.length - 1;
            return;
        }

        // 2. Find the first message actually visible from the top
        // (offset 0.625rem from the very top to avoid padding-related glitches)
        const targetY = scrollTop + 10;

        const items = virtualizer.value.getVirtualItems();
        let foundIndex = -1;

        for (const item of items) {
            // Take the first item whose bottom edge is below targetY
            // This fixes the "short messages" problem once and for all
            if (item.end > targetY) {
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

    // TELEPORT: instant jump to a message
    const handleTimelineScroll = (idx: number) => {
        previewIndex.value = null;
        activeMessageIndex.value = idx;

        isTeleporting.value = true;

        // First jump
        virtualizer.value.scrollToIndex(idx, { align: 'start', behavior: 'auto' });

        // Follow-up jump to correct for layout shifts after virtualization settles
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
        if (chatStore.messages.length === 0) return;

        // Find the previous user message
        for (let i = activeMessageIndex.value - 1; i >= 0; i--) {
            if (chatStore.messages[i].role === 'user') {
                handleTimelineScroll(i);
                return;
            }
        }

        // If there is no user message above but we are not at the very first message, jump to the top
        if (activeMessageIndex.value > 0) {
            handleTimelineScroll(0);
        }
    };

    const handleScrollToNext = () => {
        handleTimelinePreviewEnd();
        if (chatStore.messages.length === 0) return;

        // Find the next user message
        for (let i = activeMessageIndex.value + 1; i < chatStore.messages.length; i++) {
            if (chatStore.messages[i].role === 'user') {
                handleTimelineScroll(i);
                return;
            }
        }

        // If there is nothing below, jump to the very bottom
        if (activeMessageIndex.value < chatStore.messages.length - 1) {
            handleTimelineScroll(chatStore.messages.length - 1);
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