<!-- src/components/modals/file-editor/TableEditor.vue -->
<script setup lang="ts">
import { ref, watch } from 'vue';
import { extractSheets, serializeTable, type Sheet } from '../../../utils/tableUtils';
import BaseSpreadsheet from '../../shared/BaseSpreadsheet.vue';

const props = defineProps<{ modelValue: string; isExcel: boolean }>();
const emit = defineEmits(['update:modelValue']);

const parsedSheets = ref<Sheet[]>([]);
const activeSheetIndex = ref(0);

// Парсим данные при монтировании/обновлении
watch(() => props.modelValue, (newVal) => {
  parsedSheets.value = extractSheets(newVal || ''); // <--- Добавили || ''
  if (activeSheetIndex.value >= parsedSheets.value.length) activeSheetIndex.value = 0;
}, { immediate: true });

const saveChanges = () => {
  emit('update:modelValue', serializeTable(parsedSheets.value, props.isExcel));
};

const handleUpdateCell = (rIdx: number, cIdx: number, value: string) => {
  parsedSheets.value[activeSheetIndex.value].rows[rIdx][cIdx] = value;
  saveChanges();
};

const handleAddRow = () => {
  const sheet = parsedSheets.value[activeSheetIndex.value];
  const colsCount = sheet.rows[0]?.length || 1;
  sheet.rows.push(new Array(colsCount).fill(''));
  saveChanges();
};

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