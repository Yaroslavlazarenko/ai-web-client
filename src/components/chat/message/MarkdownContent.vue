<script setup lang="ts">
/**
 * MarkdownContent — renders a message body. For model messages it injects pre-rendered
 * markdown HTML (with syntax highlighting via useHighlight) plus the reasoning ThoughtBlock;
 * for user messages it shows plain text. Also handles in-content interactions: copy buttons
 * for code blocks and tables, table width expansion/resizing, copyable inline math, and full-screen image preview.
 */
import { ref, watch, onUnmounted, nextTick, createApp, h } from 'vue';
import ThoughtBlock from './ThoughtBlock.vue';
import ArtifactViewer from './ArtifactViewer.vue';
import { useHighlight } from '../../../composables/chat/useHighlight';
import { useUIStore } from '../../../stores/ui';
import { useChatStore } from '../../../stores/chat';
import { useSessionStore } from '../../../stores/sessions';

const props = defineProps<{
  messageId: string;     // ID of the owning message (used by useHighlight to scope highlighting)
  role: string;          // 'model' renders HTML markdown; anything else renders plain user text
  text: string;          // Raw text body (shown verbatim for user messages)
  html?: string;         // Pre-rendered markdown HTML for model messages
  thought?: string;      // Raw reasoning/thought text (passed to ThoughtBlock)
  thoughtHtml?: string;  // Pre-rendered reasoning HTML (presence toggles the ThoughtBlock)
}>();

const uiStore = useUIStore();
const chatStore = useChatStore();
const sessionStore = useSessionStore();
const rootRef = ref<HTMLElement | null>(null);
useHighlight(rootRef, props.messageId);

// --- Artifact hydration: mount ArtifactViewer into placeholder divs after v-html ---
let artifactApps: Array<{ unmount: () => void }> = [];

const cleanupArtifactApps = () => {
  artifactApps.forEach(app => { try { app.unmount(); } catch {} });
  artifactApps = [];
};

const isMessageGenerating = () => chatStore.generatingMessageId === props.messageId;

let stateDebounceTimer: ReturnType<typeof setTimeout> | null = null;

const handleArtifactStateChange = (title: string, state: any) => {
  if (stateDebounceTimer) clearTimeout(stateDebounceTimer);
  stateDebounceTimer = setTimeout(() => {
    const msgs = sessionStore.currentMessages;
    const idx = msgs.findIndex(m => m.id === props.messageId);
    if (idx === -1) return;
    const msg = msgs[idx];
    const updated = {
      ...msg,
      artifactState: { ...(msg.artifactState || {}), [title]: state }
    };
    const newMsgs = [...msgs];
    newMsgs[idx] = updated;
    sessionStore.currentMessages = newMsgs;
  }, 500);
};

const hydrateArtifacts = () => {
  if (!rootRef.value) return;
  if (isMessageGenerating()) return;

  const placeholders = rootRef.value.querySelectorAll('.artifact-placeholder');
  if (placeholders.length === 0) {
    if (artifactApps.length) cleanupArtifactApps();
    return;
  }

  const unhydrated = rootRef.value.querySelectorAll('.artifact-placeholder:not([data-hydrated])');
  if (unhydrated.length === 0) return;

  cleanupArtifactApps();

  placeholders.forEach((el) => {
    const title = el.getAttribute('data-artifact-title') || 'Interactive Artifact';
    const encodedCode = el.getAttribute('data-artifact-code') || '';
    let code = '';
    try { code = decodeURIComponent(encodedCode); } catch { code = encodedCode; }
    if (!code) return;

    el.setAttribute('data-hydrated', 'true');
    const app = createApp({
      render: () => h(ArtifactViewer, { code, title, onStateChange: handleArtifactStateChange })
    });
    app.mount(el);
    artifactApps.push(app);
  });
};

// Execute <script> tags that v-html/innerHTML silently ignores.
// Intercepts setInterval/setTimeout so timers are cleaned up on unmount.
const executedScripts = new Set<string>();
const activeTimers: Array<{ type: 'interval' | 'timeout'; id: number }> = [];
const globalEval = (0, eval); // indirect eval = global scope

const executeInlineScripts = () => {
  if (!rootRef.value) return;
  if (isMessageGenerating()) return;

  const scripts = rootRef.value.querySelectorAll('script');
  scripts.forEach((el) => {
    const code = el.textContent || '';
    if (!code.trim()) return;
    if (executedScripts.has(code)) return;
    executedScripts.add(code);

    const origSetInterval = window.setInterval;
    const origSetTimeout = window.setTimeout;
    (window as any).setInterval = (...args: any[]) => {
      const id = origSetInterval.apply(window, args as any);
      activeTimers.push({ type: 'interval', id: id as unknown as number });
      return id;
    };
    (window as any).setTimeout = (...args: any[]) => {
      const id = origSetTimeout.apply(window, args as any);
      activeTimers.push({ type: 'timeout', id: id as unknown as number });
      return id;
    };
    try { globalEval(code); } catch (e) { console.warn('[inline script error]', e); }
    window.setInterval = origSetInterval;
    window.setTimeout = origSetTimeout;
  });
};

const cleanupInlineScripts = () => {
  activeTimers.forEach(t => {
    if (t.type === 'interval') clearInterval(t.id);
    else clearTimeout(t.id);
  });
  activeTimers.length = 0;
  executedScripts.clear();
};

// Re-check hydration and scripts when html changes or generation stops
const postRender = () => { nextTick(() => { hydrateArtifacts(); executeInlineScripts(); }); };
watch(() => props.html, postRender, { flush: 'post', immediate: true });
watch(() => chatStore.generatingMessageId, postRender, { flush: 'post' });

onUnmounted(() => { cleanupArtifactApps(); cleanupInlineScripts(); });

// Extract table cells as a clean 2D string matrix
const extractTableData = (table: HTMLTableElement): string[][] => {
  const rows = Array.from(table.querySelectorAll('tr'));
  return rows.map(row => {
    const cells = Array.from(row.querySelectorAll('th, td'));
    return cells.map(cell => (cell.textContent || '').trim());
  }).filter(row => row.length > 0);
};

// Serialize HTML table to clean, aligned Markdown format
const extractTableToMarkdown = (table: HTMLTableElement): string => {
  const data = extractTableData(table);
  if (data.length === 0) return '';
  const numCols = Math.max(...data.map(r => r.length));
  if (numCols === 0) return '';

  const colWidths: number[] = new Array(numCols).fill(3);
  data.forEach(row => {
    for (let c = 0; c < numCols; c++) {
      const cellText = (row[c] || '').replace(/\r?\n/g, ' ').replace(/\|/g, '\\|');
      if (cellText.length > colWidths[c]) {
        colWidths[c] = cellText.length;
      }
    }
  });

  const lines: string[] = [];

  // Header row
  const headerRow = data[0] || [];
  const headerCells: string[] = [];
  for (let c = 0; c < numCols; c++) {
    const text = (headerRow[c] || '').replace(/\r?\n/g, ' ').replace(/\|/g, '\\|');
    headerCells.push(text.padEnd(colWidths[c], ' '));
  }
  lines.push(`| ${headerCells.join(' | ')} |`);

  // Separator row
  const sepCells = colWidths.map(w => '-'.repeat(Math.max(w, 3)));
  lines.push(`| ${sepCells.join(' | ')} |`);

  // Body rows
  for (let r = 1; r < data.length; r++) {
    const row = data[r] || [];
    const rowCells: string[] = [];
    for (let c = 0; c < numCols; c++) {
      const text = (row[c] || '').replace(/\r?\n/g, ' ').replace(/\|/g, '\\|');
      rowCells.push(text.padEnd(colWidths[c], ' '));
    }
    lines.push(`| ${rowCells.join(' | ')} |`);
  }

  return lines.join('\n');
};

// Serialize HTML table to Unicode box table (clean monospace frame)
const extractTableToUnicode = (table: HTMLTableElement): string => {
  const data = extractTableData(table);
  if (data.length === 0) return '';
  const numCols = Math.max(...data.map(r => r.length));
  if (numCols === 0) return '';

  const colWidths: number[] = new Array(numCols).fill(1);
  data.forEach(row => {
    for (let c = 0; c < numCols; c++) {
      const cellText = (row[c] || '').replace(/\r?\n/g, ' ');
      if (cellText.length > colWidths[c]) {
        colWidths[c] = cellText.length;
      }
    }
  });

  const lines: string[] = [];

  // Top border: ┌───┬───┐
  const topBorder = '┌' + colWidths.map(w => '─'.repeat(w + 2)).join('┬') + '┐';
  lines.push(topBorder);

  // Header row
  const headerRow = data[0] || [];
  const headerCells: string[] = [];
  for (let c = 0; c < numCols; c++) {
    const text = (headerRow[c] || '').replace(/\r?\n/g, ' ');
    headerCells.push(' ' + text.padEnd(colWidths[c], ' ') + ' ');
  }
  lines.push('│' + headerCells.join('│') + '│');

  // Separator under header: ├───┼───┤
  const midBorder = '├' + colWidths.map(w => '─'.repeat(w + 2)).join('┼') + '┤';
  lines.push(midBorder);

  // Data rows
  for (let r = 1; r < data.length; r++) {
    const row = data[r] || [];
    const rowCells: string[] = [];
    for (let c = 0; c < numCols; c++) {
      const text = (row[c] || '').replace(/\r?\n/g, ' ');
      rowCells.push(' ' + text.padEnd(colWidths[c], ' ') + ' ');
    }
    lines.push('│' + rowCells.join('│') + '│');
  }

  // Bottom border: └───┴───┘
  const botBorder = '└' + colWidths.map(w => '─'.repeat(w + 2)).join('┴') + '┘';
  lines.push(botBorder);

  return lines.join('\n');
};

// Serialize a rendered HTML table to TSV (tab/newline-separated, with CSV-style quoting) for Excel/Sheets
const extractTableToTSV = (table: HTMLTableElement): string => {
  const rows = Array.from(table.querySelectorAll('tr'));
  return rows.map(row => {
    const cells = Array.from(row.querySelectorAll('th, td'));
    return cells.map(cell => {
      let text = (cell.textContent || '').trim();
      if (text.includes('\t') || text.includes('\n') || text.includes('"')) {
        text = `"${text.replace(/"/g, '""')}"`;
      }
      return text;
    }).join('\t');
  }).join('\n');
};

// Render table directly to Canvas 2D and write PNG blob to system clipboard (tight crop without outer margins)
const copyTableAsImage = async (table: HTMLTableElement, btn: HTMLElement) => {
  try {
    const data = extractTableData(table);
    if (data.length === 0) return;

    const numRows = data.length;
    const numCols = Math.max(...data.map(r => r.length));
    if (numCols === 0) return;

    const isDark = document.documentElement.classList.contains('dark') ||
                   !document.documentElement.classList.contains('light');

    // Theme palette
    const colors = {
      cardBg: isDark ? '#16191f' : '#ffffff',
      cardBorder: isDark ? '#2b303c' : '#e2e5eb',
      headerBg: isDark ? '#1f242d' : '#f4f6f9',
      rowAltBg: isDark ? '#1a1e26' : '#fafbfc',
      textHeader: isDark ? '#ffffff' : '#0f1419',
      textBody: isDark ? '#d1d5db' : '#27272a',
      gridLines: isDark ? '#2b303c' : '#e2e5eb'
    };

    const fontHeader = '600 14px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    const fontBody = '400 14px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    const cellPaddingX = 14;
    const rowHeight = 40;

    // Temporary measuring canvas
    const measureCanvas = document.createElement('canvas');
    const measureCtx = measureCanvas.getContext('2d');
    if (!measureCtx) throw new Error('Cannot get canvas 2d context');

    // Measure column widths based on text content
    const colWidths: number[] = new Array(numCols).fill(60);
    for (let c = 0; c < numCols; c++) {
      for (let r = 0; r < numRows; r++) {
        const text = data[r]?.[c] || '';
        measureCtx.font = r === 0 ? fontHeader : fontBody;
        const textWidth = measureCtx.measureText(text).width;
        colWidths[c] = Math.max(colWidths[c], Math.ceil(textWidth) + 2 * cellPaddingX);
      }
    }

    const tableWidth = colWidths.reduce((a, b) => a + b, 0);
    const tableHeight = numRows * rowHeight;

    const scale = 2; // 2x Retina DPI
    const canvas = document.createElement('canvas');
    canvas.width = tableWidth * scale;
    canvas.height = tableHeight * scale;

    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Cannot get canvas 2d context');

    ctx.scale(scale, scale);

    // 1. Draw table background
    ctx.fillStyle = colors.cardBg;
    ctx.fillRect(0, 0, tableWidth, tableHeight);

    // 2. Draw header background
    ctx.fillStyle = colors.headerBg;
    ctx.fillRect(0, 0, tableWidth, rowHeight);

    // 3. Draw rows, alternating backgrounds, borders and texts
    let currentY = 0;
    for (let r = 0; r < numRows; r++) {
      const row = data[r] || [];
      const isHeader = r === 0;

      // Row alternating background for body
      if (!isHeader && r % 2 === 0) {
        ctx.fillStyle = colors.rowAltBg;
        ctx.fillRect(0, currentY, tableWidth, rowHeight);
      }

      // Horizontal border below row
      if (r < numRows - 1) {
        ctx.beginPath();
        ctx.strokeStyle = colors.gridLines;
        ctx.lineWidth = 1;
        ctx.moveTo(0, currentY + rowHeight);
        ctx.lineTo(tableWidth, currentY + rowHeight);
        ctx.stroke();
      }

      // Draw cell texts and vertical dividers
      let currentX = 0;
      for (let c = 0; c < numCols; c++) {
        const text = row[c] || '';
        const colWidth = colWidths[c];

        // Vertical divider between columns
        if (c > 0) {
          ctx.beginPath();
          ctx.strokeStyle = colors.gridLines;
          ctx.lineWidth = 1;
          ctx.moveTo(currentX, currentY);
          ctx.lineTo(currentX, currentY + rowHeight);
          ctx.stroke();
        }

        // Text
        ctx.font = isHeader ? fontHeader : fontBody;
        ctx.fillStyle = isHeader ? colors.textHeader : colors.textBody;
        ctx.textBaseline = 'middle';
        ctx.fillText(text, currentX + cellPaddingX, currentY + rowHeight / 2);

        currentX += colWidth;
      }

      currentY += rowHeight;
    }

    // 4. Outer border
    ctx.strokeStyle = colors.cardBorder;
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, tableWidth - 1, tableHeight - 1);

    // 5. Create Blob Promise and write to Clipboard synchronously during user gesture (Required by Safari/WebKit)
    const blobPromise = new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((b) => {
        if (b) resolve(b);
        else reject(new Error('Canvas toBlob failed'));
      }, 'image/png');
    });

    if (navigator.clipboard && typeof window.ClipboardItem !== 'undefined') {
      try {
        const clipboardItem = new ClipboardItem({ 'image/png': blobPromise });
        await navigator.clipboard.write([clipboardItem]);
      } catch (clipErr) {
        const b = await blobPromise;
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': b })]);
      }
    } else {
      await copyToClipboard(extractTableToMarkdown(table), btn);
      return;
    }

    btn.classList.add('copied');
    setTimeout(() => btn.classList.remove('copied'), 2000);
  } catch (err) {
    console.error('Failed to copy table as image:', err);
    const md = extractTableToMarkdown(table);
    await copyToClipboard(md, btn);
  }
};

// Drag-to-resize table wrapper: dragging either edge smoothly expands the table while keeping it centered
let activeResizeWrapper: HTMLElement | null = null;
let activeSide: 'left' | 'right' = 'right';
let startX = 0;
let startWidth = 0;
let parentWidth = 0;

const onTableResizeMove = (e: MouseEvent) => {
  if (!activeResizeWrapper) return;
  const delta = activeSide === 'right' ? (e.clientX - startX) : (startX - e.clientX);
  const minWidth = 280;
  const newWidth = Math.max(minWidth, startWidth + 2 * delta);

  if (newWidth <= parentWidth) {
    activeResizeWrapper.style.maxWidth = '';
    activeResizeWrapper.style.width = '';
    activeResizeWrapper.style.marginLeft = '';
    activeResizeWrapper.classList.remove('is-stretched');
  } else {
    activeResizeWrapper.style.maxWidth = 'none';
    activeResizeWrapper.style.width = `${newWidth}px`;
    activeResizeWrapper.style.marginLeft = `calc((100% - ${newWidth}px) / 2)`;
    activeResizeWrapper.classList.add('is-stretched');
  }
};

const onTableResizeEnd = () => {
  if (activeResizeWrapper) {
    activeResizeWrapper.classList.remove('is-resizing');
    activeResizeWrapper = null;
  }
  document.body.style.cursor = '';
  document.body.style.userSelect = '';
  window.removeEventListener('mousemove', onTableResizeMove);
  window.removeEventListener('mouseup', onTableResizeEnd);
  window.dispatchEvent(new Event('resize'));
};

const initTableResize = (handle: HTMLElement, e: MouseEvent) => {
  if (window.innerWidth < 768) return;
  const wrapper = handle.closest('.table-wrapper') as HTMLElement | null;
  if (!wrapper) return;

  e.preventDefault();
  e.stopPropagation();

  window.dispatchEvent(new CustomEvent('pause-typewriter', { detail: 10000 }));

  activeResizeWrapper = wrapper;
  activeSide = (handle.getAttribute('data-side') as 'left' | 'right') || 'right';
  startX = e.clientX;
  startWidth = wrapper.getBoundingClientRect().width;
  parentWidth = wrapper.parentElement?.clientWidth || startWidth;

  wrapper.classList.add('is-resizing');
  document.body.style.cursor = 'col-resize';
  document.body.style.userSelect = 'none';

  window.addEventListener('mousemove', onTableResizeMove);
  window.addEventListener('mouseup', onTableResizeEnd);
};

const resetTableWidth = (wrapper: HTMLElement) => {
  wrapper.style.width = '';
  wrapper.style.maxWidth = '';
  wrapper.style.marginLeft = '';
  wrapper.classList.remove('is-stretched');
  window.dispatchEvent(new Event('resize'));
};

onUnmounted(() => {
  if (activeResizeWrapper) {
    onTableResizeEnd();
  }
});

const copyTextFallback = (text: string): boolean => {
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    textarea.style.top = '-9999px';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const success = document.execCommand('copy');
    document.body.removeChild(textarea);
    return success;
  } catch (e) {
    return false;
  }
};

const copyToClipboard = async (text: string, el: HTMLElement, isInline = false) => {
  let copied = false;
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      copied = true;
    }
  } catch (err) {
    copied = copyTextFallback(text);
  }

  if (!copied) {
    copied = copyTextFallback(text);
  }

  if (copied) {
    if (isInline) {
      el.classList.add('math-copied-success');
      setTimeout(() => el.classList.remove('math-copied-success'), 1000);
    } else {
      el.classList.add('copied');
      setTimeout(() => el.classList.remove('copied'), 2000);
    }
  }
};

// Delegated mousedown handler: handles table resize handle drag start immediately on mousedown
const handleContentMouseDown = (event: MouseEvent) => {
  const target = event.target as HTMLElement;
  const resizeHandle = target.closest('.table-resize-handle') as HTMLElement | null;
  if (resizeHandle) {
    initTableResize(resizeHandle, event);
  }
};

// Delegated click handler for the injected markdown: opens images full-screen and
// services the various copy buttons (code, table, inline math) on trusted click gestures.
const handleContentClick = (event: MouseEvent) => {
  const target = event.target as HTMLElement;

  if (target.tagName === 'IMG') {
    const src = target.getAttribute('src');
    if (src) {
      const alt = target.getAttribute('alt') || 'Image';
      uiStore.fullScreenImage = {
        id: crypto.randomUUID(),
        name: alt,
        content: '',
        url: src,
        type: 'image'
      };
    }
    return;
  }

  const btn = target.closest('.copy-btn') as HTMLElement;
  if (btn) {
    event.stopPropagation();
    window.dispatchEvent(new CustomEvent('pause-typewriter', { detail: 1500 }));

    const table = btn.closest('.table-wrapper')?.querySelector('table');
    if (table) {
      if (btn.classList.contains('copy-table-img-btn')) {
        copyTableAsImage(table, btn);
        return;
      }
      if (btn.classList.contains('copy-table-text-btn') || btn.classList.contains('copy-table-md-btn') || btn.classList.contains('copy-table-btn')) {
        const text = extractTableToMarkdown(table);
        copyToClipboard(text, btn);
        return;
      }
    }

    const code = btn.getAttribute('data-clipboard-code');
    if (code) copyToClipboard(decodeURIComponent(code), btn);
    return;
  }

  const math = target.closest('.copyable-math') as HTMLElement;
  if (math) {
    event.stopPropagation();
    window.dispatchEvent(new CustomEvent('pause-typewriter', { detail: 1000 }));
    const code = math.getAttribute('data-clipboard-code');
    if (code) copyToClipboard(decodeURIComponent(code), math, true);
  }
};

const handleContentDblClick = (event: MouseEvent) => {
  const target = event.target as HTMLElement;
  const resizeHandle = target.closest('.table-resize-handle') as HTMLElement | null;
  if (resizeHandle) {
    event.preventDefault();
    event.stopPropagation();
    const wrapper = resizeHandle.closest('.table-wrapper') as HTMLElement | null;
    if (wrapper) {
      resetTableWidth(wrapper);
    }
  }
};
</script>

<template>
  <div class="content-body" @click="handleContentClick" @mousedown="handleContentMouseDown" @dblclick="handleContentDblClick">
    <ThoughtBlock v-if="thoughtHtml" :thought-html="thoughtHtml" :thought="thought" :message-id="messageId" />
    <div ref="rootRef" class="message-text-content">
      <div v-if="role === 'model' || (role === 'error' && html)" class="markdown-body" v-html="html"></div>
      <div v-else class="user-text">{{ text }}</div>
    </div>
  </div>
</template>

<!-- IMPORTANT: Global styles for the dot animation so v-html doesn't strip them -->
<style lang="scss">
@keyframes code-dot-jump {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-0.25rem); }
}

@keyframes artifact-placeholder-pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.4; }
}

/* Static placeholder shown while the message is still streaming (before hydration) */
.artifact-placeholder:not([data-hydrated]) {
  margin: 1.125rem 0;
  border: 0.0625rem solid var(--color-border);
  border-radius: var(--radius-xl);
  overflow: hidden;
  background: var(--color-code-bg);

  &::before {
    content: attr(data-artifact-title);
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.5rem 1rem;
    background: var(--color-code-header-bg);
    border-bottom: 0.0625rem solid var(--color-border);
    font-size: 0.8125rem;
    font-weight: 600;
    color: var(--color-text-primary);
  }

  &::after {
    content: 'Loading...';
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 2rem;
    color: var(--color-text-muted);
    font-size: 0.8125rem;
    animation: artifact-placeholder-pulse 2s ease-in-out infinite;
  }
}

mark.search-highlight {
  background-color: rgba(var(--accent-rgb), 0.35);
  color: inherit;
  border-radius: 0.125rem;
  padding: 0 0.125rem;
  
  &.active {
    background-color: var(--accent-color) !important;
    color: var(--color-on-accent) !important;
    box-shadow: 0 0 0.5rem var(--accent-color);
  }
}
</style>

<style lang="scss" scoped>
@mixin custom-scrollbar {
  &::-webkit-scrollbar {
    height: 0.375rem;
  }
  &::-webkit-scrollbar-thumb {
    background: var(--color-border-hover);
    border-radius: var(--radius-lg);

    &:hover {
      background: var(--color-text-muted);
    }
  }
}

.user-text {
  line-height: 1.6;
  color: var(--color-text-primary);
  white-space: pre-wrap;
  font-size: 1rem;
  word-break: break-word;
}

.markdown-body {
  font-size: 1rem;
  line-height: 1.7;
  color: var(--color-text-primary);

  :deep() {
    > *:first-child { margin-top: 0; }
    p { margin-bottom: 1.2em; }

    h1, h2, h3 {
      color: var(--color-text-primary);
      margin: 1.5em 0 0.8em;
      font-weight: 600;
      line-height: 1.3;
    }

    ul, ol {
      margin-bottom: 1em;
      padding-left: 1.5em;
    }

    li { margin-bottom: 0.5em; }

    strong, b { font-weight: 600; color: var(--color-text-primary); }
    em, i { font-style: italic; color: var(--color-text-primary); }

    a {
      color: var(--color-info);
      text-decoration: none;
      transition: color var(--transition-normal) ease, text-decoration var(--transition-normal) ease;

      &:hover {
        text-decoration: underline;
        color: var(--color-info);
        filter: brightness(1.2);
      }
    }

    blockquote {
      margin: 1.5em 0;
      padding: 0.625rem 1rem;
      border-left: 0.1875rem solid var(--color-border);
      background: rgba(var(--accent-rgb), 0.05);
      border-radius: 0 var(--radius-md) var(--radius-md) 0;
      color: var(--color-text-muted);
      font-style: italic;

      p:last-child { margin-bottom: 0; }
    }

    hr {
      height: 0.0625rem;
      background-color: var(--color-border);
      border: none;
      margin: 1.5rem 0;
    }

    img {
      max-width: 100%;
      height: auto;
      border-radius: 0.5rem;
      margin: 1em 0;
      cursor: zoom-in;
      transition: opacity var(--transition-fast) ease;

      &:hover {
        opacity: 0.9;
      }
    }

    ul ul, ol ol, ul ol, ol ul {
      margin-top: 0.5em;
      margin-bottom: 0;
    }

    .table-wrapper {
      margin: 1.125rem 0;
      max-width: 100%;
      position: relative;
      transition: width var(--transition-normal) cubic-bezier(0.2, 0, 0, 1), margin-left var(--transition-normal) cubic-bezier(0.2, 0, 0, 1);

      &.is-resizing {
        transition: none !important;
        user-select: none;
      }

      &.is-stretched {
        max-width: none !important;
        position: relative;
        z-index: 3;
      }
    }

    .table-scroll-area {
      width: 100%;
      overflow-x: auto;
      background: transparent;
      -webkit-overflow-scrolling: touch;
      @include custom-scrollbar;
    }

    table {
      width: 100%;
      border-collapse: collapse;
      margin: 0;
      font-size: 0.9rem;
      min-width: max-content;

      th, td {
        border: 0.0625rem solid var(--color-border);
        padding: 0.625rem 0.875rem;
        text-align: left;
      }

      th {
        background: var(--color-background-soft);
        font-weight: 600;
        color: var(--color-text-primary);
        white-space: nowrap;
      }

      tr:nth-child(even) { background: rgba(var(--accent-rgb), 0.02); }
      tr:hover { background: rgba(var(--accent-rgb), 0.04); }
    }

    code:not(pre code) {
      background: rgba(var(--accent-rgb), 0.1);
      padding: 0.125rem 0.3125rem;
      border-radius: var(--radius-sm);
      font-family: 'Fira Code', 'Cascadia Code', monospace;
      font-size: 0.9em;
    }

    .code-wrapper {
      position: relative;
      background: var(--color-code-bg);
      border: 0.0625rem solid var(--color-border);
      border-radius: var(--radius-xl);
      margin: 1.125rem 0;
      display: flex;
      flex-direction: column;
      overflow: clip;

      pre {
        margin: 0;
        padding: 1rem;
        overflow-x: auto;
        font-family: 'Fira Code', 'Cascadia Code', monospace;
        font-size: 0.9rem;
        line-height: 1.5;
        background: transparent !important;

        @include custom-scrollbar;
      }
    }

    .code-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      background: var(--color-code-header-bg);
      padding: 0.5rem 1rem;
      border-bottom: 0.0625rem solid var(--color-border);
      position: sticky;
      top: -1.25rem;
      z-index: 4;
    }

    .code-lang {
      font-size: 0.75rem;
      color: var(--color-code-header-text);
      font-family: monospace;
      font-weight: 600;
      text-transform: uppercase;
      white-space: nowrap;
    }

    .table-resize-handle {
      position: absolute;
      top: 0;
      bottom: 0;
      width: 0.875rem;
      cursor: col-resize;
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 5;
      touch-action: none;
      opacity: 0;
      transition: opacity var(--transition-normal) ease, background-color var(--transition-fast) ease;

      &.handle-left {
        left: 0;
        border-top-left-radius: var(--radius-xl);
        border-bottom-left-radius: var(--radius-xl);
      }

      &.handle-right {
        right: 0;
        border-top-right-radius: var(--radius-xl);
        border-bottom-right-radius: var(--radius-xl);
      }

      .resize-handle-line {
        width: 0.1875rem;
        height: 2rem;
        border-radius: var(--radius-round);
        background: var(--color-border-hover);
        transition: background-color var(--transition-fast) ease, height var(--transition-fast) ease;
      }

      &:hover .resize-handle-line,
      .table-wrapper.is-resizing & .resize-handle-line {
        background: var(--accent-color);
        height: 3.5rem;
      }

      &:hover,
      .table-wrapper.is-resizing & {
        background: rgba(var(--accent-rgb), 0.08);
      }
    }

    .table-wrapper:hover .table-resize-handle,
    .table-wrapper.is-resizing .table-resize-handle {
      opacity: 1;
    }

    @media (max-width: 48rem) {
      .table-resize-handle {
        display: none !important;
      }
    }

    .table-copy-actions {
      display: flex;
      align-items: center;
      gap: 0.375rem;
      margin-left: auto;

      .copy-btn {
        margin-left: 0;
      }
    }

    .copy-btn {
      margin-left: auto;
      background: transparent;
      border: 0.0625rem solid var(--color-border);
      color: var(--color-code-header-text);
      padding: 0.25rem 0.625rem;
      border-radius: var(--radius-md);
      font-size: 0.75rem;
      font-family: system-ui, sans-serif;
      font-weight: 600;
      cursor: pointer;
      transition: all var(--transition-normal) cubic-bezier(0.4, 0, 0.2, 1);

      svg { flex-shrink: 0; stroke: currentColor; }

      &:hover:not(.copied) {
        background: rgba(var(--accent-rgb), 0.1);
        border-color: var(--accent-color);
        color: #ffffff;
      }

      &:active { transform: scale(0.95); }

      &.copied {
        background: rgba(var(--color-success-rgb), 0.15);
        border-color: var(--color-success);
        color: var(--color-success);

        .copy-default { display: none; }
        .copy-success { display: flex; }
      }
    }

    .copy-default, .copy-success {
      display: flex;
      align-items: center;
      gap: 0.375rem;
    }

    .copy-success { display: none; }

    /* --- CODE BLOCK GENERATION ANIMATION --- */
    .copy-default {
      .typing-dots {
        display: none;
        align-items: center;
        justify-content: center;
        gap: 0.1875rem;
        height: 0.875rem;
        margin-right: 0.25rem;

        span {
          display: block;
          width: 0.1875rem;
          height: 0.1875rem;
          background-color: currentColor;
          border-radius: var(--radius-round);
          animation: code-dot-jump 1.2s infinite ease-in-out;
        }
      }

      &.is-typing {
        .copy-icon { display: none; }
        .typing-dots { display: flex; }
        .copy-text { opacity: 0.8; }
      }
    }

    /* --- LATEX (MATH) --- */
    .math-content {
      padding: 1.5rem;
      background: var(--color-background-soft);
      text-align: center;
      overflow-x: auto;
      color: var(--color-text-primary);

      @include custom-scrollbar;
    }

    .copyable-math {
      cursor: pointer;
      display: inline-block;
      padding: 0 0.25rem;
      margin: 0 0.125rem;
      border-radius: var(--radius-sm);
      transition: all var(--transition-normal) ease;
      border: 0.0625rem solid transparent;

      &:hover {
        background: rgba(var(--accent-rgb), 0.1);
        border-color: rgba(var(--accent-rgb), 0.3);
      }

      * { pointer-events: none; }
    }

    .math-copied-success {
      background: rgba(var(--color-success-rgb), 0.2) !important;
      border-color: rgba(var(--color-success-rgb), 0.5) !important;
    }
  }
}
</style>