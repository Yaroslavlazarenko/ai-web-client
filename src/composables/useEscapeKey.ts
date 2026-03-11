// src/composables/useEscapeKey.ts
import { onMounted, onUnmounted, watch } from 'vue';
import type { WatchSource } from 'vue';

// Стек хранит функции-обработчики в порядке их АКТИВАЦИИ
const escapeHandlersStack: (() => void)[] = [];
let isGlobalListenerAdded = false;

const handleGlobalEscape = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
        if (escapeHandlersStack.length > 0) {
            e.preventDefault();
            e.stopPropagation();
            // Вызываем ТОЛЬКО самый верхний (последний добавленный) обработчик
            const handler = escapeHandlersStack[escapeHandlersStack.length - 1];
            handler();
        }
    }
};

export function useEscapeKey(onEscape: () => void, condition?: WatchSource<boolean>) {
    const add = () => {
        const idx = escapeHandlersStack.indexOf(onEscape);
        if (idx > -1) {
            // Если уже есть в стеке, вытаскиваем на самый верх (чтобы он стал приоритетным)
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
        // Если передано условие (например () => props.isOpen), добавляем в стек только когда открыто
        watch(condition, (isActive) => {
            if (isActive) add();
            else remove();
        }, { immediate: true });
    } else {
        // Если условия нет (как у формы редактирования), просто добавляем при создании
        onMounted(add);
    }

    onUnmounted(remove);
}