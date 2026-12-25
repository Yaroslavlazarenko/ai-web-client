<!-- src/components/shared/BaseSpreadsheet.vue -->
<script setup lang="ts">
/**
 * BaseSpreadsheet — a lightweight, virtualized spreadsheet/grid for previewing and editing
 * tabular file attachments (CSV/XLSX/etc.). Renders sheet tabs, Excel-style column letters
 * and row numbers, and uses @tanstack/vue-virtual for the rows. Stateless: the sheet data,
 * active tab, and edits are owned by the parent via props/emits.
 */
import { ref, computed } from 'vue';
import type { Sheet } from '../../utils/tableUtils';
import { getColumnLetter } from '../../utils/tableUtils';
import { evenRows } from '../../utils/evenRows';
import BaseButton from '../ui/BaseButton.vue';
import { useVirtualizer } from '@tanstack/vue-virtual';

const props = withDefaults(defineProps<{
  sheets: Sheet[];           // All sheets in the workbook (each with a name + 2D rows array)
  activeSheetIndex: number;  // Index of the currently displayed sheet
  readonly?: boolean;        // When true, cells aren't editable and the add buttons are hidden
}>(), {
  readonly: false
});

const emit = defineEmits<{
  (e: 'update:activeSheetIndex', index: number): void;                // Switch the active sheet tab
  (e: 'update-cell', rIdx: number, cIdx: number, value: string): void; // A cell's content was edited
  (e: 'add-row'): void;                                               // Append a new empty row
  (e: 'add-column'): void;                                            // Append a new empty column
}>();

// Push an edited cell value up to the parent (no-op in readonly mode)
const updateCell = (e: Event, rIdx: number, cIdx: number) => {
  if (props.readonly) return;
  const value = (e.target as HTMLElement).innerText || '';
  // Just leaving a cell is no edit
  if (value !== activeSheet.value?.rows[rIdx]?.[cIdx]) emit('update-cell', rIdx, cIdx, value);
};

const activeSheet = computed(() => {
    return props.sheets.length > 0 ? props.sheets[props.activeSheetIndex] : null;
});

const rowsCount = computed(() => activeSheet.value?.rows.length || 0);
const colsCount = computed(() => activeSheet.value?.rows[0]?.length || 0);

const parentRef = ref<HTMLElement | null>(null);

const rows = evenRows(35);
const rowVirtualizerOptions = computed(() => ({
    ...rows,
    count: rowsCount.value,
    getScrollElement: () => parentRef.value,
    overscan: 10,
}));

const rowVirtualizer = useVirtualizer(rowVirtualizerOptions);
const virtualRows = computed(() => rowVirtualizer.value.getVirtualItems());
const totalHeight = computed(() => rowVirtualizer.value.getTotalSize());

const measureElement = (el: Element | unknown | null) => {
    if (el) rowVirtualizer.value.measureElement(el as Element);
};

</script>

<template>
  <div class="spreadsheet-container">

    <!-- Tabs (Sheets) -->
    <div v-if="sheets.length > 1" class="sheet-tabs">
      <button
          v-for="(sheet, idx) in sheets" :key="idx"
          class="sheet-tab"
          :class="{ active: activeSheetIndex === idx }"
          @click="emit('update:activeSheetIndex', idx)"
      >
        {{ sheet.sheetName }}
      </button>
    </div>

    <!-- Table area with virtual scrolling -->
    <div class="table-scroll-area" ref="parentRef" v-if="activeSheet">
      <div class="virtual-table-container" :style="{ height: `${totalHeight + 35}px` }">
          
        <!-- HEADER: COLUMN LETTERS (A, B, C...) -->
        <div class="virtual-header-row" :style="{ zIndex: 10 }">
          <div class="corner-header"></div>
          <div
              v-for="(_, cIdx) in colsCount"
              :key="'header-'+cIdx"
              class="col-header"
          >
            {{ getColumnLetter(cIdx) }}
          </div>
        </div>

        <!-- BODY: DATA (Virtualized rows) -->
        <div
             v-for="virtualRow in virtualRows"
             :key="virtualRow.index"
             :data-index="virtualRow.index"
             :ref="measureElement"
             class="virtual-data-row"
             :style="{
                 transform: `translateY(${virtualRow.start + 35}px)` // +35px to offset below the header
             }"
         >
          <div class="row-index">{{ virtualRow.index + 1 }}</div>
          <div
              v-for="(cell, cIdx) in activeSheet.rows[virtualRow.index]"
              :key="cIdx"
              class="cell-data"
              :class="{ 'is-editable': !readonly }"
              :contenteditable="!readonly"
              @blur="updateCell($event, virtualRow.index, cIdx)"
              @keydown.enter.prevent="($event.target as HTMLElement).blur()"
          >{{ cell }}</div>
        </div>

      </div>
    </div>

    <div v-else class="empty-table">Empty or unreadable table</div>

    <!-- Add buttons (only for edit mode) -->
    <div v-if="!readonly && sheets.length > 0" class="table-controls">
      <BaseButton class="action-btn" @click="emit('add-row')">+ Add Row</BaseButton>
      <BaseButton class="action-btn" @click="emit('add-column')">+ Add Column</BaseButton>
    </div>

  </div>
</template>

<style scoped lang="scss">
.spreadsheet-container {
  display: flex; flex-direction: column; height: 100%; width: 100%; background: var(--color-card);
  min-height: 0; min-width: 0;

  .sheet-tabs {
    display: flex; background: var(--color-input); border-bottom: 0.0625rem solid var(--color-border); overflow-x: auto; padding: 0 0.5rem; flex-shrink: 0;
    &::-webkit-scrollbar { height: 0.25rem; }
    .sheet-tab {
      background: transparent; border: none; color: var(--color-text-muted); padding: 0.625rem 1rem; font-size: 0.85rem; cursor: pointer; border-bottom: 0.125rem solid transparent; white-space: nowrap;
      &:hover { color: var(--color-text-secondary); background: rgba(255, 255, 255, 0.02); }
      &.active { color: var(--accent-color); border-bottom-color: var(--accent-color); background: rgba(var(--accent-rgb), 0.1); }
    }
  }

  .table-scroll-area {
    flex: 1; overflow: auto; background: var(--color-background);
    min-height: 0; min-width: 0; position: relative;
    &::-webkit-scrollbar { width: 0.625rem; height: 0.625rem; }
    &::-webkit-scrollbar-corner { background: var(--color-background); }
    &::-webkit-scrollbar-thumb { background: var(--color-border); border-radius: 0.3125rem; }
  }

  .virtual-table-container {
      position: relative;
      width: max-content; /* Lets the container expand to the width of the columns */
      min-width: 100%;
  }

  .virtual-header-row, .virtual-data-row {
      display: flex;
      width: max-content;
      min-width: 100%;
  }

  .virtual-header-row {
      position: sticky;
      top: 0;
      z-index: 10;
      background: var(--color-input);
      border-bottom: 0.125rem solid var(--color-border-hover);
  }

  .virtual-data-row {
      position: absolute;
      top: 0;
      left: 0;
  }

  .col-header, .cell-data {
      border-right: 0.0625rem solid var(--color-border); 
      border-bottom: 0.0625rem solid var(--color-border); 
      padding: 0.375rem 0.75rem; 
      width: 12rem; /* Strictly fixed width */
      min-width: 12rem; 
      max-width: 12rem; 
      flex-shrink: 0; /* Prevent flexbox from shrinking the cells */
      vertical-align: top;
      font-family: system-ui, sans-serif; 
      font-size: 0.85rem;
      color: var(--color-text-primary);
  }

  /* Headers (Letters) */
  .col-header { background: var(--color-input); color: var(--color-text-muted); font-weight: 500; text-align: center; user-select: none; }
  
  /* Row numbers (Digits) */
  .row-index { background: var(--color-input); color: var(--color-text-muted); text-align: center; font-weight: 500; position: sticky; left: 0; z-index: 5; border-right: 0.125rem solid var(--color-border-hover); border-bottom: 0.0625rem solid var(--color-border); user-select: none; width: 3.5rem; min-width: 3.5rem; max-width: 3.5rem; flex-shrink: 0; display: flex; align-items: center; justify-content: center; }
  
  /* Top-left corner */
  .corner-header { background: var(--color-input); position: sticky; left: 0; z-index: 11; border-right: 0.125rem solid var(--color-border-hover); border-bottom: 0.0625rem solid var(--color-border); width: 3.5rem; min-width: 3.5rem; max-width: 3.5rem; flex-shrink: 0;}

  /* Cells */
  .cell-data {
    background: var(--color-background);
    word-break: break-word; white-space: pre-wrap; outline: none;
    &.is-editable:focus { background: rgba(var(--accent-rgb), 0.1); box-shadow: inset 0 0 0 0.125rem var(--accent-color); z-index: 2; position: relative;}
  }

  .table-controls {
    display: flex; gap: 0.75rem; padding: 0.75rem; background: var(--color-input); border-top: 0.0625rem solid var(--color-border); flex-shrink: 0;
    .base-button.action-btn { background: var(--color-border) !important; color: var(--color-text-secondary) !important; border: 0.0625rem solid var(--color-border) !important; padding: 0.375rem 0.75rem !important; border-radius: var(--radius-md) !important; font-size: 0.8rem !important; &:hover { background: var(--color-background-mute) !important; color: var(--color-text-primary) !important; } }
  }

  .empty-table { padding: 2.5rem; text-align: center; color: var(--color-text-muted); font-style: italic; }
}
</style>