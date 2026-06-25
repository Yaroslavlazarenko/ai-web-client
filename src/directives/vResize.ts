// vResize — a `v-resize="onResize"` directive that invokes the bound callback
// whenever the element's size changes. A single shared ResizeObserver watches every
// directive-bound element (cheaper than one observer per element), and per-element
// callbacks live in a WeakMap so they're garbage-collected with the element.
// Registered globally in main.ts.
import type { Directive } from 'vue';

// Global singleton (shared ResizeObserver) for better performance
const callbacks = new WeakMap<Element, () => void>();
let observer: ResizeObserver | null = null;

export const vResize: Directive = {
    mounted(el: Element, binding) {
        if (!observer) {
            observer = new ResizeObserver((entries) => {
                entries.forEach(entry => {
                    const cb = callbacks.get(entry.target);
                    if (cb) cb();
                });
            });
        }
        callbacks.set(el, binding.value);
        observer.observe(el);
    },
    unmounted(el: Element) {
        callbacks.delete(el);
        if (observer) {
            observer.unobserve(el);
        }
    }
};