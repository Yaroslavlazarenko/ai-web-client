<!-- src/components/chat/window/ChatScrollButton.vue -->
<script setup lang="ts">
import { ref, onMounted, onUnmounted } from 'vue';
import type { ComponentPublicInstance } from 'vue';
import BaseButton from '../../ui/BaseButton.vue';
import { ArrowDown } from 'lucide-vue-next'; // Заменили Chevron на более четкую стрелку

const props = defineProps<{
  show: boolean;
  hasUnread: boolean;
  isHiddenByPanels: boolean;
}>();

const emit = defineEmits(['click']);

const buttonRef = ref<ComponentPublicInstance | null>(null);
const dynamicRightPosition = ref('24px');
let resizeObserver: ResizeObserver | null = null;

onMounted(() => {
  const container = document.querySelector('.chat-container-wrapper');
  if (container) {
    resizeObserver = new ResizeObserver(() => {
      const wrapperWidth = container.clientWidth;
      const contentMaxWidth = 840;
      let newRight = 24;

      if (wrapperWidth > contentMaxWidth) {
        newRight = ((wrapperWidth - contentMaxWidth) / 2) + 24;
      }
      dynamicRightPosition.value = `${newRight}px`;
    });
    resizeObserver.observe(container);
  }
});

onUnmounted(() => {
  if (resizeObserver) resizeObserver.disconnect();
});
</script>

<template>
  <Transition name="pop-up">
    <BaseButton
        v-if="show"
        ref="buttonRef"
        variant="secondary"
        class="scroll-down-btn"
        :class="{ 'has-unread': hasUnread, 'hidden-by-panels': isHiddenByPanels }"
        :style="{ right: dynamicRightPosition }"
        @click="emit('click')"
        title="Scroll to bottom"
    >
      <div class="icon-wrapper">
        <ArrowDown :size="20" stroke-width="2.5" />
      </div>

      <!-- Красивая точка с пульсацией -->
      <span v-if="hasUnread" class="unread-dot">
        <span class="pulse-ring"></span>
      </span>
    </BaseButton>
  </Transition>
</template>

<style scoped lang="scss">
/* --- Анимация появления (Пружина) --- */
.pop-up-enter-active {
  transition: all 0.5s cubic-bezier(0.34, 1.56, 0.64, 1); /* Эффект пружинки */
}
.pop-up-leave-active {
  transition: all 0.3s cubic-bezier(0.25, 0.8, 0.25, 1);
}
.pop-up-enter-from, .pop-up-leave-to {
  opacity: 0;
  transform: translateY(20px) scale(0.8);
}

/* --- Основная кнопка --- */
.scroll-down-btn {
  position: absolute;
  bottom: 24px;
  width: 44px !important;
  height: 44px !important;
  padding: 0 !important;
  border-radius: 50% !important;
  z-index: 30;

  /* Glassmorphism */
  background: rgba(30, 30, 30, 0.75) !important;
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  border: 1px solid rgba(255, 255, 255, 0.08) !important;
  color: #aaa !important;

  /* Красивые мягкие тени */
  box-shadow:
      0 4px 15px rgba(0, 0, 0, 0.3),
      0 8px 30px rgba(0, 0, 0, 0.2);

  transition: all 0.3s cubic-bezier(0.25, 0.8, 0.25, 1) !important;

  /* Обертка для иконки (чтобы анимировать при ховере) */
  .icon-wrapper {
    display: flex;
    align-items: center;
    justify-content: center;
    transition: transform 0.2s ease;
  }

  /* Ховер эффект */
  &:hover {
    background: rgba(45, 45, 45, 0.9) !important;
    color: #fff !important;
    border-color: rgba(255, 255, 255, 0.2) !important;
    transform: translateY(-2px) scale(1.05); /* Чуть приподнимается и увеличивается */
    box-shadow:
        0 8px 20px rgba(0, 0, 0, 0.4),
        0 12px 40px rgba(0, 0, 0, 0.3);

    .icon-wrapper {
      transform: translateY(2px); /* Иконка проваливается вниз, приглашая нажать */
    }
  }

  /* Состояние с непрочитанными (Свечение) */
  &.has-unread {
    color: var(--accent-color) !important;
    border-color: rgba(var(--accent-rgb), 0.4) !important;
    box-shadow:
        0 4px 15px rgba(0, 0, 0, 0.3),
        0 0 20px rgba(var(--accent-rgb), 0.2); /* Цветное свечение */
  }

  /* Скрытие на мобилках при открытых панелях */
  @media (max-width: 768px) {
    &.hidden-by-panels {
      opacity: 0 !important;
      pointer-events: none !important;
      transform: translateY(20px) scale(0.8) !important;
    }
  }
}

/* --- Индикатор непрочитанных --- */
.unread-dot {
  position: absolute;
  top: -2px;
  right: -2px;
  width: 14px;
  height: 14px;
  background-color: var(--accent-color);
  border-radius: 50%;
  border: 2px solid #222; /* Ободок в цвет фона, чтобы выглядело как вырез */
  box-shadow: 0 0 10px var(--accent-color);
  z-index: 2;

  /* Внешнее кольцо, которое расходится волнами */
  .pulse-ring {
    position: absolute;
    inset: -2px;
    border-radius: 50%;
    border: 2px solid var(--accent-color);
    animation: ping 2s cubic-bezier(0, 0, 0.2, 1) infinite;
  }
}

@keyframes ping {
  75%, 100% {
    transform: scale(2);
    opacity: 0;
  }
}
</style>