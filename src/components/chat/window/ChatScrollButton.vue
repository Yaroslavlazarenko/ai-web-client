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
const dynamicRightPosition = ref('24px');
const dynamicBottomPosition = ref('120px'); // Новая переменная для высоты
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

  // 2. Логика смещения по вертикали (поднимаем над инпутом или над тулбаром редактирования)
  if (inputArea) {
    const inputHeight = inputArea.getBoundingClientRect().height;
    let baseBottom = inputHeight + 16;
    
    if (editToolbar) {
      baseBottom = Math.max(baseBottom, 180);
    }

    dynamicBottomPosition.value = `${baseBottom}px`;
  }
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
.pop-up-enter-active { transition: all 0.5s cubic-bezier(0.34, 1.56, 0.64, 1); }
.pop-up-leave-active { transition: all 0.3s cubic-bezier(0.25, 0.8, 0.25, 1); }
.pop-up-enter-from, .pop-up-leave-to { opacity: 0; transform: translateY(20px) scale(0.8); }

.scroll-down-btn {
  position: absolute;
  width: 44px !important;
  height: 44px !important;
  padding: 0 !important;
  border-radius: 50% !important;
  z-index: 30;
  background: rgba(30, 30, 30, 0.75) !important;
  backdrop-filter: blur(12px);
  border: 1px solid rgba(255, 255, 255, 0.08) !important;
  color: #aaa !important;
  box-shadow: 0 4px 15px rgba(0, 0, 0, 0.3), 0 8px 30px rgba(0, 0, 0, 0.2);
  transition: all 0.3s cubic-bezier(0.25, 0.8, 0.25, 1) !important;

  .icon-wrapper { display: flex; align-items: center; justify-content: center; transition: transform 0.2s ease; }

  &:hover {
    background: rgba(45, 45, 45, 0.9) !important;
    color: #fff !important;
    border-color: rgba(255, 255, 255, 0.2) !important;
    transform: translateY(-2px) scale(1.05);
    box-shadow: 0 8px 20px rgba(0, 0, 0, 0.4), 0 12px 40px rgba(0, 0, 0, 0.3);
    .icon-wrapper { transform: translateY(2px); }
  }

  &.has-unread {
    color: var(--accent-color) !important;
    border-color: rgba(var(--accent-rgb), 0.4) !important;
    box-shadow: 0 4px 15px rgba(0, 0, 0, 0.3), 0 0 20px rgba(var(--accent-rgb), 0.2);
  }

  @media (max-width: 768px) {
    &.hidden-by-panels { opacity: 0 !important; pointer-events: none !important; transform: translateY(20px) scale(0.8) !important; }
  }
}

/* --- СТИЛИЗОВАННЫЙ ЗНАЧОК НЕПРОЧИТАННЫХ С ЦИФРОЙ --- */
.unread-dot {
  position: absolute;
  top: -4px;
  right: -4px;
  min-width: 20px;
  height: 20px;
  padding: 0 4px;
  background-color: var(--accent-color);
  border-radius: 10px;
  border: 2px solid #222;
  box-shadow: 0 0 10px var(--accent-color);
  z-index: 2;
  display: flex;
  align-items: center;
  justify-content: center;

  .unread-num {
    color: #fff;
    font-size: 0.65rem;
    font-weight: 800;
    font-family: system-ui, sans-serif;
  }

  .pulse-ring {
    position: absolute;
    inset: -2px;
    border-radius: 10px;
    border: 2px solid var(--accent-color);
    animation: ping 2s cubic-bezier(0, 0, 0.2, 1) infinite;
  }
}

@keyframes ping {
  75%, 100% { transform: scale(1.6); opacity: 0; }
}
</style>