<!-- src/components/ui/BaseBadge.vue -->
<script setup lang="ts">
/**
 * BaseBadge — small inline status/label pill.
 * Variants: default | success | warning | error | info | accent.
 * Sizes: sm | md. Optional leading `icon` slot plus the default text slot.
 * Use it for compact status indicators (e.g. build status, counts, tags).
 */
withDefaults(defineProps<{
  variant?: 'default' | 'success' | 'warning' | 'error' | 'info' | 'accent'; // Color/semantic style of the badge
  size?: 'sm' | 'md'; // Visual size (padding + font size)
}>(), {
  variant: 'default',
  size: 'md'
});

// EXPLICITLY DECLARE SLOTS FOR TYPESCRIPT
defineSlots<{
  default?: () => any; // Main text
  icon?: () => any;    // Slot for the icon
}>();
</script>

<template>
  <span class="base-badge" :class="[`var-${variant}`, `size-${size}`]">
    <!-- Icon slot (only if provided) -->
    <slot name="icon"></slot>
    <!-- Main slot -->
    <slot></slot>
  </span>
</template>

<style scoped lang="scss">
.base-badge {
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
  font-family: 'Fira Code', 'Cascadia Code', monospace;
  font-weight: 600;
  border: 0.0625rem solid transparent;
  white-space: nowrap;

  /* Sizes */
  &.size-sm { padding: 0.125rem 0.375rem; font-size: 0.7rem; border-radius: var(--radius-sm); }
  &.size-md { padding: 0.25rem 0.625rem; font-size: 0.75rem; border-radius: var(--radius-md); }

  /* Color variants */
  &.var-default { background: var(--color-background-soft); color: var(--color-text-secondary); border-color: rgba(var(--accent-rgb), 0.1); }

  &.var-accent {
    background: rgba(var(--accent-rgb), 0.15);
    color: var(--accent-color);
    border-color: rgba(var(--accent-rgb), 0.3);
  }

  &.var-success {
    background: rgba(var(--color-success-rgb), 0.15);
    color: var(--color-success);
    border-color: rgba(var(--color-success-rgb), 0.3);
  }

  &.var-warning {
    background: rgba(var(--color-warning-rgb), 0.15);
    color: var(--color-warning);
    border-color: rgba(var(--color-warning-rgb), 0.3);
  }

  &.var-error {
    background: rgba(var(--color-error-rgb), 0.15);
    color: var(--color-error);
    border-color: rgba(var(--color-error-rgb), 0.3);
  }

  &.var-info {
    background: rgba(var(--color-info-rgb), 0.15);
    color: var(--color-info);
    border-color: rgba(var(--color-info-rgb), 0.3);
  }
}
</style>