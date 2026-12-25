<!-- src/components/chat/message/StreamingMarkdown.vue -->
<script setup lang="ts">
/**
 * StreamingMarkdown — live view of a model answer while it is being written. Renders from
 * the raw text: finished blocks stay untouched in the DOM and only the last one is patched,
 * so the cost of an update does not grow with the length of the answer. The finished
 * message is shown by MarkdownContent from its stored HTML.
 */
import { onMounted, onBeforeUnmount, ref, watch } from 'vue';
import { loadMarkdown, isCodeFenceOpen } from '../../../utils/markdownLoader';
import { patchNodes } from '../../../utils/domPatch';

const props = defineProps<{ text: string }>();

const rootRef = ref<HTMLElement | null>(null);
let markdown: Awaited<ReturnType<typeof loadMarkdown>> | null = null;
let render: ReturnType<NonNullable<typeof markdown>['createBlockRenderer']> | null = null;
let live: Array<{ html: string; nodes: ChildNode[] }> = [];

const toNodes = (html: string): ChildNode[] => {
  const template = document.createElement('template');
  template.innerHTML = html;
  return [...template.content.childNodes];
};

const sync = () => {
  const root = rootRef.value;
  if (!root || !render) return;
  const blocks = render(props.text, { isCodeBlockOpen: isCodeFenceOpen(props.text) });

  // Raw HTML may span several blocks; from the first such block on, treat the rest as one
  const firstOpen = blocks.findIndex(b => !b.standalone);
  const parts = (firstOpen === -1 ? blocks : blocks.slice(0, firstOpen)).map(b => b.html);
  if (firstOpen !== -1) parts.push(blocks.slice(firstOpen).map(b => b.html).join(''));

  // Something else rewrote our nodes (search highlighting does): start over
  if (live.some(part => part.nodes.some(n => n.parentNode !== root))) {
    root.textContent = '';
    live = [];
  }

  parts.forEach((html, i) => {
    const current = live[i];
    if (current?.html === html) return;
    const next = live[i + 1]?.nodes[0] ?? null;
    live[i] = { html, nodes: patchNodes(root, current?.nodes ?? [], toNodes(html), next) };
  });
  live.splice(parts.length).forEach(part => part.nodes.forEach(n => n.remove()));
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
