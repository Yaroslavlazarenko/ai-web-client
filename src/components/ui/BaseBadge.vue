<!-- src/components/ui/BaseBadge.vue -->
<script setup lang="ts">
withDefaults(defineProps<{
  variant?: 'default' | 'success' | 'warning' | 'error' | 'info' | 'accent';
  size?: 'sm' | 'md';
}>(), {
  variant: 'default',
  size: 'md'
});

// ЯВНО ОБЪЯВЛЯЕМ СЛОТЫ ДЛЯ TYPESCRIPT
defineSlots<{
  default?: () => any; // Основной текст
  icon?: () => any;    // Слот для иконки
}>();
</script>

<template>
  <span class="base-badge" :class="[`var-${variant}`, `size-${size}`]">
    <!-- Слот для иконки (только если передан) -->
    <slot name="icon"></slot>
    <!-- Основной слот -->
    <slot></slot>
  </span>
</template>

<style scoped lang="scss">
.base-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-family: 'Fira Code', 'Cascadia Code', monospace;
  font-weight: 600;
  border: 1px solid transparent;
  white-space: nowrap;

  /* Размеры */
  &.size-sm { padding: 2px 6px; font-size: 0.7rem; border-radius: 4px; }
  &.size-md { padding: 4px 10px; font-size: 0.75rem; border-radius: 6px; }

  /* Варианты цветов */
  &.var-default { background: rgba(255,255,255,0.05); color: #aaa; border-color: rgba(255,255,255,0.1); }

  &.var-accent {
    background: rgba(var(--accent-rgb), 0.15);
    color: var(--accent-color);
    border-color: rgba(var(--accent-rgb), 0.3);
  }

  &.var-success {
    background: rgba(76, 175, 80, 0.15);
    color: #4caf50;
    border-color: rgba(76, 175, 80, 0.3);
  }

  &.var-warning {
    background: rgba(255, 193, 7, 0.15);
    color: #ffc107;
    border-color: rgba(255, 193, 7, 0.3);
  }

  &.var-error {
    background: rgba(255, 82, 82, 0.15);
    color: #ff5252;
    border-color: rgba(255, 82, 82, 0.3);
  }

  &.var-info {
    background: rgba(33, 150, 243, 0.15);
    color: #2196f3;
    border-color: rgba(33, 150, 243, 0.3);
  }
}
</style>