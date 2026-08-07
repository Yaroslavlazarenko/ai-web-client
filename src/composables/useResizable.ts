// useResizable — drag-to-resize for the left/right layout panels. Disabled below 768px
// (mobile uses toggles instead); computes the new width per direction (left = pointer x,
// right = viewport width − x), clamps to min/max and at most 50% of the viewport, and
// installs/removes global mouse handlers for the drag lifecycle.
import { ref, onUnmounted } from 'vue';

export function useResizable(
    direction: 'left' | 'right',
    onResize: (newWidth: number) => void,
    minWidth = 200,
    maxWidth = 600
) {
    const isDragging = ref(false);

    const startDrag = () => {
        // Disabled on mobile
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
            // For the right panel, width = window width - mouse X coordinate
            newWidth = window.innerWidth - e.clientX;
        }

        // Clamp to bounds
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
        stopDrag(); // Clean up listeners when the component is unmounted
    });

    return {
        isDragging,
        startDrag
    };
}