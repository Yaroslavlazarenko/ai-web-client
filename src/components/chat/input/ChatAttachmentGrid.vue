<script setup lang="ts">
/**
 * ChatAttachmentGrid — renders the row of pending attachments above the chat input
 * (and inside the message edit form) as FilePreview cards in "draft" mode.
 */
import type { Attachment } from '../../../types/chat';
import FilePreview from '../../shared/FilePreview.vue';

defineProps<{ attachments: Attachment[] }>(); // Draft attachments to preview; the grid hides itself when empty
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

  /* Background and padding */
  background: var(--color-attachments-preview-bg);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  border: 0.0625rem solid var(--color-border);
  border-radius: 1rem;
  padding: 0.75rem;

  /* REMOVED: box-shadow: 0 0.5rem 1.5rem -0.375rem rgba(0, 0, 0, 0.6); */

  max-height: 10rem;
  overflow-y: auto;
  scrollbar-width: thin;
  scrollbar-color: var(--color-border) transparent;
  animation: slideIn var(--motion-in) var(--ease-out) var(--motion-lead);

  /* Custom scrollbar */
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