<!-- src/components/shared/BaseSpreadsheet.vue -->
<script setup lang="ts">
import type { Sheet } from '../../utils/tableUtils';
import { getColumnLetter } from '../../utils/tableUtils';
import BaseButton from '../ui/BaseButton.vue';

const props = withDefaults(defineProps<{
  sheets: Sheet[];
  activeSheetIndex: number;
  readonly?: boolean;
}>(), {
  readonly: false
});

const emit = defineEmits<{
  (e: 'update:activeSheetIndex', index: number): void;
  (e: 'update-cell', rIdx: number, cIdx: number, value: string): void;
  (e: 'add-row'): void;
  (e: 'add-column'): void;
}>();

const updateCell = (e: Event, rIdx: number, cIdx: number) => {
  if (props.readonly) return;
  const target = e.target as HTMLElement;
  emit('update-cell', rIdx, cIdx, target.innerText || '');
};
</script>

<template>
  <div class="spreadsheet-container">

    <!-- Вкладки (Листы) -->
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

    <!-- Область таблицы -->
    <div class="table-scroll-area" v-if="sheets.length > 0 && sheets[activeSheetIndex]">
      <table class="spreadsheet-table">

        <!-- ШАПКА: БУКВЫ КОЛОНОК (A, B, C...) -->
        <thead>
        <tr>
          <th class="corner-header"></th>
          <th
              v-for="(_, cIdx) in sheets[activeSheetIndex].rows[0]"
              :key="'header-'+cIdx"
              class="col-header"
          >
            {{ getColumnLetter(cIdx) }}
          </th>
        </tr>
        </thead>

        <!-- ТЕЛО: ДАННЫЕ -->
        <tbody>
        <tr v-for="(row, rIdx) in sheets[activeSheetIndex].rows" :key="rIdx">
          <td class="row-index">{{ rIdx + 1 }}</td>
          <td
              v-for="(cell, cIdx) in row"
              :key="cIdx"
              class="cell-data"
              :class="{ 'is-editable': !readonly }"
              :contenteditable="!readonly"
              @blur="updateCell($event, rIdx, cIdx)"
              @keydown.enter.prevent="($event.target as HTMLElement).blur()"
          >{{ cell }}</td>
        </tr>
        </tbody>

      </table>
    </div>

    <div v-else class="empty-table">Empty or unreadable table</div>

    <!-- Кнопки добавления (только для режима редактирования) -->
    <div v-if="!readonly && sheets.length > 0" class="table-controls">
      <BaseButton class="action-btn" @click="emit('add-row')">+ Add Row</BaseButton>
      <BaseButton class="action-btn" @click="emit('add-column')">+ Add Column</BaseButton>
    </div>

  </div>
</template>

<style scoped lang="scss">
.spreadsheet-container {
  display: flex; flex-direction: column; height: 100%; width: 100%; background: #1e1e1e;
  min-height: 0; min-width: 0;

  .sheet-tabs {
    display: flex; background: #252525; border-bottom: 1px solid #333; overflow-x: auto; padding: 0 8px; flex-shrink: 0;
    &::-webkit-scrollbar { height: 4px; }
    .sheet-tab {
      background: transparent; border: none; color: #888; padding: 10px 16px; font-size: 0.85rem; cursor: pointer; border-bottom: 2px solid transparent; white-space: nowrap;
      &:hover { color: #ccc; background: rgba(255, 255, 255, 0.02); }
      &.active { color: var(--accent-color); border-bottom-color: var(--accent-color); background: rgba(var(--accent-rgb), 0.1); }
    }
  }

  .table-scroll-area {
    flex: 1; overflow: auto; background: #121212;
    min-height: 0; min-width: 0;
    &::-webkit-scrollbar { width: 10px; height: 10px; }
    &::-webkit-scrollbar-corner { background: #121212; }
    &::-webkit-scrollbar-thumb { background: #333; border-radius: 5px; }

    .spreadsheet-table {
      border-collapse: separate; border-spacing: 0; min-width: 100%; color: #ddd; font-family: system-ui, sans-serif; font-size: 0.85rem;

      th, td { border-right: 1px solid #333; border-bottom: 1px solid #333; padding: 6px 12px; min-width: 80px; vertical-align: top; }

      /* Заголовки (Буквы) */
      .col-header { background: #252525; color: #888; font-weight: 500; text-align: center; position: sticky; top: 0; z-index: 1; border-bottom: 2px solid #444; user-select: none; }
      /* Номера строк (Цифры) */
      .row-index { background: #252525; color: #888; text-align: center; font-weight: 500; position: sticky; left: 0; z-index: 1; border-right: 2px solid #444; user-select: none; width: 40px; min-width: 40px; }
      /* Левый верхний угол */
      .corner-header { background: #252525; position: sticky; top: 0; left: 0; z-index: 2; border-right: 2px solid #444; border-bottom: 2px solid #444; }

      /* Ячейки */
      .cell-data {
        word-break: break-word; white-space: pre-wrap; outline: none;
        &.is-editable:focus { background: rgba(var(--accent-rgb), 0.1); box-shadow: inset 0 0 0 2px var(--accent-color); }
      }
    }
  }

  .table-controls {
    display: flex; gap: 12px; padding: 12px; background: #252525; border-top: 1px solid #333; flex-shrink: 0;
    .base-button.action-btn { background: #333 !important; color: #ccc !important; border: 1px solid #444 !important; padding: 6px 12px !important; border-radius: 6px !important; font-size: 0.8rem !important; &:hover { background: #444 !important; color: #fff !important; } }
  }

  .empty-table { padding: 40px; text-align: center; color: #666; font-style: italic; }
}
</style>