<!-- src/components/ui/BaseSwitch.vue -->
<script setup lang="ts">
/**
 * BaseSwitch — iOS-style toggle for boolean on/off state.
 * Sizes: sm | md. Use with `v-model`; for labelled controls pair it with
 * your own label markup.
 */
defineProps<{
  modelValue: boolean; // On/off state (v-model)
  size?: 'sm' | 'md'; // Visual size of the toggle (defaults to md)
}>();

// Emitted with the new boolean state whenever the toggle changes
const emit = defineEmits(['update:modelValue']);
</script>

<template>
  <label class="base-switch" :class="`size-${size || 'md'}`">
    <input
        type="checkbox"
        :checked="modelValue"
        @change="emit('update:modelValue', ($event.target as HTMLInputElement).checked)"
    >
    <span class="slider"></span>
  </label>
</template>

<style scoped lang="scss">
.base-switch {
  position: relative;
  display: inline-block;
  flex-shrink: 0;

  &.size-md { width: 2.25rem; height: 1.25rem; }
  &.size-sm { width: 1.75rem; height: 1rem; }

  input { opacity: 0; width: 0; height: 0; }

  .slider {
    position: absolute;
    cursor: pointer;
    inset: 0;
    background-color: var(--color-border-hover);
    transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
    border-radius: 1.25rem;
    box-shadow: inset 0 0.0625rem 0.1875rem rgba(0, 0, 0, 0.2);

    &:before {
      position: absolute;
      content: "";
      background-color: #ffffff;
      border: 0.0625rem solid rgba(0, 0, 0, 0.1);
      transition: all 0.3s cubic-bezier(0.34, 1.56, 0.64, 1);
      border-radius: var(--radius-round);
      box-shadow: 0 0.125rem 0.25rem rgba(0, 0, 0, 0.2);
    }
  }

  &.size-md .slider:before { height: 0.875rem; width: 0.875rem; left: 0.1875rem; top: 50%; transform: translateY(-50%); }
  &.size-sm .slider:before { height: 0.625rem; width: 0.625rem; left: 0.125rem; top: 50%; transform: translateY(-50%); }

  input:checked + .slider {
    background-color: var(--accent-color);
    box-shadow: inset 0 0.0625rem 0.125rem rgba(0, 0, 0, 0.1);
  }

  &.size-md input:checked + .slider:before { transform: translate(1rem, -50%); }
  &.size-sm input:checked + .slider:before { transform: translate(0.8125rem, -50%); }
}
</style>