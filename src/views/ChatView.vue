<!-- src/views/ChatView.vue -->
<script setup lang="ts">
import { useUIStore } from '../stores/ui';
import ChatInterface from '../components/layout/ChatInterface.vue';
import SidebarRight from '../components/layout/sidebar-right/SidebarRight.vue';
import { useResizable } from '../composables/useResizable';

const ui = useUIStore();

// --- ЛОГИКА РЕСАЙЗА ПРАВОЙ ПАНЕЛИ ---
const { isDragging: isDraggingRight, startDrag: startDragRight } = useResizable(
    'right',
    (newWidth) => { ui.rightSidebarWidth = newWidth; },
    250, // Минимальная ширина
    600  // Максимальная ширина
);
</script>

<template>
  <div class="chat-layout" :style="{ '--sidebar-right-width': ui.isRightSidebarOpen ? ui.rightSidebarWidth + 'px' : '0px', '--right-width': ui.rightSidebarWidth + 'px' }">

    <ChatInterface class="chat-main-area" />

    <div
        class="mobile-backdrop-right"
        :class="{ 'is-visible': ui.isRightSidebarOpen }"
        @click="ui.closeAll"
    ></div>

    <div
        class="sidebar-right-wrapper"
        :inert="!ui.isRightSidebarOpen"
        :class="{
        'collapsed': !ui.isRightSidebarOpen,
        'no-transition': isDraggingRight
      }"
    >
      <!-- ПОЛЗУНОК РЕСАЙЗА -->
      <div class="sidebar-resizer" @mousedown="startDragRight"></div>

      <SidebarRight />
    </div>

  </div>
</template>

<style lang="scss" scoped>
// --- ГЛАВНЫЙ КОНТЕЙНЕР МАКЕТА ---
.chat-layout {
  display: flex;
  flex-direction: row;
  height: 100%;
  width: 100%;
  overflow: hidden;
  position: relative;

  @media print {
    display: block !important;
    height: auto !important;
    overflow: visible !important;
    position: static !important;
  }
}

// --- ЦЕНТРАЛЬНАЯ ЗОНА ЧАТА ---
.chat-main-area {
  flex: 1;
  min-width: 0;

  @media print {
    display: block !important;
    width: 100% !important;
  }
}

// --- ПРАВЫЙ САЙДБАР ---
.sidebar-right-wrapper {
  width: var(--right-width); /* Используем CSS переменную */
  flex-shrink: 0;
  border-left: 0.0625rem solid var(--color-border);
  background: var(--color-sidebar);
  transition: transform 0.3s cubic-bezier(0.25, 0.8, 0.25, 1), width 0.3s ease;
  z-index: var(--z-sidebar);
  position: relative;
  overflow: visible; /* Должно быть visible, чтобы ползунок выходил за край */

  // Отключаем плавность при перетаскивании
  &.no-transition {
    transition: none !important;
  }

  // Состояние: Свернут
  &.collapsed {
    width: 0 !important;
    border-left: none;

    // Скрываем ползунок
    .sidebar-resizer {
      display: none;
      pointer-events: none;
    }

    @media (max-width: 48rem) {
      transform: translateX(100%);
      border-left: 0.0625rem solid var(--color-border);
    }
  }

  // Скрываем контент при сжатии до нуля, чтобы не вылезал
  :deep(.sidebar-right) {
    width: var(--right-width);

    @media (max-width: 48rem) {
      width: 100% !important; // Исправление скроллбара
    }
  }

  // Мобильный вид сайдбара
  @media (max-width: 48rem) {
    position: absolute;
    top: 0;
    bottom: 0;
    right: 0;
    width: 18.75rem !important; /* Жестко на мобилках */
    transform: translateX(0);
    box-shadow: -0.3125rem 0 0.9375rem rgba(0, 0, 0, 0.5);
  }
}

// --- ПОЛЗУНОК РЕСАЙЗА ---
.sidebar-resizer {
  position: absolute;
  top: 0;
  left: -0.1875rem; /* Центрируем поверх границы */
  bottom: 0;
  width: 0.375rem;
  cursor: col-resize;
  z-index: var(--z-sidebar-resizer);
  background: transparent;
  transition: background var(--transition-normal) ease;

  // Подсвечиваем при наведении ИЛИ когда родитель перетаскивается (имеет класс .no-transition)
  &:hover,
  .sidebar-right-wrapper.no-transition & {
    background: var(--accent-color);
    opacity: 0.5;
  }

  @media (max-width: 48rem) {
    display: none;
  }
}

// --- МОБИЛЬНЫЙ ФОН (OVERLAY) ---
.mobile-backdrop-right {
  display: none;
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.6);
  z-index: var(--z-backdrop);
  opacity: 0;
  transition: opacity 0.3s;
  pointer-events: none;

  @media (max-width: 48rem) {
    display: block;

    &.is-visible {
      opacity: 1;
      pointer-events: auto;
    }
  }
}
</style>