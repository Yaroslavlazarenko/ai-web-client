<!-- src/components/modals/MessageMediaViewer.vue -->
<script setup lang="ts">
import { ref, watch, onUnmounted, computed } from 'vue';
import type { Attachment } from '../../types/chat';
import BaseModal from '../ui/BaseModal.vue';
import BaseButton from '../ui/BaseButton.vue';

import TableViewer from './media-viewer/TableViewer.vue';
import ImageLightbox from './media-viewer/ImageLightbox.vue';

const props = defineProps<{
  viewingFile: Attachment | null;
  fullScreenImage: Attachment | null;
}>();

const emit = defineEmits(['closeFile', 'closeImage']);

const fileCopied = ref(false);

const copyFileContent = async (content: string) => {
  try {
    await navigator.clipboard.writeText(content);
    fileCopied.value = true;
    setTimeout(() => { fileCopied.value = false; }, 2000);
  } catch (err) {
    console.error('Failed to copy file content:', err);
  }
};

// --- ФИКСЫ ВЫСОТЫ (PDF и ТАБЛИЦЫ) ---
const isTableFile = computed(() => {
  if (!props.viewingFile) return false;
  const name = props.viewingFile.name.toLowerCase();
  return name.endsWith('.csv') || name.endsWith('.xlsx');
});

// Добавляем глобальный класс для модалки, чтобы она растянулась
watch(() => props.viewingFile, (newVal) => {
  if (newVal) {
    document.body.classList.add('media-viewer-active');
    if (newVal.type === 'pdf' || isTableFile.value) {
      document.body.classList.add('media-viewer-flush');
    } else {
      document.body.classList.remove('media-viewer-flush');
    }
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
  <!-- Модалка для файлов (Текст, PDF, Таблицы) -->
  <BaseModal
      class="media-viewer-overlay"
      :class="{ 'media-viewer-flush': viewingFile?.type === 'pdf' || isTableFile }"
      :is-open="!!viewingFile"
      :max-width="isTableFile ? '95vw' : '1000px'"
      @close="emit('closeFile')"
  >
    <template #header>
      <div class="title-group">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="icon-accent">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>
        </svg>
        <h3 :title="viewingFile?.name">{{ viewingFile?.name }}</h3>
      </div>

      <div class="header-actions">
        <BaseButton
            v-if="viewingFile?.type !== 'pdf'"
            class="copy-file-btn"
            :class="{ 'copied': fileCopied }"
            @click="copyFileContent(viewingFile!.content)"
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

        <BaseButton class="close-btn" @click="emit('closeFile')" title="Close">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <line x1="18" y1="6" x2="6" y2="18"></line>
            <line x1="6" y1="6" x2="18" y2="18"></line>
          </svg>
        </BaseButton>
      </div>
    </template>

    <template #default>
      <iframe v-if="viewingFile?.type === 'pdf'" :src="`data:application/pdf;base64,${viewingFile?.content}`" class="pdf-frame"></iframe>

      <TableViewer v-else-if="isTableFile" :content="viewingFile!.content" />

      <pre v-else class="raw-text"><code>{{ viewingFile?.content }}</code></pre>
    </template>
  </BaseModal>

  <!-- Лайтбокс для картинок -->
  <ImageLightbox :image="fullScreenImage" @close="emit('closeImage')" />
</template>

<!-- 1. ГЛОБАЛЬНЫЕ СТИЛИ (ПРОБИВАЮТ TELEPORT) -->
<style lang="scss">
.media-viewer-overlay {
  .modal-content { max-height: 85vh !important; display: flex !important; flex-direction: column !important; border-radius: 16px !important; padding: 0 !important; overflow: hidden !important; }
  .modal-header { padding: 16px 24px !important; background: #252525 !important; border-bottom: 1px solid #333 !important; flex-shrink: 0 !important; }
  .modal-body { padding: 24px !important; background: #171717 !important; flex: 1 1 auto !important; min-height: 0 !important; overflow-y: auto !important; }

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
}
</style>

<!-- 2. ЛОКАЛЬНЫЕ СТИЛИ -->
<style scoped lang="scss">
.title-group {
  display: flex; align-items: center; gap: 12px;
  .icon-accent { color: var(--accent-color); }
  h3 { margin: 0; font-size: 1rem; color: #fff; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 400px; }
}

.header-actions {
  display: flex; align-items: center; gap: 12px;
  .base-button.copy-file-btn {
    background: transparent !important; border: 1px solid #444 !important; color: #ccc !important;
    border-radius: 6px !important; padding: 6px 14px !important; font-size: 0.8rem !important;
    display: flex !important; align-items: center !important; gap: 8px !important; transition: all 0.2s !important;
    &:hover { background: #333 !important; color: #fff !important; border-color: #666 !important; }
    &.copied { border-color: #4caf50 !important; color: #4caf50 !important; background: rgba(76, 175, 80, 0.1) !important; }
  }
  .separator { width: 1px; height: 20px; background: #333; margin: 0 4px; }
  .base-button.close-btn { background: transparent !important; border: none !important; color: #666 !important; padding: 4px !important; width: auto !important; height: auto !important; &:hover { color: #fff !important; } }
}

.pdf-frame { flex: 1; width: 100%; height: 100%; border: none; background: #fff; }
.raw-text { margin: 0; color: #d1d1d1; font-family: 'Fira Code', monospace; font-size: 0.95rem; line-height: 1.6; white-space: pre-wrap; word-break: break-word; }
</style>