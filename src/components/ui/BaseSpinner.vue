<!-- src/components/ui/BaseSpinner.vue -->
<script setup lang="ts">
withDefaults(defineProps<{
  size?: 'sm' | 'md' | 'lg';
  color?: string; // По умолчанию берет текущий цвет текста (currentColor)
}>(), {
  size: 'md',
});
</script>

<template>
  <svg
      class="base-spinner"
      :class="`size-${size}`"
      :style="{ color: color || 'currentColor' }"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
  >
    <!-- Иконка Loader из Lucide -->
    <path d="M21 12a9 9 0 1 1-6.219-8.56" />
  </svg>
</template>

<style scoped lang="scss">
@keyframes spin {
  100% { transform: rotate(360deg); }
}

.base-spinner {
  animation: spin 1s linear infinite;
  transform-origin: center;
  flex-shrink: 0;

  &.size-sm { width: 14px; height: 14px; }
  &.size-md { width: 20px; height: 20px; }
  &.size-lg { width: 32px; height: 32px; }
}
</style>