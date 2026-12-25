<!-- src/components/modals/ImageEditorModal.vue -->
<script setup lang="ts">
/**
 * ImageEditorModal — draw on / crop an image attachment. Driven by the ui store's
 * `editingImageFile` slot; all canvas state and operations live in the useImageEditor
 * composable, wired to the ImageEditorToolbar (controls) and ImageEditorCanvas (surface).
 * Saving exports the canvas to base64 and invokes the `ui.onImageSave` callback.
 */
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
}, { immediate: true });

// Export the edited canvas to base64, hand it back via ui.onImageSave, and close the modal.
const handleSave = async () => {
  const file = ui.editingImageFile;
  if (!file) return;
  const content = await editor.getBase64Data(file.mimeType || 'image/jpeg');
  if (content && ui.editingImageFile === file) { // not closed or saved meanwhile
    ui.onImageSave?.(content);
    ui.editingImageFile = null;
  }
};
</script>

<template>
  <BaseModal class="image-editor-overlay" :is-open="!!ui.editingImageFile" max-width="62.5rem" @close="ui.editingImageFile = null">
    <template #header>
      <ImageEditorToolbar
          v-model:mode="editor.mode.value"
          v-model:color="editor.color.value"
          :has-crop-selection="editor.cropStart.value.x !== editor.cropEnd.value.x"
          :can-undo="editor.canUndo.value"
          @apply-crop="editor.applyCrop"
          @clear-crop="editor.clearCrop"
          @undo="editor.undo"
          @save="handleSave"
          @close="ui.editingImageFile = null"
      />
    </template>

    <template #default>
      <!-- v-if ADDED HERE -->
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

<style lang="scss">
.image-editor-overlay {
  .modal-content { height: 85vh !important; }
  .modal-body { padding: 0 !important; flex: 1 !important; display: flex !important; flex-direction: column !important; overflow: hidden !important; }
  .modal-header { min-width: 0 !important; gap: 0.5rem !important; }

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
</style>