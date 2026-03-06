import { onMounted, onUnmounted } from 'vue';

export function useEscapeKey(onEscape: () => void) {
    const handleGlobalEscape = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            onEscape();
        }
    };

    onMounted(() => {
        window.addEventListener('keydown', handleGlobalEscape, { capture: true });
    });

    onUnmounted(() => {
        window.removeEventListener('keydown', handleGlobalEscape, { capture: true });
    });
}