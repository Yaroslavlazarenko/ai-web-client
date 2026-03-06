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
  padding: 8px 0;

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
    height: 6px;
    background: #333;
    border-radius: 4px;
    transition: background 0.2s ease;
  }

  /* Трек - Firefox */
  &::-moz-range-track {
    width: 100%;
    height: 6px;
    background: #333;
    border-radius: 4px;
  }

  &:hover::-webkit-slider-runnable-track { background: #444; }

  /* Ползунок (шарик) - Chrome/Safari */
  &::-webkit-slider-thumb {
    -webkit-appearance: none;
    height: 16px;
    width: 16px;
    border-radius: 50%;
    background: var(--accent-color);
    cursor: pointer;
    margin-top: -5px; /* Центрирование */
    box-shadow: 0 2px 5px rgba(0, 0, 0, 0.5);
    transition: transform 0.15s ease, box-shadow 0.15s ease;

    &:hover {
      transform: scale(1.2);
      box-shadow: 0 0 12px rgba(var(--accent-rgb), 0.6);
    }
    &:active {
      transform: scale(1.1);
      background: #fff;
    }
  }

  /* Ползунок - Firefox */
  &::-moz-range-thumb {
    height: 16px;
    width: 16px;
    border: none;
    border-radius: 50%;
    background: var(--accent-color);
    cursor: pointer;
    box-shadow: 0 2px 5px rgba(0, 0, 0, 0.5);
    transition: transform 0.15s ease, box-shadow 0.15s ease;

    &:hover { transform: scale(1.2); box-shadow: 0 0 12px rgba(var(--accent-rgb), 0.6); }
    &:active { transform: scale(1.1); background: #fff; }
  }
}
</style>