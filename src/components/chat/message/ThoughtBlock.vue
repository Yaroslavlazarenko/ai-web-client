<!-- src/components/chat/message/ThoughtBlock.vue -->
<script setup lang="ts">
/**
 * ThoughtBlock — collapsible "reasoning" panel for a model message. Renders the model's
 * thought HTML, merges paired tool-call/tool-result blocks, shows a live feed of which
 * tools are running/completed, and (during generation) a live preview of the current
 * tool's input/output. Also enhances long code blocks with expand/collapse. Reads
 * generation state from the chat store.
 */
import { ref, computed, watch, nextTick, onMounted, onUpdated } from 'vue';
import { BrainCircuit, ChevronRight, Check, AlertCircle, Trash2 } from 'lucide-vue-next';
import { useChatStore } from '../../../stores/chat';
import { useMcpStore } from '../../../stores/mcp';
import { useUIStore } from '../../../stores/ui';
import { isValidIconSource } from '../../../utils/iconUtils';
import BaseButton from '../../ui/BaseButton.vue';
import McpToolIcon from '../../shared/McpToolIcon.vue';

const props = defineProps<{
  thoughtHtml: string;  // Pre-rendered reasoning HTML (post-processed before injection)
  thought?: string;     // Raw reasoning text, parsed to derive the tool-usage feed
  messageId?: string;   // Owning message id; used to detect if THIS message is currently generating
}>();

const chatStore = useChatStore();
const mcpStore = useMcpStore();
const uiStore = useUIStore();

const isThisMessageGenerating = computed(() => {
  if (!props.messageId) return false;
  return chatStore.isGenerating && chatStore.generatingMessageId === props.messageId;
});

const contentRef = ref<HTMLElement | null>(null);
const isOpen = ref(false);
const isMountedAndStable = ref(false);

const toggleDetails = () => {
  isOpen.value = !isOpen.value;
};

// Persistent open/closed state for inner <details> blocks, keyed by document order index.
// Tracked via toggle events rather than array snapshots in onBeforeUpdate so streaming
// updates cannot race with user clicks and snap expanded tool results back shut.
const openDetailIndices = new Set<number>();
const nodeSignatures = new WeakMap<Node, string>();
let isPatchingDom = false;

const handleToggle = (event: Event) => {
  if (isPatchingDom) return;
  const target = event.target as HTMLElement | null;
  if (!target || target.tagName !== 'DETAILS') return;
  const idxStr = target.dataset.detailIndex;
  if (idxStr === undefined) return;
  const idx = Number(idxStr);
  if ((target as HTMLDetailsElement).open) {
    openDetailIndices.add(idx);
  } else {
    openDetailIndices.delete(idx);
  }
};

const WRENCH_SVG_NS = 'http://www.w3.org/2000/svg';
const WRENCH_PATH = 'M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z';

function createWrenchFallbackSvg(doc: Document): SVGElement {
  const svg = doc.createElementNS(WRENCH_SVG_NS, 'svg');
  svg.setAttribute('width', '12');
  svg.setAttribute('height', '12');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('class', 'tool-icon-fallback');
  svg.setAttribute('aria-hidden', 'true');
  const path = doc.createElementNS(WRENCH_SVG_NS, 'path');
  path.setAttribute('d', WRENCH_PATH);
  svg.appendChild(path);
  return svg;
}

function createToolIconBadge(doc: Document, toolName: string): HTMLElement {
  const badge = doc.createElement('span');
  badge.className = 'tool-icon-badge';
  const iconSrc = mcpStore.resolveToolIcon(toolName);
  if (iconSrc && isValidIconSource(iconSrc)) {
    badge.classList.add('has-image');
    const img = doc.createElement('img');
    img.className = 'tool-icon-img';
    img.src = iconSrc;
    img.alt = toolName;
    img.draggable = false;
    badge.appendChild(img);
  } else {
    badge.appendChild(createWrenchFallbackSvg(doc));
  }
  return badge;
}

const handleContentImgError = (event: Event) => {
  const target = event.target;
  if (!(target instanceof HTMLImageElement) || !target.classList.contains('tool-icon-img')) return;
  const badge = target.parentElement;
  if (!badge) return;
  badge.classList.remove('has-image');
  badge.replaceChildren(createWrenchFallbackSvg(document));
};

// Post-process raw thought HTML into a detached body: pair each tool-call with its
// matching tool-completed block (hiding the call and folding its parameters into the
// result), mark orphaned calls as interrupted once generation ends, and assign stable
// data-detail-index attributes for open-state preservation.
function buildProcessedBody(html: string): HTMLElement {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');

  const allToolBlocks = doc.querySelectorAll('.tool-call, .tool-running, .tool-completed');
  const pendingCalls = new Map<string, HTMLElement[]>();

  allToolBlocks.forEach(el => {
    const tool = el.getAttribute('data-tool');
    if (!tool) return;

    if (el.classList.contains('tool-call') || el.classList.contains('tool-running')) {
      if (!pendingCalls.has(tool)) pendingCalls.set(tool, []);
      pendingCalls.get(tool)!.push(el as HTMLElement);
    } else if (el.classList.contains('tool-completed')) {
      const checkEl = el.querySelector('.tool-summary-left .tool-check');
      if (checkEl && checkEl.textContent?.trim() !== '✕') {
        checkEl.replaceWith(createToolIconBadge(doc, tool));
      }

      const calls = pendingCalls.get(tool);
      if (calls && calls.length > 0) {
        const callEl = calls.shift()!;
        callEl.style.display = 'none';

        const callContent = callEl.querySelector('.tool-content');
        if (callContent && !el.hasAttribute('data-merged')) {
          const completedContent = el.querySelector('.tool-content');
          if (completedContent) {
            const argsHeader = doc.createElement('div');
            argsHeader.innerHTML = '<span style="opacity:0.7;font-size:0.75rem;text-transform:uppercase;letter-spacing:0.05em;font-weight:600;">Parameters</span>';
            argsHeader.style.marginBottom = '0.5rem';

            const clone = callContent.cloneNode(true) as HTMLElement;
            clone.style.padding = '0';
            clone.style.background = 'transparent';
            clone.style.marginBottom = '1rem';

            const resHeader = doc.createElement('div');
            resHeader.innerHTML = '<span style="opacity:0.7;font-size:0.75rem;text-transform:uppercase;letter-spacing:0.05em;font-weight:600;">Result</span>';
            resHeader.style.marginBottom = '0.5rem';

            completedContent.insertBefore(resHeader, completedContent.firstChild);
            completedContent.insertBefore(clone, resHeader);
            completedContent.insertBefore(argsHeader, clone);

            el.setAttribute('data-merged', 'true');
          }
        }
      }
    }
  });

  // If this message is no longer actively generating, mark uncompleted tool calls as interrupted
  if (!isThisMessageGenerating.value) {
    pendingCalls.forEach(calls => {
      calls.forEach(callEl => {
        const spinEl = callEl.querySelector('.tool-spin');
        if (spinEl) {
          spinEl.classList.remove('tool-spin');
          spinEl.classList.add('tool-interrupted-icon');
        }
        const labelEl = callEl.querySelector('.tool-summary-left span:last-child');
        if (labelEl && labelEl.textContent?.includes('Using')) {
          labelEl.innerHTML = labelEl.innerHTML.replace('Using', 'Interrupted').replace('...', '');
        }
      });
    });
  }

  doc.querySelectorAll('details').forEach((el, index) => {
    el.setAttribute('data-detail-index', String(index));
  });

  return doc.body;
}

function getNodeSignature(node: Node): string {
  if (node.nodeType === Node.ELEMENT_NODE) {
    // Ignore wall-clock typing-dot animation delays so streaming re-renders don't invalidate
    // unchanged code blocks or <details> tool results.
    return (node as Element).outerHTML.replace(/ style="animation-delay:\s*[^"]*"/g, '');
  }
  return `${node.nodeType}:${node.textContent || ''}`;
}

function restoreOpenStates(root: HTMLElement) {
  root.querySelectorAll('details').forEach(el => {
    const idxStr = el.dataset.detailIndex;
    if (idxStr === undefined) return;
    const shouldBeOpen = openDetailIndices.has(Number(idxStr));
    if (el.open !== shouldBeOpen) {
      el.open = shouldBeOpen;
    }
  });
}

function syncElementChildren(liveEl: HTMLElement, srcEl: HTMLElement): boolean {
  const srcChildren = Array.from(srcEl.childNodes);
  let mutated = false;

  for (let i = 0; i < srcChildren.length; i++) {
    const srcChild = srcChildren[i];
    const srcSig = getNodeSignature(srcChild);
    const liveChild = liveEl.childNodes[i];

    if (!liveChild) {
      const imported = document.importNode(srcChild, true);
      nodeSignatures.set(imported, srcSig);
      if (imported.nodeType === Node.ELEMENT_NODE) {
        restoreOpenStates(imported as HTMLElement);
      }
      liveEl.appendChild(imported);
      mutated = true;
      continue;
    }

    if (nodeSignatures.get(liveChild) === srcSig) {
      continue;
    }

    if (
      liveEl.tagName === 'SUMMARY' &&
      liveChild.nodeType === Node.ELEMENT_NODE &&
      srcChild.nodeType === Node.ELEMENT_NODE &&
      (liveChild as Element).outerHTML === (srcChild as Element).outerHTML
    ) {
      nodeSignatures.set(liveChild, srcSig);
      continue;
    }

    if (liveChild.nodeType === Node.TEXT_NODE && srcChild.nodeType === Node.TEXT_NODE) {
      if (liveChild.textContent !== srcChild.textContent) {
        liveChild.textContent = srcChild.textContent;
        mutated = true;
      }
      nodeSignatures.set(liveChild, srcSig);
    } else if (
      liveChild.nodeType === Node.ELEMENT_NODE &&
      srcChild.nodeType === Node.ELEMENT_NODE &&
      (liveChild as Element).tagName === (srcChild as Element).tagName &&
      ((liveChild as Element).tagName === 'SUMMARY' || (liveChild as Element).tagName === 'DETAILS')
    ) {
      // Keep <summary> and nested <details> element instances alive across updates so
      // in-flight clicks are never swallowed.
      const liveChildEl = liveChild as HTMLElement;
      const srcChildEl = srcChild as HTMLElement;
      if (syncElementAttributes(liveChildEl, srcChildEl)) {
        mutated = true;
      }
      if (syncElementChildren(liveChildEl, srcChildEl)) {
        mutated = true;
      }
      if (liveChildEl.tagName === 'DETAILS') {
        const idxStr = liveChildEl.dataset.detailIndex;
        if (idxStr !== undefined) {
          const shouldBeOpen = openDetailIndices.has(Number(idxStr));
          if ((liveChildEl as HTMLDetailsElement).open !== shouldBeOpen) {
            (liveChildEl as HTMLDetailsElement).open = shouldBeOpen;
          }
        }
      }
      nodeSignatures.set(liveChildEl, srcSig);
    } else {
      const imported = document.importNode(srcChild, true);
      nodeSignatures.set(imported, srcSig);
      if (imported.nodeType === Node.ELEMENT_NODE) {
        restoreOpenStates(imported as HTMLElement);
      }
      liveEl.replaceChild(imported, liveChild);
      mutated = true;
    }
  }

  while (liveEl.childNodes.length > srcChildren.length) {
    liveEl.removeChild(liveEl.lastChild!);
    mutated = true;
  }

  return mutated;
}

function syncElementAttributes(liveEl: HTMLElement, srcEl: HTMLElement): boolean {
  let mutated = false;
  if (liveEl.className !== srcEl.className) {
    liveEl.className = srcEl.className;
    mutated = true;
  }
  const srcStyle = srcEl.getAttribute('style');
  const liveStyle = liveEl.getAttribute('style');
  if (srcStyle !== liveStyle) {
    if (srcStyle === null) liveEl.removeAttribute('style');
    else liveEl.setAttribute('style', srcStyle);
    mutated = true;
  }
  for (const attr of ['data-detail-index', 'data-tool', 'data-merged']) {
    const srcVal = srcEl.getAttribute(attr);
    const liveVal = liveEl.getAttribute(attr);
    if (srcVal !== liveVal) {
      if (srcVal === null) liveEl.removeAttribute(attr);
      else liveEl.setAttribute(attr, srcVal);
      mutated = true;
    }
  }
  return mutated;
}

// Incrementally reconcile contentRef against the newly parsed body instead of assigning
// innerHTML. Unchanged top-level nodes (especially completed/expanded <details> tool
// blocks) stay alive across streaming chunks so clicks, scroll, selection, and expanded
// code blocks are never disrupted.
function syncThoughtDom() {
  const container = contentRef.value;
  if (!isOpen.value || !container || !props.thoughtHtml) return;

  const srcBody = buildProcessedBody(props.thoughtHtml);
  const srcNodes = Array.from(srcBody.childNodes);
  let didMutate = false;

  isPatchingDom = true;
  try {
    for (let i = 0; i < srcNodes.length; i++) {
      const srcNode = srcNodes[i];
      const srcSig = getNodeSignature(srcNode);
      const liveNode = container.childNodes[i];

      if (!liveNode) {
        const imported = document.importNode(srcNode, true);
        nodeSignatures.set(imported, srcSig);
        if (imported.nodeType === Node.ELEMENT_NODE) {
          restoreOpenStates(imported as HTMLElement);
          if ((imported as Element).tagName === 'DETAILS') {
            const idxStr = (imported as HTMLElement).dataset.detailIndex;
            if (idxStr !== undefined) {
              (imported as HTMLDetailsElement).open = openDetailIndices.has(Number(idxStr));
            }
          }
        }
        container.appendChild(imported);
        didMutate = true;
        continue;
      }

      if (nodeSignatures.get(liveNode) === srcSig) {
        continue;
      }

      if (liveNode.nodeType === Node.TEXT_NODE && srcNode.nodeType === Node.TEXT_NODE) {
        liveNode.textContent = srcNode.textContent;
        nodeSignatures.set(liveNode, srcSig);
        didMutate = true;
      } else if (
        liveNode.nodeType === Node.ELEMENT_NODE &&
        srcNode.nodeType === Node.ELEMENT_NODE &&
        (liveNode as Element).tagName === 'DETAILS' &&
        (srcNode as Element).tagName === 'DETAILS'
      ) {
        // Patch <details> in place without tearing down unchanged <summary> or children
        // so an active click or open state always survives.
        const liveEl = liveNode as HTMLDetailsElement;
        const srcEl = srcNode as HTMLElement;
        if (syncElementAttributes(liveEl, srcEl)) {
          didMutate = true;
        }
        if (syncElementChildren(liveEl, srcEl)) {
          didMutate = true;
        }
        const detailIdx = srcEl.dataset.detailIndex;
        if (detailIdx !== undefined) {
          const shouldBeOpen = openDetailIndices.has(Number(detailIdx));
          if (liveEl.open !== shouldBeOpen) {
            liveEl.open = shouldBeOpen;
          }
        }
        nodeSignatures.set(liveEl, srcSig);
      } else {
        const imported = document.importNode(srcNode, true);
        nodeSignatures.set(imported, srcSig);
        if (imported.nodeType === Node.ELEMENT_NODE) {
          restoreOpenStates(imported as HTMLElement);
        }
        container.replaceChild(imported, liveNode);
        didMutate = true;
      }
    }

    while (container.childNodes.length > srcNodes.length) {
      container.removeChild(container.lastChild!);
      didMutate = true;
    }
  } finally {
    isPatchingDom = false;
  }

  if (didMutate) {
    nextTick(() => enhanceCodeBlocks());
  }
}

watch(() => props.messageId, () => {
  openDetailIndices.clear();
  if (contentRef.value) {
    contentRef.value.innerHTML = '';
  }
  if (isOpen.value && props.thoughtHtml) {
    nextTick(() => syncThoughtDom());
  }
});

watch(
  [() => props.thoughtHtml, isOpen, isThisMessageGenerating, () => mcpStore.servers, () => mcpStore.availableTools, () => mcpStore.discoveredServerIcons, () => uiStore.isDark],
  async ([newHtml, open]) => {
    if (!open || !newHtml) return;
    await nextTick();
    syncThoughtDom();
  },
  { immediate: true, deep: true }
);

// Parse the raw thought text into an ordered list of tool invocations and their running/completed/removed status
const toolStates = computed(() => {
  if (!props.thought) return [];

  const tools: { name: string; status: 'running' | 'completed' | 'removed', id: number }[] = [];

  const regex = /> (?:⚙️ \*\*Using tool (.*?)\.\.\.\*\*|✅ \*\*Tool (.*?) returned a result:\*\*)|<div class="tool-running" data-tool="(.*?)">|<details class="tool-call" data-tool="(.*?)">|<details class="tool-completed" data-tool="(.*?)">|<details class="tool-removed" data-tool="(.*?)">|<div class="tool-removed" data-tool="(.*?)">/g;
  let match;

  while ((match = regex.exec(props.thought)) !== null) {
    if (match[1] || match[3] || match[4]) {
      const name = match[1] || match[3] || match[4];
      tools.push({ name, status: 'running', id: tools.length });
    } else if (match[2] || match[5]) {
      const toolName = match[2] || match[5];
      for (let i = tools.length - 1; i >= 0; i--) {
        if (tools[i].name === toolName && tools[i].status === 'running') {
          tools[i].status = 'completed';
          break;
        }
      }
    } else if (match[6] || match[7]) {
      tools.push({ name: match[6] || match[7], status: 'removed', id: tools.length });
    }
  }
  return tools;
});

// Collapse repeated calls of the same tool into one feed entry (with a count), preserving recency order
const groupedTools = computed(() => {
  const groups = new Map<string, { total: number; completed: number; removed: number }>();
  let order: string[] = [];

  for (const t of toolStates.value) {
    if (!groups.has(t.name)) {
      groups.set(t.name, { total: 0, completed: 0, removed: 0 });
    }
    // Always move to the end of the order when encountered again
    order = order.filter(n => n !== t.name);
    order.push(t.name);

    const group = groups.get(t.name)!;
    group.total++;
    if (t.status === 'completed') {
      group.completed++;
    } else if (t.status === 'removed') {
      group.removed++;
    }
  }

  return order.map(name => {
    const group = groups.get(name)!;
    const isResolved = group.total === group.completed + group.removed;
    let status: 'completed' | 'running' | 'interrupted' | 'removed' =
      group.removed === group.total ? 'removed' : (isResolved ? 'completed' : 'running');
    if (!isResolved && !isThisMessageGenerating.value) {
      status = 'interrupted';
    }
    return {
      id: name,
      name,
      count: group.total,
      status
    };
  });
});

const MAX_QUEUE_SLOTS = 4;

const totalCallsCount = computed(() => toolStates.value.length);

const isAnyToolRunning = computed(() =>
  isThisMessageGenerating.value && groupedTools.value.some((g) => g.status === 'running')
);

const overallStatus = computed<'running' | 'completed' | 'interrupted' | 'removed'>(() => {
  if (isAnyToolRunning.value) return 'running';
  if (groupedTools.value.some((g) => g.status === 'interrupted')) return 'interrupted';
  if (groupedTools.value.length > 0 && groupedTools.value.every((g) => g.status === 'removed')) return 'removed';
  return 'completed';
});

const headerTitle = computed(() => {
  const count = totalCallsCount.value;
  if (overallStatus.value === 'running') {
    return `Using tools (${count})`;
  }
  if (overallStatus.value === 'removed') {
    return count === 1 ? '1 tool call removed' : `${count} tool calls removed`;
  }
  return count === 1 ? '1 tool call' : `${count} tool calls`;
});

// Most recently invoked unique tools ordered left (newest) -> right (older)
const collapsedQueueTools = computed(() =>
  [...groupedTools.value].reverse().slice(0, MAX_QUEUE_SLOTS)
);

const overflowBadgeCount = computed(() => {
  const visible = collapsedQueueTools.value.length;
  if (visible === 0) return 0;
  if (groupedTools.value.length > MAX_QUEUE_SLOTS) {
    return totalCallsCount.value > groupedTools.value.length
      ? totalCallsCount.value - visible
      : groupedTools.value.length - visible;
  }
  if (totalCallsCount.value >= 10) {
    return Math.max(0, totalCallsCount.value - visible);
  }
  return 0;
});

function getDepthVars(index: number, totalVisible: number) {
  const scale = Math.max(0.7, 1 - index * 0.085);
  const opacity = Math.max(0.36, 1 - index * 0.2);
  const reverseIdx = Math.max(0, totalVisible - 1 - index);
  return {
    zIndex: MAX_QUEUE_SLOTS + 2 - index,
    '--slot-scale': scale.toFixed(3),
    '--slot-opacity': opacity.toFixed(3),
    '--in-delay': `${25 + index * 32}ms`,
    '--out-delay': `${reverseIdx * 16}ms`,
  };
}

function getMoreVars() {
  const idx = collapsedQueueTools.value.length;
  const scale = Math.max(0.68, 1 - idx * 0.085);
  const opacity = Math.max(0.42, 1 - idx * 0.16);
  return {
    zIndex: 1,
    '--slot-scale': scale.toFixed(3),
    '--slot-opacity': opacity.toFixed(3),
    '--in-delay': `${25 + idx * 32}ms`,
    '--out-delay': '0ms',
  };
}

// Post-render enhancement: wrap tall code blocks (>220px) in a collapsible container with
// a fade overlay and an Expand/Collapse toggle button. Idempotent via a data-enhanced flag.
const enhanceCodeBlocks = () => {
  if (!contentRef.value) return;
  
  const codeWrappers = contentRef.value.querySelectorAll('.code-wrapper');
  codeWrappers.forEach((wrapper: any) => {
    if (wrapper.dataset.enhanced) return;
    wrapper.dataset.enhanced = 'true';
    
    const pre = wrapper.querySelector('pre');
    if (!pre) return;
    
    const preHeight = pre.scrollHeight;
    if (preHeight <= 220) return;
    
    const container = document.createElement('div');
    container.className = 'code-scroll-container collapsed';
    pre.parentNode.insertBefore(container, pre);
    container.appendChild(pre);
    
    const overlay = document.createElement('div');
    overlay.className = 'code-fade-overlay';
    
    const btn = document.createElement('button');
    btn.className = 'code-expand-btn';
    btn.textContent = 'Expand Code';
    
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      e.preventDefault();
      
      if (container.classList.contains('collapsed')) {
        container.classList.remove('collapsed');
        btn.textContent = 'Collapse Code';
        overlay.style.display = 'none';
      } else {
        container.classList.add('collapsed');
        btn.textContent = 'Expand Code';
        overlay.style.display = 'flex';
        container.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
    });
    
    overlay.appendChild(btn);
    wrapper.appendChild(overlay);
  });
};

onMounted(() => {
  // Delay enabling transition animations so existing tools on mount don't pop/cascade in simultaneously
  setTimeout(() => {
    isMountedAndStable.value = true;
  }, 100);
  if (isOpen.value && props.thoughtHtml) {
    syncThoughtDom();
  }
});

onUpdated(() => {
  enhanceCodeBlocks();
});
</script>

<template>
  <div
    class="thought-block"
    :class="{
      'is-collapsed': !isOpen,
      'is-expanded': isOpen,
    }"
  >
    <div class="left-click-area" @click="toggleDetails" @mousedown.prevent title="Toggle reasoning"></div>
    <div class="right-click-area" @click="toggleDetails" @mousedown.prevent title="Toggle reasoning"></div>
    <button
      type="button"
      class="thought-summary"
      :aria-expanded="isOpen"
      @click="toggleDetails"
    >
      <div class="summary-feed-container">
        <div v-if="groupedTools.length > 0" class="header-row-line">
          <span class="status-icon-wrap">
            <span v-if="overallStatus === 'running'" class="ring-spinner" aria-label="Running"></span>
            <AlertCircle v-else-if="overallStatus === 'interrupted'" :size="15" class="status-interrupted" />
            <Trash2 v-else-if="overallStatus === 'removed'" :size="14" class="status-removed" />
            <Check v-else :size="15" class="status-check" :stroke-width="2.5" />
          </span>

          <span class="header-title">{{ headerTitle }}</span>

          <!-- Depth-cascaded icon queue: glides right on expand, glides in right-to-left on collapse -->
          <span class="header-queue" :aria-hidden="isOpen">
            <TransitionGroup :name="isMountedAndStable ? 'hq-flip' : ''" tag="span" class="hq-track">
              <span
                v-for="(tool, idx) in collapsedQueueTools"
                :key="tool.id"
                class="hq-slot-wrap"
                :style="{ zIndex: MAX_QUEUE_SLOTS + 2 - idx }"
              >
                <span
                  class="hq-slot"
                  :style="getDepthVars(idx, collapsedQueueTools.length + (overflowBadgeCount > 0 ? 1 : 0))"
                  :title="tool.name"
                >
                  <McpToolIcon
                    :src="mcpStore.resolveToolIcon(tool.name)"
                    :alt="tool.name"
                    :size="22"
                    :boxed="true"
                    fallback="wrench"
                  />
                </span>
              </span>
            </TransitionGroup>

            <span
              v-if="overflowBadgeCount > 0"
              class="hq-more"
              :style="getMoreVars()"
            >
              +{{ overflowBadgeCount }}
            </span>
          </span>
        </div>

        <div v-else class="header-row-line">
          <span class="status-icon-wrap">
            <BrainCircuit :size="15" class="brain-icon text-accent" />
          </span>
          <span class="header-title">Reasoning Process</span>
        </div>
      </div>
      <ChevronRight :size="15" class="chevron-icon" />
    </button>

    <div class="thought-body-wrap" :aria-hidden="!isOpen">
      <div class="thought-body">
        <div
          ref="contentRef"
          class="thought-content markdown-body"
          @toggle.capture="handleToggle"
          @error.capture="handleContentImgError"
        ></div>
      </div>
    </div>
  </div>
</template>

<style lang="scss" scoped>
// --- Main thoughts container ---
.thought-block {
  position: relative;
  width: 100%;
  margin-bottom: 1.25rem;
  background: var(--color-thought-block-bg);
  border: 0.0625rem solid var(--color-border);
  border-left: 0.1875rem solid var(--color-border-hover);
  border-radius: var(--radius-xl);
  overflow: hidden;
  transition: border-color var(--transition-normal) ease-out, background-color var(--transition-normal) ease-out;
  --fade-color: var(--color-thought-block-bg);

  @media (max-width: 37.5rem) {
    border-radius: 0.5rem;
  }

  &:hover {
    border-left-color: var(--accent-color);
    background: var(--color-thought-block-hover-bg);
    --fade-color: var(--color-thought-block-hover-bg);
  }

  // Styles for the open state
  &.is-expanded > .thought-summary {
    background: rgba(var(--accent-rgb), 0.05);
    border-bottom-color: var(--color-border);

    .chevron-icon {
      transform: rotate(90deg);
      color: var(--accent-color);
    }

    .brain-icon {
      color: var(--accent-color);
    }
  }

  // --- Header (Summary) ---
  .thought-summary {
    width: 100%;
    padding: 0.55rem 0.75rem;
    background: transparent;
    border: none;
    border-bottom: 1px solid transparent;
    color: var(--color-text-primary);
    cursor: pointer;
    font-family: inherit;
    font-size: 0.84rem;
    font-weight: 500;
    text-align: left;
    -webkit-user-select: none;
    user-select: none;
    display: flex;
    align-items: center;
    gap: 0.5rem;
    justify-content: space-between;
    transition: background-color var(--transition-normal) ease-out;
    position: relative;
    z-index: 2;

    @media (max-width: 37.5rem) {
      padding: 0.5rem 0.7rem;
      gap: 0.45rem;
    }

    .summary-feed-container {
      display: flex;
      flex-direction: column;
      gap: 0.25rem;
      flex: 1;
      min-width: 0;
    }

    .header-row-line {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      width: 100%;
      min-width: 0;
      min-height: 24px;

      @media (max-width: 37.5rem) {
        gap: 0.45rem;
      }
    }

    .status-icon-wrap {
      width: 16px;
      height: 16px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    .status-check {
      color: var(--color-success, #10b981);
    }

    .status-interrupted {
      color: var(--color-error, #ef4444);
    }

    .status-removed {
      color: var(--color-text-muted);
    }

    .ring-spinner {
      width: 13px;
      height: 13px;
      border: 2px solid color-mix(in srgb, var(--color-text-muted) 35%, transparent);
      border-top-color: var(--color-text-primary);
      border-radius: 50%;
      animation: icon-spin 0.85s linear infinite;
    }

    .header-title {
      font-size: 0.84rem;
      font-weight: 500;
      color: var(--color-text-primary);
      white-space: nowrap;
      flex-shrink: 0;

      @media (max-width: 37.5rem) {
        font-size: 0.81rem;
      }
    }

    .text-accent { color: var(--accent-color); }

    .chevron-icon {
      color: var(--color-text-muted);
      flex-shrink: 0;
      transition: transform 280ms cubic-bezier(0.22, 1, 0.36, 1), color var(--transition-normal) ease-out;
    }

    .brain-icon {
      transition: color var(--transition-normal) ease-out;
    }
  }
}

.header-queue {
  display: inline-flex;
  align-items: center;
  flex: 1 1 auto;
  min-width: 0;
  height: 24px;
  margin-left: 0.125rem;
  padding-right: 22px;
  overflow: hidden;
  pointer-events: none;
  -webkit-mask-image: linear-gradient(to right, #000 0%, #000 calc(100% - 24px), transparent 100%);
  mask-image: linear-gradient(to right, #000 0%, #000 calc(100% - 24px), transparent 100%);
}

.hq-track {
  position: relative;
  display: inline-flex;
  align-items: center;
}

.hq-slot-wrap {
  position: relative;
  display: inline-flex;
  flex-shrink: 0;

  & + & {
    margin-left: -4px;
  }
}

.hq-slot {
  position: relative;
  width: 22px;
  height: 22px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 0.375rem;
  transform-origin: center center;

  .is-collapsed & {
    opacity: var(--slot-opacity, 1);
    transform: translate3d(0, 0, 0) scale(var(--slot-scale, 1));
    transition:
      transform 280ms cubic-bezier(0.22, 1, 0.36, 1) var(--in-delay, 25ms),
      opacity 200ms ease-out var(--in-delay, 25ms);
  }

  .is-expanded & {
    opacity: 0;
    transform: translate3d(48px, 0, 0) scale(0.48);
    transition:
      transform 190ms cubic-bezier(0.4, 0, 1, 1) var(--out-delay, 0ms),
      opacity 120ms ease-in var(--out-delay, 0ms);
  }
}

.hq-more {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 18px;
  margin-left: 2px;
  padding: 0 0.25rem;
  border-radius: 0.3rem;
  background: color-mix(in srgb, var(--color-background-mute) 60%, transparent);
  font-size: 0.65rem;
  font-weight: 600;
  color: var(--color-text-secondary);
  font-variant-numeric: tabular-nums;
  flex-shrink: 0;
  transform-origin: center center;

  .is-collapsed & {
    opacity: var(--slot-opacity, 0.55);
    transform: translate3d(0, 0, 0) scale(var(--slot-scale, 0.72));
    transition:
      transform 280ms cubic-bezier(0.22, 1, 0.36, 1) var(--in-delay, 153ms),
      opacity 200ms ease-out var(--in-delay, 153ms);
  }

  .is-expanded & {
    opacity: 0;
    transform: translate3d(44px, 0, 0) scale(0.48);
    transition:
      transform 170ms cubic-bezier(0.4, 0, 1, 1) 0ms,
      opacity 110ms ease-in 0ms;
  }
}

.hq-flip-move {
  transition: transform 260ms cubic-bezier(0.22, 1, 0.36, 1);
}
.hq-flip-enter-active {
  transition:
    transform 240ms cubic-bezier(0.22, 1, 0.36, 1),
    opacity 200ms ease-out;
}
.hq-flip-enter-from {
  opacity: 0;
  transform: translate3d(-12px, 0, 0) scale(0.6);
}
.hq-flip-leave-active {
  position: absolute;
  transition: opacity 120ms ease-in;
}
.hq-flip-leave-to {
  opacity: 0;
}

@keyframes badge-pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.6; }
}

@keyframes icon-spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}

.left-click-area {
  position: absolute;
  top: 0;
  left: 0;
  bottom: 0;
  width: 1rem;
  cursor: pointer;
  z-index: 10;
}

.right-click-area {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  width: 1rem;
  cursor: pointer;
  z-index: 10;
}

.thought-body-wrap {
  display: grid;
  grid-template-rows: 0fr;
  opacity: 0;
  pointer-events: none;
  transition:
    grid-template-rows 200ms cubic-bezier(0.22, 1, 0.36, 1),
    opacity 130ms ease-out;

  .is-expanded & {
    grid-template-rows: 1fr;
    opacity: 1;
    pointer-events: auto;
    transition:
      grid-template-rows 230ms cubic-bezier(0.22, 1, 0.36, 1),
      opacity 160ms ease-out;
  }
}

.thought-body {
  overflow: hidden;
  min-height: 0;
}

// --- Inner Markdown container ---
.thought-content {
  padding: 1rem 1.25rem;
  color: var(--color-text-secondary);
  font-size: 0.9rem;
  line-height: 1.6;

  @media (max-width: 37.5rem) {
    padding: 0.5rem 0.75rem;
  }
}

// --- SPECIFIC STYLES FOR INJECTED MARKDOWN ---
:deep(.thought-content.markdown-body) {

  p { margin-top: 0; margin-bottom: 0.625rem; }
  p:last-child { margin-bottom: 0; }

  // --- TOOL STYLES ---
  .tool-running {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    padding: 0.75rem 1rem;
    background: var(--color-background-soft);
    border: 0.0625rem solid var(--color-border);
    border-radius: var(--radius-lg);
    margin: 0.75rem 0;
    font-size: 0.85rem;
    color: var(--color-text-secondary);
    font-family: system-ui, -apple-system, sans-serif;

    .tool-spin {
      display: inline-block;
      width: 14px;
      height: 14px;
      border: 2px solid var(--color-border-hover);
      border-top-color: var(--accent-color);
      border-radius: 50%;
      animation: icon-spin 0.8s linear infinite;
    }

    b { color: var(--color-text-primary); font-weight: 600; }
  }

  details.tool-completed, details.tool-call {
    /* No `content-visibility: auto` here: Safari sometimes skipped painting these blocks
       inside a freshly opened thought until the window was refocused. The thought content
       is only rendered while open anyway, so the optimization bought little. */
    background: transparent;
    border: none;
    border-radius: 0;
    margin: 0.75rem 0;
    overflow: visible;
    font-family: system-ui, -apple-system, sans-serif;

    summary {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 0.625rem 0.875rem;
      background: var(--color-background-soft);
      border: 0.0625rem solid var(--color-border);
      border-radius: var(--radius-lg);
      cursor: pointer;
      list-style: none;
      user-select: none;
      transition: var(--transition-ui);

      &::-webkit-details-marker { display: none; }
      &:hover { 
        background: var(--color-background-mute);
        border-color: var(--color-border-hover);
      }

      .tool-summary-left {
        display: flex;
        align-items: center;
        gap: 0.75rem;
        font-size: 0.85rem;
        color: var(--color-text-secondary);

        b { color: var(--color-text-primary); font-weight: 600; }

        .tool-spin {
          display: inline-block;
          width: 14px;
          height: 14px;
          border: 2px solid var(--color-border-hover);
          border-top-color: var(--accent-color);
          border-radius: 50%;
          animation: icon-spin 0.8s linear infinite;
        }

        .tool-interrupted-icon {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          width: 14px;
          height: 14px;
          border-radius: 50%;
          background: rgba(239, 68, 68, 0.2);
          color: var(--color-error, #f87171);
          font-size: 10px;
          font-weight: 800;
          line-height: 1;

          &::after {
            content: '!';
          }
        }

        .tool-check {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          width: 16px;
          height: 16px;
          background: rgba(16, 185, 129, 0.15);
          color: rgb(16, 185, 129);
          border-radius: 50%;
          &::after {
            content: '✓';
            font-size: 10px;
            font-weight: bold;
          }
        }

        .tool-icon-badge {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
          width: 20px;
          height: 20px;
          border-radius: 0.3125rem;
          overflow: hidden;
          box-sizing: border-box;
          background: color-mix(in srgb, var(--color-background-mute) 85%, transparent);
          border: 1px solid var(--color-border);
          color: var(--color-text-secondary);

          &.has-image {
            background: var(--color-card);
          }

          .tool-icon-img {
            width: 100%;
            height: 100%;
            object-fit: cover;
            display: block;
          }

          .tool-icon-fallback {
            display: block;
            flex-shrink: 0;
          }
        }
      }

      .tool-chevron {
        display: inline-block;
        width: 8px;
        height: 8px;
        border-right: 2px solid var(--color-text-muted);
        border-bottom: 2px solid var(--color-text-muted);
        transform: rotate(45deg);
        transition: transform var(--transition-normal) var(--ease-out);
      }
    }

    &[open] > summary {
      border-radius: var(--radius-lg) var(--radius-lg) 0 0;
      border-bottom: none;
      .tool-chevron {
        transform: rotate(-135deg);
        margin-top: 4px;
      }
    }

    .tool-content {
      padding: 0.75rem 0 0 0;
      background: transparent;
      font-size: 0.85rem;
      word-wrap: break-word;
      overflow-wrap: break-word;
      
      pre { 
        margin: 0;
        padding: 0.75rem 1rem !important;
        white-space: pre-wrap;
        word-wrap: break-word;
        overflow-wrap: break-word;
        word-break: break-all;
      }

      :deep(.code-wrapper) {
        margin: 0.75rem 0 !important;
        width: 100% !important;
        box-sizing: border-box;
      }
    }

    @media (max-width: 37.5rem) {
      margin: 0.5rem 0;

      .tool-content {
        padding-top: 0.5rem;
        
        pre {
          padding: 0.5rem 0.75rem !important;
          font-size: 0.8rem;
        }
      }
    }
  }

  // Preserve backwards compatibility for old chats (blockquote format)
  blockquote {
    border-left: 0.1875rem solid var(--accent-color);
    background: var(--color-background-mute);
    padding: 0.625rem 0.875rem;
    margin: 0.75rem 0;
    border-radius: 0 0.5rem 0.5rem 0;
    color: var(--color-text-secondary);
    font-style: normal;
    font-family: system-ui, -apple-system, sans-serif;

    p { margin: 0; }
  }

  details.tool-removed {
    background: transparent;
    border: none;
    border-radius: 0;
    margin: 0.75rem 0;
    overflow: visible;
    font-family: system-ui, -apple-system, sans-serif;

    summary {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 0.5rem 0.875rem;
      background: var(--color-background-soft);
      border: 0.0625rem dashed var(--color-border);
      border-radius: var(--radius-lg);
      cursor: pointer;
      list-style: none;
      user-select: none;
      transition: var(--transition-ui);

      &::-webkit-details-marker { display: none; }
      &:hover {
        background: var(--color-background-mute);
        border-color: var(--color-border-hover);
      }

      .tool-summary-left {
        display: flex;
        align-items: center;
        gap: 0.625rem;
        font-size: 0.82rem;
        color: var(--color-text-muted);

        b {
          color: var(--color-text-secondary);
          font-weight: 600;
        }

        .tool-removed-icon {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
          width: 16px;
          height: 16px;
          border-radius: 50%;
          background: var(--color-background-mute);
          color: var(--color-text-muted);

          &::after {
            content: '−';
            font-size: 12px;
            font-weight: 700;
            line-height: 1;
          }
        }
      }

      .tool-chevron {
        display: inline-block;
        width: 14px;
        height: 14px;
        border-right: 2px solid var(--color-text-muted);
        border-bottom: 2px solid var(--color-text-muted);
        transform: rotate(-45deg) scale(0.6);
        transition: var(--transition-ui);
      }
    }

    &[open] > summary {
      border-radius: var(--radius-lg) var(--radius-lg) 0 0;
      .tool-chevron {
        transform: rotate(45deg) scale(0.6);
      }
    }

    .tool-content {
      padding: 0.75rem 0.875rem;
      background: rgba(var(--color-background-rgb), 0.3);
      border: 0.0625rem dashed var(--color-border);
      border-top: none;
      border-radius: 0 0 var(--radius-lg) var(--radius-lg);

      .tool-removed-section-label {
        opacity: 0.7;
        font-size: 0.75rem;
        text-transform: uppercase;
        letter-spacing: 0.05em;
        font-weight: 600;
        color: var(--color-text-muted);
        margin: 0.5rem 0 0.375rem;

        &:first-child {
          margin-top: 0;
        }
      }

      .code-wrapper, pre {
        margin: 0 0 0.5rem;
      }
    }
  }

  div.tool-removed {
    display: flex;
    align-items: center;
    gap: 0.625rem;
    padding: 0.5rem 0.875rem;
    margin: 0.625rem 0;
    background: var(--color-background-soft);
    border: 0.0625rem dashed var(--color-border);
    border-radius: var(--radius-lg);
    font-family: system-ui, -apple-system, sans-serif;
    font-size: 0.82rem;
    color: var(--color-text-muted);

    b {
      color: var(--color-text-secondary);
      font-weight: 600;
    }

    .tool-removed-icon {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      width: 16px;
      height: 16px;
      border-radius: 50%;
      background: var(--color-background-mute);
      color: var(--color-text-muted);

      &::after {
        content: '−';
        font-size: 12px;
        font-weight: 700;
        line-height: 1;
      }
    }
  }

  // Support legacy details format too
  details:not(.tool-completed):not(.tool-call):not(.tool-removed) {
    background: var(--color-background-soft);
    border: 0.0625rem solid var(--color-border);
    border-radius: 0.5rem;
    margin: 0.75rem 0;
    overflow: hidden;

    summary {
      padding: 0.625rem 0.875rem;
      background: rgba(var(--accent-rgb), 0.04);
      color: var(--color-text-primary);
      font-size: 0.85rem;
      font-weight: 500;
      cursor: pointer;
      list-style: none;
      transition: background var(--transition-normal);

      &::-webkit-details-marker { display: none; }
      &:hover { background: rgba(var(--accent-rgb), 0.08); }

      &::before {
        content: '▶';
        display: inline-block;
        margin-right: 0.5rem;
        font-size: 0.8rem;
        transition: transform var(--transition-normal) var(--ease-out);
        color: var(--color-text-muted);
      }
    }

    &[open] > summary {
      border-bottom: 0.0625rem solid var(--color-border);
      &::before { transform: rotate(90deg); color: var(--color-text-primary); }
    }
  }

  // 3. CODE BLOCKS AND COPY BUTTON
  .code-wrapper {
    background: var(--color-background-mute);
    border: 0.0625rem solid var(--color-border);
    border-radius: 0.5rem;
    overflow: hidden;
    margin: 0.75rem 0;

    .code-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 0.5rem 0.75rem;
      background: var(--color-card);
      border-bottom: 0.0625rem solid var(--color-background-soft);

      .code-lang {
        font-size: 0.75rem;
        color: var(--color-text-muted);
        text-transform: uppercase;
        font-family: system-ui, sans-serif;
      }

      .copy-btn {
        background: transparent;
        border: none;
        color: var(--color-text-muted);
        cursor: pointer;
        font-size: 0.75rem;
        font-family: system-ui, sans-serif;
        padding: 0.25rem 0.5rem;
        border-radius: var(--radius-sm);
        transition: var(--transition-ui);

        &:hover {
          background: rgba(var(--accent-rgb), 0.1);
          color: var(--color-text-primary);
        }

        // Aligning icons and text
        .copy-default, .copy-success {
          display: flex;
          align-items: center;
          gap: 0.375rem;
        }

        // State toggling logic (copy)
        .copy-success { display: none; color: var(--color-success); }

        &.copied .copy-default { display: none; }
        &.copied .copy-success { display: flex; }
      }
    }

    pre {
      margin: 0;
      padding: 0.875rem;
      background: transparent;
      border: none;
      border-radius: 0;
      overflow-x: auto;
      font-family: 'Fira Code', monospace;
      font-size: 0.85rem;
      color: var(--color-text-primary);
    }
  }

  // If the code block sits directly inside a spoiler (like a report), remove its double borders
  details > .code-wrapper {
    margin: 0 !important;
    border: none !important;
    border-radius: 0 0 0.5rem 0.5rem !important;

    .code-header { border-top: none; }
  }

  a {
    color: var(--accent-color);
    text-decoration: none;
    &:hover { text-decoration: underline; }
  }
}

// --- STYLES FOR CODE HEIGHT LIMITING AND EXPAND BUTTONS ---
:deep(.code-scroll-container) {
  overflow: hidden;
  width: 100%;

  &.collapsed {
    max-height: 12rem; // ~190px
  }
}

:deep(.code-fade-overlay) {
  position: absolute;
  bottom: 0;
  left: 0;
  right: 0;
  height: 4rem;
  background: linear-gradient(to top, var(--color-background-mute) 25%, transparent 100%);
  display: flex;
  align-items: flex-end;
  justify-content: center;
  padding-bottom: 0.5rem;
  pointer-events: none;
  z-index: 3;
  
  .code-expand-btn {
    pointer-events: auto;
    background: var(--color-card);
    border: 0.0625rem solid var(--color-border);
    border-radius: var(--radius-sm);
    color: var(--color-text-secondary);
    font-size: 0.7rem;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    padding: 0.25rem 0.75rem;
    cursor: pointer;
    transition: var(--transition-ui);
    box-shadow: var(--shadow-sm);

    &:hover {
      background: var(--color-background-soft);
      color: var(--color-text-primary);
      border-color: var(--color-border-hover);
    }
  }
}

// Force the code wrapper to be positioned so the gradient can be centered
:deep(.code-wrapper) {
  position: relative !important;
}
</style>