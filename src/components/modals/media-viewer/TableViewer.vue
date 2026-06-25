<!-- src/components/modals/media-viewer/TableViewer.vue -->
<script setup lang="ts">
/**
 * TableViewer — read-only spreadsheet preview used by MessageMediaViewer for CSV/Excel
 * files. Parses the raw content into sheets and renders them via BaseSpreadsheet in
 * readonly mode.
 */
import { ref, watch } from 'vue';
import { extractSheets, type Sheet } from '../../../utils/tableUtils';
import BaseSpreadsheet from '../../shared/BaseSpreadsheet.vue';

const props = defineProps<{
  content: string; // Raw tabular file content (CSV text or base64 spreadsheet) to display.
}>();

const parsedTables = ref<Sheet[]>([]);
const activeSheetIndex = ref(0);

watch(() => props.content, (newVal) => {
  parsedTables.value = extractSheets(newVal || '');
  activeSheetIndex.value = 0;
}, { immediate: true });
</script>

<template>
  <BaseSpreadsheet
      readonly
      :sheets="parsedTables"
      :active-sheet-index="activeSheetIndex"
      @update:active-sheet-index="activeSheetIndex = $event"
  />
</template>