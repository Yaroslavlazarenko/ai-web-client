// src/utils/quoteAnchor.ts
//
// Anchors a quote to its exact place in a rendered message, so clicking the quote can
// jump back there. A position is stored as character offsets into the message's
// "content text": the concatenated text nodes of one content root (the main answer
// `.message-text-content` or the reasoning `.thought-content`), skipping text that is
// not stable content — KaTeX's hidden MathML copy and UI controls (copy / expand buttons
// whose labels change at runtime). Because the same Markdown always renders the same DOM,
// offsets survive formulas, tables and code, where plain text matching would fail.

import type { QuoteSource } from '../types/chat';

const ROOT_SELECTOR = '.message-text-content, .thought-content';
const SKIP_SELECTOR = '.katex-mathml, button, .code-fade-overlay';

/** Content text nodes of a root, in document order. */
function getTextNodes(root: HTMLElement): Text[] {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
        acceptNode: (node) =>
            node.parentElement?.closest(SKIP_SELECTOR) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT
    });
    const nodes: Text[] = [];
    let n: Node | null;
    while ((n = walker.nextNode())) nodes.push(n as Text);
    return nodes;
}

export function getContentText(root: HTMLElement): string {
    return getTextNodes(root).map(n => n.data).join('');
}

/** Convert a DOM boundary point into a content-text offset within `root`. */
function pointToOffset(root: HTMLElement, container: Node, offset: number): number {
    const before = document.createRange();
    before.setStart(root, 0);
    before.setEnd(container, offset);
    let count = 0;
    for (const node of getTextNodes(root)) {
        if (node === container) return count + offset;
        // Whole node lies before the point → count it fully, otherwise we're past it
        if (before.comparePoint(node, node.length) === 0) count += node.length;
        else if (before.comparePoint(node, 0) !== 0) break;
    }
    return count;
}

/** Build a DOM range for content-text offsets [start, end) within `root`. */
function offsetsToRange(root: HTMLElement, start: number, end: number): Range | null {
    const range = document.createRange();
    let acc = 0;
    let startSet = false;
    for (const node of getTextNodes(root)) {
        const len = node.length;
        if (!startSet && start <= acc + len) {
            range.setStart(node, Math.max(0, start - acc));
            startSet = true;
        }
        if (startSet && end <= acc + len) {
            range.setEnd(node, Math.max(0, end - acc));
            return range;
        }
        acc += len;
    }
    return null;
}

/** Describe where a selection range sits: which message, which part, which offsets.
 *  Returns null when the selection isn't inside a message's content. */
export function captureQuoteSource(range: Range): QuoteSource | null {
    const elementOf = (node: Node) => (node.nodeType === Node.ELEMENT_NODE ? node as Element : node.parentElement);
    const root = (elementOf(range.startContainer)?.closest(ROOT_SELECTOR)
        || elementOf(range.endContainer)?.closest(ROOT_SELECTOR)) as HTMLElement | null;
    const wrapper = root?.closest('[data-message-id]');
    const messageId = wrapper?.getAttribute('data-message-id');
    if (!root || !messageId || messageId.startsWith('preview-')) return null;

    const text = getContentText(root);
    const start = root.contains(range.startContainer) ? pointToOffset(root, range.startContainer, range.startOffset) : 0;
    const end = root.contains(range.endContainer) ? pointToOffset(root, range.endContainer, range.endOffset) : text.length;
    if (end <= start || !text.slice(start, end).trim()) return null;

    return {
        messageId,
        part: root.classList.contains('thought-content') ? 'thought' : 'text',
        start,
        end,
        text: text.slice(start, end)
    };
}

const normalize = (s: string) => s.replace(/\s+/g, ' ').trim().toLowerCase();

/** Find `needle` in `root`'s content text ignoring whitespace differences and case. */
function findByText(root: HTMLElement, needle: string): Range | null {
    const text = getContentText(root);
    // Normalized copy of the text plus a map back to original indices
    let norm = '';
    const map: number[] = [];
    let prevSpace = true;
    for (let i = 0; i < text.length; i++) {
        const isSpace = /\s/.test(text[i]);
        if (isSpace && prevSpace) continue;
        norm += isSpace ? ' ' : text[i].toLowerCase();
        map.push(i);
        prevSpace = isSpace;
    }
    const target = normalize(needle);
    if (!target) return null;
    // Whole quote first; then just its beginning (formatting may differ further in)
    for (const probe of [target, target.slice(0, 40)]) {
        const at = norm.indexOf(probe);
        if (at !== -1) {
            const endIdx = map[Math.min(at + probe.length, map.length) - 1] + 1;
            return offsetsToRange(root, map[at], endIdx);
        }
    }
    return null;
}

/** Locate the quoted fragment in a rendered content root. Uses the stored offsets when
 *  they still point at the same text, otherwise falls back to a text search. */
export function resolveQuoteRange(root: HTMLElement, source: QuoteSource | undefined, quoteText: string): Range | null {
    if (source) {
        const text = getContentText(root);
        if (text.slice(source.start, source.end) === source.text) {
            const range = offsetsToRange(root, source.start, source.end);
            if (range) return range;
        }
        const bySourceText = findByText(root, source.text);
        if (bySourceText) return bySourceText;
    }
    return findByText(root, quoteText);
}

/** Grow the range so it never cuts a formula in half; returns the formulas it covers. */
export function expandRangeToFormulas(range: Range): Element[] {
    const elementOf = (node: Node) => (node.nodeType === Node.ELEMENT_NODE ? node as Element : node.parentElement);
    const startFormula = elementOf(range.startContainer)?.closest('.katex');
    const endFormula = elementOf(range.endContainer)?.closest('.katex');
    if (startFormula) range.setStartBefore(startFormula);
    if (endFormula) range.setEndAfter(endFormula);

    const container = elementOf(range.commonAncestorContainer);
    const formulas = container ? Array.from(container.querySelectorAll('.katex')) : [];
    if (startFormula && !formulas.includes(startFormula)) formulas.push(startFormula);
    return formulas.filter(f => range.intersectsNode(f));
}

/** Does this stored quote text plausibly come from the given message text? (Used for
 *  quotes without a stored source.) */
export function messageContainsQuote(messageText: string, quoteText: string): boolean {
    const probe = normalize(quoteText).slice(0, 40);
    return !!probe && normalize(messageText).includes(probe);
}
