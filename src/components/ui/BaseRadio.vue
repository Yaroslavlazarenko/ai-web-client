<!-- src/components/ui/BaseRadio.vue -->
<script setup lang="ts">
/**
 * BaseRadio — styled single radio option with an optional inline label.
 * Selected when `modelValue === value`; emits `value` when chosen. Group
 * several together (same `name`, shared `v-model`) for an exclusive choice.
 */
import { computed } from 'vue';

const props = defineProps<{
  modelValue: any; // Currently selected value of the group (v-model)
  value: any; // The value this particular radio represents
  name?: string; // Native radio group name (mutual exclusivity)
  label?: string; // Optional text rendered next to the control
  disabled?: boolean; // Disables interaction and dims the control
}>();

// Emitted with this radio's `value` when it becomes selected
const emit = defineEmits(['update:modelValue']);

// True when this radio's value matches the group's selected value
const isChecked = computed(() => props.modelValue === props.value);
</script>

<template>
  <label class="base-radio-wrapper" :class="{ 'is-disabled': disabled }">
    <input
        type="radio"
        :name="name"
        :value="value"
        :checked="isChecked"
        :disabled="disabled"
        @change="emit('update:modelValue', value)"
        class="hidden-input"
    />
    <span class="custom-radio">
      <span v-if="isChecked" class="radio-dot"></span>
    </span>
    <span v-if="label" class="label-text">{{ label }}</span>
  </label>
</template>

<style scoped lang="scss">
.base-radio-wrapper {
  display: inline-flex;
  align-items: center;
  gap: 0.625rem;
  cursor: pointer;
  user-select: none;

  &.is-disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
}

.hidden-input {
  position: absolute;
  opacity: 0;
  width: 0;
  height: 0;
}

.custom-radio {
  width: 1.125rem;
  height: 1.125rem;
  border-radius: var(--radius-round);
  border: 0.125rem solid var(--color-border-hover);
  background: transparent;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all var(--transition-normal) ease;
  flex-shrink: 0;

  .hidden-input:checked + & {
    border-color: var(--accent-color);
  }

  .hidden-input:focus-visible + & {
    box-shadow: 0 0 0 0.1875rem rgba(var(--accent-rgb), 0.3);
  }
}

.radio-dot {
  width: 0.5rem;
  height: 0.5rem;
  background-color: var(--accent-color);
  border-radius: var(--radius-round);
  animation: popIn 0.2s cubic-bezier(0.175, 0.885, 0.32, 1.275);
}

.label-text {
  font-size: 0.85rem;
  color: var(--color-text-secondary);
}

@keyframes popIn {
  from { transform: scale(0); opacity: 0; }
  to { transform: scale(1); opacity: 1; }
}
</style>
