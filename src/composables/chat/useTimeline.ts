// src/composables/chat/useTimeline.ts
import { ref, type Ref } from 'vue';

export function useTimeline(
    containerRef: Ref<HTMLDivElement | null>,
    virtualizer: Ref<any>,
    chatStore: any,
    isTeleporting: Ref<boolean> // Флаг заморозки
) {
    const activeMessageIndex = ref(0);
    const previewIndex = ref<number | null>(null);

    const updateActiveMessageIndex = () => {
        if (!containerRef.value || chatStore.messages.length === 0) return;

        const scrollTop = containerRef.value.scrollTop;
        const clientHeight = containerRef.value.clientHeight;
        const scrollHeight = containerRef.value.scrollHeight;

        // 1. Если скролл уперся в самый низ (с погрешностью 0.625rem),
        // активно строго последнее сообщение
        if (Math.ceil(scrollTop + clientHeight) >= scrollHeight - 10) {
            activeMessageIndex.value = chatStore.messages.length - 1;
            return;
        }

        // 2. Ищем первое сообщение, которое реально видно сверху
        // (отступаем 0.625rem от самого верха, чтобы исключить баги с padding)
        const targetY = scrollTop + 10;

        const items = virtualizer.value.getVirtualItems();
        let foundIndex = -1;

        for (const item of items) {
            // Берем первый же элемент, нижняя граница которого ниже targetY
            // Это решает проблему "коротких" сообщений раз и навсегда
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

    // ТЕЛЕПОРТАЦИЯ: Мгновенный прыжок
    const handleTimelineScroll = (idx: number) => {
        previewIndex.value = null;
        activeMessageIndex.value = idx;

        isTeleporting.value = true;

        // Первый прыжок
        virtualizer.value.scrollToIndex(idx, { align: 'start', behavior: 'auto' });

        // Контрольный выстрел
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

        // Ищем предыдущее сообщение пользователя
        for (let i = activeMessageIndex.value - 1; i >= 0; i--) {
            if (chatStore.messages[i].role === 'user') {
                handleTimelineScroll(i);
                return;
            }
        }

        // Если выше ничего нет, но мы еще не на самом первом сообщении - прыгаем в топ
        if (activeMessageIndex.value > 0) {
            handleTimelineScroll(0);
        }
    };

    const handleScrollToNext = () => {
        handleTimelinePreviewEnd();
        if (chatStore.messages.length === 0) return;

        // Ищем следующее сообщение пользователя
        for (let i = activeMessageIndex.value + 1; i < chatStore.messages.length; i++) {
            if (chatStore.messages[i].role === 'user') {
                handleTimelineScroll(i);
                return;
            }
        }

        // Если ниже ничего нет, прыгаем в самый низ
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