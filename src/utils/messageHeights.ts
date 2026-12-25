// src/utils/messageHeights.ts
//
// Row heights for the virtualized message list. Real heights are remembered per message
// (they survive switching chats and leaving the chat route), and a message that was never
// on screen gets an estimate from its content. The closer the estimate, the less the list
// has to correct itself while it opens or scrolls.
import type { Message } from '../types/chat';

const MAX_ENTRIES = 5000;
const measured = new Map<string, number>();
let measuredWidth = 0;

/** Remember the real height of a message row at the given list width. */
export function rememberHeight(id: string, height: number, width: number) {
    // Heights measured at another width are worthless: text wraps differently
    if (Math.abs(width - measuredWidth) > 1) {
        measured.clear();
        measuredWidth = width;
    }
    measured.delete(id);
    measured.set(id, height);
    if (measured.size > MAX_ENTRIES) measured.delete(measured.keys().next().value as string);
}

const estimates = new WeakMap<Message, { text: string; width: number; height: number }>();

/** Known height of a message row, or an estimate based on its text and attachments. */
export function getMessageHeight(msg: Message | undefined, width: number): number {
    if (!msg) return 150;
    const known = measured.get(msg.id);
    if (known !== undefined) return known;

    const cached = estimates.get(msg);
    if (cached && cached.text === msg.text && cached.width === width) return cached.height;

    const columnWidth = Math.max(240, Math.min(width || 800, 840) - 90);
    const charsPerLine = columnWidth / 7.6;
    let height = 76; // header, paddings, border
    let inFence = false;
    for (const line of (msg.text || '').split('\n')) {
        if (line.trimStart().startsWith('```')) {
            inFence = !inFence;
            height += inFence ? 58 : 18;
        } else if (inFence) {
            height += 21; // code does not wrap
        } else if (line.trim() === '') {
            height += msg.role === 'user' ? 24 : 14;
        } else if (line.startsWith('|')) {
            height += 40;
        } else {
            height += Math.ceil(line.length / charsPerLine) * 25;
        }
    }
    if (msg.thoughtHtml) height += 62;
    if (msg.attachments?.length) height += 90 * Math.ceil(msg.attachments.length / 3);

    estimates.set(msg, { text: msg.text, width, height });
    return height;
}
