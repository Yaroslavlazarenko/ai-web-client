<script setup lang="ts">
import ThoughtBlock from './ThoughtBlock.vue';

const props = defineProps<{
  role: string;
  text: string;
  html?: string;
  thought?: string;
  thoughtHtml?: string;
}>();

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

const handleContentClick = (event: MouseEvent) => {
  const target = event.target as HTMLElement;

  const btn = target.closest('.copy-btn') as HTMLElement;
  if (btn) {
    window.dispatchEvent(new CustomEvent('pause-typewriter', { detail: 1500 }));

    if (btn.classList.contains('copy-table-btn')) {
      const table = btn.closest('.table-wrapper')?.querySelector('table');
      if (table) {
        const tsv = extractTableToTSV(table);
        copyToClipboard(tsv, btn);
      }
      return;
    }

    const code = btn.getAttribute('data-clipboard-code');
    if (code) copyToClipboard(decodeURIComponent(code), btn);
    return;
  }

  const math = target.closest('.copyable-math') as HTMLElement;
  if (math) {
    window.dispatchEvent(new CustomEvent('pause-typewriter', { detail: 1000 }));
    const code = math.getAttribute('data-clipboard-code');
    if (code) copyToClipboard(decodeURIComponent(code), math, true);
  }
};

const handleCopy = (event: ClipboardEvent) => {
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed) return;

  const container = document.createElement('div');
  for (let i = 0; i < selection.rangeCount; i++) {
    container.appendChild(selection.getRangeAt(i).cloneContents());
  }

  const mathElements = container.querySelectorAll('.copyable-math, .copyable-math-block');
  const codeHeaders = container.querySelectorAll('.code-header');
  codeHeaders.forEach(header => header.remove());

  if (mathElements.length === 0 && codeHeaders.length === 0) return;

  mathElements.forEach(el => {
    const rawLatex = decodeURIComponent(el.getAttribute('data-clipboard-code') || '');
    let textFormat = '';

    if (el.classList.contains('copyable-math-block')) {
      textFormat = `\n$$\n${rawLatex}\n$$\n`;
    } else {
      const isMultiline = rawLatex.includes('\n') || rawLatex.includes('\\begin');
      textFormat = isMultiline ? `\n$$\n${rawLatex}\n$$\n` : `$${rawLatex}$`;
    }

    const textNode = document.createTextNode(textFormat);
    el.parentNode?.replaceChild(textNode, el);
  });

  container.style.position = 'absolute';
  container.style.left = '-624.9375rem';
  document.body.appendChild(container);

  const cleanText = container.innerText;
  document.body.removeChild(container);

  if (event.clipboardData) {
    event.clipboardData.setData('text/plain', cleanText);
    event.preventDefault();
  }
};

const copyToClipboard = async (text: string, el: HTMLElement, isInline = false) => {
  try {
    await navigator.clipboard.writeText(text);

    if (isInline) {
      el.classList.add('math-copied-success');
      setTimeout(() => el.classList.remove('math-copied-success'), 1000);
    } else {
      el.classList.add('copied');
      setTimeout(() => el.classList.remove('copied'), 2000);
    }
  } catch (err) {
    console.error('Failed to copy content:', err);
  }
};
</script>

<template>
  <div class="content-body" @mousedown="handleContentClick" @copy="handleCopy">
    <ThoughtBlock v-if="thoughtHtml" :thought-html="thoughtHtml" :thought="thought" />
    <div v-if="role === 'model'" class="markdown-body" v-html="html"></div>
    <div v-else class="user-text">{{ text }}</div>
  </div>
</template>

<!-- ВАЖНО: Глобальные стили для анимации точек, чтобы v-html их не ломал -->
<style lang="scss">
@keyframes code-dot-jump {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-0.25rem); }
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
    }

    ul ul, ol ol, ul ol, ol ul {
      margin-top: 0.5em;
      margin-bottom: 0;
    }

    .table-wrapper {
      margin: 1.125rem 0;
      max-width: 100%;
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

    /* --- КНОПКА КОПИРОВАНИЯ КОДА --- */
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

    /* --- АНИМАЦИЯ ГЕНЕРАЦИИ БЛОКА КОДА --- */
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

    /* --- LATEX (МАТЕМАТИКА) --- */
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