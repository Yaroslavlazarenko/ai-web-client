<!-- src/components/modals/image-editor/ImageEditorToolbar.vue -->
<script setup lang="ts">
import BaseButton from '../../ui/BaseButton.vue';
import { Brush, Crop, Undo2, X } from 'lucide-vue-next';

defineProps<{
  mode: 'draw' | 'crop';
  color: string;
  hasCropSelection: boolean;
  canUndo: boolean;
}>();

const emit = defineEmits([
  'update:mode', 'update:color', 'apply-crop', 'clear-crop', 'undo', 'save', 'close'
]);

const colors = ['#ff3b30', '#34c759', '#007aff', '#ffcc00', '#ffffff', '#000000'];
</script>

<template>
  <div class="toolbar-wrapper">
    <div class="tools-left">
      <BaseButton :variant="mode === 'draw' ? 'secondary' : 'ghost'" size="sm" @click="emit('update:mode', 'draw'); emit('clear-crop')">
        <Brush :size="16" /> Draw
      </BaseButton>
      <BaseButton :variant="mode === 'crop' ? 'secondary' : 'ghost'" size="sm" @click="emit('update:mode', 'crop')">
        <Crop :size="16" /> Crop
      </BaseButton>

      <div class="divider"></div>

      <!-- Палитра цветов (только для кисти) -->
      <div v-if="mode === 'draw'" class="color-picker">
        <button
            v-for="c in colors" :key="c"
            class="color-dot"
            :class="{ active: color === c }"
            :style="{ backgroundColor: c }"
            @click="emit('update:color', c)"
        ></button>
      </div>

      <!-- Действия обрезки -->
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
.toolbar-wrapper { display: flex; justify-content: space-between; width: 100%; }
.tools-left, .tools-right { display: flex; align-items: center; gap: 12px; }
.divider { width: 1px; height: 20px; background: #444; margin: 0 4px; }
.color-picker { display: flex; gap: 8px; .color-dot { width: 20px; height: 20px; border-radius: 50%; border: 2px solid transparent; cursor: pointer; transition: transform 0.2s; &.active { transform: scale(1.2); border-color: #fff; box-shadow: 0 0 5px rgba(255, 255, 255, 0.5); } } }
.crop-actions { display: flex; gap: 8px; }
</style>