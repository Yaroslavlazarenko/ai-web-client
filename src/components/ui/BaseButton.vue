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
  gap: 8px; /* Этот gap будет унаследован внутрь .content */
  border-radius: 8px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s ease;
  border: 1px solid transparent;
  position: relative;

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  /* Размеры */
  &.size-sm { padding: 6px 12px; font-size: 0.8rem; }
  &.size-md { padding: 10px 16px; font-size: 0.9rem; }
  &.size-lg { padding: 14px 20px; font-size: 1rem; border-radius: 12px; }
  &.size-icon { padding: 8px; border-radius: 8px; }

  /* Варианты */
  &.var-primary {
    background: var(--accent-color);
    color: white;
    &:hover:not(:disabled) { filter: brightness(1.1); transform: translateY(-1px); }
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
  width: 16px; height: 16px;
  border: 2px solid currentColor;
  border-top-color: transparent;
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

/* --- ИСПРАВЛЕНИЕ ЦЕНТРОВКИ ИКОНОК --- */
.content {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: inherit; /* Наследуем gap от .base-button (8px) */

  &.hidden {
    opacity: 0;
  }
}
</style>