<!-- src/components/chat/input/ChatAttachmentGrid.vue -->
<script setup lang="ts">
import type { Attachment } from '../../../types/chat';
import FilePreview from '../../shared/FilePreview.vue';

defineProps<{
  attachments: Attachment[];
}>();

const emit = defineEmits<{
  (e: 'remove', id: string): void;
  (e: 'edit', file: Attachment): void;
  (e: 'expand', id: string): void;
  (e: 'view', file: Attachment): void;
}>();
</script>

<template>
  <div v-if="attachments.length > 0" class="attachments-preview-grid">
    <FilePreview
        v-for="file in attachments"
        :key="file.id"
        :file="file"
        mode="draft"
        @remove="emit('remove', $event)"
        @expand="emit('expand', $event)"
        @edit="emit('edit', $event)"
        @view="emit('view', $event)"
    />
  </div>
</template>

<style lang="scss" scoped>
@keyframes slideIn {
  from { opacity: 0; transform: translateY(5px); }
  to { opacity: 1; transform: translateY(0); }
}

.attachments-preview-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;

  /* Фон и отступы */
  background: rgba(30, 30, 30, 0.85);
  backdrop-filter: blur(12px);
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 16px;
  padding: 12px;

  /* УДАЛИЛИ: box-shadow: 0 8px 24px -6px rgba(0, 0, 0, 0.6); */

  max-height: 160px;
  overflow-y: auto;
  scrollbar-width: thin;
  scrollbar-color: #333 transparent;
  animation: slideIn 0.2s ease-out;

  /* Кастомный скроллбар */
  &::-webkit-scrollbar {
    width: 6px;
  }

  &::-webkit-scrollbar-track {
    background: transparent;
  }

  &::-webkit-scrollbar-thumb {
    background: #444;
    border-radius: 10px;
    transition: background 0.2s;

    &:hover {
      background: #555;
    }
  }
}

</style>