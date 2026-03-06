<script setup lang="ts">
import type { Attachment } from '../../types/chat';
import { ref, watch, onUnmounted, computed } from 'vue';

const props = defineProps<{
  viewingFile: Attachment | null;
  fullScreenImage: Attachment | null;
}>();

const emit = defineEmits(['closeFile', 'closeImage']);
const fileCopied = ref(false);

const copyFileContent = async (content: string) => {
  try {
    await navigator.clipboard.writeText(content);
    fileCopied.value = true;
    setTimeout(() => {
      fileCopied.value = false;
    }, 2000);
  } catch (err) {
    console.error('Failed to copy file content:', err);
  }
};

// --- ПЕРЕХВАТЧИК КЛАВИШИ ESCAPE ---
const handleKeydown = (e: KeyboardEvent) => {
  if (e.key === 'Escape') {
    if (props.fullScreenImage) {
      e.preventDefault();
      e.stopPropagation();
      emit('closeImage');
    } else if (props.viewingFile) {
      e.preventDefault();
      e.stopPropagation();
      emit('closeFile');
    }
  }
};

watch(() => props.viewingFile || props.fullScreenImage, (isOpen) => {
  if (isOpen) {
    window.addEventListener('keydown', handleKeydown, { capture: true });
  } else {
    window.removeEventListener('keydown', handleKeydown, { capture: true });
  }
});

onUnmounted(() => {
  window.removeEventListener('keydown', handleKeydown, { capture: true });
});

// --- ЛОГИКА ДЛЯ ТАБЛИЦ (Excel/CSV) ---
// Проверяем, является ли файл таблицей (по расширению в имени)
const isTableFile = computed(() => {
  if (!props.viewingFile) return false;
  const name = props.viewingFile.name.toLowerCase();
  return name.endsWith('.csv') || name.endsWith('.xlsx');
});

// Парсим CSV-подобный текст (созданный нами из Excel) в структуру листов и строк
const parsedTables = computed(() => {
  if (!props.viewingFile || !isTableFile.value) return[];

  const content = props.viewingFile.content || '';
  const result: { sheetName: string, rows: string[][] }[] =[];

  // Если это Excel, наш парсер разбивает его на куски "--- Sheet: Name ---"
  const sheets = content.split(/--- Sheet: (.*?) ---/).filter(Boolean);

  if (sheets.length === 1 && !content.includes('--- Sheet:')) {
    // Это просто CSV файл
    result.push({
      sheetName: 'Data',
      rows: parseCsv(sheets[0])
    });
  } else {
    // Это Excel с листами. Массив будет иметь вид:[ "Sheet1", "\n\n1,2,3\n...", "Sheet2", ... ]
    for (let i = 0; i < sheets.length; i += 2) {
      const sheetName = sheets[i].trim();
      const sheetData = sheets[i + 1] ? sheets[i + 1].trim() : '';
      if (sheetData) {
        result.push({
          sheetName: sheetName,
          rows: parseCsv(sheetData)
        });
      }
    }
  }

  return result;
});

// Простейший CSV парсер
function parseCsv(text: string): string[][] {
  const lines = text.split('\n');
  return lines.map(line => {
    // Обработка кавычек в CSV
    const row: string[] =[];
    let currentCell = '';
    let insideQuotes = false;

    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      if (char === '"' && line[i+1] === '"') {
        currentCell += '"'; // Экранированная кавычка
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
  }).filter(row => row.some(cell => cell.trim() !== '')); // Убираем полностью пустые строки
}

const activeSheetIndex = ref(0);
watch(() => props.viewingFile, () => {
  activeSheetIndex.value = 0;
});
</script>

<template>
  <!-- 1. МОДАЛКА ПРОСМОТРА ФАЙЛОВ -->
  <Teleport to="body">
    <Transition name="fade">
      <div v-if="viewingFile" class="file-modal-overlay" @click="emit('closeFile')">
        <div class="file-modal-content" @click.stop>

          <header class="modal-header">
            <div class="header-left">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="file-icon">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>
              </svg>
              <h3>{{ viewingFile.name }}</h3>
            </div>

            <div class="modal-actions">
              <!-- Скрываем кнопку копирования для PDF -->
              <button
                  v-if="viewingFile.type !== 'pdf'"
                  class="copy-file-btn"
                  :class="{ 'copied': fileCopied }"
                  @click="copyFileContent(viewingFile.content)"
              >
                <template v-if="!fileCopied">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
                    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
                  </svg>
                  <span>Copy raw text</span>
                </template>
                <span v-else>Copied!</span>
              </button>

              <button class="close-btn" @click="emit('closeFile')" title="Close">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <line x1="18" y1="6" x2="6" y2="18"></line>
                  <line x1="6" y1="6" x2="18" y2="18"></line>
                </svg>
              </button>
            </div>
          </header>

          <div class="modal-body" :class="{ 'no-padding': viewingFile.type === 'pdf' || isTableFile }">

            <!-- PDF VIEWER -->
            <iframe
                v-if="viewingFile.type === 'pdf'"
                :src="`data:application/pdf;base64,${viewingFile.content}`"
                width="100%" height="100%"
                style="border: none; background: #fff;">
            </iframe>

            <!-- TABLE VIEWER (Excel / CSV) -->
            <div v-else-if="isTableFile" class="table-viewer-container">
              <!-- Вкладки листов Excel (показываем, если листов > 1) -->
              <div v-if="parsedTables.length > 1" class="sheet-tabs">
                <button
                    v-for="(sheet, idx) in parsedTables"
                    :key="idx"
                    class="sheet-tab"
                    :class="{ active: activeSheetIndex === idx }"
                    @click="activeSheetIndex = idx"
                >
                  {{ sheet.sheetName }}
                </button>
              </div>

              <!-- Сама таблица -->
              <div class="table-scroll-area" v-if="parsedTables.length > 0 && parsedTables[activeSheetIndex]">
                <table class="spreadsheet-table">
                  <tbody>
                  <tr v-for="(row, rIdx) in parsedTables[activeSheetIndex].rows" :key="rIdx">
                    <!-- Индекс строки сбоку (как в Excel) -->
                    <td class="row-index">{{ rIdx + 1 }}</td>
                    <td v-for="(cell, cIdx) in row" :key="cIdx">
                      {{ cell }}
                    </td>
                  </tr>
                  </tbody>
                </table>
              </div>
              <div v-else class="empty-table">Empty or unreadable table</div>
            </div>

            <!-- RAW TEXT (TXT, MD, CODE) -->
            <pre v-else><code>{{ viewingFile.content }}</code></pre>

          </div>
        </div>
      </div>
    </Transition>
  </Teleport>

  <!-- 2. ЛАЙТБОКС ДЛЯ ПОЛНОЭКРАННЫХ ИЗОБРАЖЕНИЙ -->
  <Teleport to="body">
    <Transition name="fade">
      <div v-if="fullScreenImage" class="image-lightbox" @click="emit('closeImage')">
        <button class="lightbox-close" @click="emit('closeImage')">✕</button>
        <img
            :src="`data:${fullScreenImage.mimeType || 'image/jpeg'};base64,${fullScreenImage.content}`"
            :alt="fullScreenImage.name"
            @click.stop
        />
        <div class="lightbox-caption">{{ fullScreenImage.name }}</div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped lang="scss">
/* --- АНИМАЦИИ --- */
.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.25s ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}

/* --- МОДАЛКА ПРОСМОТРА ФАЙЛОВ --- */
.file-modal-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.85);
  backdrop-filter: blur(8px);
  z-index: 99999;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 40px;
}

.file-modal-content {
  background: #1e1e1e;
  width: 100%;
  max-width: 1000px;
  max-height: 85vh;
  border-radius: 20px;
  border: 1px solid #333;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  box-shadow: 0 30px 60px rgba(0, 0, 0, 0.6);

  /* --- ШАПКА --- */
  .modal-header {
    padding: 16px 24px;
    background: #252525;
    border-bottom: 1px solid #333;
    display: flex;
    justify-content: space-between;
    align-items: center;
    flex-shrink: 0;

    .header-left {
      display: flex;
      align-items: center;
      gap: 12px;

      .file-icon {
        color: var(--accent-color);
      }

      h3 {
        margin: 0;
        font-size: 1rem;
        color: #fff;
        font-weight: 600;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        max-width: 400px;
      }
    }

    .modal-actions {
      display: flex;
      align-items: center;
      gap: 12px;

      .copy-file-btn {
        background: transparent;
        border: 1px solid #444;
        color: #ccc;
        border-radius: 6px;
        padding: 6px 14px;
        font-size: 0.8rem;
        cursor: pointer;
        display: flex;
        align-items: center;
        gap: 8px;
        transition: all 0.2s;

        &:hover {
          background: #333;
          color: #fff;
          border-color: #666;
        }

        &.copied {
          border-color: #4caf50;
          color: #4caf50;
          background: rgba(76, 175, 80, 0.1);
        }
      }

      .close-btn {
        background: transparent;
        border: none;
        color: #666;
        cursor: pointer;
        display: flex;
        padding: 4px;
        transition: color 0.2s;

        &:hover {
          color: #fff;
        }
      }
    }
  }

  /* --- ТЕЛО МОДАЛКИ --- */
  .modal-body {
    padding: 32px;
    overflow-y: auto;
    background: #171717;
    flex: 1;

    &::-webkit-scrollbar {
      width: 8px;
    }

    &::-webkit-scrollbar-thumb {
      background: #333;
      border-radius: 10px;
    }

    &.no-padding {
      padding: 0 !important;
      overflow: hidden;
      height: 80vh;
      min-height: 400px;
      display: flex;
      flex-direction: column;

      iframe {
        flex: 1;
        width: 100%;
        height: 100%;
        border: none;
      }
    }

    pre {
      margin: 0;
      color: #d1d1d1;
      font-family: 'Fira Code', 'Cascadia Code', monospace;
      font-size: 0.95rem;
      line-height: 1.6;
      white-space: pre-wrap;
      word-break: break-all;
    }
  }
}

/* --- СТИЛИ ДЛЯ ТАБЛИЦ (CSV/EXCEL) --- */
.table-viewer-container {
  display: flex;
  flex-direction: column;
  height: 100%;
  width: 100%;
  background: #1e1e1e;

  .sheet-tabs {
    display: flex;
    background: #252525;
    border-bottom: 1px solid #333;
    overflow-x: auto;
    padding: 0 8px;

    &::-webkit-scrollbar {
      height: 4px;
    }

    .sheet-tab {
      background: transparent;
      border: none;
      color: #888;
      padding: 10px 16px;
      font-size: 0.85rem;
      cursor: pointer;
      border-bottom: 2px solid transparent;
      white-space: nowrap;

      &:hover {
        color: #ccc;
        background: rgba(255, 255, 255, 0.02);
      }

      &.active {
        color: var(--accent-color);
        border-bottom-color: var(--accent-color);
        background: rgba(var(--accent-rgb), 0.1);
      }
    }
  }

  .table-scroll-area {
    flex: 1;
    overflow: auto;
    background: #121212;

    &::-webkit-scrollbar {
      width: 8px;
      height: 8px;
    }

    &::-webkit-scrollbar-corner {
      background: #121212;
    }

    &::-webkit-scrollbar-thumb {
      background: #333;
      border-radius: 4px;
    }

    .spreadsheet-table {
      border-collapse: collapse;
      min-width: 100%;
      color: #ddd;
      font-family: system-ui, sans-serif;
      font-size: 0.85rem;

      td {
        border: 1px solid #333;
        padding: 6px 12px;
        white-space: nowrap;
        min-width: 80px;
      }

      /* Выделение первой ячейки (номер строки) как в Excel */
      .row-index {
        background: #252525;
        color: #888;
        text-align: center;
        font-weight: 500;
        position: sticky;
        left: 0;
        z-index: 1;
        border-right: 2px solid #444;
        user-select: none;
        width: 40px;
        min-width: 40px;
      }

      /* Первая строка обычно содержит заголовки */
      tr:first-child td:not(.row-index) {
        font-weight: 600;
        background: #1a1a1a;
        color: #fff;
        border-bottom: 2px solid #444;
      }
    }
  }

  .empty-table {
    padding: 40px;
    text-align: center;
    color: #666;
    font-style: italic;
  }
}

/* --- ЛАЙТБОКС (ДЛЯ ИЗОБРАЖЕНИЙ) --- */
.image-lightbox {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.95);
  z-index: 100000;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 40px;

  img {
    max-width: 95vw;
    max-height: 85vh;
    object-fit: contain;
    border-radius: 4px;
    box-shadow: 0 0 40px rgba(0, 0, 0, 0.5);
  }

  .lightbox-close {
    position: absolute;
    top: 20px;
    right: 20px;
    background: none;
    border: none;
    color: white;
    font-size: 40px;
    cursor: pointer;
    opacity: 0.5;
    transition: opacity 0.2s;
    line-height: 1;

    &:hover {
      opacity: 1;
    }
  }

  .lightbox-caption {
    margin-top: 20px;
    color: #888;
    font-size: 0.9rem;
  }
}
</style>