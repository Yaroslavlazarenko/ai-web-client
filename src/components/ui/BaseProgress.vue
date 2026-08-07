<!-- src/components/ui/BaseProgress.vue -->
<script setup lang="ts">
/**
 * BaseProgress — thin horizontal progress bar.
 * The fill width tracks `percent` (clamped 0–100) and auto-colors by threshold:
 * normal up to 80%, warning above 80%, danger above 95%. A custom `color`
 * overrides the normal (non-threshold) fill color.
 */
import { computed } from 'vue';

const props = withDefaults(defineProps<{
  percent: number; // From 0 to 100
  color?: string;  // Custom color (falls back to accent if not provided)
}>(), {
  percent: 0,
});

// Pick the fill color class based on how full the bar is (warning/danger thresholds)
const progressClass = computed(() => {
  if (props.percent > 95) return 'is-danger';
  if (props.percent > 80) return 'is-warning';
  return 'is-normal';
});
</script>

<template>
  <div class="base-progress-track">
    <div
        class="base-progress-fill"
        :class="progressClass"
        :style="{
        width: `${Math.min(100, Math.max(0, percent))}%`,
        backgroundColor: color || 'var(--accent-color)'
      }"
    ></div>
  </div>
</template>

<style scoped lang="scss">
.base-progress-track {
  width: 100%;
  height: 0.375rem;
  background: var(--color-border);
  border-radius: var(--radius-sm);
  overflow: hidden;
}

.base-progress-fill {
  height: 100%;
  border-radius: var(--radius-sm);
  transition: width var(--transition-slow) cubic-bezier(0.4, 0, 0.2, 1), background-color 0.3s ease;

  &.is-warning { background-color: var(--color-warning) !important; }
  &.is-danger { background-color: var(--color-error) !important; }
}
</style>