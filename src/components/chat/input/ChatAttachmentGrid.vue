<script setup lang="ts">
/**
 * Компонент для отображения сетки вложений (черновиков) в поле ввода.
 * Использует FilePreview в режиме 'draft'.
 */
import type { Attachment } from '../../../types/chat';
import FilePreview from '../../shared/FilePreview.vue';

defineProps<{
  attachments: Attachment[];
}>();

const emit = defineEmits<{
  /** Удалить файл из списка вложений */
  (e: 'remove', id: string): void;
  /** Открыть модальное окно редактирования контента файла */
  (e: 'edit', file: Attachment): void;
  /** Извлечь содержимое текстового файла и вставить его в основное поле ввода */
  (e: 'expand', id: string): void;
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
    />
  </div>
</template>

<style scoped>
.attachments-preview-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding: 4px 0;
  /* Ограничение высоты, чтобы при большом количестве файлов сетка не перекрыла весь экран */
  max-height: 160px;
  overflow-y: auto;
  scrollbar-width: thin;
  scrollbar-color: #333 transparent;
}

/* Стилизация скроллбара для Webkit (Chrome, Safari, Edge) */
.attachments-preview-grid::-webkit-scrollbar {
  width: 4px;
}

.attachments-preview-grid::-webkit-scrollbar-track {
  background: transparent;
}

.attachments-preview-grid::-webkit-scrollbar-thumb {
  background: #333;
  border-radius: 10px;
}

.attachments-preview-grid::-webkit-scrollbar-thumb:hover {
  background: #444;
}

/* Плавное появление при добавлении первого файла */
.attachments-preview-grid {
  animation: slideIn 0.2s ease-out;
}

@keyframes slideIn {
  from {
    opacity: 0;
    transform: translateY(5px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}
</style>