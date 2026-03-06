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
  padding: 4px 0;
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
    background: #333;
    border-radius: 10px;
    transition: background 0.2s;

    &:hover {
      background: #444;
    }
  }
}
</style>