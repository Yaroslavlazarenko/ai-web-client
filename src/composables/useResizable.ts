// useResizable — drag-to-resize for the left/right layout panels. Disabled below 768px
// (mobile uses toggles instead); computes the new width per direction (left = pointer x,
// right = viewport width − x), clamps to min/max and at most 50% of the viewport, and
// installs/removes global mouse handlers for the drag lifecycle.
import { ref, onUnmounted } from 'vue';
import { startResize, resizePanel, endResize } from './usePanelMotion';

export function useResizable(
    direction: 'left' | 'right',
    onResize: (newWidth: number) => void,
    minWidth = 200,
    maxWidth = 600
) {
    const isDragging = ref(false);

    // Lies over the page while dragging: it holds the cursor and keeps the parts below from
    // reacting. Styles on <body> would be inherited, which restyles the whole page.
    let cover: HTMLElement | null = null;

    const startDrag = (e?: MouseEvent) => {
        // Disabled on mobile
        if (window.innerWidth < 768) return;

        isDragging.value = true;
        startResize(direction);
        e?.preventDefault(); // no text selection
        cover = document.createElement('div');
        cover.style.cssText = 'position: fixed; inset: 0; z-index: 99999; cursor: col-resize;';
        document.body.appendChild(cover);
        window.addEventListener('mousemove', onDrag);
        window.addEventListener('mouseup', stopDrag);
    };

    // The mouse reports more often than the screen shows frames, and every new width lays the
    // chat out again: use only the last position before each frame
    let lastEvent: MouseEvent | null = null;
    let frame = 0;

    const onDrag = (e: MouseEvent) => {
        lastEvent = e;
        if (!frame) frame = requestAnimationFrame(applyDrag);
    };

    const applyDrag = () => {
        frame = 0;
        const e = lastEvent;
        lastEvent = null;
        if (!e || !isDragging.value) return;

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
        resizePanel(direction, newWidth);
    };

    const stopDrag = () => {
        cancelAnimationFrame(frame);
        applyDrag();
        if (isDragging.value) endResize();
        isDragging.value = false;
        cover?.remove();
        cover = null;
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