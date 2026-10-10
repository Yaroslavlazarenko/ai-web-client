<!-- src/components/modals/media-viewer/ImageLightbox.vue -->
<script setup lang="ts">
/**
 * ImageLightbox — full-screen, teleported image viewer with zoom/pan (wheel, drag, touch);
 * closes on Escape, the ✕ button, or a click on the backdrop around the image. Shown whenever the `image` prop is non-null (typically bound to the
 * ui store's `fullScreenImage`); resets zoom when a new image is opened.
 */
import { ref, watch } from 'vue';
import type { Attachment } from "../../../types/chat";
import { useEscapeKey } from "../../../composables/useEscapeKey";
import { useZoomPan } from "../../../composables/useZoomPan";

const props = defineProps<{
  image: Attachment | null; // Image attachment to display, or null when hidden.
}>();
const emit = defineEmits([
  'close', // Request to close the lightbox.
]);

useEscapeKey(() => emit('close'), () => !!props.image);

const {
  scale, isDragging, handleWheel, startDrag, onDrag, stopDrag, reset, transformStyle,
  handleTouchStart, handleTouchMove, handleTouchEnd
} = useZoomPan(() => !!props.image, { allowSingleFingerPan: true });

// Reset zoom when a different image is opened
watch(() => props.image, (newImg) => {
  if (newImg) reset();
});

// Close on a backdrop click — but only if the press also started on the backdrop, so
// releasing the mouse over the backdrop after panning a zoomed image doesn't close it.
// The backdrop is the overlay itself or the full-screen zoom wrapper around the image.
const isBackdrop = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.classList.contains('image-lightbox') || target.classList.contains('zoom-wrapper'));

const pressedOnBackdrop = ref(false);
const handleBackdropDown = (e: MouseEvent) => {
  pressedOnBackdrop.value = isBackdrop(e.target);
};
const handleBackdropClick = (e: MouseEvent) => {
  if (pressedOnBackdrop.value && isBackdrop(e.target)) emit('close');
  pressedOnBackdrop.value = false;
};

// Only begin a pan drag once the image is zoomed in beyond its fit size.
const handleStartDrag = (e: MouseEvent) => {
  if (scale.value > 1) startDrag(e);
};
</script>

<template>
  <Teleport to="body">
    <Transition name="fade">
      <div v-if="image" class="image-lightbox" @mousedown="handleBackdropDown" @click="handleBackdropClick">
        <button class="lightbox-close" @click.stop="emit('close')">✕</button>

        <div
            class="zoom-wrapper"
            @wheel="handleWheel"
            @mousemove="onDrag"
            @mouseup="stopDrag"
            @mouseleave="stopDrag"
            @touchstart="handleTouchStart"
            @touchmove="handleTouchMove"
            @touchend="handleTouchEnd"
            @touchcancel="handleTouchEnd"
        >
          <img
              :src="image.url || image.gcsUri || (image.originalContent ? `data:${image.mimeType || 'image/jpeg'};base64,${image.originalContent}` : `data:${image.mimeType || 'image/jpeg'};base64,${image.content}`)"
              :alt="image.name"
              :style="[transformStyle, { cursor: scale > 1 ? (isDragging ? 'grabbing' : 'grab') : 'default' }]"
              @mousedown.prevent="handleStartDrag"
              draggable="false"
          />
        </div>

        <div class="lightbox-caption" @click.stop>{{ image.name }}</div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.image-lightbox {
  position: fixed;
  top: 0;
  left: 0;
  width: 100vw;
  height: 100vh;
  background: rgba(var(--color-background-rgb), 0.95);
  backdrop-filter: blur(0.3125rem);
  z-index: 10010 !important; /* Above everything */
  display: flex;
  justify-content: center;
  align-items: center;
  overflow: hidden;
}

.lightbox-close {
  position: absolute;
  top: 1.25rem;
  right: 1.25rem;
  background: var(--color-background-mute);
  border: 0.0625rem solid var(--color-border);
  color: var(--color-text-primary);
  font-size: 1.25rem;
  width: 2.5rem;
  height: 2.5rem;
  border-radius: var(--radius-round);
  cursor: pointer;
  z-index: var(--z-header);
  display: flex;
  justify-content: center;
  align-items: center;
  transition: all var(--transition-normal);
}

.lightbox-close:hover {
  background: var(--color-background-soft);
  border-color: var(--color-border-hover);
  transform: rotate(90deg);
}

.zoom-wrapper {
  display: flex;
  justify-content: center;
  align-items: center;
  width: 100%;
  height: 100%;
}

.zoom-wrapper img {
  max-width: 90vw;
  max-height: 90vh;
  object-fit: contain;
  will-change: transform;
  user-select: none;
  -webkit-user-drag: none;
}

.lightbox-caption {
  position: absolute;
  bottom: 1.25rem;
  left: 50%;
  transform: translateX(-50%);
  background: var(--color-background-mute);
  border: 0.0625rem solid var(--color-border);
  color: var(--color-text-primary);
  padding: 0.5rem 1rem;
  border-radius: 1.25rem;
  font-size: 0.875rem;
  pointer-events: none;
  max-width: 80%;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
</style>