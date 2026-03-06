<!-- src/components/modals/ImageEditorModal.vue -->
<script setup lang="ts">
import { ref, watch, nextTick } from 'vue';
import type { Attachment } from '../../types/chat';
import BaseModal from '../ui/BaseModal.vue';

// Импорт компонентов и хука
import ImageEditorToolbar from './image-editor/ImageEditorToolbar.vue';
import ImageEditorCanvas from './image-editor/ImageEditorCanvas.vue';
import { useImageEditor } from '../../composables/useImageEditor';

const props = defineProps<{
  isOpen: boolean;
  file: Attachment | null;
}>();

const emit = defineEmits(['close', 'save']);

const canvasComponentRef = ref<InstanceType<typeof ImageEditorCanvas> | null>(null);
const rawCanvasRef = ref<HTMLCanvasElement | null>(null);

// Подключаем логику редактора
const editor = useImageEditor(rawCanvasRef);

watch(() => props.isOpen, async (open) => {
  if (open && props.file) {
    await nextTick();
    // Достаем нативный HTMLCanvasElement из дочернего компонента
    rawCanvasRef.value = canvasComponentRef.value?.canvas || null;
    editor.initCanvas(props.file);
  }
});

const handleSave = () => {
  if (!props.file) return;
  const content = editor.getBase64Data(props.file.mimeType || 'image/jpeg');
  if (content) {
    emit('save', { id: props.file.id, content });
  }
};
</script>

<template>
  <BaseModal :is-open="isOpen" max-width="1000px" @close="$emit('close')">
    <!-- Шапка с инструментами -->
    <template #header>
      <ImageEditorToolbar
          v-model:mode="editor.mode.value"
          v-model:color="editor.color.value"
          :has-crop-selection="editor.cropStart.value.x !== editor.cropEnd.value.x"
          :can-undo="editor.history.value.length > 1"
          @apply-crop="editor.applyCrop"
          @clear-crop="editor.clearCrop"
          @undo="editor.undo"
          @save="handleSave"
          @close="$emit('close')"
      />
    </template>

    <!-- Рабочая область -->
    <template #default>
      <ImageEditorCanvas
          ref="canvasComponentRef"
          :mode="editor.mode.value"
          :crop-start="editor.cropStart.value"
          :crop-end="editor.cropEnd.value"
          @action-start="editor.startAction"
          @action-move="editor.moveAction"
          @action-end="editor.endAction"
      />
    </template>
  </BaseModal>
</template>

<style scoped lang="scss">
/* Специфические стили модалки для редактора (Full-bleed) */
:deep(.modal-content) { height: 85vh; }
:deep(.modal-body) { padding: 0 !important; flex: 1; display: flex; flex-direction: column; overflow: hidden; }
</style>