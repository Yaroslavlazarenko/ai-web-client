<!-- src/components/ui/BaseInput.vue -->
<script setup lang="ts">
withDefaults(defineProps<{
  modelValue: string | number;
  type?: 'text' | 'password' | 'email' | 'number';
  placeholder?: string;
  label?: string;
  error?: string;
  hint?: string;
  disabled?: boolean;
}>(), {
  type: 'text',
  placeholder: '',
  disabled: false
});

const emit = defineEmits(['update:modelValue']);
</script>

<template>
  <div class="base-input-group" :class="{ 'has-error': !!error, 'is-disabled': disabled }">
    <!-- Лэйбл -->
    <label v-if="label" class="base-label">{{ label }}</label>

    <!-- Обёртка для инпута (позволяет легко добавлять иконки слева/справа через слоты) -->
    <div class="input-wrapper">
      <slot name="prefix"></slot>

      <input
          :type="type"
          :value="modelValue"
          :placeholder="placeholder"
          :disabled="disabled"
          @input="emit('update:modelValue', ($event.target as HTMLInputElement).value)"
          class="base-input"
      />

      <slot name="suffix"></slot>
    </div>

    <!-- Подсказка или ошибка -->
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
  transition: all var(--transition-normal) ease;
  overflow: hidden;

  /* Эффект фокуса на обёртке */
  &:focus-within {
    border-color: var(--accent-color);
    background: var(--color-background-soft);
    box-shadow: 0 0 0 0.1875rem rgba(var(--accent-rgb), 0.15);
  }

  /* Красная рамка при ошибке */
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