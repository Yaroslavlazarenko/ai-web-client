<!-- src/components/modals/image-editor/ImageEditorToolbar.vue -->
<script setup lang="ts">
/**
 * ImageEditorToolbar — the header controls for ImageEditorModal: tool switch (draw/crop),
 * brush color palette, crop apply/cancel, undo, save and close. Stateless and presentational;
 * mode/color are two-way bound and all actions are emitted up to the modal.
 */
import BaseButton from '../../ui/BaseButton.vue';
import { Brush, Crop, Undo2, X } from 'lucide-vue-next';

defineProps<{
  mode: 'draw' | 'crop';     // Active tool (two-way bound via update:mode).
  color: string;             // Current brush color (two-way bound via update:color).
  hasCropSelection: boolean; // Whether a non-empty crop rectangle exists (shows Apply/Cancel).
  canUndo: boolean;          // Whether there is history to undo (enables Undo button).
}>();

const emit = defineEmits([
  'update:mode',  // Change the active tool.
  'update:color', // Change the brush color.
  'apply-crop',   // Commit the current crop selection.
  'clear-crop',   // Discard the current crop selection.
  'undo',         // Revert the last edit.
  'save',         // Save the edited image.
  'close',        // Close the editor.
]);

const colors = ['#ff3b30', '#34c759', '#007aff', '#ffcc00', '#ffffff', '#000000'];
</script>

<template>
  <div class="toolbar-wrapper">
    <div class="tools-left">
      <BaseButton :variant="mode === 'draw' ? 'secondary' : 'ghost'" size="sm" @click="emit('update:mode', 'draw'); emit('clear-crop')">
        <Brush :size="16" /> <span>Draw</span>
      </BaseButton>
      <BaseButton :variant="mode === 'crop' ? 'secondary' : 'ghost'" size="sm" @click="emit('update:mode', 'crop')">
        <Crop :size="16" /> <span>Crop</span>
      </BaseButton>

      <div class="divider"></div>

      <!-- Color palette (brush only) -->
      <div v-if="mode === 'draw'" class="color-picker">
        <button
            v-for="c in colors" :key="c"
            class="color-dot"
            :class="{ active: color === c }"
            :style="{ backgroundColor: c }"
            @click="emit('update:color', c)"
        ></button>
      </div>

      <!-- Crop actions -->
      <div v-if="mode === 'crop' && hasCropSelection" class="crop-actions">
        <BaseButton variant="primary" size="sm" @click="emit('apply-crop')">Apply</BaseButton>
        <BaseButton variant="secondary" size="sm" @click="emit('clear-crop')">Cancel</BaseButton>
      </div>
    </div>

    <div class="tools-right">
      <BaseButton variant="ghost" size="icon" @click="emit('undo')" :disabled="!canUndo" title="Undo">
        <Undo2 :size="18" />
      </BaseButton>
      <BaseButton variant="primary" size="sm" @click="emit('save')">Save</BaseButton>
      <BaseButton variant="ghost" size="icon" @click="emit('close')" title="Close">
        <X :size="18" />
      </BaseButton>
    </div>
  </div>
</template>

<style scoped lang="scss">
.toolbar-wrapper { display: flex; justify-content: space-between; width: 100%; min-width: 0; }
.tools-left, .tools-right { display: flex; align-items: center; gap: 0.75rem; flex-shrink: 0; }
.divider { width: 0.0625rem; height: 1.25rem; background: var(--color-border); margin: 0 0.25rem; }
.color-picker { display: flex; gap: 0.5rem; flex-wrap: wrap; .color-dot { width: 1.25rem; height: 1.25rem; border-radius: var(--radius-round); border: 0.125rem solid transparent; cursor: pointer; transition: transform var(--transition-normal) var(--ease-out); &.active { transform: scale(1.2); border-color: var(--color-text-primary); box-shadow: 0 0 0.3125rem rgba(255, 255, 255, 0.5); } } }
.crop-actions { display: flex; gap: 0.5rem; }

@media (max-width: 48rem) {
  .tools-left { gap: 0.375rem; }
  .tools-right { gap: 0.375rem; }
  .color-picker { gap: 0.375rem; .color-dot { width: 1rem; height: 1rem; } }
  
  /* Hide the tool buttons' text labels to save space */
  .tools-left :deep(.base-button) {
    padding: 0.375rem !important;
    span { display: none; }
  }
}
</style>