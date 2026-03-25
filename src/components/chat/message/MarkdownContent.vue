<script setup lang="ts">
import ThoughtBlock from './ThoughtBlock.vue';

const props = defineProps<{
  role: string;
  text: string;
  html?: string;
  thoughtHtml?: string;
}>();

/**
 * Функция конвертации HTML таблицы в TSV (значения, разделенные табуляцией).
 * Идеально подходит для копирования и вставки прямо в Excel или Google Sheets.
 */
const extractTableToTSV = (table: HTMLTableElement): string => {
  const rows = Array.from(table.querySelectorAll('tr'));
  return rows.map(row => {
    const cells = Array.from(row.querySelectorAll('th, td'));
    return cells.map(cell => {
      let text = (cell.textContent || '').trim();
      // Если текст содержит перенос строки, табуляцию или кавычки - экранируем его (CSV/TSV стандарт)
      if (text.includes('\t') || text.includes('\n') || text.includes('"')) {
        text = `"${text.replace(/"/g, '""')}"`;
      }
      return text;
    }).join('\t');
  }).join('\n');
};

const handleContentClick = (event: MouseEvent) => {
  const target = event.target as HTMLElement;

  // 1. Проверка клика по кнопке "Copy" в блоке кода ИЛИ таблице
  const btn = target.closest('.copy-btn') as HTMLElement;
  if (btn) {
    window.dispatchEvent(new CustomEvent('pause-typewriter', { detail: 1500 }));

    // --- НОВОЕ: Обработка копирования таблицы ---
    if (btn.classList.contains('copy-table-btn')) {
      const table = btn.closest('.table-wrapper')?.querySelector('table');
      if (table) {
        const tsv = extractTableToTSV(table);
        copyToClipboard(tsv, btn);
      }
      return;
    }

    // Обработка копирования обычного кода
    const code = btn.getAttribute('data-clipboard-code');
    if (code) copyToClipboard(decodeURIComponent(code), btn);
    return;
  }

  // 2. Проверка клика по интерактивной LaTeX формуле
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

  // 1. Клонируем всё, что выделил пользователь, во временный контейнер
  const container = document.createElement('div');
  for (let i = 0; i < selection.rangeCount; i++) {
    container.appendChild(selection.getRangeAt(i).cloneContents());
  }

  // 2. Находим ВСЕ формулы в выделении (и строчные, и блочные)
  const mathElements = container.querySelectorAll('.copyable-math, .copyable-math-block');

  // 3. Вырезаем все шапки блоков кода, чтобы в буфер не попали слова "python Copy" или "LaTeX Copy"
  const codeHeaders = container.querySelectorAll('.code-header');
  codeHeaders.forEach(header => header.remove());

  // Если формул нет и шапок нет — пусть браузер копирует сам
  if (mathElements.length === 0 && codeHeaders.length === 0) return;

  // 4. Заменяем HTML-рендеринг на чистый текст
  mathElements.forEach(el => {
    const rawLatex = decodeURIComponent(el.getAttribute('data-clipboard-code') || '');
    let textFormat = '';

    // Блочные формулы (math_block) оборачиваем в $$
    if (el.classList.contains('copyable-math-block')) {
      textFormat = `\n$$\n${rawLatex}\n$$\n`;
    } else {
      // Строчные (math_inline), но если внутри матрица - делаем блоком
      const isMultiline = rawLatex.includes('\n') || rawLatex.includes('\\begin');
      textFormat = isMultiline ? `\n$$\n${rawLatex}\n$$\n` : `$${rawLatex}$`;
    }

    const textNode = document.createTextNode(textFormat);
    el.parentNode?.replaceChild(textNode, el);
  });

  // 5. Рендерим контейнер за пределами экрана, чтобы браузер правильно расставил переносы строк
  container.style.position = 'absolute';
  container.style.left = '-9999px';
  document.body.appendChild(container);

  const cleanText = container.innerText; // innerText идеально сохраняет отступы и списки

  document.body.removeChild(container);

  // 6. Кладем чистый текст в буфер и отменяем стандартное сломанное копирование
  if (event.clipboardData) {
    event.clipboardData.setData('text/plain', cleanText);
    event.preventDefault();
  }
};

/**
 * Функция копирования с визуальной обратной связью
 */
const copyToClipboard = async (text: string, el: HTMLElement, isInline = false) => {
  try {
    await navigator.clipboard.writeText(text);

    if (isInline) {
      el.classList.add('math-copied-success');
      setTimeout(() => el.classList.remove('math-copied-success'), 1000);
    } else {
      // Идеально чистое переключение состояния кнопки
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
    <ThoughtBlock v-if="thoughtHtml" :thought-html="thoughtHtml" />

    <div v-if="role === 'model'" class="markdown-body" v-html="html"></div>
    <div v-else class="user-text">{{ text }}</div>
  </div>
</template>

<style lang="scss" scoped>
// --- Примеси (Mixins) ---
@mixin custom-scrollbar {
  &::-webkit-scrollbar {
    height: 6px;
  }
  &::-webkit-scrollbar-thumb {
    background: #444;
    border-radius: 10px;

    &:hover {
      background: #555;
    }
  }
}

@mixin custom-scrollbar {
  &::-webkit-scrollbar { height: 6px; }
  &::-webkit-scrollbar-thumb { background: #444; border-radius: 10px; &:hover { background: #555; } }
}

// --- ТЕКСТ ПОЛЬЗОВАТЕЛЯ ---
.user-text {
  line-height: 1.6;
  color: #e0e0e0;
  white-space: pre-wrap;
  font-size: 1rem;
  word-break: break-word;
}

// --- ОБЩИЕ СТИЛИ MARKDOWN ---
.markdown-body {
  font-size: 1rem;
  line-height: 1.7;
  color: #d1d1d1;

  // Оборачиваем все динамические элементы (из v-html) в один :deep()
  :deep() {
    > *:first-child {
      margin-top: 0;
    }

    p {
      margin-bottom: 1.2em;
    }

    h1, h2, h3 {
      color: #fff;
      margin: 1.5em 0 0.8em;
      font-weight: 600;
      line-height: 1.3;
    }

    ul, ol {
      margin-bottom: 1em;
      padding-left: 1.5em;
    }

    li {
      margin-bottom: 0.5em;
    }

    /* === БАЗОВЫЕ СТИЛИ MARKDOWN (ЖИРНЫЙ, КУРСИВ, ССЫЛКИ И Т.Д.) === */
    strong, b {
      font-weight: 600;
      color: #fff; /* Делаем жирный текст белым, чтобы он контрастировал с серым текстом */
    }

    em, i {
      font-style: italic;
      color: #dedede;
    }

    a {
      color: #58a6ff; /* Приятный синий цвет (как в GitHub Dark) */
      text-decoration: none;
      transition: color 0.2s ease, text-decoration 0.2s ease;

      &:hover {
        text-decoration: underline;
        color: #79c0ff;
      }
    }

    blockquote {
      margin: 1.5em 0;
      padding: 10px 16px;
      border-left: 3px solid #444; /* Линия слева для цитат */
      background: rgba(255, 255, 255, 0.02);
      border-radius: 0 6px 6px 0;
      color: #8b949e;
      font-style: italic;

      p:last-child {
        margin-bottom: 0;
      }
    }

    hr {
      height: 1px;
      background-color: rgba(255, 255, 255, 0.1);
      border: none;
      margin: 24px 0;
    }

    img {
      max-width: 100%;
      height: auto;
      border-radius: 8px;
      margin: 1em 0;
    }

    /* Исправление отступов для вложенных списков */
    ul ul, ol ol, ul ol, ol ul {
      margin-top: 0.5em;
      margin-bottom: 0;
    }
    /* ========================================================== */

    .table-wrapper {
      margin: 18px 0;
      max-width: 100%; /* Ограничиваем ширину обертки экраном */
    }

    .table-scroll-area {
      width: 100%;
      overflow-x: auto;
      background: transparent;
      -webkit-overflow-scrolling: touch; /* Плавный скролл таблиц на iOS */
      @include custom-scrollbar;
    }

    table {
      width: 100%;
      border-collapse: collapse;
      margin: 0;
      font-size: 0.9rem;
      /* ЗАМЕНА ЗДЕСЬ: вместо жестких 400px используем max-content.
         Это заставит колонки подстраиваться под текст (не сжимая его)
         и активирует горизонтальный скролл в родителе */
      min-width: max-content;

      th, td {
        border: 1px solid #30363d;
        padding: 10px 14px;
        text-align: left;
      }

      th {
        background: rgba(255, 255, 255, 0.05);
        font-weight: 600;
        color: #fff;
        white-space: nowrap;
      }

      tr:nth-child(even) {
        background: rgba(255, 255, 255, 0.015);
      }

      tr:hover {
        background: rgba(255, 255, 255, 0.04);
      }
    }

    // Строчный код внутри текста
    code:not(pre code) {
      background: rgba(255, 255, 255, 0.1);
      padding: 2px 5px;
      border-radius: 4px;
      font-family: 'Fira Code', 'Cascadia Code', monospace;
      font-size: 0.9em;
    }

    /* --- БЛОКИ КОДА (СИНТАКСИС) --- */
    .code-wrapper {
      position: relative;
      background: #282c34;
      border: 1px solid #30363d;
      border-radius: 12px;
      margin: 18px 0;
      display: flex;
      flex-direction: column;
      overflow: clip;

      pre {
        margin: 0;
        padding: 16px;
        overflow-x: auto;
        font-family: 'Fira Code', 'Cascadia Code', monospace;
        font-size: 0.9rem;
        line-height: 1.5;
        background: transparent !important; // Убираем фон от highlight.js

        @include custom-scrollbar; // Подключаем скроллбар
      }
    }

    .code-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      background: #21252b;
      padding: 8px 16px;
      border-bottom: 1px solid #30363d;
      position: sticky;
      top: -20px;
      z-index: 4;
    }

    .code-lang {
      font-size: 0.75rem;
      color: #8b949e;
      font-family: monospace;
      font-weight: 600;
      text-transform: uppercase;
      white-space: nowrap;
    }

    /* --- КНОПКА КОПИРОВАНИЯ КОДА И ФОРМУЛ --- */
    .copy-btn {
      margin-left: auto;
      background: transparent;
      border: 1px solid #444;
      color: #c9d1d9;
      padding: 4px 10px;
      border-radius: 6px;
      font-size: 0.75rem;
      font-family: system-ui, sans-serif;
      font-weight: 600;
      cursor: pointer;
      transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);

      svg {
        flex-shrink: 0;
        stroke: currentColor;
      }

      // Состояния наведения и клика
      &:hover:not(.copied) {
        background: rgba(255, 255, 255, 0.1);
        border-color: #8b949e;
        color: #fff;
      }

      &:active {
        transform: scale(0.95);
      }

      // Состояние успешного копирования
      &.copied {
        background: rgba(63, 185, 80, 0.15);
        border-color: #3fb950;
        color: #3fb950;

        .copy-default { display: none; }
        .copy-success { display: flex; }
      }
    }

    // Обертки для текста/иконок внутри кнопки
    .copy-default,
    .copy-success {
      display: flex;
      align-items: center;
      gap: 6px;
    }

    .copy-success {
      display: none; // Скрыто по умолчанию
    }

    /* --- LATEX (МАТЕМАТИКА) --- */
    .math-content {
      padding: 24px;
      background: #1a1a1a;
      text-align: center;
      overflow-x: auto;
      color: #eee;

      @include custom-scrollbar; // Подключаем скроллбар
    }

    // Инлайновые формулы
    .copyable-math {
      cursor: pointer;
      display: inline-block;
      padding: 0 4px;
      margin: 0 2px;
      border-radius: 4px;
      transition: all 0.2s ease;
      border: 1px solid transparent;

      &:hover {
        background: rgba(var(--accent-rgb), 0.1);
        border-color: rgba(var(--accent-rgb), 0.3);
      }

      * {
        pointer-events: none; // Клик ловит только родитель
      }
    }

    .math-copied-success {
      background: rgba(76, 175, 80, 0.2) !important;
      border-color: rgba(76, 175, 80, 0.5) !important;
    }
  }
}
</style>