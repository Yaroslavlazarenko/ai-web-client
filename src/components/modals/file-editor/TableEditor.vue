<!-- src/components/modals/file-editor/TableEditor.vue -->
<script setup lang="ts">
/**
 * TableEditor — editable spreadsheet view used by FileEditorModal for tabular files.
 * Parses the raw file string into sheets, edits via BaseSpreadsheet, and serializes back
 * to the v-model (CSV or Excel depending on `isExcel`).
 */
import { ref, shallowRef, watch } from 'vue';
import { extractSheets, serializeTable, type Sheet } from '../../../utils/tableUtils';
import BaseSpreadsheet from '../../shared/BaseSpreadsheet.vue';

const props = defineProps<{
  modelValue: string; // Raw file content (CSV text or base64 spreadsheet) to edit.
  isExcel: boolean;   // Whether to serialize back as a binary Excel format vs. CSV.
}>();
const emit = defineEmits([
  'update:modelValue', // Emits the re-serialized table content after any edit.
]);

const parsedSheets = shallowRef<Sheet[]>([]);
const activeSheetIndex = ref(0);
let written: string | null = null; // our own last output

// Parse the data on mount/update. Not after an edit made here: the table is up to date then,
// and parsing would drop rows that are still empty.
watch(() => props.modelValue, (newVal) => {
  if (newVal === written) return;
  parsedSheets.value = extractSheets(newVal || ''); // added || ''
  if (activeSheetIndex.value >= parsedSheets.value.length) activeSheetIndex.value = 0;
}, { immediate: true });

// Change the rows of the active sheet, show that and write everything back into the v-model.
const editRows = (edit: (rows: string[][]) => void) => {
  const sheets = [...parsedSheets.value];
  const sheet = sheets[activeSheetIndex.value];
  edit(sheet.rows);
  sheets[activeSheetIndex.value] = { ...sheet };
  parsedSheets.value = sheets;
  written = serializeTable(sheets, props.isExcel);
  emit('update:modelValue', written);
};

// Write a single cell's new value into the active sheet and persist.
const handleUpdateCell = (rIdx: number, cIdx: number, value: string) => {
  editRows(rows => { rows[rIdx] = rows[rIdx].map((cell, i) => i === cIdx ? value : cell); });
};

// Append a blank row (matching the column count) to the active sheet.
const handleAddRow = () => {
  editRows(rows => { rows.push(new Array(rows[0]?.length || 1).fill('')); });
};

// Append a blank cell to every row, adding a column to the active sheet.
const handleAddColumn = () => {
  editRows(rows => rows.forEach((row, i) => { rows[i] = [...row, '']; }));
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