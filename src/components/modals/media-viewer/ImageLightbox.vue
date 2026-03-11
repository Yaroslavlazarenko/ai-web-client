<!-- src/components/modals/media-viewer/ImageLightbox.vue -->
<script setup lang="ts">
import {Attachment} from "../../../types/chat";
import {useEscapeKey} from "../../../composables/useEscapeKey";

const props = defineProps<{ image: Attachment | null }>();
const emit = defineEmits(['close']);

// Передаем отслеживание как функцию
useEscapeKey(() => emit('close'), () => !!props.image);
</script>

<template>
  <Teleport to="body">
    <Transition name="fade">
      <div v-if="image" class="image-lightbox" @click="emit('close')">
        <button class="lightbox-close" @click.stop="emit('close')">✕</button>
        <img :src="`data:${image.mimeType || 'image/jpeg'};base64,${image.content}`" :alt="image.name" @click.stop />
        <div class="lightbox-caption">{{ image.name }}</div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped lang="scss">
.fade-enter-active, .fade-leave-active { transition: opacity 0.25s ease; }
.fade-enter-from, .fade-leave-to { opacity: 0; }

.image-lightbox {
  position: fixed; inset: 0; background: rgba(0, 0, 0, 0.95); z-index: 100000;
  display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 40px;

  img { max-width: 95vw; max-height: 85vh; object-fit: contain; border-radius: 4px; box-shadow: 0 0 40px rgba(0, 0, 0, 0.5); }
  .lightbox-close { position: absolute; top: 20px; right: 20px; background: none; border: none; color: white; font-size: 40px; cursor: pointer; opacity: 0.5; transition: opacity 0.2s; line-height: 1; &:hover { opacity: 1; } }
  .lightbox-caption { margin-top: 20px; color: #888; font-size: 0.9rem; }
}
</style>