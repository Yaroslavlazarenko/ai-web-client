<script setup lang="ts">
import { ref, onUnmounted } from 'vue';
import { useChatStore } from '../stores/chat';
import { useUIStore } from '../stores/ui';
import ChatInterface from '../components/layout/ChatInterface.vue';
import SidebarRight from '../components/layout/SidebarRight.vue';

const chat = useChatStore();
const ui = useUIStore();

// --- ЛОГИКА РЕСАЙЗА ПРАВОЙ ПАНЕЛИ ---
const isDraggingRight = ref(false);

const startDragRight = (e: MouseEvent) => {
  if (window.innerWidth < 768) return;
  isDraggingRight.value = true;
  document.body.style.cursor = 'col-resize';
  document.body.style.userSelect = 'none';
  window.addEventListener('mousemove', onDragRight);
  window.addEventListener('mouseup', stopDragRight);
};

const onDragRight = (e: MouseEvent) => {
  if (!isDraggingRight.value) return;

  // Ширина правой панели = ширина окна минус позиция мыши
  let newWidth = window.innerWidth - e.clientX;

  // Ограничения
  if (newWidth < 250) newWidth = 250;
  const maxWidth = Math.min(600, window.innerWidth / 2);
  if (newWidth > maxWidth) newWidth = maxWidth;

  ui.rightSidebarWidth = newWidth;
};

const stopDragRight = () => {
  isDraggingRight.value = false;
  document.body.style.cursor = '';
  document.body.style.userSelect = '';
  window.removeEventListener('mousemove', onDragRight);
  window.removeEventListener('mouseup', stopDragRight);
};

onUnmounted(() => {
  stopDragRight();
});
</script>

<template>
  <div class="chat-layout" :style="{ '--right-width': ui.rightSidebarWidth + 'px' }">

    <ChatInterface class="chat-main-area" />

    <div
        class="mobile-backdrop-right"
        :class="{ 'is-visible': ui.isRightSidebarOpen }"
        @click="ui.closeAll"
    ></div>

    <div
        class="sidebar-right-wrapper"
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

<style scoped>
.chat-layout {
  display: flex;
  flex-direction: row;
  height: 100%;
  width: 100%;
  overflow: hidden;
  position: relative;
}

.chat-main-area {
  flex: 1;
  min-width: 0;
}

/* --- ПРАВЫЙ САЙДБАР --- */
.sidebar-right-wrapper {
  width: var(--right-width); /* Используем CSS переменную */
  flex-shrink: 0;
  border-left: 1px solid #2a2a2a;
  background: #171717;
  transition: transform 0.3s cubic-bezier(0.25, 0.8, 0.25, 1), width 0.3s ease;
  z-index: 50;
  position: relative;
  overflow: visible; /* Должно быть visible, чтобы ползунок выходил за край */
}

/* Отключаем плавность при перетаскивании */
.sidebar-right-wrapper.no-transition {
  transition: none !important;
}

.sidebar-right-wrapper.collapsed {
  width: 0 !important;
  border-left: none;
}

/* Скрываем контент при сжатии до нуля, чтобы не вылезал */
.sidebar-right-wrapper :deep(.sidebar-right) {
  width: var(--right-width);
}

/* --- ПОЛЗУНОК РЕСАЙЗА --- */
.sidebar-resizer {
  position: absolute;
  top: 0;
  left: -3px; /* Центрируем поверх границы */
  bottom: 0;
  width: 6px;
  cursor: col-resize;
  z-index: 55;
  background: transparent;
  transition: background 0.2s ease;
}

.sidebar-resizer:hover,
.sidebar-right-wrapper.no-transition .sidebar-resizer {
  background: var(--accent-color);
  opacity: 0.5;
}


/* --- МОБИЛЬНЫЕ СТИЛИ --- */
.mobile-backdrop-right {
  display: none;
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.6);
  z-index: 45;
  opacity: 0;
  transition: opacity 0.3s;
  pointer-events: none;
}


.sidebar-right-wrapper.collapsed .sidebar-resizer {
  display: none;
  pointer-events: none;
}

@media (max-width: 768px) {
  .mobile-backdrop-right { display: block; }
  .mobile-backdrop-right.is-visible { opacity: 1; pointer-events: auto; }

  .sidebar-right-wrapper {
    position: absolute;
    top: 0;
    bottom: 0;
    right: 0;
    width: 300px !important; /* Жестко на мобилках */
    transform: translateX(0);
    box-shadow: -5px 0 15px rgba(0,0,0,0.5);
  }

  .sidebar-right-wrapper.collapsed {
    transform: translateX(100%);
    border-left: 1px solid #2a2a2a;
  }

  .sidebar-resizer {
    display: none;
  }

}

@media print {
  .chat-layout {
    display: block !important;
    height: auto !important;
    overflow: visible !important;
    position: static !important;
  }
  .chat-main-area {
    display: block !important;
    width: 100% !important;
  }
}
</style>