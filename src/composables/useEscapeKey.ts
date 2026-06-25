// useEscapeKey — register an Escape handler on a shared global stack so that only the
// top-most (last-registered, currently-enabled) handler fires per keypress, preventing
// multiple overlays from all closing at once. An optional reactive `condition` enables or
// disables the handler dynamically; it uses a capture-phase listener and auto-unregisters
// on unmount.
// src/composables/useEscapeKey.ts
import { onMounted, onUnmounted, watch } from 'vue';
import type { WatchSource } from 'vue';

// The stack holds handler functions in the order they were ACTIVATED
const escapeHandlersStack: (() => void)[] = [];
let isGlobalListenerAdded = false;

const handleGlobalEscape = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
        if (escapeHandlersStack.length > 0) {
            e.preventDefault();
            e.stopPropagation();
            // Invoke ONLY the topmost (most recently added) handler
            const handler = escapeHandlersStack[escapeHandlersStack.length - 1];
            handler();
        }
    }
};

export function useEscapeKey(onEscape: () => void, condition?: WatchSource<boolean>) {
    const add = () => {
        const idx = escapeHandlersStack.indexOf(onEscape);
        if (idx > -1) {
            // If it is already in the stack, move it to the top (so it takes priority)
            escapeHandlersStack.splice(idx, 1);
        }
        escapeHandlersStack.push(onEscape);

        if (!isGlobalListenerAdded) {
            window.addEventListener('keydown', handleGlobalEscape, { capture: true });
            isGlobalListenerAdded = true;
        }
    };

    const remove = () => {
        const idx = escapeHandlersStack.indexOf(onEscape);
        if (idx > -1) {
            escapeHandlersStack.splice(idx, 1);
        }
        if (escapeHandlersStack.length === 0 && isGlobalListenerAdded) {
            window.removeEventListener('keydown', handleGlobalEscape, { capture: true });
            isGlobalListenerAdded = false;
        }
    };

    if (condition !== undefined) {
        // If a condition is provided (e.g. () => props.isOpen), add to the stack only while open
        watch(condition, (isActive) => {
            if (isActive) add();
            else remove();
        }, { immediate: true });
    } else {
        // If there is no condition (as with the edit form), just add it on mount
        onMounted(add);
    }

    onUnmounted(remove);
}