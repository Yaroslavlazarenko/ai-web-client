import type { Directive } from 'vue';

// Глобальный синглтон для высокой производительности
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