<script setup lang="ts">
import { ref, watch, onUnmounted, nextTick, computed } from 'vue';

const props = defineProps<{
  modelValue: string;
  title: string;
  isOpen: boolean;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void;
  (e: 'close'): void;
  (e: 'save'): void;
  (e: 'save-regenerate'): void;
}>();

const localContent = ref('');
const textareaRef = ref<HTMLTextAreaElement | null>(null);

// --- ЛОГИКА ТАБЛИЧНОГО РЕДАКТОРА ---
const isTableMode = computed(() => {
  const name = props.title.toLowerCase();
  return name.endsWith('.csv') || name.endsWith('.xlsx');
});

interface Sheet {
  sheetName: string;
  rows: string[][];
}

const parsedSheets = ref<Sheet[]>([]);
const activeSheetIndex = ref(0);

// 1. Парсинг текста в таблицу при открытии
const parseToTable = (text: string) => {
  const sheets: Sheet[] =[];
  const parts = text.split(/--- Sheet: (.*?) ---/).filter(Boolean);

  if (parts.length === 1 && !text.includes('--- Sheet:')) {
    sheets.push({ sheetName: 'Data', rows: parseCsv(parts[0]) });
  } else {
    for (let i = 0; i < parts.length; i += 2) {
      const sheetName = parts[i].trim();
      const sheetData = parts[i + 1] ? parts[i + 1].trim() : '';
      sheets.push({ sheetName, rows: parseCsv(sheetData) });
    }
  }

  // Выравниваем колонки (чтобы таблица была ровной, даже если где-то пропущены запятые)
  sheets.forEach(sheet => {
    let maxCols = 0;
    sheet.rows.forEach(row => { if (row.length > maxCols) maxCols = row.length; });
    if (maxCols === 0) maxCols = 1;
    if (sheet.rows.length === 0) sheet.rows.push(['']); // Минимум 1 ячейка

    sheet.rows.forEach(row => {
      while (row.length < maxCols) row.push('');
    });
  });

  parsedSheets.value = sheets;
  activeSheetIndex.value = 0;
};

// Простой CSV парсер
function parseCsv(text: string): string[][] {
  const lines = text.split('\n');
  return lines.map(line => {
    const row: string[] =[];
    let currentCell = '';
    let insideQuotes = false;

    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      if (char === '"' && line[i+1] === '"') {
        currentCell += '"';
        i++;
      } else if (char === '"') {
        insideQuotes = !insideQuotes;
      } else if (char === ',' && !insideQuotes) {
        row.push(currentCell);
        currentCell = '';
      } else {
        currentCell += char;
      }
    }
    row.push(currentCell);
    return row;
  }).filter(row => row.length > 0 && row.some(cell => cell !== ''));
}

// 2. Сборка таблицы обратно в текст при сохранении
const serializeTable = (): string => {
  let result = '';
  const isExcel = props.title.toLowerCase().endsWith('.xlsx');

  parsedSheets.value.forEach((sheet, index) => {
    if (isExcel || parsedSheets.value.length > 1) {
      if (index > 0) result += '\n\n';
      result += `--- Sheet: ${sheet.sheetName} ---\n\n`;
    }

    const csv = sheet.rows.map(row => {
      return row.map(cell => {
        const str = String(cell);
        // Если в ячейке есть запятая, перенос или кавычка - экранируем по правилам CSV
        if (str.includes(',') || str.includes('\n') || str.includes('"')) {
          return `"${str.replace(/"/g, '""')}"`;
        }
        return str;
      }).join(',');
    }).join('\n');

    result += csv;
  });

  return result.trim();
};

// 3. Обновление данных ячейки
const updateCell = (e: Event, rIdx: number, cIdx: number) => {
  const target = e.target as HTMLElement;
  if (parsedSheets.value[activeSheetIndex.value]) {
    parsedSheets.value[activeSheetIndex.value].rows[rIdx][cIdx] = target.innerText || '';
  }
};

// Управление строками и колонками
const addRow = () => {
  const sheet = parsedSheets.value[activeSheetIndex.value];
  if (sheet) {
    const colsCount = sheet.rows[0]?.length || 1;
    sheet.rows.push(new Array(colsCount).fill(''));
  }
};

const addColumn = () => {
  const sheet = parsedSheets.value[activeSheetIndex.value];
  if (sheet) {
    sheet.rows.forEach(row => row.push(''));
  }
};

// --- ОСНОВНЫЕ ДЕЙСТВИЯ ---
const prepareContentForSave = () => {
  if (isTableMode.value) {
    localContent.value = serializeTable();
  }
};

const handleSave = () => {
  prepareContentForSave();
  emit('update:modelValue', localContent.value);
  emit('save');
  emit('close');
};

const handleSaveRegenerate = () => {
  prepareContentForSave();
  emit('update:modelValue', localContent.value);
  emit('save-regenerate');
  emit('close');
};

const onGlobalKeydown = (e: KeyboardEvent) => {
  if (!props.isOpen) return;

  // В режиме таблицы отключаем шорткаты Enter, так как Enter нужен для переноса строк в ячейках
  if (e.key === 'Enter' && !isTableMode.value) {
    if (e.altKey) {
      e.preventDefault(); e.stopPropagation(); handleSave();
    } else if (e.ctrlKey || e.metaKey) {
      e.preventDefault(); e.stopPropagation(); handleSaveRegenerate();
    }
  } else if (e.key === 'Escape') {
    e.preventDefault(); e.stopPropagation(); emit('close');
  }
};

const isCopied = ref(false);
const handleCopy = async () => {
  prepareContentForSave();
  try {
    await navigator.clipboard.writeText(localContent.value);
    isCopied.value = true;
    setTimeout(() => { isCopied.value = false; }, 2000);
  } catch (err) {
    console.error('Failed to copy: ', err);
  }
};

watch(() => props.isOpen, async (open) => {
  if (open) {
    localContent.value = props.modelValue;

    if (isTableMode.value) {
      parseToTable(localContent.value);
    } else {
      await nextTick();
      textareaRef.value?.focus();
    }

    window.addEventListener('keydown', onGlobalKeydown, { capture: true });
  } else {
    window.removeEventListener('keydown', onGlobalKeydown, { capture: true });
  }
}, { immediate: true });

onUnmounted(() => {
  window.removeEventListener('keydown', onGlobalKeydown, { capture: true });
});
</script>

<template>
  <Teleport to="body">
    <Transition name="fade">
      <div v-if="isOpen" class="modal-overlay" @click="$emit('close')">
        <div class="modal-content" @click.stop>

          <header class="modal-header">
            <div class="title-group">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="icon-accent">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>
              </svg>
              <h3>Editing: {{ title }}</h3>
            </div>

            <div class="header-actions">
              <button class="copy-btn-modal" :class="{ 'copied': isCopied }" @click="handleCopy">
                <svg v-if="!isCopied" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
                </svg>
                <span v-else>Copied!</span>
              </button>

              <div class="separator"></div>

              <button class="save-btn" @click="handleSave">Save</button>
              <button class="close-btn" @click="$emit('close')" title="Esc">✕</button>
            </div>
          </header>

          <div class="modal-body" :class="{ 'is-table': isTableMode }">

            <!-- TABLE EDITOR -->
            <div v-if="isTableMode" class="table-editor-container">
              <div v-if="parsedSheets.length > 1" class="sheet-tabs">
                <button
                    v-for="(sheet, idx) in parsedSheets" :key="idx"
                    class="sheet-tab" :class="{ active: activeSheetIndex === idx }"
                    @click="activeSheetIndex = idx"
                >{{ sheet.sheetName }}</button>
              </div>

              <div class="table-scroll-wrapper" v-if="parsedSheets[activeSheetIndex]">
                <table class="editable-table">
                  <tbody>
                  <tr v-for="(row, rIdx) in parsedSheets[activeSheetIndex].rows" :key="'r'+rIdx">
                    <td class="row-index">{{ rIdx + 1 }}</td>
                    <td
                        v-for="(cell, cIdx) in row"
                        :key="'c'+cIdx"
                        contenteditable="true"
                        class="editable-cell"
                        @blur="updateCell($event, rIdx, cIdx)"
                    >{{ cell }}</td>
                  </tr>
                  </tbody>
                </table>
              </div>

              <!-- Панель управления таблицей -->
              <div class="table-controls">
                <button class="add-btn" @click="addRow">+ Add Row</button>
                <button class="add-btn" @click="addColumn">+ Add Column</button>
              </div>
            </div>

            <!-- TEXT EDITOR (Fallback) -->
            <textarea
                v-else
                ref="textareaRef"
                v-model="localContent"
                class="file-textarea"
                placeholder="File content..."
                spellcheck="false"
            ></textarea>
          </div>

          <footer class="modal-footer" v-if="!isTableMode">
            <div class="footer-left">
              <span class="char-count">{{ localContent.length }} characters</span>
            </div>
            <div class="footer-right">
              <p class="hint">
                <span class="key">Alt</span>+<span class="key">Enter</span> save |
                <span class="key">Ctrl</span>+<span class="key">Enter</span> save & run
              </p>
            </div>
          </footer>

        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped lang="scss">
/* --- АНИМАЦИИ --- */
.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.2s;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}

/* --- ОБЩИЕ СТИЛИ МОДАЛКИ --- */
.modal-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.8);
  backdrop-filter: blur(8px);
  z-index: 10000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
}

.modal-content {
  background: #1e1e1e;
  width: 100%;
  max-width: 1000px;
  height: 85vh;
  border-radius: 16px;
  border: 1px solid #333;
  display: flex;
  flex-direction: column;
  box-shadow: 0 30px 60px rgba(0, 0, 0, 0.5);
  overflow: hidden;

  /* --- ШАПКА --- */
  .modal-header {
    padding: 16px 20px;
    background: #252525;
    border-bottom: 1px solid #333;
    display: flex;
    justify-content: space-between;
    align-items: center;

    .title-group {
      display: flex;
      align-items: center;
      gap: 12px;

      .icon-accent {
        color: var(--accent-color);
      }

      h3 {
        margin: 0;
        font-size: 1rem;
        color: #fff;
        font-weight: 600;
      }
    }

    .header-actions {
      display: flex;
      align-items: center;
      gap: 12px;

      .copy-btn-modal {
        background: transparent;
        border: 1px solid #333;
        color: #888;
        padding: 6px 12px;
        border-radius: 6px;
        cursor: pointer;
        display: flex;
        align-items: center;
        gap: 6px;
        font-size: 0.8rem;
        transition: all 0.2s;

        &:hover {
          background: #2a2a2a;
          color: #fff;
          border-color: #555;
        }

        &.copied {
          color: #4caf50;
          border-color: #4caf50;
        }
      }

      .separator {
        width: 1px;
        height: 24px;
        background: #333;
        margin: 0 4px;
      }

      .save-btn {
        background: var(--accent-color);
        color: #fff;
        border: none;
        padding: 6px 14px;
        border-radius: 6px;
        font-weight: 600;
        font-size: 0.85rem;
        cursor: pointer;
        transition: opacity 0.2s;

        &:hover {
          opacity: 0.9;
        }
      }

      .close-btn {
        background: transparent;
        border: none;
        color: #666;
        font-size: 1.2rem;
        cursor: pointer;
        padding: 0 4px;
        transition: color 0.2s;

        &:hover {
          color: #fff;
        }
      }
    }
  }

  /* --- ТЕЛО --- */
  .modal-body {
    flex: 1;
    display: flex;
    flex-direction: column;
    background: #171717;
    overflow: hidden;

    /* Текстовый редактор */
    .file-textarea {
      flex: 1;
      background: transparent;
      border: none;
      color: #d1d1d1;
      padding: 24px;
      font-family: 'Fira Code', monospace;
      font-size: 0.95rem;
      line-height: 1.6;
      resize: none;
      outline: none;
    }

    /* Табличный редактор */
    .table-editor-container {
      display: flex;
      flex-direction: column;
      height: 100%;
      width: 100%;

      .sheet-tabs {
        display: flex;
        background: #252525;
        border-bottom: 1px solid #333;
        overflow-x: auto;
        padding: 0 8px;

        .sheet-tab {
          background: transparent;
          border: none;
          color: #888;
          padding: 10px 16px;
          font-size: 0.85rem;
          cursor: pointer;
          border-bottom: 2px solid transparent;
          white-space: nowrap;
          transition: all 0.2s;

          &.active {
            color: var(--accent-color);
            border-bottom-color: var(--accent-color);
            background: rgba(var(--accent-rgb), 0.1);
          }

          &:hover:not(.active) {
            color: #ddd;
          }
        }
      }

      .table-scroll-wrapper {
        flex: 1;
        overflow: auto;
        background: #121212;
        padding: 10px;

        &::-webkit-scrollbar {
          width: 10px;
          height: 10px;
        }

        &::-webkit-scrollbar-corner {
          background: transparent;
        }

        &::-webkit-scrollbar-thumb {
          background: #333;
          border-radius: 5px;

          &:hover {
            background: #444;
          }
        }

        .editable-table {
          border-collapse: collapse;
          min-width: 100%;
          font-family: system-ui, sans-serif;
          font-size: 0.85rem;
          background: #1e1e1e;

          td {
            border: 1px solid #333;
            min-width: 100px;
            max-width: 300px;
            padding: 0;
            vertical-align: top;
          }

          /* Индекс строк (1, 2, 3...) */
          .row-index {
            background: #252525;
            color: #888;
            text-align: center;
            vertical-align: middle;
            font-weight: 500;
            width: 40px;
            min-width: 40px;
            user-select: none;
            position: sticky;
            left: 0;
            z-index: 1;
            border-right: 2px solid #444;
          }

          /* Ячейки с контентом */
          .editable-cell {
            padding: 8px 12px;
            color: #eee;
            outline: none;
            word-break: break-word;
            white-space: pre-wrap; /* Переносы строк (Enter) */

            &:focus {
              background: rgba(var(--accent-rgb), 0.1);
              box-shadow: inset 0 0 0 2px var(--accent-color);
            }
          }

          /* Подсветка первой строки (Заголовки) */
          tr:first-child .editable-cell {
            font-weight: 600;
            background: #222;
            border-bottom: 2px solid #444;
          }
        }
      }

      /* Панель кнопок таблицы */
      .table-controls {
        display: flex;
        gap: 12px;
        padding: 12px;
        background: #252525;
        border-top: 1px solid #333;

        .add-btn {
          background: #333;
          color: #ccc;
          border: 1px solid #444;
          padding: 6px 12px;
          border-radius: 6px;
          font-size: 0.8rem;
          font-weight: 500;
          cursor: pointer;
          transition: all 0.2s;

          &:hover {
            background: #444;
            color: #fff;
            border-color: #666;
          }
        }
      }
    }
  }

  /* --- ФУТЕР --- */
  .modal-footer {
    padding: 10px 20px;
    background: #252525;
    border-top: 1px solid #333;
    display: flex;
    justify-content: space-between;
    align-items: center;

    .char-count {
      color: #555;
      font-size: 0.75rem;
    }

    .hint {
      color: #666;
      font-size: 0.75rem;
      margin: 0;

      .key {
        background: rgba(255, 255, 255, 0.05);
        padding: 1px 4px;
        border-radius: 4px;
        border: 1px solid rgba(255, 255, 255, 0.1);
        font-weight: 600;
      }
    }
  }
}
</style>