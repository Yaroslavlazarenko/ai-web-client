<!-- src/components/chat/window/ChatLoadingBar.vue -->
<script setup lang="ts">
/**
 * ChatLoadingBar — the floating "Gemini is typing…" indicator shown during generation.
 * Runs a requestAnimationFrame loop to display a live elapsed-time counter.
 */
import { ref, watch, onUnmounted } from 'vue';
import BaseSpinner from '../../ui/BaseSpinner.vue';

const props = defineProps<{ startTime: number }>(); // Generation start timestamp (ms); 0 means not generating

const liveTimerMs = ref(0);
let timerFrame: number;

// rAF tick: update the elapsed time and re-schedule while a generation is active
const loop = () => {
  if (props.startTime > 0) {
    liveTimerMs.value = Date.now() - props.startTime;
    timerFrame = requestAnimationFrame(loop);
  }
};

watch(() => props.startTime, (newVal) => {
  if (timerFrame) cancelAnimationFrame(timerFrame);
  if (newVal > 0) loop();
  else liveTimerMs.value = 0;
}, { immediate: true });

onUnmounted(() => {
  if (timerFrame) cancelAnimationFrame(timerFrame);
});
</script>

<template>
  <div class="loading-bar">
    <div class="loading-content">
      <BaseSpinner size="sm" style="color: var(--accent-color);" />
      <span class="loading-text">Model is typing...</span>
      <span class="live-timer">{{ (liveTimerMs / 1000).toFixed(1) }}s</span>
    </div>
  </div>
</template>

<style scoped lang="scss">
.loading-bar { width: 100%; display: flex; justify-content: center; margin-top: 0.625rem; flex-shrink: 0; position: relative; z-index: var(--z-header); }
.loading-content { width: 100%; --slide-max: 52.5rem; max-width: min(52.5rem, var(--slide-room, 100%)); display: flex; align-items: center; gap: 0.625rem; padding: 0.75rem 0.25rem 0.75rem 1.25rem; }
.loading-text { font-size: 0.8rem; color: var(--color-text-muted); font-style: italic; }
.live-timer { font-size: 0.8rem; color: var(--accent-color); font-family: 'Fira Code', monospace; font-weight: 600; font-variant-numeric: tabular-nums; }
</style>