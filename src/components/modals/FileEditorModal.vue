<!-- src/components/modals/FileEditorModal.vue -->
<script setup lang="ts">
import { ref, watch, onUnmounted, nextTick, computed } from 'vue';
import BaseModal from '../ui/BaseModal.vue';
import BaseButton from '../ui/BaseButton.vue';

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

const isTableMode = computed(() => {
  const name = props.title.toLowerCase();
  return name.endsWith('.csv') || name.endsWith('.xlsx');
});

interface Sheet { sheetName: string; rows: string[][]; }
const parsedSheets = ref<Sheet[]>([]);
const activeSheetIndex = ref(0);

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

  sheets.forEach(sheet => {
    let maxCols = 0;
    sheet.rows.forEach(row => { if (row.length > maxCols) maxCols = row.length; });
    if (maxCols === 0) maxCols = 1;
    if (sheet.rows.length === 0) sheet.rows.push(['']);
    sheet.rows.forEach(row => { while (row.length < maxCols) row.push(''); });
  });

  parsedSheets.value = sheets;
  activeSheetIndex.value = 0;
};

function parseCsv(text: string): string[][] {
  const lines = text.split('\n');
  return lines.map(line => {
    const row: string[] =[];
    let currentCell = '';
    let insideQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      if (char === '"' && line[i+1] === '"') { currentCell += '"'; i++; }
      else if (char === '"') { insideQuotes = !insideQuotes; }
      else if (char === ',' && !insideQuotes) { row.push(currentCell); currentCell = ''; }
      else { currentCell += char; }
    }
    row.push(currentCell);
    return row;
  }).filter(row => row.length > 0 && row.some(cell => cell !== ''));
}

const serializeTable = (): string => {
  let result = '';
  const isExcel = props.title.toLowerCase().endsWith('.xlsx');
  parsedSheets.value.forEach((sheet, index) => {
    if (isExcel || parsedSheets.value.length > 1) {
      if (index > 0) result += '\n\n';
      result += `--- Sheet: ${sheet.sheetName} ---\n\n`;
    }
    const csv = sheet.rows.map(row => row.map(cell => {
      const str = String(cell);
      if (str.includes(',') || str.includes('\n') || str.includes('"')) return `"${str.replace(/"/g, '""')}"`;
      return str;
    }).join(',')).join('\n');
    result += csv;
  });
  return result.trim();
};

const updateCell = (e: Event, rIdx: number, cIdx: number) => {
  const target = e.target as HTMLElement;
  if (parsedSheets.value[activeSheetIndex.value]) {
    parsedSheets.value[activeSheetIndex.value].rows[rIdx][cIdx] = target.innerText || '';
  }
};

const addRow = () => {
  const sheet = parsedSheets.value[activeSheetIndex.value];
  if (sheet) {
    const colsCount = sheet.rows[0]?.length || 1;
    sheet.rows.push(new Array(colsCount).fill(''));
  }
};

const addColumn = () => {
  const sheet = parsedSheets.value[activeSheetIndex.value];
  if (sheet) sheet.rows.forEach(row => row.push(''));
};

const prepareContentForSave = () => { if (isTableMode.value) localContent.value = serializeTable(); };

const handleSave = () => { prepareContentForSave(); emit('update:modelValue', localContent.value); emit('save'); emit('close'); };
const handleSaveRegenerate = () => { prepareContentForSave(); emit('update:modelValue', localContent.value); emit('save-regenerate'); emit('close'); };

const onGlobalKeydown = (e: KeyboardEvent) => {
  if (!props.isOpen) return;
  if (e.key === 'Enter' && !isTableMode.value) {
    if (e.altKey) { e.preventDefault(); e.stopPropagation(); handleSave(); }
    else if (e.ctrlKey || e.metaKey) { e.preventDefault(); e.stopPropagation(); handleSaveRegenerate(); }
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

// --- ГЛОБАЛЬНЫЙ КЛАСС ДЛЯ BODY ---
watch(() => props.isOpen, async (open) => {
  if (open) {
    document.body.classList.add('file-editor-active');
    localContent.value = props.modelValue;
    if (isTableMode.value) parseToTable(localContent.value);
    else { await nextTick(); textareaRef.value?.focus(); }
    window.addEventListener('keydown', onGlobalKeydown, { capture: true });
  } else {
    document.body.classList.remove('file-editor-active');
    window.removeEventListener('keydown', onGlobalKeydown, { capture: true });
  }
}, { immediate: true });

onUnmounted(() => {
  window.removeEventListener('keydown', onGlobalKeydown, { capture: true });
  document.body.classList.remove('file-editor-active');
});
</script>

<template>
  <BaseModal :is-open="isOpen" max-width="1000px" @close="$emit('close')">
    <template #header>
      <div class="title-group">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="icon-accent">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>
        </svg>
        <h3>Editing: {{ title }}</h3>
      </div>

      <div class="header-actions">
        <BaseButton class="copy-btn-modal" :class="{ 'copied': isCopied }" @click="handleCopy">
          <svg v-if="!isCopied" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
          </svg>
          <span v-else>Copied!</span>
        </BaseButton>

        <div class="separator"></div>

        <BaseButton class="save-btn" @click="handleSave">Save</BaseButton>
        <BaseButton class="close-btn" @click="$emit('close')" title="Esc">✕</BaseButton>
      </div>
    </template>

    <template #default>
      <div class="editor-wrapper" :class="{ 'is-table': isTableMode }">
        <div v-if="isTableMode" class="table-editor-container">
          <div v-if="parsedSheets.length > 1" class="sheet-tabs">
            <button v-for="(sheet, idx) in parsedSheets" :key="idx" class="sheet-tab" :class="{ active: activeSheetIndex === idx }" @click="activeSheetIndex = idx">{{ sheet.sheetName }}</button>
          </div>
          <div class="table-scroll-wrapper" v-if="parsedSheets[activeSheetIndex]">
            <table class="editable-table">
              <tbody>
              <tr v-for="(row, rIdx) in parsedSheets[activeSheetIndex].rows" :key="'r'+rIdx">
                <td class="row-index">{{ rIdx + 1 }}</td>
                <td v-for="(cell, cIdx) in row" :key="'c'+cIdx" contenteditable="true" class="editable-cell" @blur="updateCell($event, rIdx, cIdx)">{{ cell }}</td>
              </tr>
              </tbody>
            </table>
          </div>
          <div class="table-controls">
            <BaseButton class="add-btn" @click="addRow">+ Add Row</BaseButton>
            <BaseButton class="add-btn" @click="addColumn">+ Add Column</BaseButton>
          </div>
        </div>

        <textarea v-else ref="textareaRef" v-model="localContent" class="file-textarea" placeholder="File content..." spellcheck="false"></textarea>
      </div>
    </template>

    <template #footer v-if="!isTableMode">
      <div class="footer-left"><span class="char-count">{{ localContent.length }} characters</span></div>
      <div class="footer-right">
        <p class="hint">
          <span class="key">Alt</span>+<span class="key">Enter</span> save |
          <span class="key">Ctrl</span>+<span class="key">Enter</span> save & run
        </p>
      </div>
    </template>
  </BaseModal>
</template>

<!-- 1. ГЛОБАЛЬНЫЕ СТИЛИ (Пробивают барьер Teleport) -->
<style lang="scss">
body.file-editor-active {
  .modal-content {
    height: 85vh !important; /* ВОТ ИСПРАВЛЕНИЕ: Жестко задаем высоту */
    max-height: 85vh !important;
    display: flex !important;
    flex-direction: column !important;
    border-radius: 16px !important;
    box-shadow: 0 30px 60px rgba(0, 0, 0, 0.5) !important;
    padding: 0 !important;
    background: #1e1e1e !important;
  }

  .modal-header {
    padding: 16px 20px !important;
    background: #252525 !important;
    border-bottom: 1px solid #333 !important;
    flex-shrink: 0 !important;
  }

  .modal-body {
    flex: 1 1 auto !important;
    display: flex !important;
    flex-direction: column !important;
    background: #171717 !important;
    padding: 0 !important;
    min-height: 0 !important; /* ВАЖНО: Включает скролл внутри Flex-контейнера */
  }

  .modal-footer {
    padding: 10px 20px !important;
    background: #252525 !important;
    border-top: 1px solid #333 !important;
    flex-shrink: 0 !important;
  }
}
</style>

<!-- 2. ЛОКАЛЬНЫЕ СТИЛИ -->
<style scoped lang="scss">
.title-group { display: flex; align-items: center; gap: 12px; .icon-accent { color: var(--accent-color); } h3 { margin: 0; font-size: 1rem; color: #fff; font-weight: 600; } }

.header-actions {
  display: flex; align-items: center; gap: 12px;
  .base-button.copy-btn-modal { background: transparent !important; border: 1px solid #333 !important; color: #888 !important; padding: 6px 12px !important; border-radius: 6px !important; display: flex !important; align-items: center !important; gap: 6px !important; font-size: 0.8rem !important; transition: all 0.2s !important; &:hover { background: #2a2a2a !important; color: #fff !important; border-color: #555 !important; } &.copied { color: #4caf50 !important; border-color: #4caf50 !important; } }
  .separator { width: 1px; height: 24px; background: #333; margin: 0 4px; }
  .base-button.save-btn { background: var(--accent-color) !important; color: #fff !important; border: none !important; padding: 6px 14px !important; border-radius: 6px !important; font-weight: 600 !important; font-size: 0.85rem !important; transition: opacity 0.2s !important; &:hover { opacity: 0.9 !important; } }
  .base-button.close-btn { background: transparent !important; border: none !important; color: #666 !important; font-size: 1.2rem !important; padding: 0 4px !important; width: auto !important; height: auto !important; transition: color 0.2s !important; &:hover { color: #fff !important; } }
}

.editor-wrapper { display: flex; flex-direction: column; flex: 1; height: 100%; width: 100%; overflow: hidden; }
.file-textarea { flex: 1; background: transparent; border: none; color: #d1d1d1; padding: 24px; font-family: 'Fira Code', monospace; font-size: 0.95rem; line-height: 1.6; resize: none; outline: none; width: 100%; box-sizing: border-box; overflow-y: auto; &::-webkit-scrollbar { width: 8px; } &::-webkit-scrollbar-thumb { background: #333; border-radius: 10px; } }

.table-editor-container {
  display: flex; flex-direction: column; height: 100%; width: 100%;
  .sheet-tabs { display: flex; background: #252525; border-bottom: 1px solid #333; overflow-x: auto; padding: 0 8px; .sheet-tab { background: transparent; border: none; color: #888; padding: 10px 16px; font-size: 0.85rem; cursor: pointer; border-bottom: 2px solid transparent; white-space: nowrap; transition: all 0.2s; &.active { color: var(--accent-color); border-bottom-color: var(--accent-color); background: rgba(var(--accent-rgb), 0.1); } &:hover:not(.active) { color: #ddd; } } }
  .table-scroll-wrapper { flex: 1; overflow: auto; background: #121212; padding: 10px; &::-webkit-scrollbar { width: 10px; height: 10px; } &::-webkit-scrollbar-corner { background: transparent; } &::-webkit-scrollbar-thumb { background: #333; border-radius: 5px; &:hover { background: #444; } }
    .editable-table { border-collapse: collapse; min-width: 100%; font-family: system-ui, sans-serif; font-size: 0.85rem; background: #1e1e1e; td { border: 1px solid #333; min-width: 100px; max-width: 300px; padding: 0; vertical-align: top; } .row-index { background: #252525; color: #888; text-align: center; vertical-align: middle; font-weight: 500; width: 40px; min-width: 40px; user-select: none; position: sticky; left: 0; z-index: 1; border-right: 2px solid #444; } .editable-cell { padding: 8px 12px; color: #eee; outline: none; word-break: break-word; white-space: pre-wrap; &:focus { background: rgba(var(--accent-rgb), 0.1); box-shadow: inset 0 0 0 2px var(--accent-color); } } tr:first-child .editable-cell { font-weight: 600; background: #222; border-bottom: 2px solid #444; } }
  }
  .table-controls { display: flex; gap: 12px; padding: 12px; background: #252525; border-top: 1px solid #333; .base-button.add-btn { background: #333 !important; color: #ccc !important; border: 1px solid #444 !important; padding: 6px 12px !important; border-radius: 6px !important; font-size: 0.8rem !important; font-weight: 500 !important; transition: all 0.2s !important; &:hover { background: #444 !important; color: #fff !important; border-color: #666 !important; } } }
}

.char-count { color: #555; font-size: 0.75rem; }
.hint { color: #666; font-size: 0.75rem; margin: 0; .key { background: rgba(255, 255, 255, 0.05); padding: 1px 4px; border-radius: 4px; border: 1px solid rgba(255, 255, 255, 0.1); font-weight: 600; } }
</style>