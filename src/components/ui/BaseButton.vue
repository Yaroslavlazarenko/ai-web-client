<script setup lang="ts">
withDefaults(defineProps<{
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg' | 'icon';
  loading?: boolean;
  disabled?: boolean;
}>(), {
  variant: 'secondary',
  size: 'md',
  loading: false,
  disabled: false
});
</script>

<template>
  <button
      class="base-button"
      :class="[`var-${variant}`, `size-${size}`, { 'is-loading': loading }]"
      :disabled="disabled || loading"
  >
    <div v-if="loading" class="spinner"></div>
    <!-- Обертка контента теперь будет flex-контейнером -->
    <span class="content" :class="{ 'hidden': loading }">
      <slot></slot>
    </span>
  </button>
</template>

<style scoped lang="scss">
.base-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem; /* Этот gap будет унаследован внутрь .content */
  border-radius: 0.5rem;
  font-weight: 600;
  cursor: pointer;
  transition: all var(--transition-normal) ease;
  border: 0.0625rem solid transparent;
  position: relative;

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  /* Размеры */
  &.size-sm { padding: 0.375rem 0.75rem; font-size: 0.8rem; }
  &.size-md { padding: 0.625rem 1rem; font-size: 0.9rem; }
  &.size-lg { padding: 0.875rem 1.25rem; font-size: 1rem; border-radius: var(--radius-xl); }
  &.size-icon { padding: 0.5rem; border-radius: 0.5rem; }

  /* Варианты */
  &.var-primary {
    background: var(--accent-color);
    color: white;
    &:hover:not(:disabled) { filter: brightness(1.1); transform: translateY(-0.0625rem); }
  }

  &.var-secondary {
    background: #252525;
    border-color: #333;
    color: #ccc;
    &:hover:not(:disabled) { background: #2a2a2a; border-color: #555; color: #fff; }
  }

  &.var-ghost {
    background: transparent;
    color: #888;
    &:hover:not(:disabled) { background: rgba(255,255,255,0.05); color: #fff; }
  }

  &.var-danger {
    background: rgba(255, 107, 107, 0.1);
    color: #ff6b6b;
    border-color: transparent;
    &:hover:not(:disabled) { background: rgba(255, 107, 107, 0.2); border-color: rgba(255, 107, 107, 0.3); }
  }
}

/* Лоадер */
@keyframes spin { to { transform: rotate(360deg); } }
.spinner {
  position: absolute;
  width: 1rem; height: 1rem;
  border: 0.125rem solid currentColor;
  border-top-color: transparent;
  border-radius: var(--radius-round);
  animation: spin 0.8s linear infinite;
}

/* --- ИСПРАВЛЕНИЕ ЦЕНТРОВКИ ИКОНОК --- */
.content {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: inherit; /* Наследуем gap от .base-button (0.5rem) */

  &.hidden {
    opacity: 0;
  }
}
</style>