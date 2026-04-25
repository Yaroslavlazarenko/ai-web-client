<!-- src/components/ui/BaseProgress.vue -->
<script setup lang="ts">
import { computed } from 'vue';

const props = withDefaults(defineProps<{
  percent: number; // От 0 до 100
  color?: string;  // Кастомный цвет (если не передан, берет accent)
}>(), {
  percent: 0,
});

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