import { ref, onUnmounted } from 'vue';

export function useResizable(
    direction: 'left' | 'right',
    onResize: (newWidth: number) => void,
    minWidth = 200,
    maxWidth = 600
) {
    const isDragging = ref(false);

    const startDrag = () => {
        // Отключаем на мобилках
        if (window.innerWidth < 768) return;

        isDragging.value = true;
        document.body.style.cursor = 'col-resize';
        document.body.style.userSelect = 'none';
        window.addEventListener('mousemove', onDrag);
        window.addEventListener('mouseup', stopDrag);
    };

    const onDrag = (e: MouseEvent) => {
        if (!isDragging.value) return;

        let newWidth = 0;

        if (direction === 'left') {
            newWidth = e.clientX;
        } else {
            // Для правой панели ширина = ширина окна - координата мыши
            newWidth = window.innerWidth - e.clientX;
        }

        // Ограничения
        const dynamicMaxWidth = Math.min(maxWidth, window.innerWidth / 2);

        if (newWidth < minWidth) newWidth = minWidth;
        if (newWidth > dynamicMaxWidth) newWidth = dynamicMaxWidth;

        onResize(newWidth);
    };

    const stopDrag = () => {
        isDragging.value = false;
        document.body.style.cursor = '';
        document.body.style.userSelect = '';
        window.removeEventListener('mousemove', onDrag);
        window.removeEventListener('mouseup', stopDrag);
    };

    onUnmounted(() => {
        stopDrag(); // Чистим слушатели при удалении компонента
    });

    return {
        isDragging,
        startDrag
    };
}