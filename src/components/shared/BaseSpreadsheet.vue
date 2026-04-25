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
    min-height: 0; min-width: 0;
    &::-webkit-scrollbar { width: 0.625rem; height: 0.625rem; }
    &::-webkit-scrollbar-corner { background: var(--color-background); }
    &::-webkit-scrollbar-thumb { background: var(--color-border); border-radius: 0.3125rem; }

    .spreadsheet-table {
      border-collapse: separate; border-spacing: 0; min-width: 100%; color: var(--color-text-primary); font-family: system-ui, sans-serif; font-size: 0.85rem;

      th, td { border-right: 0.0625rem solid var(--color-border); border-bottom: 0.0625rem solid var(--color-border); padding: 0.375rem 0.75rem; min-width: 5rem; vertical-align: top; }

      /* Заголовки (Буквы) */
      .col-header { background: var(--color-input); color: var(--color-text-muted); font-weight: 500; text-align: center; position: sticky; top: 0; z-index: 1; border-bottom: 0.125rem solid var(--color-border-hover); user-select: none; }
      /* Номера строк (Цифры) */
      .row-index { background: var(--color-input); color: var(--color-text-muted); text-align: center; font-weight: 500; position: sticky; left: 0; z-index: 1; border-right: 0.125rem solid var(--color-border-hover); user-select: none; width: 2.5rem; min-width: 2.5rem; }
      /* Левый верхний угол */
      .corner-header { background: var(--color-input); position: sticky; top: 0; left: 0; z-index: 2; border-right: 0.125rem solid var(--color-border-hover); border-bottom: 0.125rem solid var(--color-border-hover); }

      /* Ячейки */
      .cell-data {
        word-break: break-word; white-space: pre-wrap; outline: none;
        &.is-editable:focus { background: rgba(var(--accent-rgb), 0.1); box-shadow: inset 0 0 0 0.125rem var(--accent-color); }
      }
    }
  }

  .table-controls {
    display: flex; gap: 0.75rem; padding: 0.75rem; background: var(--color-input); border-top: 0.0625rem solid var(--color-border); flex-shrink: 0;
    .base-button.action-btn { background: var(--color-border) !important; color: var(--color-text-secondary) !important; border: 0.0625rem solid var(--color-border) !important; padding: 0.375rem 0.75rem !important; border-radius: var(--radius-md) !important; font-size: 0.8rem !important; &:hover { background: var(--color-background-mute) !important; color: var(--color-text-primary) !important; } }
  }

  .empty-table { padding: 2.5rem; text-align: center; color: var(--color-text-muted); font-style: italic; }
}
</style>