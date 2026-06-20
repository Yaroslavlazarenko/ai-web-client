<!-- src/components/chat/message/ThoughtBlock.vue -->
<script setup lang="ts">
import { ref, computed, watch, onMounted, onUpdated, onBeforeUpdate } from 'vue';
import { BrainCircuit, ChevronRight, Wrench, Loader2, Check } from 'lucide-vue-next';
import { useChatStore } from '../../../stores/chat';
import BaseButton from '../../ui/BaseButton.vue';

const props = defineProps<{ thoughtHtml: string; thought?: string; messageId?: string }>();

const chatStore = useChatStore();

const isThisMessageGenerating = computed(() => {
  if (!props.messageId) return false;
  return chatStore.isGenerating && chatStore.generatingMessageId === props.messageId;
});

const detailsRef = ref<HTMLDetailsElement | null>(null);

// Preserve inner details state during updates
const innerDetailsStates = ref<boolean[]>([]);

onBeforeUpdate(() => {
  if (detailsRef.value) {
    const detailsElements = detailsRef.value.querySelectorAll('.thought-content details');
    innerDetailsStates.value = Array.from(detailsElements).map(el => (el as HTMLDetailsElement).open);
  }
});

const handleToggle = (event: Event) => {
  const target = event.target as HTMLDetailsElement;
  if (target.tagName === 'DETAILS' && detailsRef.value) {
    const detailsElements = Array.from(detailsRef.value.querySelectorAll('.thought-content details'));
    const index = detailsElements.indexOf(target);
    if (index !== -1) {
      innerDetailsStates.value[index] = target.open;
    }
  }
};

const processedHtmlText = ref('');

watch(() => props.thoughtHtml, (newHtml) => {
  if (!newHtml) {
    processedHtmlText.value = '';
    return;
  }
  
  const parser = new DOMParser();
  const doc = parser.parseFromString(newHtml, 'text/html');
  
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

  const detailsElements = doc.querySelectorAll('details');
  const states = innerDetailsStates.value;
  detailsElements.forEach((el, index) => {
    if (index < states.length && states[index]) {
      el.setAttribute('open', '');
    }
  });

  processedHtmlText.value = doc.body.innerHTML;
}, { immediate: true });

const toggleDetails = () => {
  if (detailsRef.value) {
    detailsRef.value.open = !detailsRef.value.open;
  }
};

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
    return {
      id: name,
      name,
      count: group.total,
      status: group.total === group.completed ? 'completed' : 'running'
    };
  });
});

const FEED_MAX = 3;

const feedTools = computed(() => {
  if (groupedTools.value.length <= FEED_MAX) return groupedTools.value;
  return groupedTools.value.slice(-FEED_MAX);
});

const tryFormatAndUnescape = (text: string): string => {
  if (!text) return '';
  const trimmed = text.trim();
  
  // 1. Попытка десериализации как JSON
  try {
    const parsed = JSON.parse(trimmed);
    
    // Рекурсивно обходим дерево и форматируем вложенные JSON-строки, а также декодируем экранированные символы
    const walk = (obj: any): any => {
      if (typeof obj === 'string') {
        const strTrimmed = obj.trim();
        // Если это вложенная JSON-строка, парсим её рекурсивно
        if ((strTrimmed.startsWith('{') && strTrimmed.endsWith('}')) || (strTrimmed.startsWith('[') && strTrimmed.endsWith(']'))) {
          try {
            return walk(JSON.parse(strTrimmed));
          } catch (e) {}
        }
        // Декодируем стандартные последовательности типа \n и \t для красивого вывода
        return obj.replace(/\\n/g, '\n').replace(/\\t/g, '\t');
      }
      if (Array.isArray(obj)) {
        return obj.map(walk);
      }
      if (obj !== null && typeof obj === 'object') {
        const res: any = {};
        for (const key in obj) {
          res[key] = walk(obj[key]);
        }
        return res;
      }
      return obj;
    };
    
    const walked = walk(parsed);
    const jsonStr = JSON.stringify(walked, null, 2);
    // Декодируем экранированные новые строки и табы обратно для красивого отображения в теге <pre>
    return jsonStr.replace(/\\n/g, '\n').replace(/\\t/g, '\t');
  } catch (e) {
    // Если это не валидный JSON, просто красиво декодируем экранированные переносы и табы в тексте
    return trimmed
      .replace(/\\n/g, '\n')
      .replace(/\\t/g, '\t')
      .replace(/\\"/g, '"')
      .replace(/\\\\/g, '\\');
  }
};

const activeToolPreview = computed(() => {
  if (!props.thoughtHtml) return null;
  
  const parser = new DOMParser();
  const doc = parser.parseFromString(props.thoughtHtml, 'text/html');
  const allToolBlocks = doc.querySelectorAll('.tool-call, .tool-completed');
  if (allToolBlocks.length === 0) return null;
  
  // Находим самый последний блок инструмента
  const lastBlock = allToolBlocks[allToolBlocks.length - 1];
  const toolName = lastBlock.getAttribute('data-tool') || 'Unknown Tool';
  const isCompleted = lastBlock.classList.contains('tool-completed');
  
  let parameters = '';
  let result = '';
  
  if (isCompleted) {
    // Если выполнение завершено, ищем соответствующий блок tool-call, чтобы забрать параметры
    const callBlock = Array.from(allToolBlocks)
      .reverse()
      .find(el => el.classList.contains('tool-call') && el.getAttribute('data-tool') === toolName);
      
    if (callBlock) {
      const codeEl = callBlock.querySelector('.tool-content pre code');
      parameters = codeEl ? codeEl.textContent || '' : '';
    }
    
    const resCodeEl = lastBlock.querySelector('.tool-content pre code');
    result = resCodeEl ? resCodeEl.textContent || '' : '';
  } else {
    // Инструмент еще выполняется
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

const contentRef = ref<HTMLElement | null>(null);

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

watch(processedHtmlText, () => {
  setTimeout(() => {
    enhanceCodeBlocks();
  }, 50);
});

onMounted(() => {
  setTimeout(() => {
    enhanceCodeBlocks();
  }, 50);
});

onUpdated(() => {
  enhanceCodeBlocks();
});
</script>

<template>
  <div class="thought-block">
    <div class="left-click-area" @click="toggleDetails" @mousedown.prevent title="Toggle reasoning"></div>
    <div class="right-click-area" @click="toggleDetails" @mousedown.prevent title="Toggle reasoning"></div>
    <details ref="detailsRef">
      <summary>
        <div class="summary-feed-container">
          <TransitionGroup name="feed-list" tag="div" class="feed-list-wrapper" v-if="groupedTools.length > 0">
            <div 
              v-for="(tool, index) in feedTools" 
              :key="tool.id" 
              class="feed-item"
              :class="index === feedTools.length - 1 ? 'feed-item-active' : 'feed-item-dimmed'"
            >
              <Loader2 v-if="tool.status === 'running'" :size="14" class="spin-icon text-accent" />
              <Check v-else-if="tool.status === 'completed'" :size="14" class="text-success" />
              <Wrench v-else :size="14" class="text-secondary" />
              <span>
                {{ tool.status === 'running' ? 'Using' : 'Used' }} <b>{{ tool.name }}</b>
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
        ref="contentRef" 
        class="thought-content markdown-body" 
        v-html="processedHtmlText" 
        @toggle.capture="handleToggle"
      ></div>
    </details>
  </div>
</template>

<style lang="scss" scoped>
// --- Анимация появления контента ---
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

// --- Главный контейнер размышлений ---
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

  // Стили для открытого состояния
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

  // --- Заголовок (Summary) ---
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

// --- Внутренний контейнер с Markdown ---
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

// --- СПЕЦИФИЧНЫЕ СТИЛИ ДЛЯ ИНЪЕКТИРОВАННОГО MARKDOWN ---
:deep(.thought-content.markdown-body) {

  p { margin-top: 0; margin-bottom: 0.625rem; }
  p:last-child { margin-bottom: 0; }

  // --- СТИЛИ ДЛЯ ИНСТРУМЕНТОВ ---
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

  // 3. БЛОКИ КОДА И КНОПКА КОПИРОВАНИЯ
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

        // Выравнивание иконок и текста
        .copy-default, .copy-success {
          display: flex;
          align-items: center;
          gap: 0.375rem;
        }

        // Логика переключения стейтов (копирование)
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

  // Если блок кода лежит прямо внутри спойлера (как отчет), убираем у него двойные рамки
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

// --- СТИЛИ ДЛЯ ЛАЙВ-ПРЕВЬЮ ИНСТРУМЕНТОВ ---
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
    max-height: none;
    box-sizing: border-box;
    scrollbar-width: thin;
    scrollbar-color: var(--color-border-hover, #ccc) transparent;

    @media (min-width: 48rem) {
      overflow-y: auto;
      max-height: 10rem;
    }

    /* Плавные и тонкие скроллбары для колонок */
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

// --- СТИЛИ ОГРАНИЧЕНИЯ ВЫСОТЫ КОДА И КНОПОК РАСКРЫТИЯ ---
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

// Принудительно делаем обертку кода позиционируемой, чтобы центрировать градиент
:deep(.code-wrapper) {
  position: relative !important;
}
</style>