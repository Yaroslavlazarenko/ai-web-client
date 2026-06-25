<!-- src/components/ui/BaseCheckbox.vue -->
<script setup lang="ts">
/**
 * BaseCheckbox — styled boolean checkbox with an optional inline label.
 * Wraps a visually-hidden native input and renders a custom box + check icon.
 * Use with `v-model` for on/off settings.
 */
defineProps<{
  modelValue: boolean; // Checked state (v-model)
  label?: string; // Optional text rendered next to the box
  disabled?: boolean; // Disables interaction and dims the control
}>();

// Emitted with the new checked boolean whenever the input toggles
const emit = defineEmits(['update:modelValue']);
</script>

<template>
  <label class="base-checkbox-wrapper" :class="{ 'is-disabled': disabled }">
    <input
        type="checkbox"
        :checked="modelValue"
        :disabled="disabled"
        @change="emit('update:modelValue', ($event.target as HTMLInputElement).checked)"
        class="hidden-input"
    />
    <span class="custom-box">
      <svg v-if="modelValue" class="check-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3">
        <polyline points="20 6 9 17 4 12"></polyline>
      </svg>
    </span>
    <span v-if="label" class="label-text">{{ label }}</span>
  </label>
</template>

<style scoped lang="scss">
.base-checkbox-wrapper {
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

.custom-box {
  width: 1.125rem;
  height: 1.125rem;
  border-radius: var(--radius-sm);
  border: 0.125rem solid var(--color-border-hover);
  background: transparent;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all var(--transition-normal) ease;
  flex-shrink: 0;

  .hidden-input:checked + & {
    background: var(--accent-color);
    border-color: var(--accent-color);
  }

  .hidden-input:focus-visible + & {
    box-shadow: 0 0 0 0.1875rem rgba(var(--accent-rgb), 0.3);
  }
}

.check-icon {
  width: 0.75rem;
  height: 0.75rem;
  color: #ffffff;
  animation: popIn 0.2s cubic-bezier(0.175, 0.885, 0.32, 1.275);
}

.label-text {
  font-size: 0.85rem;
  color: var(--color-text-secondary);
}

@keyframes popIn {
  from { transform: scale(0); }
  to { transform: scale(1); }
}
</style>