<script setup lang="ts">
/**
 * SubwaySurfersOverlay — a draggable, minimizable floating window that embeds the
 * "Subway Surfers" game iframe (the novelty "watch gameplay while the AI thinks" mode).
 * Visibility is driven by the `ui` store (mode + visibility setting) and the `chat`
 * store's generating state; postMessage is used to pause/resume/set-speed the iframe.
 * Implements its own mouse/touch drag for both the overlay and the minimized FAB.
 */
import { computed, ref, watch, onBeforeUnmount } from 'vue';
import { useUIStore } from '../../stores/ui';
import { useChatStore } from '../../stores/chat';
import { GripHorizontal, Minus, X } from 'lucide-vue-next';

const ui = useUIStore();
const chatStore = useChatStore();
const baseUrl = import.meta.env.BASE_URL;

const hasActivatedGame = ref(ui.isSubwaySurfersMode);
const gameIframe = ref<HTMLIFrameElement | null>(null);
const overlayRef = ref<HTMLElement | null>(null);

const isMinimized = ref(false);

watch(() => ui.isSubwaySurfersMode, (val) => {
  if (val) hasActivatedGame.value = true;
}, { immediate: true });

// Whether the game should be actively visible: always-on, or only while the AI generates.
const showGame = computed(() => {
  if (!ui.isSubwaySurfersMode) return false;
  if (ui.subwaySurfersVisibility === 'always') return true;
  return chatStore.isGenerating;
});

const isMobile = ref(window.innerWidth <= 768);

const updateMobileStatus = () => {
  isMobile.value = window.innerWidth <= 768;
};

window.addEventListener('resize', updateMobileStatus);

// Pause/resume the embedded game to match visibility, and move keyboard focus to the
// game (when shown) or back to the chat input (when hidden/minimized).
const syncGameState = (isShowing: boolean) => {
  if (gameIframe.value && gameIframe.value.contentWindow) {
    // If we're logically "showing" but minimized, we probably still want to pause it to save battery?
    // Actually, Subway Surfers auto-pauses when it loses focus, but let's send the message.
    gameIframe.value.contentWindow.postMessage(isShowing && !isMinimized.value ? 'resume' : 'pause', '*');
    
    if (isShowing && !isMinimized.value) {
      setTimeout(() => {
        if (gameIframe.value) {
          gameIframe.value.focus();
        }
      }, 50);
    } else {
      setTimeout(() => {
        const chatInput = document.querySelector('textarea.real-input') as HTMLTextAreaElement;
        if (chatInput) {
          chatInput.focus();
        }
      }, 50);
    }
  }
};

watch([showGame, isMinimized], ([isShowing, minimized]) => syncGameState(isShowing));

watch(() => ui.subwaySurfersSpeed, (speed) => {
  if (gameIframe.value && gameIframe.value.contentWindow) {
    gameIframe.value.contentWindow.postMessage({ type: 'setSpeed', speed }, '*');
  }
});

// Once the iframe loads, sync its play/pause state and push the configured speed.
const onIframeLoad = () => {
  syncGameState(showGame.value);
  if (gameIframe.value && gameIframe.value.contentWindow) {
    gameIframe.value.contentWindow.postMessage({ type: 'setSpeed', speed: ui.subwaySurfersSpeed }, '*');
  }
};

// Dragging logic for Main Window
const isDragging = ref(false);
const position = ref({ top: '4.5rem', left: '', right: '' });
const dragOffset = { x: 0, y: 0 };

const getClientPos = (e: MouseEvent | TouchEvent) => {
  if ('touches' in e && e.touches.length > 0) {
    return { x: e.touches[0].clientX, y: e.touches[0].clientY };
  }
  return { x: (e as MouseEvent).clientX, y: (e as MouseEvent).clientY };
};

// Inline position styles for the overlay (ignored on mobile, where CSS makes it fullscreen).
const dynamicStyle = computed(() => {
  // If we are on mobile (<= 768px), we don't apply the drag positions
  // because the CSS media query makes it fullscreen.
  if (isMobile.value) {
    return {};
  }
  
  const style: Record<string, string> = {};
  if (position.value.top) style.top = position.value.top;
  if (position.value.left) style.left = position.value.left;
  style.right = position.value.right || `calc(${ui.isRightSidebarOpen ? ui.rightSidebarWidth : 0}px + 1.5rem)`;
  return style;
});

const startDrag = (e: MouseEvent | TouchEvent) => {
  if (!overlayRef.value || isMobile.value) return;
  if ((e.target as HTMLElement).closest('.close-btn')) return;
  e.preventDefault();
  isDragging.value = true;
  
  const pos = getClientPos(e);
  const rect = overlayRef.value.getBoundingClientRect();
  dragOffset.x = pos.x - rect.left;
  dragOffset.y = pos.y - rect.top;
  
  if (!position.value.left) {
    position.value.left = `${rect.left}px`;
    position.value.top = `${rect.top}px`;
    position.value.right = 'auto'; // Remove initial right constraint
  }
  
  document.addEventListener('mousemove', onDrag);
  document.addEventListener('mouseup', stopDrag);
  document.addEventListener('touchmove', onDrag, { passive: false });
  document.addEventListener('touchend', stopDrag);
};

const onDrag = (e: MouseEvent | TouchEvent) => {
  if (!isDragging.value || !overlayRef.value) return;
  e.preventDefault(); // Prevent scrolling on touch
  
  const pos = getClientPos(e);
  let newLeft = pos.x - dragOffset.x;
  let newTop = pos.y - dragOffset.y;
  
  // Constrain to window bounds
  newLeft = Math.max(0, Math.min(newLeft, window.innerWidth - overlayRef.value.offsetWidth));
  newTop = Math.max(0, Math.min(newTop, window.innerHeight - overlayRef.value.offsetHeight));
  
  position.value.left = `${newLeft}px`;
  position.value.top = `${newTop}px`;
};

const stopDrag = () => {
  isDragging.value = false;
  document.removeEventListener('mousemove', onDrag);
  document.removeEventListener('mouseup', stopDrag);
  document.removeEventListener('touchmove', onDrag);
  document.removeEventListener('touchend', stopDrag);
  
  // Refocus the iframe so the game continues accepting arrow keys after moving
  if (gameIframe.value && !isMinimized.value) {
    gameIframe.value.focus();
  }
};

// --- FAB (Floating Action Button) Dragging Logic ---
const fabRef = ref<HTMLElement | null>(null);
const isDraggingFab = ref(false);
const hasMovedFab = ref(false);
const fabPosition = ref({ top: 'auto', left: 'auto', right: '1.5rem', bottom: '5rem' });
const fabDragOffset = { x: 0, y: 0 };

const fabDynamicStyle = computed(() => {
  const style: Record<string, string> = {};
  if (fabPosition.value.top !== 'auto') style.top = fabPosition.value.top;
  if (fabPosition.value.bottom !== 'auto') style.bottom = fabPosition.value.bottom;
  if (fabPosition.value.left !== 'auto') style.left = fabPosition.value.left;
  if (fabPosition.value.right !== 'auto') style.right = fabPosition.value.right;
  return style;
});

const startFabDrag = (e: MouseEvent | TouchEvent) => {
  if (!fabRef.value) return;
  isDraggingFab.value = true;
  hasMovedFab.value = false;
  
  const pos = getClientPos(e);
  const rect = fabRef.value.getBoundingClientRect();
  fabDragOffset.x = pos.x - rect.left;
  fabDragOffset.y = pos.y - rect.top;
  
  if (fabPosition.value.left === 'auto') {
    fabPosition.value.left = `${rect.left}px`;
    fabPosition.value.top = `${rect.top}px`;
    fabPosition.value.right = 'auto';
    fabPosition.value.bottom = 'auto';
  }
  
  document.addEventListener('mousemove', onFabDrag);
  document.addEventListener('mouseup', stopFabDrag);
  document.addEventListener('touchmove', onFabDrag, { passive: false });
  document.addEventListener('touchend', stopFabDrag);
};

const onFabDrag = (e: MouseEvent | TouchEvent) => {
  if (!isDraggingFab.value || !fabRef.value) return;
  hasMovedFab.value = true;
  e.preventDefault();
  
  const pos = getClientPos(e);
  let newLeft = pos.x - fabDragOffset.x;
  let newTop = pos.y - fabDragOffset.y;
  
  // Constrain
  newLeft = Math.max(0, Math.min(newLeft, window.innerWidth - fabRef.value.offsetWidth));
  newTop = Math.max(0, Math.min(newTop, window.innerHeight - fabRef.value.offsetHeight));
  
  fabPosition.value.left = `${newLeft}px`;
  fabPosition.value.top = `${newTop}px`;
};

const stopFabDrag = () => {
  isDraggingFab.value = false;
  document.removeEventListener('mousemove', onFabDrag);
  document.removeEventListener('mouseup', stopFabDrag);
  document.removeEventListener('touchmove', onFabDrag);
  document.removeEventListener('touchend', stopFabDrag);
};

// Tapping the FAB restores the overlay — but only if it was a click, not a drag.
const handleFabClick = () => {
  if (!hasMovedFab.value) {
    isMinimized.value = false;
  }
};

// Header close button: on mobile it minimizes to the FAB; on desktop it exits game mode.
const handleHeaderAction = () => {
  if (isMobile.value) {
    isMinimized.value = true;
  } else {
    ui.isSubwaySurfersMode = false;
  }
};

onBeforeUnmount(() => {
  window.removeEventListener('resize', updateMobileStatus);
  document.removeEventListener('mousemove', onDrag);
  document.removeEventListener('mouseup', stopDrag);
  document.removeEventListener('touchmove', onDrag);
  document.removeEventListener('touchend', stopDrag);
  
  document.removeEventListener('mousemove', onFabDrag);
  document.removeEventListener('mouseup', stopFabDrag);
  document.removeEventListener('touchmove', onFabDrag);
  document.removeEventListener('touchend', stopFabDrag);
});
</script>

<template>
  <Teleport to="body">
    <!-- Minimized FAB (Floating Action Button) -->
    <div
      v-if="hasActivatedGame && showGame && isMinimized"
      ref="fabRef"
      class="subway-fab"
      :class="{ 'is-dragging': isDraggingFab }"
      :style="fabDynamicStyle"
      @mousedown="startFabDrag"
      @touchstart="startFabDrag"
      @click="handleFabClick"
      title="Restore Subway Surfers"
    >
      <img :src="`${baseUrl}subwaysurf/subwaysurf.icon.png`" alt="Game" draggable="false" />
    </div>

    <!-- Main Overlay -->
    <div 
      v-if="hasActivatedGame" 
      v-show="!isMinimized"
      ref="overlayRef"
      class="subway-surfers-overlay" 
      :class="{ 'is-hidden': !showGame, 'is-dragging': isDragging }"
      :style="dynamicStyle"
    >
      <div class="drag-handle" @mousedown="startDrag" @touchstart="startDrag">
        <GripHorizontal :size="16" v-if="!isMobile" />
        <span class="mobile-title" v-else>Subway Surfers</span>
        
        <button class="close-btn" @touchstart.stop.prevent="handleHeaderAction" @click.stop.prevent="handleHeaderAction" :title="isMobile && ui.subwaySurfersVisibility === 'always' ? 'Minimize Game' : 'Close Game'">
          <Minus v-if="isMobile" :size="20" />
          <X v-else :size="20" />
        </button>
      </div>
      <iframe ref="gameIframe" :src="`${baseUrl}subwaysurf/subwaysurf.htm`" frameborder="0" @load="onIframeLoad"></iframe>
    </div>
  </Teleport>
</template>

<style scoped>
/* --- FAB --- */
.subway-fab {
  position: fixed;
  z-index: 10000;
  width: 56px;
  height: 56px;
  border-radius: 50%;
  background: var(--color-background);
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3), 0 0 0 2px var(--accent-color);
  overflow: hidden;
  cursor: grab;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: transform 0.2s ease, opacity 0.3s ease;
  user-select: none;
  -webkit-user-select: none;
  touch-action: none;
}

.subway-fab:active, .subway-fab.is-dragging {
  cursor: grabbing;
  transform: scale(0.95);
  box-shadow: 0 8px 16px rgba(0, 0, 0, 0.4), 0 0 0 2px var(--accent-color);
}

.subway-fab img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  pointer-events: none;
}

/* --- MAIN OVERLAY --- */
.subway-surfers-overlay {
  position: fixed;
  /* position is managed via inline styles */
  width: 18vw;
  min-width: 280px; /* Prevent it from becoming unplayably small */
  max-width: 100vw;
  aspect-ratio: 9 / 17; /* Fixed portrait ratio matching Subway Surfers; height is derived automatically */
  z-index: 9999;
  border-radius: 12px;
  box-shadow: 0 10px 25px rgba(0, 0, 0, 0.3);
  pointer-events: auto;
  box-sizing: border-box;
  
  display: flex;
  flex-direction: column;
  background: transparent;
  overflow: hidden; /* Clips the reflection and rounded corners */
  
  opacity: 1;
  transform: translateZ(0) translateY(0);
  transition: opacity 0.3s cubic-bezier(0.25, 0.8, 0.25, 1), transform 0.3s cubic-bezier(0.25, 0.8, 0.25, 1);
}

@media (max-width: 48rem) {
  .subway-surfers-overlay {
    width: 100vw !important;
    height: 100vh !important;
    height: 100dvh !important; /* Use dynamic viewport height if supported */
    top: 0 !important;
    left: 0 !important;
    right: 0 !important;
    bottom: 0 !important;
    border-radius: 0;
    max-height: none;
    max-width: none;
    background: var(--color-background);
  }
  
  .drag-handle {
    cursor: default !important; /* No dragging needed in fullscreen */
    background: var(--color-background);
    backdrop-filter: none;
    -webkit-backdrop-filter: none;
  }
}

.subway-surfers-overlay.is-hidden {
  opacity: 0;
  pointer-events: none;
  transform: translateZ(0) translateY(3rem);
}

.drag-handle {
  height: 36px; /* slightly taller for easier touch targets on mobile */
  min-height: 36px;
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  z-index: 10;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: grab;
  background: rgba(var(--color-background-rgb), 0.3);
  backdrop-filter: blur(24px) saturate(150%);
  -webkit-backdrop-filter: blur(24px) saturate(150%);
  color: var(--color-text-primary);
  border-bottom: 1px solid rgba(120, 120, 120, 0.2);
  user-select: none;
  touch-action: none; /* Prevents scroll interference when dragging */
}

.mobile-title {
  font-size: 0.8rem;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.05rem;
  color: var(--color-text-primary);
}

.close-btn {
  position: absolute;
  right: 4px;
  top: 50%;
  transform: translateY(-50%);
  background: transparent;
  border: none;
  color: var(--color-text-muted);
  width: 28px;
  height: 28px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 6px;
  cursor: pointer;
  padding: 0;
  transition: var(--transition-ui);
}

.close-btn:hover {
  background: rgba(255, 255, 255, 0.1);
  color: var(--color-text-primary);
}

/* Specific red styling for the close (X) button, but not for minimize (-) */
.close-btn:hover svg path[d="M18 6L6 18M6 6l12 12"] {
  stroke: var(--color-error);
}
.close-btn:hover svg:has(path[d="M18 6L6 18M6 6l12 12"]) {
  background: rgba(255, 0, 0, 0.1);
  border-radius: 4px;
}

.drag-handle:active {
  cursor: grabbing;
}

.subway-surfers-overlay.is-dragging iframe {
  pointer-events: none; /* Prevents iframe from swallowing mousemove events during drag */
}

.subway-surfers-overlay iframe {
  position: absolute;
  top: 36px;
  left: 0;
  width: 100%;
  height: calc(100% - 36px);
  display: block;
  border: none;
  z-index: 1;
  border-bottom-left-radius: 12px;
  border-bottom-right-radius: 12px;
  -webkit-box-reflect: above 0px; /* Reflects the top of the gameplay upward behind the translucent drag handle — looks like the game continues behind it in Safari */
}

/* On mobile the reflection is not needed and the handle has a solid background */
@media (max-width: 48rem) {
  .subway-surfers-overlay iframe {
    -webkit-box-reflect: none;
  }
}
</style>
