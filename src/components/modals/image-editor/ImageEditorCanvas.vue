<!-- src/components/modals/image-editor/ImageEditorCanvas.vue -->
<script setup lang="ts">
import { ref } from 'vue';

defineProps<{
  mode: 'draw' | 'crop';
  cropStart: { x: number, y: number };
  cropEnd: { x: number, y: number };
}>();

const emit = defineEmits(['action-start', 'action-move', 'action-end']);

// Экспортируем ref канваса наружу, чтобы composable мог с ним работать
const internalCanvas = ref<HTMLCanvasElement | null>(null);
defineExpose({ canvas: internalCanvas });
</script>

<template>
  <div class="canvas-container">
    <div class="canvas-wrapper">
      <canvas
          ref="internalCanvas"
          class="main-canvas"
          :class="{ 'crosshair': mode === 'crop' }"
          @mousedown="emit('action-start', $event)"
          @mousemove="emit('action-move', $event)"
          @mouseup="emit('action-end', $event)"
          @mouseleave="emit('action-end', $event)"
          @touchstart="emit('action-start', $event)"
          @touchmove="emit('action-move', $event)"
          @touchend="emit('action-end', $event)"
      ></canvas>

      <!-- ВИЗУАЛЬНАЯ РАМКА ОБРЕЗКИ -->
      <div
          v-if="mode === 'crop' && cropStart.x !== cropEnd.x && internalCanvas"
          class="crop-overlay"
          :style="{
            left: `${Math.min(cropStart.x, cropEnd.x) / internalCanvas.width * 100}%`,
            top: `${Math.min(cropStart.y, cropEnd.y) / internalCanvas.height * 100}%`,
            width: `${Math.abs(cropEnd.x - cropStart.x) / internalCanvas.width * 100}%`,
            height: `${Math.abs(cropEnd.y - cropStart.y) / internalCanvas.height * 100}%`
          }"
      ></div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.canvas-container {
  flex: 1; background: #111; display: flex; align-items: center; justify-content: center; overflow: hidden; padding: 20px; position: relative;
  .canvas-wrapper {
    position: relative; max-width: 100%; max-height: 100%; box-shadow: 0 0 20px rgba(0, 0, 0, 0.5);
    .main-canvas { display: block; max-width: 100%; max-height: 75vh; touch-action: none; &.crosshair { cursor: crosshair; } }
    .crop-overlay { position: absolute; border: 2px dashed #fff; background: rgba(255, 255, 255, 0.1); box-shadow: 0 0 0 9999px rgba(0, 0, 0, 0.6); pointer-events: none; }
  }
}
</style>