<script setup lang="ts">
import { computed, ref, watch, onBeforeUnmount } from 'vue';
import { useUIStore } from '../../stores/ui';
import { useChatStore } from '../../stores/chat';
import { GripHorizontal } from 'lucide-vue-next';

const ui = useUIStore();
const chatStore = useChatStore();

const hasActivatedGame = ref(ui.isSubwaySurfersMode);
const gameIframe = ref<HTMLIFrameElement | null>(null);
const overlayRef = ref<HTMLElement | null>(null);

watch(() => ui.isSubwaySurfersMode, (val) => {
  if (val) hasActivatedGame.value = true;
}, { immediate: true });

const showGame = computed(() => {
  if (!ui.isSubwaySurfersMode) return false;
  if (ui.subwaySurfersVisibility === 'always') return true;
  return chatStore.isGenerating;
});

const syncGameState = (isShowing: boolean) => {
  if (gameIframe.value && gameIframe.value.contentWindow) {
    gameIframe.value.contentWindow.postMessage(isShowing ? 'resume' : 'pause', '*');
    
    if (isShowing) {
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

watch(showGame, syncGameState);

watch(() => ui.subwaySurfersSpeed, (speed) => {
  if (gameIframe.value && gameIframe.value.contentWindow) {
    gameIframe.value.contentWindow.postMessage({ type: 'setSpeed', speed }, '*');
  }
});

const onIframeLoad = () => {
  syncGameState(showGame.value);
  if (gameIframe.value && gameIframe.value.contentWindow) {
    gameIframe.value.contentWindow.postMessage({ type: 'setSpeed', speed: ui.subwaySurfersSpeed }, '*');
  }
};

// Dragging logic
const isDragging = ref(false);
const position = ref({ top: '', left: '', right: '1.5rem' });
const dragOffset = { x: 0, y: 0 };

const dynamicStyle = computed(() => {
  const style: Record<string, string> = {};
  if (position.value.top) style.top = position.value.top;
  if (position.value.left) style.left = position.value.left;
  if (position.value.right) style.right = position.value.right;
  return style;
});

const startDrag = (e: MouseEvent) => {
  if (!overlayRef.value) return;
  isDragging.value = true;
  
  const rect = overlayRef.value.getBoundingClientRect();
  dragOffset.x = e.clientX - rect.left;
  dragOffset.y = e.clientY - rect.top;
  
  if (!position.value.left) {
    position.value.left = `${rect.left}px`;
    position.value.top = `${rect.top}px`;
    position.value.right = 'auto'; // Remove initial right constraint
  }
  
  document.addEventListener('mousemove', onDrag);
  document.addEventListener('mouseup', stopDrag);
};

const onDrag = (e: MouseEvent) => {
  if (!isDragging.value || !overlayRef.value) return;
  
  let newLeft = e.clientX - dragOffset.x;
  let newTop = e.clientY - dragOffset.y;
  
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
  
  // Refocus the iframe so the game continues accepting arrow keys after moving
  if (gameIframe.value) {
    gameIframe.value.focus();
  }
};

onBeforeUnmount(() => {
  document.removeEventListener('mousemove', onDrag);
  document.removeEventListener('mouseup', stopDrag);
});

</script>

<template>
  <div 
    v-if="hasActivatedGame" 
    ref="overlayRef"
    class="subway-surfers-overlay" 
    :class="{ 'is-hidden': !showGame, 'is-dragging': isDragging }"
    :style="dynamicStyle"
  >
    <div class="drag-handle" @mousedown.prevent="startDrag">
      <GripHorizontal :size="16" />
    </div>
    <iframe ref="gameIframe" src="/subwaysurf/subwaysurf.htm" frameborder="0" @load="onIframeLoad"></iframe>
  </div>
</template>

<style scoped>
.subway-surfers-overlay {
  position: fixed;
  top: 4.5rem; /* Default vertical position */
  /* right: 1.5rem; is initially handled via inline styles for seamless transition */
  width: 18vw;
  height: calc(65vh + 28px); /* 65vh for the game + 28px for the drag handle */
  z-index: 9999;
  border-radius: 12px;
  box-shadow: 0 10px 25px rgba(0, 0, 0, 0.3);
  pointer-events: auto;
  
  display: flex;
  flex-direction: column;
  background: transparent;
  overflow: hidden; /* Clips the reflection and rounded corners */
  
  opacity: 1;
  transform: translateZ(0) translateY(0);
  transition: opacity 0.3s cubic-bezier(0.25, 0.8, 0.25, 1), transform 0.3s cubic-bezier(0.25, 0.8, 0.25, 1);
}

.subway-surfers-overlay.is-hidden {
  opacity: 0;
  pointer-events: none;
  transform: translateZ(0) translateY(3rem);
}

.drag-handle {
  height: 28px;
  min-height: 28px;
  position: relative;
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
}

.drag-handle:active {
  cursor: grabbing;
}

.subway-surfers-overlay.is-dragging iframe {
  pointer-events: none; /* Prevents iframe from swallowing mousemove events during drag */
}

.subway-surfers-overlay iframe {
  flex: 1;
  width: 100%;
  height: 100%;
  display: block;
  border: none;
  position: relative;
  z-index: 1;
  -webkit-box-reflect: above 0px; /* This creates the magical fake background for the handle */
}
</style>
