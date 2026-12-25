<!-- src/components/chat/message/StreamingMarkdown.vue -->
<script setup lang="ts">
/**
 * StreamingMarkdown — live view of a model answer while it is being written. Renders from
 * the raw text: finished blocks, list items, table rows and lines of code stay untouched in
 * the DOM, so the cost of an update does not grow with the length of the answer. The finished
 * message is shown by MarkdownContent from its stored HTML.
 */
import { onMounted, onBeforeUnmount, ref, watch } from 'vue';
import { loadMarkdown, isCodeFenceOpen } from '../../../utils/markdownLoader';
import { patchNodes } from '../../../utils/domPatch';
import type { BlockPieces } from '../../../utils/markdown';

const props = defineProps<{ text: string }>();

const rootRef = ref<HTMLElement | null>(null);
let markdown: Awaited<ReturnType<typeof loadMarkdown>> | null = null;
let render: ReturnType<NonNullable<typeof markdown>['createBlockRenderer']> | null = null;

interface LiveNodes { html: string; nodes: ChildNode[] }
/** `pieces`: the block's items and the node they are in, for blocks updated item by item. */
interface LiveBlock extends LiveNodes { pieces?: { end: Comment; items: LiveNodes[] } }
let live: LiveBlock[] = [];

const toNodes = (html: string): ChildNode[] => {
  const template = document.createElement('template');
  template.innerHTML = html;
  return [...template.content.childNodes];
};

/** Bring a list of live nodes in line with a list of HTML strings. */
const syncList = (parent: Node, list: LiveNodes[], htmls: string[], end: Node | null) => {
  htmls.forEach((html, i) => {
    const current = list[i];
    if (current?.html === html) return;
    const next = list.slice(i + 1).find(part => part.nodes.length > 0)?.nodes[0] ?? end;
    list[i] = { html, nodes: patchNodes(parent, current?.nodes ?? [], toNodes(html), next) };
  });
  list.splice(htmls.length).forEach(part => part.nodes.forEach(n => n.remove()));
};

const ITEMS_END = 'items-end';
const findItemsEnd = (nodes: ChildNode[]): Comment | null => {
  for (const node of nodes) {
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_COMMENT);
    for (let n: Node | null = node.nodeType === Node.COMMENT_NODE ? node : walker.nextNode(); n; n = walker.nextNode()) {
      if ((n as Comment).data === ITEMS_END) return n as Comment;
    }
  }
  return null;
};

const isIntact = (part: LiveBlock, root: Node) => part.nodes.every(n => n.parentNode === root) &&
  (!part.pieces || part.pieces.items.every(item => item.nodes.every(n => n.parentNode === part.pieces!.end.parentNode)));

const sync = () => {
  const root = rootRef.value;
  if (!root || !render) return;
  const blocks = render(props.text, { isCodeBlockOpen: isCodeFenceOpen(props.text) });

  // Raw HTML may span several blocks; from the first such block on, treat the rest as one
  const firstOpen = blocks.findIndex(b => !b.standalone);
  const shown: Array<{ html: string; pieces?: BlockPieces }> = firstOpen === -1 ? blocks : blocks.slice(0, firstOpen);
  if (firstOpen !== -1) shown.push({ html: blocks.slice(firstOpen).map(b => b.html).join('') });

  // Something else rewrote our nodes (search highlighting does): start over
  if (live.some(part => !isIntact(part, root))) {
    root.textContent = '';
    live = [];
  }

  shown.forEach((block, i) => {
    const current = live[i];
    const { pieces } = block;
    const html = pieces ? `${pieces.before}<!--${ITEMS_END}-->${pieces.after}` : block.html;
    if (current?.html !== html) {
      const next = live[i + 1]?.nodes[0] ?? null;
      current?.pieces?.items.forEach(item => item.nodes.forEach(n => n.remove()));
      live[i] = { html, nodes: patchNodes(root, current?.nodes ?? [], toNodes(html), next) };
    }
    if (!pieces) return;
    if (!live[i].pieces) {
      const end = findItemsEnd(live[i].nodes);
      if (!end) return;
      live[i].pieces = { end, items: [] };
    }
    const { end, items } = live[i].pieces!;
    syncList(end.parentNode!, items, pieces.items, end);
  });
  live.splice(shown.length).forEach(part => part.nodes.forEach(n => n.remove()));
};

// Update once per frame while that is cheap. When an update (including the layout it
// causes) takes longer, leave the main thread at least as much time for everything else.
let frame = 0;
let timer: ReturnType<typeof setTimeout> | null = null;
let notBefore = 0;

const run = () => {
  frame = 0;
  const start = performance.now();
  sync();
  requestAnimationFrame(() => {
    const busy = performance.now() - start - 8;
    notBefore = performance.now() + (busy > 12 ? Math.min(250, busy * 1.5) : 0);
  });
};

const schedule = () => {
  if (frame || timer) return;
  const wait = notBefore - performance.now();
  if (wait > 4) {
    timer = setTimeout(() => {
      timer = null;
      frame = requestAnimationFrame(run);
    }, wait);
  } else {
    frame = requestAnimationFrame(run);
  }
};

watch(() => props.text, (text) => {
  schedule();
  markdown?.ensureLanguages(text).then(added => { if (added) schedule(); });
});

onMounted(async () => {
  try {
    markdown = await loadMarkdown();
    render = markdown.createBlockRenderer();
    sync();
  } catch {
    // Renderer unavailable (offline): show the raw text rather than nothing
    if (rootRef.value) rootRef.value.textContent = props.text;
  }
});

onBeforeUnmount(() => {
  cancelAnimationFrame(frame);
  if (timer) clearTimeout(timer);
});
</script>

<template>
  <div ref="rootRef" class="markdown-body"></div>
</template>
