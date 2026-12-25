<!-- src/components/modals/media-viewer/ImageLightbox.vue -->
<script setup lang="ts">
/**
 * ImageLightbox — full-screen, teleported image viewer with zoom/pan (wheel, drag, touch)
 * and gallery navigation (swipe, keyboard arrows, touchpad horizontal scroll, buttons).
 */
import { ref, computed, watch, onMounted, onUnmounted } from 'vue';
import type { Attachment, Message } from "../../../types/chat";
import { useEscapeKey } from "../../../composables/useEscapeKey";
import { useZoomPan } from "../../../composables/useZoomPan";
import { useSessionStore } from "../../../stores/sessions";
import { useUIStore } from "../../../stores/ui";
import { ChevronLeft, ChevronRight } from 'lucide-vue-next';

const props = defineProps<{
  image: Attachment | null; // Image attachment to display, or null when hidden.
}>();
const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'update:image', image: Attachment): void;
}>();

const sessionStore = useSessionStore();
const ui = useUIStore();

// Collect all images present in either the active gallery (e.g. composer draft) or the chat session
const galleryImages = computed<Attachment[]>(() => {
  // If a specific gallery was provided (e.g. from draft attachments before sending), use it!
  if (ui.activeImageGallery && ui.activeImageGallery.length > 0) {
    const images: Attachment[] = [];
    const seenIds = new Set<string>();
    for (const att of ui.activeImageGallery) {
      const isImg = att.type === 'image' || 
        att.mimeType?.startsWith('image/') || 
        /\.(jpg|jpeg|png|webp|gif|bmp|svg|ico)$/i.test(att.name || '');
      if (isImg && !seenIds.has(att.id)) {
        seenIds.add(att.id);
        images.push(att);
      }
    }
    if (images.length > 0) return images;
  }

  const images: Attachment[] = [];
  const seenIds = new Set<string>();

  for (const msg of sessionStore.currentMessages) {
    // 1. From message attachments
    if (msg.attachments && msg.attachments.length > 0) {
      for (const att of msg.attachments) {
        const isImg = att.type === 'image' || 
          att.mimeType?.startsWith('image/') || 
          /\.(jpg|jpeg|png|webp|gif|bmp|svg|ico)$/i.test(att.name || '');
        if (isImg && !seenIds.has(att.id)) {
          seenIds.add(att.id);
          images.push(att);
        }
      }
    }
  }

  // If current image is not in attachments (e.g. clicked markdown img or camera shot), include it
  if (props.image && !seenIds.has(props.image.id)) {
    // Check if matching by url/content
    const exists = images.some(img => 
      (img.url && img.url === props.image?.url) || 
      (img.content && img.content === props.image?.content)
    );
    if (!exists) {
      images.push(props.image);
    }
  }

  return images;
});

const currentIndex = computed(() => {
  if (!props.image || galleryImages.value.length === 0) return -1;
  const idx = galleryImages.value.findIndex(img => 
    img.id === props.image?.id || 
    (img.url && img.url === props.image?.url) ||
    (img.content && img.content === props.image?.content)
  );
  return idx;
});

const hasPrev = computed(() => currentIndex.value > 0);
const hasNext = computed(() => currentIndex.value >= 0 && currentIndex.value < galleryImages.value.length - 1);

const goToPrev = () => {
  if (hasPrev.value) {
    const prev = galleryImages.value[currentIndex.value - 1];
    emit('update:image', prev);
  }
};

const goToNext = () => {
  if (hasNext.value) {
    const next = galleryImages.value[currentIndex.value + 1];
    emit('update:image', next);
  }
};

useEscapeKey(() => emit('close'), () => !!props.image);

const {
  scale, isDragging, handleWheel: baseHandleWheel, startDrag, onDrag, stopDrag, reset, transformStyle,
  handleTouchStart: baseTouchStart, handleTouchMove: baseTouchMove, handleTouchEnd: baseTouchEnd
} = useZoomPan(() => !!props.image, { allowSingleFingerPan: true });

// Reset zoom when a different image is opened
watch(() => props.image?.id, () => {
  reset();
});

// Touchpad and gesture horizontal navigation
let touchStartX = 0;
let touchStartY = 0;
let touchDeltaX = 0;
let touchDeltaY = 0;
let isSwipeCandidate = false;

const onTouchStart = (e: TouchEvent) => {
  if (e.touches.length === 1 && scale.value <= 1.05) {
    touchStartX = e.touches[0].clientX;
    touchStartY = e.touches[0].clientY;
    touchDeltaX = 0;
    touchDeltaY = 0;
    isSwipeCandidate = true;
  } else {
    isSwipeCandidate = false;
  }
  baseTouchStart(e);
};

const onTouchMove = (e: TouchEvent) => {
  if (isSwipeCandidate && e.touches.length === 1 && scale.value <= 1.05) {
    touchDeltaX = e.touches[0].clientX - touchStartX;
    touchDeltaY = e.touches[0].clientY - touchStartY;
  }
  baseTouchMove(e);
};

const onTouchEnd = (e: TouchEvent) => {
  if (isSwipeCandidate && scale.value <= 1.05) {
    const absX = Math.abs(touchDeltaX);
    const absY = Math.abs(touchDeltaY);
    // If horizontal swipe is prominent (> 45px and more horizontal than vertical)
    if (absX > 45 && absX > absY * 1.3) {
      if (touchDeltaX < 0) {
        goToNext();
      } else {
        goToPrev();
      }
    }
  }
  isSwipeCandidate = false;
  baseTouchEnd(e);
};

// Touchpad horizontal wheel swipe & Arrow key navigation
let wheelDebounceTimer: ReturnType<typeof setTimeout> | null = null;
let accumulatedDeltaX = 0;

const onWheel = (e: WheelEvent) => {
  // If user holds Ctrl/Cmd, it's zooming
  if (e.ctrlKey || e.metaKey || scale.value > 1.05) {
    baseHandleWheel(e);
    return;
  }

  // Handle touchpad horizontal swipe (deltaX)
  if (Math.abs(e.deltaX) > 20 && Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
    accumulatedDeltaX += e.deltaX;
    if (wheelDebounceTimer) clearTimeout(wheelDebounceTimer);
    
    wheelDebounceTimer = setTimeout(() => {
      if (accumulatedDeltaX > 50) {
        goToNext();
      } else if (accumulatedDeltaX < -50) {
        goToPrev();
      }
      accumulatedDeltaX = 0;
    }, 60);
  }
};

const onKeyDown = (e: KeyboardEvent) => {
  if (!props.image) return;
  if (e.key === 'ArrowLeft') {
    e.preventDefault();
    goToPrev();
  } else if (e.key === 'ArrowRight') {
    e.preventDefault();
    goToNext();
  }
};

onMounted(() => {
  window.addEventListener('keydown', onKeyDown);
});

onUnmounted(() => {
  window.removeEventListener('keydown', onKeyDown);
  if (wheelDebounceTimer) clearTimeout(wheelDebounceTimer);
});

// Close on a backdrop click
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

const handleStartDrag = (e: MouseEvent) => {
  if (scale.value > 1) startDrag(e);
};
</script>

<template>
  <Teleport to="body">
    <Transition name="fade">
      <div v-if="image" class="image-lightbox" @mousedown="handleBackdropDown" @click="handleBackdropClick">
        <button class="lightbox-close" @click.stop="emit('close')" title="Close (Esc)">✕</button>

        <!-- Previous Button -->
        <button 
          v-if="hasPrev" 
          class="lightbox-nav-btn prev-btn" 
          @click.stop="goToPrev" 
          title="Previous (Left arrow / swipe)"
        >
          <ChevronLeft :size="28" />
        </button>

        <!-- Next Button -->
        <button 
          v-if="hasNext" 
          class="lightbox-nav-btn next-btn" 
          @click.stop="goToNext" 
          title="Next (Right arrow / swipe)"
        >
          <ChevronRight :size="28" />
        </button>

        <div
            class="zoom-wrapper"
            @wheel="onWheel"
            @mousemove="onDrag"
            @mouseup="stopDrag"
            @mouseleave="stopDrag"
            @touchstart="onTouchStart"
            @touchmove="onTouchMove"
            @touchend="onTouchEnd"
            @touchcancel="onTouchEnd"
        >
          <img
              :key="image.id || image.url"
              :src="image.url || (image.originalContent ? `data:${image.mimeType || 'image/jpeg'};base64,${image.originalContent}` : `data:${image.mimeType || 'image/jpeg'};base64,${image.content}`)"
              :alt="image.name"
              :style="[transformStyle, { cursor: scale > 1 ? (isDragging ? 'grabbing' : 'grab') : 'default' }]"
              @mousedown.prevent="handleStartDrag"
              draggable="false"
          />
        </div>

        <div class="lightbox-caption" @click.stop>
          <span v-if="galleryImages.length > 1" class="gallery-counter">
            {{ currentIndex + 1 }} / {{ galleryImages.length }} &middot; 
          </span>
          <span>{{ image.name || 'Image' }}</span>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.fade-enter-active { animation: motion-fade-in var(--motion-in) var(--ease-out) var(--motion-lead) both; }
.fade-leave-active { animation: motion-fade-out var(--motion-out) ease-out var(--motion-lead) both; }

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
  user-select: none;
}

.lightbox-close {
  position: absolute;
  top: 1.25rem;
  right: 1.25rem;
  background: var(--color-background-mute);
  border: 0.0625rem solid var(--color-border);
  color: var(--color-text-primary);
  font-size: 1.25rem;
  width: 2.75rem;
  height: 2.75rem;
  border-radius: var(--radius-round);
  cursor: pointer;
  z-index: 10020;
  display: flex;
  justify-content: center;
  align-items: center;
  transition: var(--transition-ui);
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.2);
}

.lightbox-close:hover {
  background: var(--color-background-soft);
  border-color: var(--color-border-hover);
  transform: rotate(90deg) scale(1.05);
}

.lightbox-nav-btn {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  background: rgba(var(--color-background-soft-rgb, 30, 30, 30), 0.85);
  border: 0.0625rem solid var(--color-border);
  color: var(--color-text-primary);
  width: 3.25rem;
  height: 3.25rem;
  border-radius: var(--radius-round);
  cursor: pointer;
  z-index: 10020;
  display: flex;
  justify-content: center;
  align-items: center;
  transition: var(--transition-ui);
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.3);
  backdrop-filter: blur(8px);
}

.lightbox-nav-btn:hover {
  background: var(--color-background-mute);
  border-color: var(--color-primary);
  color: var(--color-primary);
  transform: translateY(-50%) scale(1.1);
}

.prev-btn {
  left: 1.5rem;
}

.next-btn {
  right: 1.5rem;
}

@media (max-width: 48rem) {
  .lightbox-nav-btn {
    width: 2.75rem;
    height: 2.75rem;
    background: rgba(var(--color-background-soft-rgb, 30, 30, 30), 0.65);
  }
  .prev-btn { left: 0.75rem; }
  .next-btn { right: 0.75rem; }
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
  transition: opacity 0.15s ease-out;
}

.lightbox-caption {
  position: absolute;
  bottom: 1.5rem;
  left: 50%;
  transform: translateX(-50%);
  background: var(--color-background-mute);
  border: 0.0625rem solid var(--color-border);
  color: var(--color-text-primary);
  padding: 0.5rem 1.25rem;
  border-radius: 1.25rem;
  font-size: 0.875rem;
  font-weight: 500;
  pointer-events: none;
  max-width: 80%;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.2);
  z-index: 10020;
}

.gallery-counter {
  color: var(--color-primary);
  font-weight: 600;
}
</style>