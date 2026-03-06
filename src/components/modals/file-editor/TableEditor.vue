<!-- src/components/modals/file-editor/TableEditor.vue -->
<script setup lang="ts">
import { ref, watch, computed } from 'vue';
import { extractSheets, serializeTable, type Sheet } from '../../../utils/tableUtils';
import BaseButton from '../../ui/BaseButton.vue';

const props = defineProps<{ modelValue: string; isExcel: boolean }>();
const emit = defineEmits(['update:modelValue']);

const parsedSheets = ref<Sheet[]>([]);
const activeSheetIndex = ref(0);

// Парсим данные при монтировании/обновлении
watch(() => props.modelValue, (newVal) => {
  parsedSheets.value = extractSheets(newVal);
  activeSheetIndex.value = 0;
}, { immediate: true });

const updateCell = (e: Event, rIdx: number, cIdx: number) => {
  const target = e.target as HTMLElement;
  if (parsedSheets.value[activeSheetIndex.value]) {
    parsedSheets.value[activeSheetIndex.value].rows[rIdx][cIdx] = target.innerText || '';
    emit('update:modelValue', serializeTable(parsedSheets.value, props.isExcel));
  }
};

const addRow = () => {
  const sheet = parsedSheets.value[activeSheetIndex.value];
  if (sheet) {
    const colsCount = sheet.rows[0]?.length || 1;
    sheet.rows.push(new Array(colsCount).fill(''));
    emit('update:modelValue', serializeTable(parsedSheets.value, props.isExcel));
  }
};

const addColumn = () => {
  const sheet = parsedSheets.value[activeSheetIndex.value];
  if (sheet) {
    sheet.rows.forEach(row => row.push(''));
    emit('update:modelValue', serializeTable(parsedSheets.value, props.isExcel));
  }
};
</script>

<template>
  <div class="table-editor-container">
    <div v-if="parsedSheets.length > 1" class="sheet-tabs">
      <button v-for="(sheet, idx) in parsedSheets" :key="idx" class="sheet-tab" :class="{ active: activeSheetIndex === idx }" @click="activeSheetIndex = idx">
        {{ sheet.sheetName }}
      </button>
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
</template>

<style scoped lang="scss">
.table-editor-container { display: flex; flex-direction: column; height: 100%; width: 100%; }
.sheet-tabs { display: flex; background: #252525; border-bottom: 1px solid #333; overflow-x: auto; padding: 0 8px; .sheet-tab { background: transparent; border: none; color: #888; padding: 10px 16px; font-size: 0.85rem; cursor: pointer; border-bottom: 2px solid transparent; white-space: nowrap; &.active { color: var(--accent-color); border-bottom-color: var(--accent-color); background: rgba(var(--accent-rgb), 0.1); } &:hover:not(.active) { color: #ddd; } } }
.table-scroll-wrapper { flex: 1; overflow: auto; background: #121212; padding: 10px; &::-webkit-scrollbar { width: 10px; height: 10px; } &::-webkit-scrollbar-corner { background: transparent; } &::-webkit-scrollbar-thumb { background: #333; border-radius: 5px; } .editable-table { border-collapse: collapse; min-width: 100%; font-family: system-ui, sans-serif; font-size: 0.85rem; background: #1e1e1e; td { border: 1px solid #333; min-width: 100px; max-width: 300px; padding: 0; vertical-align: top; } .row-index { background: #252525; color: #888; text-align: center; vertical-align: middle; font-weight: 500; width: 40px; min-width: 40px; user-select: none; position: sticky; left: 0; z-index: 1; border-right: 2px solid #444; } .editable-cell { padding: 8px 12px; color: #eee; outline: none; word-break: break-word; white-space: pre-wrap; &:focus { background: rgba(var(--accent-rgb), 0.1); box-shadow: inset 0 0 0 2px var(--accent-color); } } tr:first-child .editable-cell { font-weight: 600; background: #222; border-bottom: 2px solid #444; } } }
.table-controls { display: flex; gap: 12px; padding: 12px; background: #252525; border-top: 1px solid #333; .base-button.add-btn { background: #333 !important; color: #ccc !important; border: 1px solid #444 !important; padding: 6px 12px !important; border-radius: 6px !important; font-size: 0.8rem !important; &:hover { background: #444 !important; color: #fff !important; } } }
</style>