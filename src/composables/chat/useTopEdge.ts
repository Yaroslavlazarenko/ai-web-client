// useTopEdge — mark the messages at the top of the chat with `data-at-top`.
// Only there can an avatar, a code header or the action buttons stick. Every sticky element
// gets a layer of its own, and so does everything the browser draws over it: with all of them
// sticky, a chat with much code spends more time on layers than on anything else.
import { onMounted, onUnmounted, type Ref } from 'vue';

const observers = new WeakMap<Element, IntersectionObserver>();

function observerFor(chatWindow: Element): IntersectionObserver {
    let observer = observers.get(chatWindow);
    if (!observer) {
        observer = new IntersectionObserver(entries => {
            for (const { target, isIntersecting } of entries) target.toggleAttribute('data-at-top', isIntersecting);
        }, {
            root: chatWindow,
            // The upper 40%, so that a message is marked well before it reaches the edge
            rootMargin: '0px 0px -60% 0px'
        });
        observers.set(chatWindow, observer);
    }
    return observer;
}

export function useTopEdge(messageRef: Ref<HTMLElement | null>) {
    let observer: IntersectionObserver | null = null;
    let message: HTMLElement | null = null;

    onMounted(() => {
        message = messageRef.value;
        const chatWindow = message?.closest('.chat-window');
        if (!message || !chatWindow) return; // a preview, which does not scroll
        observer = observerFor(chatWindow);
        observer.observe(message);
    });

    onUnmounted(() => {
        if (message) observer?.unobserve(message);
    });
}
