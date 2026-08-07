<!-- src/components/modals/image-editor/ImageEditorCanvas.vue -->
<script setup lang="ts">
/**
 * ImageEditorCanvas — the interactive canvas surface for ImageEditorModal. Exposes its
 * raw <canvas> element (via defineExpose) so the parent's useImageEditor composable can
 * draw on it, supports zoom/pan (wheel, Space-drag, middle-mouse, touch) via useZoomPan,
 * renders the crop-selection overlay, and forwards pointer actions as draw/crop events
 * while suppressing them during panning or multi-touch.
 */
import { ref, onMounted, onUnmounted } from 'vue';
import { useZoomPan } from '../../../composables/useZoomPan';

const props = defineProps<{
  mode: 'draw' | 'crop';                  // Current tool: freehand draw or crop selection.
  cropStart: { x: number, y: number };    // Crop rectangle start corner (canvas pixels).
  cropEnd: { x: number, y: number };      // Crop rectangle end corner (canvas pixels).
}>();

const emit = defineEmits([
  'action-start', // Pointer pressed on the canvas (begin draw/crop).
  'action-move',  // Pointer moved while drawing/cropping.
  'action-end',   // Pointer released / left canvas (finish draw/crop).
]);

const internalCanvas = ref<HTMLCanvasElement | null>(null);
defineExpose({ canvas: internalCanvas });

// The canvas mounts only when the modal is open, so pass true
const {
  isDragging: isPanning, handleWheel, startDrag, onDrag, stopDrag, transformStyle,
  handleTouchStart, handleTouchMove, handleTouchEnd
} = useZoomPan(() => true);

const isSpacePressed = ref(false);

const handleKeyDown = (e: KeyboardEvent) => {
  if (e.code === 'Space') {
    e.preventDefault();
    isSpacePressed.value = true;
  }
};

const handleKeyUp = (e: KeyboardEvent) => {
  if (e.code === 'Space') {
    isSpacePressed.value = false;
    stopDrag();
  }
};

// Start panning when Space is held or the middle mouse button is used.
const onContainerMouseDown = (e: MouseEvent) => {
  if (isSpacePressed.value || e.button === 1) { // Space or middle mouse button
    e.preventDefault();
    startDrag(e);
  }
};

// Stop panning on middle-button release or when a pan is in progress.
const onContainerMouseUp = (e: MouseEvent) => {
  if (e.button === 1 || isPanning.value) {
    stopDrag();
  }
};

// Block drawing while panning the image or using two fingers
const handleActionStart = (e: MouseEvent | TouchEvent) => {
  if (isPanning.value || ('button' in e && e.button === 1) || isSpacePressed.value) return;
  if ('touches' in e && e.touches.length > 1) return;
  emit('action-start', e);
};

const handleActionMove = (e: MouseEvent | TouchEvent) => {
  if (isPanning.value) return;
  if ('touches' in e && e.touches.length > 1) return;
  emit('action-move', e);
};

const handleActionEnd = (e: MouseEvent | TouchEvent) => {
  emit('action-end', e);
};

onMounted(() => {
  window.addEventListener('keydown', handleKeyDown);
  window.addEventListener('keyup', handleKeyUp);
});

onUnmounted(() => {
  window.removeEventListener('keydown', handleKeyDown);
  window.removeEventListener('keyup', handleKeyUp);
});
</script>

<template>
  <div
      class="canvas-container"
      @wheel="handleWheel"
      @mousedown="onContainerMouseDown"
      @mousemove="onDrag"
      @mouseup="onContainerMouseUp"
      @mouseleave="onContainerMouseUp"
      @touchstart="handleTouchStart"
      @touchmove="handleTouchMove"
      @touchend="handleTouchEnd"
      @touchcancel="handleTouchEnd"
      :style="{
      cursor: isSpacePressed || isPanning ? (isPanning ? 'grabbing' : 'grab') : (mode === 'crop' ? 'crosshair' : 'default')
    }"
  >
    <div class="canvas-wrapper" :style="transformStyle">
      <canvas
          ref="internalCanvas"
          class="main-canvas"
          :class="{ 'crosshair': mode === 'crop' && !isSpacePressed && !isPanning }"
          @mousedown="handleActionStart"
          @mousemove="handleActionMove"
          @mouseup="handleActionEnd"
          @mouseleave="handleActionEnd"
          @touchstart="handleActionStart"
          @touchmove="handleActionMove"
          @touchend="handleActionEnd"
      ></canvas>

      <div
          v-if="mode === 'crop' && cropStart.x !== cropEnd.x && internalCanvas"
          class="crop-overlay"
          :style="{
            left: `${Math.min(cropStart.x, cropEnd.x) / internalCanvas.width * 100}%`,
            top: `${Math.min(cropStart.y, cropEnd.y) / internalCanvas.height * 100}%`,
            width: `${Math.abs(cropEnd.x - cropStart.x) / internalCanvas.width * 100}%`,
            height: `${Math.abs(cropEnd.y - cropStart.y) / internalCanvas.height * 100}%`
          }"
      >
        <!-- Resize corner handles -->
        <div class="crop-handle handle-tl"></div>
        <div class="crop-handle handle-tr"></div>
        <div class="crop-handle handle-bl"></div>
        <div class="crop-handle handle-br"></div>
        
        <!-- Border lines -->
        <div class="crop-border border-t"></div>
        <div class="crop-border border-b"></div>
        <div class="crop-border border-l"></div>
        <div class="crop-border border-r"></div>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.canvas-container {
  flex: 1; background: var(--color-background); display: flex; align-items: center; justify-content: center; overflow: hidden; padding: 1.25rem; position: relative;
  .canvas-wrapper {
    position: relative; max-width: 100%; max-height: 100%; box-shadow: 0 0 1.25rem rgba(0, 0, 0, 0.5); overflow: hidden;
    .main-canvas { display: block; max-width: 100%; max-height: 75vh; touch-action: none; &.crosshair { cursor: crosshair; } }
    .crop-overlay { 
      position: absolute; 
      border: 0.125rem solid var(--vt-c-white); 
      background: transparent; 
      box-shadow: 0 0 0 624.9375rem rgba(0, 0, 0, 0.6); 
      pointer-events: none; 
      
      .crop-handle {
        position: absolute;
        width: 0.75rem;
        height: 0.75rem;
        background: var(--accent-color);
        border: 1px solid var(--vt-c-white);
        border-radius: 50%;
        pointer-events: none; /* The canvas captures events; the handles are visual only */
        transform: translate(-50%, -50%);
        box-shadow: 0 1px 3px rgba(0,0,0,0.5);
        
        &.handle-tl { top: 0; left: 0; }
        &.handle-tr { top: 0; left: 100%; }
        &.handle-bl { top: 100%; left: 0; }
        &.handle-br { top: 100%; left: 100%; }
      }
      
      .crop-border {
        position: absolute;
        background: transparent;
        pointer-events: none;
        
        &.border-t { top: -2px; left: 0; width: 100%; height: 4px; }
        &.border-b { bottom: -2px; left: 0; width: 100%; height: 4px; }
        &.border-l { top: 0; left: -2px; width: 4px; height: 100%; }
        &.border-r { top: 0; right: -2px; width: 4px; height: 100%; }
      }
    }
  }
}
</style>