<script setup lang="ts">
import { useChatStore } from '../stores/chat';
import { useUIStore } from '../stores/ui';
import ChatInterface from '../components/layout/ChatInterface.vue';
import SidebarRight from '../components/layout/SidebarRight.vue';

const chat = useChatStore();
const ui = useUIStore();
</script>

<template>
  <div class="chat-layout">

    <ChatInterface class="chat-main-area" />

    <!-- Backdrop для правого меню -->
    <div
        class="mobile-backdrop-right"
        :class="{ 'is-visible': ui.isRightSidebarOpen }"
        @click="ui.closeAll"
    ></div>

    <!-- Правая панель -->
    <div class="sidebar-right-wrapper" :class="{ 'collapsed': !ui.isRightSidebarOpen }">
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
  width: 320px;
  flex-shrink: 0;
  border-left: 1px solid #2a2a2a;
  background: #171717;
  transition: transform 0.3s cubic-bezier(0.25, 0.8, 0.25, 1), width 0.3s ease;
  z-index: 50;
  overflow: hidden;
}

/* Десктопное скрытие */
.sidebar-right-wrapper.collapsed {
  width: 0;
  border-left: none;
}

/* --- BACKDROP --- */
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

/* --- МОБИЛЬНЫЕ СТИЛИ --- */
@media (max-width: 768px) {
  .mobile-backdrop-right {
    display: block;
  }
  .mobile-backdrop-right.is-visible {
    opacity: 1;
    pointer-events: auto;
  }

  .sidebar-right-wrapper {
    position: absolute;
    top: 0;
    bottom: 0;
    right: 0;
    width: 300px; /* Чуть шире для настроек */
    transform: translateX(0);
    box-shadow: -5px 0 15px rgba(0,0,0,0.5);
  }

  .sidebar-right-wrapper.collapsed {
    width: 300px;
    transform: translateX(100%); /* Уезжает за правый край */
    border-left: 1px solid #2a2a2a;
  }
}
</style>