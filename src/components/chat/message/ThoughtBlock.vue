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
import { BrainCircuit, ChevronRight, Wrench, Loader2, Check, AlertCircle } from 'lucide-vue-next';
import { useChatStore } from '../../../stores/chat';
import BaseButton from '../../ui/BaseButton.vue';

const props = defineProps<{
  thoughtHtml: string;  // Pre-rendered reasoning HTML (post-processed before injection)
  thought?: string;     // Raw reasoning text, parsed to derive the tool-usage feed
  messageId?: string;   // Owning message id; used to detect if THIS message is currently generating
}>();

const chatStore = useChatStore();

const isThisMessageGenerating = computed(() => {
  if (!props.messageId) return false;
  return chatStore.isGenerating && chatStore.generatingMessageId === props.messageId;
});

const detailsRef = ref<HTMLDetailsElement | null>(null);
const contentRef = ref<HTMLElement | null>(null);
const isOpen = ref(false);
const isMountedAndStable = ref(false);

const onRootToggle = (event: Event) => {
  if (event.target === detailsRef.value) {
    isOpen.value = detailsRef.value?.open || false;
  }
};

const toggleDetails = () => {
  if (detailsRef.value) {
    detailsRef.value.open = !detailsRef.value.open;
    isOpen.value = detailsRef.value.open;
  }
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

watch([() => props.thoughtHtml, isOpen, isThisMessageGenerating], async ([newHtml, open]) => {
  if (!open || !newHtml) return;
  await nextTick();
  syncThoughtDom();
}, { immediate: true });

// Parse the raw thought text into an ordered list of tool invocations and their running/completed status
const toolStates = computed(() => {
  if (!props.thought) return [];
  
  const tools: { name: string; status: 'running' | 'completed', id: number }[] = [];
  
  const regex = /> (?:⚙️ \*\*Using tool (.*?)\.\.\.\*\*|✅ \*\*Tool (.*?) returned a result:\*\*)|<div class="tool-running" data-tool="(.*?)">|<details class="tool-call" data-tool="(.*?)">|<details class="tool-completed" data-tool="(.*?)">/g;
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
    }
  }
  return tools;
});

// Collapse repeated calls of the same tool into one feed entry (with a count), preserving recency order
const groupedTools = computed(() => {
  const groups = new Map<string, { total: number; completed: number }>();
  let order: string[] = [];

  for (const t of toolStates.value) {
    if (!groups.has(t.name)) {
      groups.set(t.name, { total: 0, completed: 0 });
    }
    // Always move to the end of the order when encountered again
    order = order.filter(n => n !== t.name);
    order.push(t.name);

    const group = groups.get(t.name)!;
    group.total++;
    if (t.status === 'completed') {
      group.completed++;
    }
  }

  return order.map(name => {
    const group = groups.get(name)!;
    const isCompleted = group.total === group.completed;
    let status: 'completed' | 'running' | 'interrupted' = isCompleted ? 'completed' : 'running';
    if (!isCompleted && !isThisMessageGenerating.value) {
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

const FEED_MAX = 3;

const feedTools = computed(() => {
  if (groupedTools.value.length <= FEED_MAX) return groupedTools.value;
  return groupedTools.value.slice(-FEED_MAX);
});

// Pretty-print tool input/output for the live preview: parse JSON (recursively unwrapping
// nested JSON strings) and decode escaped \n/\t/quotes; fall back to plain unescaping if not JSON.
const tryFormatAndUnescape = (text: string): string => {
  if (!text) return '';
  const MAX_LEN = 8000;
  const isTruncated = text.length > MAX_LEN;
  const sample = isTruncated ? text.slice(0, MAX_LEN) : text;
  const trimmed = sample.trim();
  
  // 1. Try to deserialize as JSON
  try {
    const parsed = JSON.parse(trimmed);
    
    // Recursively walk the tree, format nested JSON strings, and decode escaped characters
    const walk = (obj: any, depth = 0): any => {
      if (depth > 6) return obj;
      if (typeof obj === 'string') {
        const strTrimmed = obj.trim();
        // If it's a nested JSON string, parse it recursively
        if ((strTrimmed.startsWith('{') && strTrimmed.endsWith('}')) || (strTrimmed.startsWith('[') && strTrimmed.endsWith(']'))) {
          try {
            return walk(JSON.parse(strTrimmed), depth + 1);
          } catch (e) {}
        }
        // Decode standard sequences like \n and \t for nicer output
        return obj.replace(/\\n/g, '\n').replace(/\\t/g, '\t');
      }
      if (Array.isArray(obj)) {
        return obj.slice(0, 50).map(item => walk(item, depth + 1));
      }
      if (obj !== null && typeof obj === 'object') {
        const res: any = {};
        const keys = Object.keys(obj).slice(0, 50);
        for (const key of keys) {
          res[key] = walk(obj[key], depth + 1);
        }
        return res;
      }
      return obj;
    };
    
    const walked = walk(parsed);
    const jsonStr = JSON.stringify(walked, null, 2);
    const formatted = jsonStr.replace(/\\n/g, '\n').replace(/\\t/g, '\t');
    return isTruncated ? formatted + '\n... (truncated for preview)' : formatted;
  } catch (e) {
    // If it's not valid JSON, just nicely decode escaped line breaks and tabs in the text
    const formatted = trimmed
      .replace(/\\n/g, '\n')
      .replace(/\\t/g, '\t')
      .replace(/\\"/g, '"')
      .replace(/\\\\/g, '\\');
    return isTruncated ? formatted + '\n... (truncated for preview)' : formatted;
  }
};

// Extract the most recent tool block for the live preview box: its name, status, the
// input parameters, and (if finished) the returned result.
const activeToolPreview = computed(() => {
  // Only calculate live tool preview for the ONE message actively generating
  if (!isThisMessageGenerating.value || !props.thoughtHtml) return null;
  
  // Fast slice: find the last tool block instead of parsing entire multi-tool HTML document
  const lastToolIdx = Math.max(
    props.thoughtHtml.lastIndexOf('<details class="tool-completed"'),
    props.thoughtHtml.lastIndexOf('<details class="tool-call"')
  );
  if (lastToolIdx === -1) return null;

  const parser = new DOMParser();
  const lastBlockHtml = props.thoughtHtml.slice(lastToolIdx);
  const doc = parser.parseFromString(lastBlockHtml, 'text/html');
  const lastBlock = doc.querySelector('.tool-call, .tool-completed');
  if (!lastBlock) return null;
  
  const toolName = lastBlock.getAttribute('data-tool') || 'Unknown Tool';
  const isCompleted = lastBlock.classList.contains('tool-completed');
  
  let parameters = '';
  let result = '';
  
  if (isCompleted) {
    // If execution finished, find the matching tool-call block to grab the parameters
    const callSnippet = `<details class="tool-call" data-tool="${toolName}">`;
    const callIndex = props.thoughtHtml.lastIndexOf(callSnippet, lastToolIdx);
    if (callIndex !== -1) {
      const callEndIndex = props.thoughtHtml.indexOf('</details>', callIndex);
      const callSlice = props.thoughtHtml.slice(callIndex, callEndIndex !== -1 ? callEndIndex + 10 : callIndex + 6000);
      const callDoc = parser.parseFromString(callSlice, 'text/html');
      const codeEl = callDoc.querySelector('.tool-content pre code');
      parameters = codeEl ? codeEl.textContent || '' : '';
    }
    
    const resCodeEl = lastBlock.querySelector('.tool-content pre code');
    result = resCodeEl ? resCodeEl.textContent || '' : '';
  } else {
    // The tool is still running
    const codeEl = lastBlock.querySelector('.tool-content pre code');
    parameters = codeEl ? codeEl.textContent || '' : '';
  }
  
  return {
    name: toolName,
    status: isCompleted ? 'completed' : 'running',
    parameters: tryFormatAndUnescape(parameters),
    result: tryFormatAndUnescape(result)
  };
});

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
  <div class="thought-block">
    <div class="left-click-area" @click="toggleDetails" @mousedown.prevent title="Toggle reasoning"></div>
    <div class="right-click-area" @click="toggleDetails" @mousedown.prevent title="Toggle reasoning"></div>
    <details ref="detailsRef" @toggle="onRootToggle">
      <summary>
        <div class="summary-feed-container">
          <TransitionGroup :name="isMountedAndStable ? 'feed-list' : ''" tag="div" class="feed-list-wrapper" v-if="groupedTools.length > 0">
            <div 
              v-for="(tool, index) in feedTools" 
              :key="tool.id" 
              class="feed-item"
              :class="index === feedTools.length - 1 ? 'feed-item-active' : 'feed-item-dimmed'"
            >
              <Loader2 v-if="tool.status === 'running'" :size="14" class="spin-icon text-accent" />
              <Check v-else-if="tool.status === 'completed'" :size="14" class="text-success" />
              <AlertCircle v-else-if="tool.status === 'interrupted'" :size="14" class="text-error" />
              <Wrench v-else :size="14" class="text-secondary" />
              <span>
                {{ tool.status === 'running' ? 'Using' : (tool.status === 'interrupted' ? 'Interrupted' : 'Used') }} <b>{{ tool.name }}</b>
                <span v-if="tool.count > 1" class="feed-count">x{{ tool.count }}</span>
              </span>
            </div>
          </TransitionGroup>
          <div v-else class="feed-item feed-item-active">
            <BrainCircuit :size="14" class="text-accent" />
            <span>Reasoning Process</span>
          </div>

          <!-- Live Tool Preview Block during generation -->
          <div 
            v-if="isThisMessageGenerating && activeToolPreview" 
            class="live-preview-box" 
            @click.stop
          >
            <div class="live-preview-header">
              <span class="pulse-dot" :class="{ 'completed': activeToolPreview.status === 'completed' }"></span>
              <span class="live-preview-title">
                Live: <b>{{ activeToolPreview.name }}</b> 
                ({{ activeToolPreview.status === 'completed' ? 'Response received' : 'Executing...' }})
              </span>
            </div>
            
            <div class="live-preview-columns">
              <div v-if="activeToolPreview.parameters" class="preview-col">
                <div class="preview-col-label">Input Parameters</div>
                <pre class="preview-code"><code>{{ activeToolPreview.parameters }}</code></pre>
              </div>
              <div v-if="activeToolPreview.status === 'completed' || activeToolPreview.result" class="preview-col">
                <div class="preview-col-label">Output Result</div>
                <pre class="preview-code"><code>{{ activeToolPreview.result || 'Reading stream...' }}</code></pre>
              </div>
              <div v-else class="preview-col flex-center">
                <div class="preview-spinner-wrapper">
                  <Loader2 :size="18" class="spin-icon text-accent" />
                  <span class="waiting-text">Awaiting response...</span>
                </div>
              </div>
            </div>
          </div>
        </div>
        <ChevronRight :size="16" class="chevron-icon" />
      </summary>
      <div
        v-if="isOpen"
        ref="contentRef"
        class="thought-content markdown-body"
        @toggle.capture="handleToggle"
      ></div>
    </details>
  </div>
</template>

<style lang="scss" scoped>
// --- Content entrance animation ---
@keyframes slideDownFade {
  from {
    opacity: 0;
    transform: translateY(-0.25rem);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

// --- Main thoughts container ---
.thought-block {
  position: relative;
  margin-bottom: 1.25rem;
  background: var(--color-thought-block-bg);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  border: 0.0625rem solid var(--color-border);
  border-left: 0.1875rem solid var(--color-border-hover);
  border-radius: var(--radius-xl);
  overflow: hidden;
  transition: border-color 0.3s ease, background 0.3s ease;
  --fade-color: var(--color-thought-block-bg);

  &:hover {
    border-left-color: var(--accent-color);
    background: var(--color-thought-block-hover-bg);
    --fade-color: var(--color-thought-block-hover-bg);
  }

  @media (max-width: 37.5rem) {
    border-radius: 0.5rem;
  }

  // Styles for the open state
  details[open] > summary {
    background: rgba(var(--accent-rgb), 0.05);
    border-bottom: 0.0625rem solid var(--color-border);

    .chevron-icon {
      transform: rotate(90deg);
      color: var(--accent-color);
    }

    .brain-icon {
      color: var(--accent-color);
    }
  }

  // --- Header (Summary) ---
  summary {
    padding: 0.75rem 1rem;
    color: var(--color-text-secondary);
    cursor: pointer;
    font-size: 0.85rem;
    font-weight: 600;
    -webkit-user-select: none;
    user-select: none;
    list-style: none;
    display: flex;
    align-items: center;
    justify-content: space-between;
    transition: all var(--transition-normal) ease;
    position: relative;
    z-index: 1;

    &::-webkit-details-marker {
      display: none;
    }

    &:hover {
      color: var(--color-text-primary);
      background: rgba(var(--accent-rgb), 0.02);
    }

    .summary-feed-container {
      display: flex;
      flex-direction: column;
      gap: 0.25rem;
      flex: 1;
    }

    .feed-list-wrapper {
      display: flex;
      flex-direction: column;
      gap: 0.25rem;
      position: relative;
    }

    .feed-item {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      font-size: 0.85rem;
      transition: all 0.4s cubic-bezier(0.4, 0, 0.2, 1);
      
      &.feed-item-active {
        opacity: 1;
        color: var(--color-text-primary);
        transform: translateX(0) scale(1);
      }

      &.feed-item-dimmed {
        opacity: 0.4;
        color: var(--color-text-secondary);
        transform: translateX(4px) scale(0.95);
        transform-origin: left center;
      }

      b { font-weight: 600; }
    }

    .text-accent { color: var(--accent-color); }
    .text-success { color: rgb(16, 185, 129); }
    .text-secondary { color: var(--color-text-secondary); }

    .feed-count {
      opacity: 0.7;
      font-size: 0.7rem;
      margin-left: 0.25rem;
      background: var(--color-background-mute);
      padding: 0.1rem 0.3rem;
      border-radius: var(--radius-sm);
    }

    .spin-icon {
      animation: icon-spin 1s linear infinite;
    }

    /* Transition Group Styles */
    .feed-list-enter-active,
    .feed-list-leave-active {
      transition: all 0.4s ease;
    }
    .feed-list-enter-from {
      opacity: 0;
      transform: translateY(10px) scale(0.95);
    }
    .feed-list-leave-to {
      opacity: 0;
      transform: translateY(-10px) scale(0.95);
    }
    .feed-list-leave-active {
      position: absolute;
    }

    .chevron-icon, .brain-icon {
      transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
    }
  }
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

// --- Inner Markdown container ---
.thought-content {
  padding: 1rem 1.25rem;
  color: var(--color-text-secondary);
  font-size: 0.9rem;
  line-height: 1.6;
  animation: slideDownFade 0.3s ease-out;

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
      transition: all var(--transition-normal);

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
      }

      .tool-chevron {
        display: inline-block;
        width: 8px;
        height: 8px;
        border-right: 2px solid var(--color-text-muted);
        border-bottom: 2px solid var(--color-text-muted);
        transform: rotate(45deg);
        transition: transform var(--transition-normal);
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

  // Support legacy details format too
  details:not(.tool-completed):not(.tool-call) {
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
        transition: transform var(--transition-normal);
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
        transition: all var(--transition-normal);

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

// --- STYLES FOR THE LIVE TOOL PREVIEW ---
.live-preview-box {
  margin-top: 0.75rem;
  padding: 0.75rem;
  background: var(--color-background-soft);
  border: 0.0625rem solid var(--color-border);
  border-radius: var(--radius-lg);
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  cursor: default;
  font-family: system-ui, -apple-system, sans-serif;
  animation: slideDownFade 0.3s ease-out;
  width: 100%;
  box-sizing: border-box;

  .live-preview-header {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    font-size: 0.75rem;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    font-weight: 600;
    color: var(--color-text-secondary);

    .pulse-dot {
      width: 8px;
      height: 8px;
      background: var(--accent-color, #3498db);
      border-radius: 50%;
      box-shadow: 0 0 0 0 rgba(var(--accent-rgb, 52, 152, 219), 0.7);
      animation: pulse-live 1.5s infinite;

      &.completed {
        background: rgb(16, 185, 129);
        box-shadow: none;
        animation: none;
      }
    }
  }

  .live-preview-columns {
    display: grid;
    grid-template-columns: 1fr;
    gap: 0.75rem;
    max-height: 15rem;
    overflow-y: auto;
    overscroll-behavior-y: auto;
    width: 100%;
    scrollbar-width: thin;
    scrollbar-color: var(--color-border-hover, #ccc) transparent;

    &::-webkit-scrollbar {
      width: 0.25rem;
    }
    &::-webkit-scrollbar-thumb {
      background: var(--color-border-hover, #ccc);
      border-radius: var(--radius-md);
    }

    @media (min-width: 48rem) {
      grid-template-columns: repeat(2, 1fr);
      max-height: none;
      overflow-y: hidden;
    }
  }

  .preview-col {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    background: var(--color-background-mute);
    border: 0.0625rem solid rgba(var(--color-text-muted-rgb, 120, 120, 120), 0.15);
    border-radius: var(--radius-md);
    padding: 0.5rem;
    overflow-y: visible;
    overflow-x: auto;
    overscroll-behavior-y: auto;
    max-height: none;
    box-sizing: border-box;
    scrollbar-width: thin;
    scrollbar-color: var(--color-border-hover, #ccc) transparent;

    @media (min-width: 48rem) {
      overflow-y: auto;
      max-height: 10rem;
    }

    /* Smooth, thin scrollbars for the columns */
    &::-webkit-scrollbar {
      width: 0.25rem;
      height: 0.25rem;
    }
    &::-webkit-scrollbar-track {
      background: transparent;
    }
    &::-webkit-scrollbar-thumb {
      background: var(--color-border-hover, #ccc);
      border-radius: var(--radius-md);
    }
    &::-webkit-scrollbar-thumb:hover {
      background: var(--color-text-muted, #888);
    }

    &.flex-center {
      justify-content: center;
      align-items: center;
      background: rgba(var(--accent-rgb), 0.01);
      border-style: dashed;
      min-height: 4rem;
    }
  }

  .preview-col-label {
    font-size: 0.7rem;
    font-weight: 700;
    text-transform: uppercase;
    color: var(--color-text-muted);
  }

  .preview-code {
    margin: 0;
    font-family: 'Fira Code', 'Cascadia Code', monospace;
    font-size: 0.725rem;
    color: var(--color-text-primary);
    white-space: pre-wrap;
    word-break: break-word;
    background: transparent;
    padding: 0;
    border: none;
  }

  .preview-spinner-wrapper {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.5rem;
    color: var(--color-text-muted);
    font-size: 0.75rem;

    .waiting-text {
      animation: text-pulse-live 1.5s infinite;
    }
  }
}

@keyframes pulse-live {
  0% {
    transform: scale(0.95);
    box-shadow: 0 0 0 0 rgba(var(--accent-rgb, 52, 152, 219), 0.7);
  }
  70% {
    transform: scale(1);
    box-shadow: 0 0 0 6px rgba(var(--accent-rgb, 52, 152, 219), 0);
  }
  100% {
    transform: scale(0.95);
    box-shadow: 0 0 0 0 rgba(var(--accent-rgb, 52, 152, 219), 0);
  }
}

@keyframes text-pulse-live {
  0%, 100% { opacity: 0.6; }
  50% { opacity: 1; }
}

// --- STYLES FOR CODE HEIGHT LIMITING AND EXPAND BUTTONS ---
:deep(.code-scroll-container) {
  overflow: hidden;
  transition: max-height 0.3s ease;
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
    transition: all var(--transition-normal);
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