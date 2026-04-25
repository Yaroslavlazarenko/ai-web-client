<!-- src/components/modals/media-viewer/ImageLightbox.vue -->
<script setup lang="ts">
import { watch } from 'vue';
import type { Attachment } from "../../../types/chat";
import { useEscapeKey } from "../../../composables/useEscapeKey";
import { useZoomPan } from "../../../composables/useZoomPan";

const props = defineProps<{ image: Attachment | null }>();
const emit = defineEmits(['close']);

useEscapeKey(() => emit('close'), () => !!props.image);

const {
  scale, isDragging, handleWheel, startDrag, onDrag, stopDrag, reset, transformStyle
} = useZoomPan(() => !!props.image);

// Сбрасываем зум, если открыли другую картинку
watch(() => props.image, (newImg) => {
  if (newImg) reset();
});

const handleStartDrag = (e: MouseEvent) => {
  if (scale.value > 1) startDrag(e);
};
</script>

<template>
  <Teleport to="body">
    <Transition name="fade">
      <div v-if="image" class="image-lightbox" @click="emit('close')">
        <button class="lightbox-close" @click.stop="emit('close')">✕</button>

        <div
            class="zoom-wrapper"
            @click.stop
            @wheel="handleWheel"
            @mousemove="onDrag"
            @mouseup="stopDrag"
            @mouseleave="stopDrag"
        >
          <img
              :src="`data:${image.mimeType || 'image/jpeg'};base64,${image.content}`"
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
  background: rgba(0, 0, 0, 0.85);
  backdrop-filter: blur(0.3125rem);
  z-index: var(--z-typing-indicator); /* Поверх всего */
  display: flex;
  justify-content: center;
  align-items: center;
  overflow: hidden;
}

.lightbox-close {
  position: absolute;
  top: 1.25rem;
  right: 1.25rem;
  background: rgba(0, 0, 0, 0.5);
  border: none;
  color: #fff;
  font-size: 1.25rem;
  width: 2.5rem;
  height: 2.5rem;
  border-radius: var(--radius-round);
  cursor: pointer;
  z-index: var(--z-header);
  display: flex;
  justify-content: center;
  align-items: center;
  transition: background var(--transition-normal);
}

.lightbox-close:hover {
  background: rgba(255, 255, 255, 0.2);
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
  background: rgba(0, 0, 0, 0.6);
  color: #fff;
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