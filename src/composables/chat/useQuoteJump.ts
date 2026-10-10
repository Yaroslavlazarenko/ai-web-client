// useQuoteJump — jump from a quote attachment back to the exact quoted place in the chat.
// Scrolls the virtualized list to the source message, opens its reasoning block if the
// quote came from there, restores the quoted range from the stored offsets (falling back
// to a text search — see utils/quoteAnchor.ts), centers it in view and highlights it
// briefly via the CSS Custom Highlight API (no DOM changes). Formulas cut by the
// selection are expanded to the whole formula and outlined. If the exact place can't be
// found, the whole message is flashed instead.
import { onMounted, onUnmounted, type Ref } from 'vue';
import { useChatStore } from '../../stores/chat';
import { useUIStore } from '../../stores/ui';
import type { Attachment } from '../../types/chat';
import { stripMarkdown } from '../../utils/textUtils';
import { resolveQuoteRange, expandRangeToFormulas, messageContainsQuote } from '../../utils/quoteAnchor';

const HIGHLIGHT_NAME = 'quote-jump';
const HIGHLIGHT_MS = 2500;

/** Resolve on the first truthy `fn()` result, checked every frame, or null on timeout. */
function waitFor<T>(fn: () => T | null | undefined, timeoutMs = 1500): Promise<T | null> {
    return new Promise(resolve => {
        const t0 = performance.now();
        const tick = () => {
            const value = fn();
            if (value) return resolve(value);
            if (performance.now() - t0 > timeoutMs) return resolve(null);
            requestAnimationFrame(tick);
        };
        tick();
    });
}

const nextFrame = () => new Promise<void>(r => requestAnimationFrame(() => r()));

export function useQuoteJump(
    containerRef: Ref<HTMLElement | null>,
    teleportToIndex: (index: number, align?: 'start' | 'end') => void
) {
    const chat = useChatStore();
    const ui = useUIStore();
    let clearTimer: ReturnType<typeof setTimeout> | null = null;
    let outlined: Element[] = [];

    /** Which message (and part) the quote came from: the stored source, or — for quotes
     *  made before sources were recorded — the newest message containing its text. */
    const locateSource = (att: Attachment): { index: number; part: 'text' | 'thought' } | null => {
        const src = att.quoteSource;
        if (src) {
            const index = chat.messages.findIndex(m => m.id === src.messageId);
            if (index !== -1) return { index, part: src.part };
        }
        for (let i = chat.messages.length - 1; i >= 0; i--) {
            const m = chat.messages[i];
            if (m.attachments?.some(a => a.id === att.id)) continue; // the message carrying the quote
            if (m.text && messageContainsQuote(stripMarkdown(m.text), att.content)) return { index: i, part: 'text' };
            if (m.thought && messageContainsQuote(stripMarkdown(m.thought), att.content)) return { index: i, part: 'thought' };
        }
        return null;
    };

    const clearHighlight = () => {
        if (clearTimer) clearTimeout(clearTimer);
        clearTimer = null;
        (CSS as any).highlights?.delete(HIGHLIGHT_NAME);
        outlined.forEach(el => el.classList.remove('quote-jump-formula'));
        outlined = [];
    };

    const flashMessage = (wrapper: HTMLElement) => {
        wrapper.classList.add('search-highlight');
        setTimeout(() => wrapper.classList.remove('search-highlight'), 2000);
    };

    /** Scroll the chat so the range sits in the middle (or near the top if it's tall). */
    const scrollRangeIntoView = (range: Range) => {
        const container = containerRef.value;
        if (!container) return;
        const r = range.getBoundingClientRect();
        if (!r.width && !r.height) return;
        const c = container.getBoundingClientRect();
        const delta = r.height > c.height * 0.7
            ? r.top - c.top - 96
            : r.top - c.top - (c.height - r.height) / 2;
        container.scrollTop += delta;
    };

    const jumpToQuote = async (att: Attachment) => {
        const found = locateSource(att);
        if (!found) {
            ui.showError("Couldn't find the quoted text in this chat.");
            return;
        }
        const messageId = chat.messages[found.index].id;
        clearHighlight();
        teleportToIndex(found.index, 'start');

        const wrapper = await waitFor(() =>
            containerRef.value?.querySelector<HTMLElement>(`[data-message-id="${CSS.escape(messageId)}"]`));
        if (!wrapper) return;

        let root: HTMLElement | null;
        if (found.part === 'thought') {
            // Open the collapsed reasoning block; ThoughtBlock renders its content on `toggle`
            const details = wrapper.querySelector<HTMLDetailsElement>('.thought-block > details');
            if (details && !details.open) details.open = true;
            root = await waitFor(() => {
                const el = wrapper.querySelector<HTMLElement>('.thought-content');
                return el?.textContent?.trim() ? el : null;
            });
            // ThoughtBlock wraps long code blocks ~50ms after rendering (moving nodes,
            // which would collapse a Range built before that) — let it finish first
            await new Promise(r => setTimeout(r, 120));
        } else {
            root = wrapper.querySelector<HTMLElement>('.message-text-content');
        }
        await nextFrame();

        const range = root ? resolveQuoteRange(root, att.quoteSource, att.content) : null;
        if (!range) {
            wrapper.scrollIntoView({ block: 'start' });
            flashMessage(wrapper);
            return;
        }

        // A collapsed long code block would hide the target — expand it first
        const startEl = range.startContainer.parentElement;
        const collapsedCode = startEl?.closest('.code-scroll-container.collapsed');
        collapsedCode?.parentElement?.querySelector<HTMLButtonElement>('.code-expand-btn')?.click();

        const formulas = expandRangeToFormulas(range);

        // Re-center over a few frames: the virtualizer re-measures rows after the teleport
        scrollRangeIntoView(range);
        await nextFrame();
        scrollRangeIntoView(range);
        setTimeout(() => scrollRangeIntoView(range), 200);

        const highlights = (CSS as any).highlights;
        const HighlightCtor = (window as any).Highlight;
        if (highlights && HighlightCtor) {
            highlights.set(HIGHLIGHT_NAME, new HighlightCtor(range));
        } else {
            flashMessage(wrapper);
        }
        formulas.forEach(f => f.classList.add('quote-jump-formula'));
        outlined = formulas;
        clearTimer = setTimeout(clearHighlight, HIGHLIGHT_MS);
    };

    // Quote cards (FilePreview) request a jump via a window event, like `add-quote`
    const onJumpRequest = (e: Event) => {
        const att = (e as CustomEvent<Attachment>).detail;
        if (att?.type === 'quote') jumpToQuote(att);
    };

    onMounted(() => window.addEventListener('jump-to-quote', onJumpRequest));
    onUnmounted(() => {
        window.removeEventListener('jump-to-quote', onJumpRequest);
        clearHighlight();
    });

    return { jumpToQuote };
}
