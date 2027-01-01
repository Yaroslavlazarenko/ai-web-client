<!-- src/components/ui/BaseInput.vue -->
<script setup lang="ts">
/**
 * BaseInput — single-line text field with optional label, hint and error text.
 * Supports text/password/email/number types and `prefix`/`suffix` slots for
 * inline icons or addons. Use with `v-model`.
 */
import { ref } from 'vue';

withDefaults(defineProps<{
  modelValue: string | number; // Field value (v-model)
  type?: 'text' | 'password' | 'email' | 'number'; // Native input type
  placeholder?: string; // Placeholder shown when empty
  label?: string; // Optional label above the field
  error?: string; // Error message; presence switches the field to the error style
  hint?: string; // Helper text shown below (hidden when `error` is set)
  disabled?: boolean; // Disables and dims the field
}>(), {
  type: 'text',
  placeholder: '',
  disabled: false
});

// Emitted with the new string value on every input event
const emit = defineEmits(['update:modelValue']);

const inputRef = ref<HTMLInputElement | null>(null);

defineExpose({
  focus: () => inputRef.value?.focus()
});
</script>

<template>
  <div class="base-input-group" :class="{ 'has-error': !!error, 'is-disabled': disabled }">
    <!-- Label -->
    <label v-if="label" class="base-label">{{ label }}</label>

    <!-- Input wrapper (makes it easy to add icons on the left/right via slots) -->
    <div class="input-wrapper">
      <slot name="prefix"></slot>

      <input
          ref="inputRef"
          :type="type"
          :value="modelValue"
          :placeholder="placeholder"
          :disabled="disabled"
          @input="emit('update:modelValue', ($event.target as HTMLInputElement).value)"
          class="base-input"
      />

      <slot name="suffix"></slot>
    </div>

    <!-- Hint or error -->
    <span v-if="error" class="error-text">{{ error }}</span>
    <span v-else-if="hint" class="hint-text">{{ hint }}</span>
  </div>
</template>

<style scoped lang="scss">
.base-input-group {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
  width: 100%;

  &.is-disabled {
    opacity: 0.5;
  }
}

.base-label {
  font-size: 0.8rem;
  color: var(--color-text-secondary);
  font-weight: 500;
  text-transform: uppercase;
  letter-spacing: 0.0313rem;
}

.input-wrapper {
  position: relative;
  display: flex;
  align-items: center;
  background: var(--color-input);
  border: 0.0625rem solid var(--color-border);
  border-radius: var(--radius-lg);
  transition: var(--transition-ui);
  overflow: hidden;

  /* Focus effect on the wrapper */
  &:focus-within {
    border-color: var(--accent-color);
    background: var(--color-background-soft);
    box-shadow: 0 0 0 0.1875rem rgba(var(--accent-rgb), 0.15);
  }

  /* Red border on error */
  .has-error & {
    border-color: var(--color-error);
    box-shadow: 0 0 0 0.1875rem rgba(255, 107, 107, 0.15);
  }
}

.base-input {
  flex: 1;
  width: 100%;
  background: transparent;
  border: none;
  color: var(--color-text-primary);
  padding: 0.75rem 0.875rem;
  font-size: 0.95rem;
  outline: none;

  &::placeholder {
    color: var(--color-text-muted);
  }
}

.error-text {
  font-size: 0.75rem;
  color: var(--color-error);
  margin-top: 0.125rem;
}

.hint-text {
  font-size: 0.75rem;
  color: var(--color-text-muted);
  margin-top: 0.125rem;
}
</style>