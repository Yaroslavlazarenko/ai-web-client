// useClipboard — copy text to the clipboard with a transient "copied" state for visual
// feedback. Tracks which item id was copied (for use in lists) and resets after a
// configurable timeout (default ~2s).
// src/composables/useClipboard.ts
import { ref } from 'vue';

export function useClipboard(timeoutMs = 2000) {
    // Basic flag for simple buttons
    const isCopied = ref(false);
    // Flag holding an ID for lists (to know which specific item was copied)
    const copiedId = ref<string | null>(null);

    const copy = async (text: string, id: string | null = null) => {
        try {
            await navigator.clipboard.writeText(text);

            isCopied.value = true;
            if (id !== null) copiedId.value = id;

            setTimeout(() => {
                isCopied.value = false;
                if (id !== null && copiedId.value === id) {
                    copiedId.value = null;
                }
            }, timeoutMs);

            return true;
        } catch (err) {
            console.error('Failed to copy to clipboard:', err);
            return false;
        }
    };

    return { isCopied, copiedId, copy };
}