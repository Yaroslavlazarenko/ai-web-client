// src/utils/lazyOverlay.ts
//
// Overlays (modals, floating windows) are used rarely but add up to a lot of code. This
// wraps one so that its chunk is loaded and mounted the first time `isNeeded` turns true;
// from then on it stays mounted and behaves as if it had always been there.
// An overlay therefore may be mounted already open: its "on open" watchers must be immediate.
import { defineAsyncComponent, defineComponent, h, ref, watch, type Component } from 'vue';

export function lazyOverlay(loader: () => Promise<{ default: Component }>, isNeeded: () => boolean) {
    const Overlay = defineAsyncComponent({
        loader: loader as () => Promise<any>,
        onError: (_error, retry, fail, attempts) => (attempts < 3 ? setTimeout(retry, 300 * attempts) : fail())
    });
    return defineComponent({
        name: 'LazyOverlay',
        setup() {
            const wasNeeded = ref(false);
            watch(isNeeded, needed => { if (needed) wasNeeded.value = true; }, { immediate: true });
            return () => (wasNeeded.value ? h(Overlay) : null);
        }
    });
}
