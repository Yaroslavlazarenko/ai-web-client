<!-- src/components/modals/MessageMediaViewer.vue -->
<script setup lang="ts">
/**
 * MessageMediaViewer — read-only preview for an attachment opened from a message.
 * Driven by the ui store's `viewingFile` slot, it routes content to the right renderer
 * (PDF iframe, TableViewer, or TextViewer) and offers a raw-text copy action. Also hosts
 * the standalone ImageLightbox bound to `ui.fullScreenImage`. Toggles body classes that
 * adjust modal layout while a viewer is active.
 */
import { watch, onUnmounted, computed } from 'vue';
import { useUIStore } from '../../stores/ui';
import { useClipboard } from '../../composables/useClipboard';

import BaseModal from '../ui/BaseModal.vue';
import BaseButton from '../ui/BaseButton.vue';

import TableViewer from './media-viewer/TableViewer.vue';
import ImageLightbox from './media-viewer/ImageLightbox.vue';
import TextViewer from './media-viewer/TextViewer.vue';

const ui = useUIStore();
// Wire up our new composable
const { isCopied: fileCopied, copy: copyFileContent } = useClipboard();

// True when the file being viewed is a spreadsheet/CSV so the table viewer is used.
const isTableFile = computed(() => {
  if (!ui.viewingFile) return false;
  const name = ui.viewingFile.name.toLowerCase();
  return /\.(csv|xlsx|xlsm|xlsb|xls|ods)$/.test(name);
});

watch(() => ui.viewingFile, (newVal) => {
  if (newVal) {
    document.body.classList.add('media-viewer-active');
    // The flush class is now always applied (for tables, text, and PDFs if any remain)
    document.body.classList.add('media-viewer-flush');
  } else {
    document.body.classList.remove('media-viewer-active');
    document.body.classList.remove('media-viewer-flush');
  }
});

onUnmounted(() => {
  document.body.classList.remove('media-viewer-active');
  document.body.classList.remove('media-viewer-flush');
});
</script>

<template>
  <BaseModal
      class="media-viewer-overlay media-viewer-flush"
      :is-open="!!ui.viewingFile"
      max-width="95vw"
      @close="ui.viewingFile = null"
      style="z-index: 10005;"
  >
    <template #header>
      <div class="title-group">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="icon-accent">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>
        </svg>
        <h3 :title="ui.viewingFile?.name">{{ ui.viewingFile?.name }}</h3>
      </div>

      <div class="header-actions">
        <BaseButton
            v-if="ui.viewingFile?.type !== 'pdf'"
            class="copy-file-btn"
            :class="{ 'copied': fileCopied }"
            @click="copyFileContent(ui.viewingFile!.content)"
        >
          <template v-if="!fileCopied">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
              <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
            </svg>
            <span>Copy raw text</span>
          </template>
          <span v-else>Copied!</span>
        </BaseButton>

        <div class="separator"></div>

        <BaseButton class="close-btn" @click="ui.viewingFile = null" title="Close">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <line x1="18" y1="6" x2="6" y2="18"></line>
            <line x1="6" y1="6" x2="18" y2="18"></line>
          </svg>
        </BaseButton>
      </div>
    </template>

    <template #default>
      <iframe v-if="ui.viewingFile?.type === 'pdf'" :src="`data:application/pdf;base64,${ui.viewingFile?.content}`" class="pdf-frame"></iframe>
      <TableViewer v-else-if="isTableFile" :content="ui.viewingFile!.content" />
      <TextViewer v-else :content="ui.viewingFile?.content || ''" />
    </template>
  </BaseModal>

  <ImageLightbox :image="ui.fullScreenImage" @close="ui.fullScreenImage = null" />
</template>


<!-- 1. GLOBAL STYLES (PIERCE THROUGH TELEPORT) -->
<style lang="scss">
.media-viewer-overlay {
  .modal-content { max-height: 85vh !important; display: flex !important; flex-direction: column !important; border-radius: 1rem !important; padding: 0 !important; overflow: hidden !important; }
  .modal-header { padding: 1rem 1.5rem !important; background: var(--color-input) !important; border-bottom: 0.0625rem solid var(--color-border) !important; flex-shrink: 0 !important; min-width: 0 !important; gap: 0.5rem !important; }
  .modal-body { padding: 1.5rem !important; background: var(--color-sidebar) !important; flex: 1 1 auto !important; min-height: 0 !important; overflow-y: auto !important; }

  &.media-viewer-flush {
    .modal-content {
      height: 95vh !important;
      max-height: 95vh !important;
    }
    .modal-body {
      padding: 0 !important;
      display: flex !important;
      flex-direction: column !important;
      overflow: hidden !important;
    }
  }

  @media (max-width: 48rem) {
    padding: 0 !important;
    align-items: stretch !important;
    justify-content: stretch !important;
    
    .modal-content,
    &.media-viewer-flush .modal-content {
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

<!-- 2. LOCAL STYLES -->
<style scoped lang="scss">
.title-group {
  display: flex; align-items: center; gap: 0.75rem;
  min-width: 0; flex: 1; /* Allow the container to shrink */
  .icon-accent { color: var(--accent-color); flex-shrink: 0; }
  h3 { margin: 0; font-size: 1rem; color: var(--color-text-primary); font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: none; }
}

.header-actions {
  display: flex; align-items: center; gap: 0.75rem; flex-shrink: 0;
  .base-button.copy-file-btn {
    background: transparent !important; border: 0.0625rem solid var(--color-border) !important; color: var(--color-text-secondary) !important;
    border-radius: var(--radius-md) !important; padding: 0.375rem 0.875rem !important; font-size: 0.8rem !important;
    display: flex !important; align-items: center !important; gap: 0.5rem !important; transition: all var(--transition-normal) !important;
    &:hover { background: var(--color-border) !important; color: var(--color-text-primary) !important; border-color: var(--color-text-muted) !important; }
    &.copied { border-color: var(--color-success) !important; color: var(--color-success) !important; background: rgba(76, 175, 80, 0.1) !important; }
  }
  .separator { width: 0.0625rem; height: 1.25rem; background: var(--color-border); margin: 0 0.25rem; }
  .base-button.close-btn { background: transparent !important; border: none !important; color: var(--color-text-muted) !important; padding: 0.25rem !important; width: auto !important; height: auto !important; &:hover { color: var(--color-text-primary) !important; } }

  @media (max-width: 48rem) {
    gap: 0.5rem;
    .base-button.copy-file-btn span { display: none; } /* Hide the label on mobile to save space */
    .base-button.copy-file-btn { padding: 0.375rem !important; }
  }
}

.pdf-frame { flex: 1; width: 100%; height: 100%; border: none; background: var(--vt-c-white); }
</style>