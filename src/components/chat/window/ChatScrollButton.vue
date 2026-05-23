<!-- src/components/chat/window/ChatScrollButton.vue -->
<script setup lang="ts">
import { ref, onMounted, onUnmounted } from 'vue';
import type { ComponentPublicInstance } from 'vue';
import BaseButton from '../../ui/BaseButton.vue';
import { ArrowDown } from 'lucide-vue-next';

const props = defineProps<{
  show: boolean;
  unreadCount: number;
  isHiddenByPanels: boolean;
}>();

const emit = defineEmits(['click']);

const buttonRef = ref<ComponentPublicInstance | null>(null);
const dynamicRightPosition = ref('1.5rem');
const dynamicBottomPosition = ref('7.5rem'); // Новая переменная для высоты
let resizeObserver: ResizeObserver | null = null;
let mutationObserver: MutationObserver | null = null;

const updatePositions = () => {
  const container = document.querySelector('.chat-container-wrapper');
  const inputArea = document.querySelector('.input-area');
  const editToolbar = document.querySelector('.edit-toolbar'); // Проверяем, есть ли тулбар редактирования

  // 1. Логика смещения по горизонтали (центрирование)
  if (container) {
    const wrapperWidth = container.clientWidth;
    const contentMaxWidth = 840;
    let newRight = 24;

    if (wrapperWidth > contentMaxWidth) {
      newRight = ((wrapperWidth - contentMaxWidth) / 2) + 24;
    }
    dynamicRightPosition.value = `${newRight}px`;
  }

  // 2. Логика смещения по вертикали (поднимаем над тулбаром редактирования)
  // Контейнер теперь физически заканчивается над инпутом, поэтому добавлять inputHeight больше не нужно
  let baseBottom = 24; // Небольшой отступ от нижнего края (где начинается инпут)
  
  if (editToolbar) {
    // Если открыт тулбар редактирования сообщения, немного приподнимаем
    baseBottom = 70;
  }

  dynamicBottomPosition.value = `${baseBottom}px`;
};

onMounted(() => {
  const container = document.querySelector('.chat-container-wrapper');
  const inputArea = document.querySelector('.input-area');

  resizeObserver = new ResizeObserver(updatePositions);
  if (container) resizeObserver.observe(container);
  if (inputArea) resizeObserver.observe(inputArea); // Следим за изменениями инпута

  mutationObserver = new MutationObserver(updatePositions);
  mutationObserver.observe(document.body, { childList: true, subtree: true });

  updatePositions();
});

onUnmounted(() => {
  if (resizeObserver) resizeObserver.disconnect();
  if (mutationObserver) mutationObserver.disconnect();
});
</script>

<template>
  <Transition name="pop-up">
    <BaseButton
        v-if="show"
        ref="buttonRef"
        variant="secondary"
        class="scroll-down-btn"
        :class="{ 'has-unread': unreadCount > 0, 'hidden-by-panels': isHiddenByPanels }"
        :style="{ right: dynamicRightPosition, bottom: dynamicBottomPosition }"
        @click="emit('click')"
        title="Scroll to bottom"
    >
    <div class="icon-wrapper">
      <ArrowDown :size="20" stroke-width="2.5" />
    </div>

    <span v-if="unreadCount > 0" class="unread-dot">
        <span class="pulse-ring"></span>
        <span class="unread-num">{{ unreadCount > 99 ? '99+' : unreadCount }}</span>
      </span>
    </BaseButton>
  </Transition>
</template>

<style scoped lang="scss">
/* --- Анимация появления (Пружина) --- */
.pop-up-enter-active { transition: all var(--transition-slow) cubic-bezier(0.34, 1.56, 0.64, 1); }
.pop-up-leave-active { transition: all 0.3s cubic-bezier(0.25, 0.8, 0.25, 1); }
.pop-up-enter-from, .pop-up-leave-to { opacity: 0; transform: translateY(1.25rem) scale(0.8); }

.scroll-down-btn {
  position: absolute;
  width: 2.75rem !important;
  height: 2.75rem !important;
  padding: 0 !important;
  border-radius: var(--radius-round) !important;
  z-index: var(--z-scroll-btn);
  background: var(--color-background-soft) !important;
  backdrop-filter: blur(0.75rem);
  border: 0.0625rem solid var(--color-border) !important;
  color: var(--color-text-secondary) !important;
  box-shadow: 0 0.25rem 0.9375rem rgba(0, 0, 0, 0.2);
  transition: all 0.3s cubic-bezier(0.25, 0.8, 0.25, 1) !important;

  .icon-wrapper { display: flex; align-items: center; justify-content: center; transition: transform var(--transition-normal) ease; }

  &:hover {
    background: var(--color-background-mute) !important;
    color: var(--color-text-primary) !important;
    border-color: var(--color-border-hover) !important;
    transform: translateY(-0.125rem) scale(1.05);
    box-shadow: 0 0.5rem 1.25rem rgba(0, 0, 0, 0.3);
    .icon-wrapper { transform: translateY(0.125rem); }
  }

  &.has-unread {
    color: var(--accent-color) !important;
    border-color: rgba(var(--accent-rgb), 0.4) !important;
    box-shadow: 0 0.25rem 0.9375rem rgba(0, 0, 0, 0.3), 0 0 1.25rem rgba(var(--accent-rgb), 0.2);
  }

  @media (max-width: 48rem) {
    &.hidden-by-panels { opacity: 0 !important; pointer-events: none !important; transform: translateY(1.25rem) scale(0.8) !important; }
  }
}

/* --- СТИЛИЗОВАННЫЙ ЗНАЧОК НЕПРОЧИТАННЫХ С ЦИФРОЙ --- */
.unread-dot {
  position: absolute;
  top: -0.25rem;
  right: -0.25rem;
  min-width: 1.25rem;
  height: 1.25rem;
  padding: 0 0.25rem;
  background-color: var(--accent-color);
  border-radius: var(--radius-lg);
  border: 0.125rem solid var(--color-background-mute);
  box-shadow: 0 0 0.625rem var(--accent-color);
  z-index: 2;
  display: flex;
  align-items: center;
  justify-content: center;

  .unread-num {
    color: var(--color-text-primary);
    font-size: 0.65rem;
    font-weight: 800;
    font-family: system-ui, sans-serif;
  }

  .pulse-ring {
    position: absolute;
    inset: -0.125rem;
    border-radius: var(--radius-lg);
    border: 0.125rem solid var(--accent-color);
    animation: ping 2s cubic-bezier(0, 0, 0.2, 1) infinite;
  }
}

@keyframes ping {
  75%, 100% { transform: scale(1.6); opacity: 0; }
}
</style>