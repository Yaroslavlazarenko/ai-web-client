<!-- src/components/modals/FileEditorModal.vue -->
<script setup lang="ts">
/**
 * FileEditorModal — edit a text/code or tabular attachment in place. Driven by the ui
 * store's `editingFile` slot; saving writes back into that object and invokes the
 * `ui.onFileSave(content, regenerate)` callback. Delegates rendering to TableEditor for
 * spreadsheet-like files (csv/xlsx/...) or TextEditor otherwise.
 */
import { ref, watch, computed } from 'vue';
import { useUIStore } from '../../stores/ui';
import { useClipboard } from '../../composables/useClipboard';

import BaseModal from '../ui/BaseModal.vue';
import BaseButton from '../ui/BaseButton.vue';

import TextEditor from './file-editor/TextEditor.vue';
import TableEditor from './file-editor/TableEditor.vue';

const ui = useUIStore();
// Wire up our new composable
const { isCopied, copy } = useClipboard();

const localContent = ref('');

watch(() => ui.editingFile, (newVal) => {
  localContent.value = newVal?.content || '';
}, { immediate: true });

// True for any tabular file (csv or spreadsheet) so the table editor is shown.
const isTableMode = computed(() => {
  const name = ui.editingFile?.name?.toLowerCase() || '';
  return /\.(csv|xlsx|xlsm|xlsb|xls|ods)$/.test(name);
});

// True specifically for binary spreadsheet formats (affects serialization in TableEditor).
const isExcel = computed(() => {
  return /\.(xlsx|xlsm|xlsb|xls|ods)$/.test(ui.editingFile?.name?.toLowerCase() || '');
});

// Save edits without re-running generation (regenerate = false).
const handleSave = () => {
  if (ui.editingFile) {
    ui.editingFile.content = localContent.value;
    ui.onFileSave?.(localContent.value, false);
    ui.editingFile = null;
  }
};

// Save edits and request a regeneration of the response (regenerate = true).
const handleSaveRegenerate = () => {
  if (ui.editingFile) {
    ui.editingFile.content = localContent.value;
    ui.onFileSave?.(localContent.value, true);
    ui.editingFile = null;
  }
};

// Call copy() directly
const handleCopy = () => copy(localContent.value);
</script>

<template>
  <BaseModal
      class="file-editor-overlay"
      :is-open="!!ui.editingFile"
      :max-width="isTableMode ? '95vw' : '62.5rem'"
      @close="ui.editingFile = null"
  >
    <template #header>
      <div class="title-group">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="icon-accent">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>
        </svg>
        <h3>Editing: {{ ui.editingFile?.name }}</h3>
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
        <BaseButton class="close-btn" @click="ui.editingFile = null" title="Esc">✕</BaseButton>
      </div>
    </template>

    <template #default>
      <TableEditor
          v-if="isTableMode"
          v-model="localContent"
          :is-excel="isExcel"
      />
      <TextEditor
          v-else
          v-model="localContent"
          @save="handleSave"
          @save-regenerate="handleSaveRegenerate"
      />
    </template>
  </BaseModal>
</template>

<!-- GLOBAL STYLES FOR THE FULL-BLEED MODAL -->
<style lang="scss">
.file-editor-overlay {
  .modal-content {
    height: 90vh !important;
    max-height: 90vh !important;
    display: flex !important; flex-direction: column !important; border-radius: 1rem !important; box-shadow: 0 1.875rem 3.75rem rgba(0, 0, 0, 0.5) !important; padding: 0 !important; background: var(--color-card) !important; overflow: hidden;
  }
  .modal-header { padding: 1rem 1.25rem !important; background: var(--color-input) !important; border-bottom: 0.0625rem solid var(--color-border) !important; flex-shrink: 0 !important; min-width: 0 !important; gap: 0.5rem !important; }
  .modal-body { flex: 1 1 auto !important; display: flex !important; flex-direction: column !important; background: var(--color-sidebar) !important; padding: 0 !important; min-height: 0 !important; }

  @media (max-width: 48rem) {
    padding: 0 !important;
    align-items: stretch !important;
    justify-content: stretch !important;
    .modal-content {
      height: 100% !important;
      max-height: 100% !important;
      max-width: 100% !important;
      width: 100% !important;
      margin: 0 !important;
      border-radius: 0 !important;
      border: none !important;
      flex: 1 1 auto !important;
    }
  }
}
</style>

<style scoped lang="scss">
.title-group { 
  display: flex; align-items: center; gap: 0.75rem; 
  min-width: 0; flex: 1; /* Allow the container to shrink */
  .icon-accent { color: var(--accent-color); flex-shrink: 0; } 
  h3 { 
    margin: 0; font-size: 1rem; color: var(--color-text-primary); font-weight: 600; 
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis; /* Truncate the text */
  } 
}
.header-actions {
  display: flex; align-items: center; gap: 0.75rem; flex-shrink: 0;
  .base-button.copy-btn-modal { background: transparent !important; border: 0.0625rem solid var(--color-border) !important; color: var(--color-text-muted) !important; padding: 0.375rem 0.75rem !important; border-radius: var(--radius-md) !important; display: flex !important; align-items: center !important; gap: 0.375rem !important; font-size: 0.8rem !important; transition: all var(--transition-normal) !important; &:hover { background: var(--color-border) !important; color: var(--color-text-primary) !important; border-color: var(--color-text-muted) !important; } &.copied { color: var(--color-success) !important; border-color: var(--color-success) !important; } }
  .separator { width: 0.0625rem; height: 1.5rem; background: var(--color-border); margin: 0 0.25rem; }
  .base-button.save-btn { background: var(--accent-color) !important; color: var(--color-on-accent) !important; border: none !important; padding: 0.375rem 0.875rem !important; border-radius: var(--radius-md) !important; font-weight: 600 !important; font-size: 0.85rem !important; }
  .base-button.close-btn { background: transparent !important; border: none !important; color: var(--color-text-muted) !important; font-size: 1.35rem !important; padding: 0 0.25rem !important; width: auto !important; height: auto !important; &:hover { color: var(--color-text-primary) !important; } }
  
  @media (max-width: 48rem) {
    gap: 0.5rem;
    .base-button.copy-btn-modal span { display: none; } /* Hide the "Copied" label on mobile to save space */
    .base-button.copy-btn-modal { padding: 0.375rem !important; }
  }
}
</style>