// src/utils/domPatch.ts
//
// Minimal DOM reconciliation: turn a list of live nodes into a new list while touching only
// what differs. Used for streaming answers, where a tiny tail changes many times a second;
// keeping the rest alive saves layout work and preserves scroll offsets and selection.

function patchAttributes(live: Element, next: Element) {
    for (const { name } of [...live.attributes]) {
        // A <details> the reader has opened stays open
        if (name === 'open' && live.tagName === 'DETAILS') continue;
        if (!next.hasAttribute(name)) live.removeAttribute(name);
    }
    for (const { name, value } of [...next.attributes]) {
        if (live.getAttribute(name) !== value) live.setAttribute(name, value);
    }
}

/** Patch `live` (children of `parent`, in order) into `next`; new nodes go before `before`.
 *  Returns the resulting live nodes. */
export function patchNodes(parent: Node, live: ChildNode[], next: ChildNode[], before: Node | null = null): ChildNode[] {
    const result: ChildNode[] = [];
    next.forEach((node, i) => {
        const old = live[i];
        if (!old) {
            parent.insertBefore(node, before);
            result.push(node);
        } else if (old.isEqualNode(node)) {
            result.push(old);
        } else if (old.nodeType === Node.TEXT_NODE && node.nodeType === Node.TEXT_NODE) {
            (old as Text).data = (node as Text).data;
            result.push(old);
        } else if (old instanceof Element && node instanceof Element && old.tagName === node.tagName) {
            patchAttributes(old, node);
            patchNodes(old, [...old.childNodes], [...node.childNodes]);
            result.push(old);
        } else {
            parent.replaceChild(node, old);
            result.push(node);
        }
    });
    for (let i = next.length; i < live.length; i++) live[i].remove();
    return result;
}
