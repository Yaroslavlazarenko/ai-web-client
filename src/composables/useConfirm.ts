// useConfirm — the two-tap confirmation pattern: the first trigger(id, cb) arms the
// control ("confirm?"), and a second tap within the timeout runs the action. Id-keyed so
// multiple confirm buttons coexist; auto-resets after ~3s to avoid stale confirmations.
// src/composables/useConfirm.ts
import { ref } from 'vue';

export function useConfirm(timeoutMs = 3000) {
    const confirmingId = ref<string | number | null>(null);
    let timeoutTimer: ReturnType<typeof setTimeout> | null = null;

    const trigger = (id: string | number, actionCallback: () => void) => {
        if (confirmingId.value === id) {
            actionCallback();
            confirmingId.value = null;
            if (timeoutTimer) clearTimeout(timeoutTimer);
        } else {
            confirmingId.value = id;
            if (timeoutTimer) clearTimeout(timeoutTimer);
            timeoutTimer = setTimeout(() => { confirmingId.value = null; }, timeoutMs);
        }
    };

    return { confirmingId, trigger };
}