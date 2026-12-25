<!-- src/components/ui/BaseModal.vue -->
<script setup lang="ts">
/**
 * BaseModal — teleported, animated modal dialog.
 * Renders header (title or `header` slot), default body slot and optional
 * `footer` slot. Closes on overlay click, the × button, or the Escape key.
 * `inheritAttrs` is off so extra attrs land on the overlay element.
 */
import { useEscapeKey } from '../../composables/useEscapeKey';

defineOptions({
  inheritAttrs: false
});

const props = defineProps<{
  isOpen: boolean; // Controls visibility (v-model-style external state)
  title?: string; // Default header title (ignored if a `header` slot is provided)
  maxWidth?: string; // CSS max-width for the dialog (defaults to 31.25rem)
}>();

// Emitted when the user requests to close (overlay click, × button, or Escape)
const emit = defineEmits(['close']);

// IMPORTANT: the second argument is a function that returns a reactive value
useEscapeKey(() => emit('close'), () => props.isOpen);
</script>

<template>
  <Teleport to="body">
    <Transition name="modal-fade" appear>
      <div v-if="isOpen" class="modal-overlay" v-bind="$attrs" @click.self="emit('close')">
        <div class="modal-content" :style="{ maxWidth: maxWidth || '31.25rem' }">

          <!-- Header -->
          <header v-if="title || $slots.header" class="modal-header">
            <slot name="header">
              <h3>{{ title }}</h3>
              <button class="close-btn" @click="emit('close')">✕</button>
            </slot>
          </header>

          <!-- Body -->
          <div class="modal-body">
            <slot></slot>
          </div>

          <!-- Footer -->
          <footer v-if="$slots.footer" class="modal-footer">
            <slot name="footer"></slot>
          </footer>

        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped lang="scss">
.modal-fade-enter-active { animation: motion-fade-in var(--motion-in) var(--ease-out) var(--motion-lead) both; }
.modal-fade-leave-active { animation: motion-fade-out var(--motion-out) ease-out var(--motion-lead) both; }
.modal-fade-enter-active .modal-content { animation: motion-zoom-in var(--motion-in) var(--ease-out) var(--motion-lead) both; }
.modal-fade-leave-active .modal-content { animation: motion-zoom-out var(--motion-out) ease-out var(--motion-lead) both; }

.modal-overlay {
  position: fixed; inset: 0; background: rgba(0,0,0,0.6); backdrop-filter: blur(0.125rem);
  z-index: var(--z-modal); display: flex; align-items: center; justify-content: center; padding: 1.25rem;
  will-change: opacity;
  -webkit-transform: translate3d(0, 0, 0);
  transform: translate3d(0, 0, 0);
  -webkit-backface-visibility: hidden;
  backface-visibility: hidden;
}

.modal-content {
  background: var(--color-card); width: 100%; border-radius: 1rem; border: 0.0625rem solid var(--color-border);
  box-shadow: 0 1.875rem 3.75rem rgba(0, 0, 0, 0.5); display: flex; flex-direction: column;
  max-height: calc(100vh - 4rem);
  will-change: transform;
  -webkit-transform: translate3d(0, 0, 0);
  transform: translate3d(0, 0, 0);
  -webkit-backface-visibility: hidden;
  backface-visibility: hidden;
}

.modal-header {
  padding: 1rem 1.25rem; border-bottom: 0.0625rem solid var(--color-border); display: flex; justify-content: space-between; align-items: center;
  flex-shrink: 0;
  h3 { margin: 0; font-size: 1.1rem; color: var(--color-text-primary); }
  .close-btn { 
    background: transparent; 
    border: none; 
    color: var(--color-text-muted); 
    cursor: pointer; 
    font-size: 1.25rem;
    line-height: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    transition: color var(--transition-normal);
    
    &:hover { color: var(--color-text-primary); } 
  }
}

.modal-body { padding: 1.25rem; overflow-y: auto; flex: 1; min-height: 0; }
.modal-footer { padding: 1rem 1.25rem; border-top: 0.0625rem solid var(--color-border); display: flex; justify-content: flex-end; gap: 0.625rem; flex-shrink: 0; }
</style>