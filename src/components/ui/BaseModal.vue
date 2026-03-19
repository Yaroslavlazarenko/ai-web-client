<!-- src/components/ui/BaseModal.vue -->
<script setup lang="ts">
import { useEscapeKey } from '../../composables/useEscapeKey';

defineOptions({
  inheritAttrs: false
});

const props = defineProps<{
  isOpen: boolean;
  title?: string;
  maxWidth?: string;
}>();

const emit = defineEmits(['close']);

// ВАЖНО: второй аргумент - функция, возвращающая реактивное значение
useEscapeKey(() => emit('close'), () => props.isOpen);
</script>

<template>
  <Teleport to="body">
    <Transition name="modal-fade">
      <div v-if="isOpen" class="modal-overlay" v-bind="$attrs" @click.self="emit('close')">
        <div class="modal-content" :style="{ maxWidth: maxWidth || '500px' }">

          <!-- Шапка -->
          <header v-if="title || $slots.header" class="modal-header">
            <slot name="header">
              <h3>{{ title }}</h3>
              <button class="close-btn" @click="emit('close')">✕</button>
            </slot>
          </header>

          <!-- Тело -->
          <div class="modal-body">
            <slot></slot>
          </div>

          <!-- Подвал -->
          <footer v-if="$slots.footer" class="modal-footer">
            <slot name="footer"></slot>
          </footer>

        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped lang="scss">
.modal-fade-enter-active, .modal-fade-leave-active { transition: opacity 0.2s ease; }
.modal-fade-enter-from, .modal-fade-leave-to { opacity: 0; }
.modal-fade-enter-from .modal-content, .modal-fade-leave-to .modal-content { transform: scale(0.95) translateY(10px); }

.modal-overlay {
  position: fixed; inset: 0; background: rgba(0, 0, 0, 0.8); backdrop-filter: blur(8px);
  z-index: 10000; display: flex; align-items: center; justify-content: center; padding: 20px;
}

.modal-content {
  background: #1e1e1e; width: 100%; border-radius: 16px; border: 1px solid #333;
  box-shadow: 0 30px 60px rgba(0, 0, 0, 0.5); display: flex; flex-direction: column; transition: transform 0.2s ease;
}

.modal-header {
  padding: 16px 20px; border-bottom: 1px solid #333; display: flex; justify-content: space-between; align-items: center;
  h3 { margin: 0; font-size: 1.1rem; color: #fff; }
  .close-btn { background: transparent; border: none; color: #888; cursor: pointer; &:hover { color: #fff; } }
}

.modal-body { padding: 20px; overflow-y: auto; }
.modal-footer { padding: 16px 20px; border-top: 1px solid #333; display: flex; justify-content: flex-end; gap: 10px; }
</style>