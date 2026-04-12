// src/composables/useClipboard.ts
import { ref } from 'vue';

export function useClipboard(timeoutMs = 2000) {
    // Базовый флаг для простых кнопок
    const isCopied = ref(false);
    // Флаг с ID для списков (чтобы понимать, какой именно элемент скопирован)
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