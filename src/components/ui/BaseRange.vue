<!-- src/components/ui/BaseRange.vue -->
<script setup lang="ts">
defineProps<{
  modelValue: number;
  min: number;
  max: number;
  step?: number;
  disabled?: boolean;
}>();

const emit = defineEmits(['update:modelValue']);
</script>

<template>
  <div class="base-range-wrapper" :class="{ 'is-disabled': disabled }">
    <input
        type="range"
        :value="modelValue"
        :min="min"
        :max="max"
        :step="step || 1"
        :disabled="disabled"
        @input="emit('update:modelValue', Number(($event.target as HTMLInputElement).value))"
        class="custom-range"
    >
  </div>
</template>

<style scoped lang="scss">
.base-range-wrapper {
  width: 100%;
  display: flex;
  align-items: center;
  padding: 0.5rem 0;

  &.is-disabled {
    opacity: 0.4;
    pointer-events: none;
  }
}

.custom-range {
  -webkit-appearance: none;
  width: 100%;
  background: transparent;
  outline: none;

  /* Трек (линия) - Chrome/Safari */
  &::-webkit-slider-runnable-track {
    width: 100%;
    height: 0.375rem;
    background: var(--color-border);
    border-radius: var(--radius-sm);
    transition: background var(--transition-normal) ease;
  }

  /* Трек - Firefox */
  &::-moz-range-track {
    width: 100%;
    height: 0.375rem;
    background: var(--color-border);
    border-radius: var(--radius-sm);
  }

  &:hover::-webkit-slider-runnable-track { background: var(--color-border-hover); }

  /* Ползунок (шарик) - Chrome/Safari */
  &::-webkit-slider-thumb {
    -webkit-appearance: none;
    height: 1rem;
    width: 1rem;
    border-radius: var(--radius-round);
    background: var(--accent-color);
    cursor: pointer;
    margin-top: -0.3125rem; /* Центрирование */
    box-shadow: 0 0.125rem 0.3125rem rgba(0, 0, 0, 0.5);
    transition: transform 0.15s ease, box-shadow 0.15s ease;

    &:hover {
      transform: scale(1.2);
      box-shadow: 0 0 0.75rem rgba(var(--accent-rgb), 0.6);
    }
    &:active {
      transform: scale(1.1);
      background: var(--vt-c-white);
    }
  }

  /* Ползунок - Firefox */
  &::-moz-range-thumb {
    height: 1rem;
    width: 1rem;
    border: none;
    border-radius: var(--radius-round);
    background: var(--accent-color);
    cursor: pointer;
    box-shadow: 0 0.125rem 0.3125rem rgba(0, 0, 0, 0.5);
    transition: transform 0.15s ease, box-shadow 0.15s ease;

    &:hover { transform: scale(1.2); box-shadow: 0 0 0.75rem rgba(var(--accent-rgb), 0.6); }
    &:active { transform: scale(1.1); background: var(--vt-c-white); }
  }
}
</style>