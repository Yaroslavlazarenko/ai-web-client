<!-- src/components/modals/ImageEditorModal.vue -->
<script setup lang="ts">
import { ref, watch, nextTick } from 'vue';
import { useUIStore } from '../../stores/ui';
import BaseModal from '../ui/BaseModal.vue';

import ImageEditorToolbar from './image-editor/ImageEditorToolbar.vue';
import ImageEditorCanvas from './image-editor/ImageEditorCanvas.vue';
import { useImageEditor } from '../../composables/useImageEditor';

const ui = useUIStore();
const canvasComponentRef = ref<InstanceType<typeof ImageEditorCanvas> | null>(null);
const rawCanvasRef = ref<HTMLCanvasElement | null>(null);
const editor = useImageEditor(rawCanvasRef);

watch(() => ui.editingImageFile, async (open) => {
  if (open) {
    await nextTick();
    rawCanvasRef.value = canvasComponentRef.value?.canvas || null;
    editor.initCanvas(open);
  }
});

const handleSave = () => {
  if (!ui.editingImageFile) return;
  const content = editor.getBase64Data(ui.editingImageFile.mimeType || 'image/jpeg');
  if (content) {
    ui.onImageSave?.(content);
    ui.editingImageFile = null;
  }
};
</script>

<template>
  <BaseModal :is-open="!!ui.editingImageFile" max-width="62.5rem" @close="ui.editingImageFile = null">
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
          @close="ui.editingImageFile = null"
      />
    </template>

    <template #default>
      <!-- ДОБАВЛЕН v-if СЮДА -->
      <ImageEditorCanvas
          v-if="ui.editingImageFile"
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