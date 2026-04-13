// src/composables/useZoomPan.ts
import { ref, computed, watch, onUnmounted } from 'vue';

export function useZoomPan(getIsActive: () => boolean) {
    const scale = ref(1);
    const translateX = ref(0);
    const translateY = ref(0);
    const isDragging = ref(false);

    let startX = 0;
    let startY = 0;

    const reset = () => {
        scale.value = 1;
        translateX.value = 0;
        translateY.value = 0;
        isDragging.value = false;
    };

    const handleWheel = (e: WheelEvent) => {
        if (!getIsActive() || (!e.ctrlKey && !e.metaKey)) return;

        e.preventDefault();
        e.stopPropagation();

        const zoomFactor = 0.15;
        const direction = e.deltaY < 0 ? 1 : -1;

        let newScale = scale.value * (1 + direction * zoomFactor);

        // Если юзер крутит колесико вниз и масштаб приближается к 1x, "примагничиваем" его
        if (direction === -1 && newScale <= 1.1) {
            newScale = 1;
        }

        // Ограничиваем: отдалять меньше 1x (исходного размера) нельзя, максимум - 15x
        newScale = Math.min(Math.max(newScale, 1), 15);

        // Как только достигли исходного масштаба — жестко центрируем картинку
        if (newScale === 1) {
            translateX.value = 0;
            translateY.value = 0;
            scale.value = 1;
            return;
        }

        // Логика математического зума "в курсор мыши"
        const ratio = newScale / scale.value;
        const target = e.currentTarget as HTMLElement;

        let centerX, centerY;
        if (target && target.getBoundingClientRect) {
            const rect = target.getBoundingClientRect();
            centerX = rect.left + rect.width / 2;
            centerY = rect.top + rect.height / 2;
        } else {
            centerX = window.innerWidth / 2;
            centerY = window.innerHeight / 2;
        }

        const mouseX = e.clientX - centerX;
        const mouseY = e.clientY - centerY;

        translateX.value = mouseX - (mouseX - translateX.value) * ratio;
        translateY.value = mouseY - (mouseY - translateY.value) * ratio;
        scale.value = newScale;
    };

    const startDrag = (e: MouseEvent) => {
        // Блокируем перетаскивание картинки, если она 1x (без зума) — она и так по центру
        if (scale.value <= 1) return;

        isDragging.value = true;
        startX = e.clientX - translateX.value;
        startY = e.clientY - translateY.value;
    };

    const onDrag = (e: MouseEvent) => {
        if (!isDragging.value) return;
        translateX.value = e.clientX - startX;
        translateY.value = e.clientY - startY;
    };

    const stopDrag = () => {
        isDragging.value = false;
    };

    const transformStyle = computed(() => ({
        transform: `translate(${translateX.value}px, ${translateY.value}px) scale(${scale.value})`,
        // Если мы перетаскиваем мышью, анимация выключается для мгновенной реакции.
        // А вот при зуме колесиком работает плавный переход в 0.1 секунды
        transition: isDragging.value ? 'none' : 'transform 0.1s ease-out'
    }));

    const globalWheelHandler = (e: WheelEvent) => {
        if (getIsActive() && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
        }
    };

    watch(getIsActive, (isActive) => {
        if (isActive) {
            window.addEventListener('wheel', globalWheelHandler, { passive: false });
        } else {
            window.removeEventListener('wheel', globalWheelHandler);
            reset();
        }
    }, { immediate: true });

    onUnmounted(() => {
        window.removeEventListener('wheel', globalWheelHandler);
    });

    return {
        scale, translateX, translateY, isDragging,
        handleWheel, startDrag, onDrag, stopDrag, reset, transformStyle
    };
}