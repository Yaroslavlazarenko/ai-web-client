<!-- src/components/ui/BaseSwitch.vue -->
<script setup lang="ts">
defineProps<{
  modelValue: boolean;
  size?: 'sm' | 'md';
}>();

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
    background-color: #444;
    transition: 0.3s;
    border-radius: 1.25rem;

    &:before {
      position: absolute;
      content: "";
      background-color: white;
      transition: 0.3s;
      border-radius: var(--radius-round);
    }
  }

  &.size-md .slider:before { height: 0.875rem; width: 0.875rem; left: 0.1875rem; bottom: 0.1875rem; }
  &.size-sm .slider:before { height: 0.75rem; width: 0.75rem; left: 0.125rem; bottom: 0.125rem; }

  input:checked + .slider {
    background-color: var(--accent-color);
  }

  &.size-md input:checked + .slider:before { transform: translateX(1rem); }
  &.size-sm input:checked + .slider:before { transform: translateX(0.75rem); }
}
</style>