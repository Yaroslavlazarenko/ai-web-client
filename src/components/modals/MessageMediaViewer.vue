<!-- src/components/modals/MessageMediaViewer.vue -->
<script setup lang="ts">
import { ref, watch, onUnmounted, computed } from 'vue';
import type { Attachment } from '../../types/chat';
import BaseModal from '../ui/BaseModal.vue';
import BaseButton from '../ui/BaseButton.vue';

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

// --- ЛОГИКА ДЛЯ ТАБЛИЦ (Excel/CSV) ---
const isTableFile = computed(() => {
  if (!props.viewingFile) return false;
  const name = props.viewingFile.name.toLowerCase();
  return name.endsWith('.csv') || name.endsWith('.xlsx');
});

// --- ГЛОБАЛЬНЫЙ КЛАСС ДЛЯ BODY (ФИКС ВЫСОТЫ) ---
watch(() => props.viewingFile, (newVal) => {
  if (newVal) {
    document.body.classList.add('media-viewer-active');
    if (newVal.type === 'pdf' || isTableFile.value) {
      document.body.classList.add('media-viewer-flush');
    } else {
      document.body.classList.remove('media-viewer-flush');
    }
  } else {
    document.body.classList.remove('media-viewer-active');
    document.body.classList.remove('media-viewer-flush');
  }
});

watch(() => props.viewingFile || props.fullScreenImage, (isOpen) => {
  if (isOpen) {
    window.addEventListener('keydown', handleKeydown, { capture: true });
  } else {
    window.removeEventListener('keydown', handleKeydown, { capture: true });
  }
});

onUnmounted(() => {
  window.removeEventListener('keydown', handleKeydown, { capture: true });
  document.body.classList.remove('media-viewer-active');
  document.body.classList.remove('media-viewer-flush');
});

const parsedTables = computed(() => {
  if (!props.viewingFile || !isTableFile.value) return[];
  const content = props.viewingFile.content || '';
  const result: { sheetName: string, rows: string[][] }[] =[];
  const sheets = content.split(/--- Sheet: (.*?) ---/).filter(Boolean);

  if (sheets.length === 1 && !content.includes('--- Sheet:')) {
    result.push({ sheetName: 'Data', rows: parseCsv(sheets[0]) });
  } else {
    for (let i = 0; i < sheets.length; i += 2) {
      const sheetName = sheets[i].trim();
      const sheetData = sheets[i + 1] ? sheets[i + 1].trim() : '';
      if (sheetData) result.push({ sheetName, rows: parseCsv(sheetData) });
    }
  }
  return result;
});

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
  }).filter(row => row.some(cell => cell.trim() !== ''));
}

const activeSheetIndex = ref(0);
watch(() => props.viewingFile, () => { activeSheetIndex.value = 0; });
</script>

<template>
  <BaseModal
      :is-open="!!viewingFile"
      max-width="1000px"
      @close="emit('closeFile')"
  >
    <template #header>
      <div class="title-group">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="icon-accent">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>
        </svg>
        <h3 :title="viewingFile?.name">{{ viewingFile?.name }}</h3>
      </div>

      <div class="header-actions">
        <BaseButton
            v-if="viewingFile?.type !== 'pdf'"
            class="copy-file-btn"
            :class="{ 'copied': fileCopied }"
            @click="copyFileContent(viewingFile!.content)"
        >
          <template v-if="!fileCopied">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
              <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
            </svg>
            <span>Copy raw text</span>
          </template>
          <span v-else>Copied!</span>
        </BaseButton>

        <div class="separator"></div>

        <BaseButton class="close-btn" @click="emit('closeFile')" title="Close">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <line x1="18" y1="6" x2="6" y2="18"></line>
            <line x1="6" y1="6" x2="18" y2="18"></line>
          </svg>
        </BaseButton>
      </div>
    </template>

    <template #default>
      <iframe v-if="viewingFile?.type === 'pdf'" :src="`data:application/pdf;base64,${viewingFile?.content}`" class="pdf-frame"></iframe>

      <div v-else-if="isTableFile" class="table-viewer-container">
        <div v-if="parsedTables.length > 1" class="sheet-tabs">
          <button v-for="(sheet, idx) in parsedTables" :key="idx" class="sheet-tab" :class="{ active: activeSheetIndex === idx }" @click="activeSheetIndex = idx">
            {{ sheet.sheetName }}
          </button>
        </div>
        <div class="table-scroll-area" v-if="parsedTables.length > 0 && parsedTables[activeSheetIndex]">
          <table class="spreadsheet-table">
            <tbody>
            <tr v-for="(row, rIdx) in parsedTables[activeSheetIndex].rows" :key="rIdx">
              <td class="row-index">{{ rIdx + 1 }}</td>
              <td v-for="(cell, cIdx) in row" :key="cIdx">{{ cell }}</td>
            </tr>
            </tbody>
          </table>
        </div>
        <div v-else class="empty-table">Empty or unreadable table</div>
      </div>

      <pre v-else class="raw-text"><code>{{ viewingFile?.content }}</code></pre>
    </template>
  </BaseModal>

  <!-- ЛАЙТБОКС ДЛЯ ИЗОБРАЖЕНИЙ -->
  <Teleport to="body">
    <Transition name="fade">
      <div v-if="fullScreenImage" class="image-lightbox" @click="emit('closeImage')">
        <button class="lightbox-close" @click.stop="emit('closeImage')">✕</button>
        <img :src="`data:${fullScreenImage.mimeType || 'image/jpeg'};base64,${fullScreenImage.content}`" :alt="fullScreenImage.name" @click.stop />
        <div class="lightbox-caption">{{ fullScreenImage.name }}</div>
      </div>
    </Transition>
  </Teleport>
</template>

<!-- 1. ГЛОБАЛЬНЫЕ СТИЛИ (ПРОБИВАЮТ TELEPORT) -->
<style lang="scss">
body.media-viewer-active {
  .modal-content {
    max-height: 85vh !important;
    display: flex !important;
    flex-direction: column !important;
    border-radius: 16px !important;
    padding: 0 !important;
    overflow: hidden !important;
  }

  .modal-header {
    padding: 16px 24px !important;
    background: #252525 !important;
    border-bottom: 1px solid #333 !important;
    flex-shrink: 0 !important;
  }

  .modal-body {
    padding: 24px !important;
    background: #171717 !important;
    flex: 1 1 auto !important;
    min-height: 0 !important; /* ВАЖНО: Включает скролл внутри Flex-контейнера */
    overflow-y: auto !important;
  }
}

body.media-viewer-flush {
  .modal-body {
    padding: 0 !important;
    display: flex !important;
    flex-direction: column !important;
    overflow: hidden !important;
  }
}
</style>

<!-- 2. ЛОКАЛЬНЫЕ СТИЛИ -->
<style scoped lang="scss">
.title-group {
  display: flex; align-items: center; gap: 12px;
  .icon-accent { color: var(--accent-color); }
  h3 { margin: 0; font-size: 1rem; color: #fff; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 400px; }
}

.header-actions {
  display: flex; align-items: center; gap: 12px;

  .base-button.copy-file-btn {
    background: transparent !important; border: 1px solid #444 !important; color: #ccc !important;
    border-radius: 6px !important; padding: 6px 14px !important; font-size: 0.8rem !important;
    display: flex !important; align-items: center !important; gap: 8px !important; transition: all 0.2s !important;
    &:hover { background: #333 !important; color: #fff !important; border-color: #666 !important; }
    &.copied { border-color: #4caf50 !important; color: #4caf50 !important; background: rgba(76, 175, 80, 0.1) !important; }
  }

  .separator { width: 1px; height: 20px; background: #333; margin: 0 4px; }
  .base-button.close-btn { background: transparent !important; border: none !important; color: #666 !important; padding: 4px !important; width: auto !important; height: auto !important; &:hover { color: #fff !important; } }
}

.pdf-frame { flex: 1; width: 100%; height: 100%; border: none; background: #fff; }
.raw-text { margin: 0; color: #d1d1d1; font-family: 'Fira Code', monospace; font-size: 0.95rem; line-height: 1.6; white-space: pre-wrap; word-break: break-word; }

/* Таблицы */
.table-viewer-container {
  display: flex; flex-direction: column; height: 100%; width: 100%; background: #1e1e1e;
  .sheet-tabs {
    display: flex; background: #252525; border-bottom: 1px solid #333; overflow-x: auto; padding: 0 8px;
    &::-webkit-scrollbar { height: 4px; }
    .sheet-tab {
      background: transparent; border: none; color: #888; padding: 10px 16px; font-size: 0.85rem; cursor: pointer; border-bottom: 2px solid transparent; white-space: nowrap;
      &:hover { color: #ccc; background: rgba(255, 255, 255, 0.02); }
      &.active { color: var(--accent-color); border-bottom-color: var(--accent-color); background: rgba(var(--accent-rgb), 0.1); }
    }
  }
  .table-scroll-area {
    flex: 1; overflow: auto; background: #121212;
    &::-webkit-scrollbar { width: 8px; height: 8px; }
    &::-webkit-scrollbar-corner { background: #121212; }
    &::-webkit-scrollbar-thumb { background: #333; border-radius: 4px; }
    .spreadsheet-table {
      border-collapse: collapse; min-width: 100%; color: #ddd; font-family: system-ui, sans-serif; font-size: 0.85rem;
      td { border: 1px solid #333; padding: 6px 12px; white-space: nowrap; min-width: 80px; }
      .row-index { background: #252525; color: #888; text-align: center; font-weight: 500; position: sticky; left: 0; z-index: 1; border-right: 2px solid #444; user-select: none; width: 40px; min-width: 40px; }
      tr:first-child td:not(.row-index) { font-weight: 600; background: #1a1a1a; color: #fff; border-bottom: 2px solid #444; }
    }
  }
  .empty-table { padding: 40px; text-align: center; color: #666; font-style: italic; }
}

/* Лайтбокс */
.fade-enter-active, .fade-leave-active { transition: opacity 0.25s ease; }
.fade-enter-from, .fade-leave-to { opacity: 0; }
.image-lightbox {
  position: fixed; inset: 0; background: rgba(0, 0, 0, 0.95); z-index: 100000; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 40px;
  img { max-width: 95vw; max-height: 85vh; object-fit: contain; border-radius: 4px; box-shadow: 0 0 40px rgba(0, 0, 0, 0.5); }
  .lightbox-close { position: absolute; top: 20px; right: 20px; background: none; border: none; color: white; font-size: 40px; cursor: pointer; opacity: 0.5; transition: opacity 0.2s; line-height: 1; &:hover { opacity: 1; } }
  .lightbox-caption { margin-top: 20px; color: #888; font-size: 0.9rem; }
}
</style>