<!-- src/components/modals/file-editor/TableEditor.vue -->
<script setup lang="ts">
/**
 * TableEditor — editable spreadsheet view used by FileEditorModal for tabular files.
 * Parses the raw file string into sheets, edits via BaseSpreadsheet, and serializes back
 * to the v-model (CSV or Excel depending on `isExcel`).
 */
import { ref, watch } from 'vue';
import { extractSheets, serializeTable, type Sheet } from '../../../utils/tableUtils';
import BaseSpreadsheet from '../../shared/BaseSpreadsheet.vue';

const props = defineProps<{
  modelValue: string; // Raw file content (CSV text or base64 spreadsheet) to edit.
  isExcel: boolean;   // Whether to serialize back as a binary Excel format vs. CSV.
}>();
const emit = defineEmits([
  'update:modelValue', // Emits the re-serialized table content after any edit.
]);

const parsedSheets = ref<Sheet[]>([]);
const activeSheetIndex = ref(0);

// Parse the data on mount/update
watch(() => props.modelValue, (newVal) => {
  parsedSheets.value = extractSheets(newVal || ''); // added || ''
  if (activeSheetIndex.value >= parsedSheets.value.length) activeSheetIndex.value = 0;
}, { immediate: true });

// Re-serialize the current sheets back into the v-model string.
const saveChanges = () => {
  emit('update:modelValue', serializeTable(parsedSheets.value, props.isExcel));
};

// Write a single cell's new value into the active sheet and persist.
const handleUpdateCell = (rIdx: number, cIdx: number, value: string) => {
  parsedSheets.value[activeSheetIndex.value].rows[rIdx][cIdx] = value;
  saveChanges();
};

// Append a blank row (matching the column count) to the active sheet.
const handleAddRow = () => {
  const sheet = parsedSheets.value[activeSheetIndex.value];
  const colsCount = sheet.rows[0]?.length || 1;
  sheet.rows.push(new Array(colsCount).fill(''));
  saveChanges();
};

// Append a blank cell to every row, adding a column to the active sheet.
const handleAddColumn = () => {
  parsedSheets.value[activeSheetIndex.value].rows.forEach(row => row.push(''));
  saveChanges();
};
</script>

<template>
  <BaseSpreadsheet
      :sheets="parsedSheets"
      :active-sheet-index="activeSheetIndex"
      @update:active-sheet-index="activeSheetIndex = $event"
      @update-cell="handleUpdateCell"
      @add-row="handleAddRow"
      @add-column="handleAddColumn"
  />
</template>