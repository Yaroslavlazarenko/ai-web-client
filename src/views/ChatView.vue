<script setup lang="ts">
import { useChatStore } from '../stores/chat';
import { useConfigStore } from '../stores/config';
import ChatInterface from '../components/ChatInterface.vue';
import SidebarRight from '../components/SidebarRight.vue';

const chat = useChatStore();
const config = useConfigStore();
</script>

<template>
  <!-- Основной контейнер страницы чата -->
  <div class="chat-layout">

    <!-- Левая часть: Интерфейс самого чата -->
    <ChatInterface class="chat-main-area" />

    <!-- Правая часть: Панель настроек -->
    <SidebarRight class="chat-sidebar-right" />

  </div>
</template>

<style scoped>
.chat-layout {
  display: flex;          /* 1. ВКЛЮЧАЕМ РЕЖИМ "В РЯД" */
  flex-direction: row;    /* 2. ЯВНО ГОВОРИМ: ГОРИЗОНТАЛЬНО */
  height: 100%;           /* 3. ЗАНИМАЕМ ВСЮ ВЫСОТУ */
  width: 100%;            /* 4. ЗАНИМАЕМ ВСЮ ШИРИНУ */
  overflow: hidden;       /* 5. УБИРАЕМ ЛИШНИЕ СКРОЛЛЫ */
}

.chat-main-area {
  flex: 1;                /* 6. ЧАТ ЗАНИМАЕТ ВСЁ СВОБОДНОЕ МЕСТО */
  min-width: 0;           /* 7. КРИТИЧНО: ПОЗВОЛЯЕТ ЧАТУ СЖИМАТЬСЯ */
}

.chat-sidebar-right {
  width: 320px;           /* 8. ФИКСИРОВАННАЯ ШИРИНА ПАНЕЛИ */
  flex-shrink: 0;         /* 9. ЗАПРЕЩАЕМ ПАНЕЛИ СЖИМАТЬСЯ */
  height: 100%;
}
</style>