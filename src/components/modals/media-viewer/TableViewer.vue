<!-- src/components/modals/media-viewer/TableViewer.vue -->
<script setup lang="ts">
import { ref, watch } from 'vue';
import { extractSheets, type Sheet } from '../../../utils/tableUtils';

const props = defineProps<{ content: string }>();

const parsedTables = ref<Sheet[]>([]);
const activeSheetIndex = ref(0);

watch(() => props.content, (newVal) => {
  parsedTables.value = extractSheets(newVal || '');
  activeSheetIndex.value = 0;
}, { immediate: true });
</script>

<template>
  <div class="table-viewer-container">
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
</template>

<style scoped lang="scss">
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
</style>