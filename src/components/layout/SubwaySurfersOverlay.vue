<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useUIStore } from '../../stores/ui';
import { useChatStore } from '../../stores/chat';

const ui = useUIStore();
const chatStore = useChatStore();

const hasActivatedGame = ref(ui.isSubwaySurfersMode);
const gameIframe = ref<HTMLIFrameElement | null>(null);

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
    
    // Automatically focus the iframe so arrow keys work for the game
    if (isShowing) {
      setTimeout(() => {
        if (gameIframe.value) {
          gameIframe.value.focus();
        }
      }, 50); // slight delay to ensure transition starts and it's focusable
    }
  }
};

// Send pause/resume messages to the iframe
watch(showGame, syncGameState);

const onIframeLoad = () => {
  syncGameState(showGame.value);
};
</script>

<template>
  <div v-if="hasActivatedGame" class="subway-surfers-overlay" :class="{ 'is-hidden': !showGame }">
    <iframe ref="gameIframe" src="/subwaysurf/subwaysurf.htm" frameborder="0" @load="onIframeLoad"></iframe>
  </div>
</template>

<style scoped>
.subway-surfers-overlay {
  position: absolute;
  top: 4.5rem; /* below the header */
  right: 1.5rem;
  width: 280px;
  height: 480px;
  z-index: 9999;
  border-radius: 12px;
  box-shadow: 0 10px 25px rgba(0, 0, 0, 0.3);
  pointer-events: auto;
  
  opacity: 1;
  transform: translateZ(0) translateX(0); /* force hardware acceleration */
  transition: opacity 0.3s ease, transform 0.3s ease;
}

.subway-surfers-overlay.is-hidden {
  opacity: 0;
  pointer-events: none;
  transform: translateZ(0) translateX(100vw); /* Move it far off screen to prevent WebGL context loss */
}

.subway-surfers-overlay iframe {
  width: 100%;
  height: 100%;
  border: none;
  border-radius: 12px; /* apply border-radius directly to iframe for better compatibility */
}
</style>
