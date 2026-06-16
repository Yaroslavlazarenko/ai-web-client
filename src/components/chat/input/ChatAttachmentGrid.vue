<script setup lang="ts">
import type { Attachment } from '../../../types/chat';
import FilePreview from '../../shared/FilePreview.vue';

defineProps<{ attachments: Attachment[] }>();
</script>

<template>
  <div v-if="attachments.length > 0" class="attachments-preview-grid">
    <FilePreview
        v-for="file in attachments"
        :key="file.id"
        :file="file"
        mode="draft"
    />
  </div>
</template>


<style lang="scss" scoped>
@keyframes slideIn {
  from { opacity: 0; transform: translateY(0.3125rem); }
  to { opacity: 1; transform: translateY(0); }
}

.attachments-preview-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;

  /* Фон и отступы */
  background: var(--color-attachments-preview-bg);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  border: 0.0625rem solid var(--color-border);
  border-radius: 1rem;
  padding: 0.75rem;

  /* УДАЛИЛИ: box-shadow: 0 0.5rem 1.5rem -0.375rem rgba(0, 0, 0, 0.6); */

  max-height: 10rem;
  overflow-y: auto;
  scrollbar-width: thin;
  scrollbar-color: var(--color-border) transparent;
  animation: slideIn 0.2s ease-out;

  /* Кастомный скроллбар */
  &::-webkit-scrollbar {
    width: 0.375rem;
  }

  &::-webkit-scrollbar-track {
    background: transparent;
  }

  &::-webkit-scrollbar-thumb {
    background: var(--color-border-hover);
    border-radius: var(--radius-lg);
    transition: background var(--transition-normal);

    &:hover {
      background: var(--color-text-muted);
    }
  }
}

</style>