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

  &.size-md { width: 36px; height: 20px; }
  &.size-sm { width: 28px; height: 16px; }

  input { opacity: 0; width: 0; height: 0; }

  .slider {
    position: absolute;
    cursor: pointer;
    inset: 0;
    background-color: #444;
    transition: 0.3s;
    border-radius: 20px;

    &:before {
      position: absolute;
      content: "";
      background-color: white;
      transition: 0.3s;
      border-radius: 50%;
    }
  }

  &.size-md .slider:before { height: 14px; width: 14px; left: 3px; bottom: 3px; }
  &.size-sm .slider:before { height: 12px; width: 12px; left: 2px; bottom: 2px; }

  input:checked + .slider {
    background-color: var(--accent-color);
  }

  &.size-md input:checked + .slider:before { transform: translateX(16px); }
  &.size-sm input:checked + .slider:before { transform: translateX(12px); }
}
</style>