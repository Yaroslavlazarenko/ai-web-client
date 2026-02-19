<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue';
import { useAuthStore } from './stores/auth';
import { useConfigStore } from './stores/config';
import { useUIStore } from './stores/ui';
import { useChatStore } from './stores/chat';
import { useRouter } from 'vue-router';
import { useSessionStore } from './stores/sessions';

import SidebarLeft from './components/layout/SidebarLeft.vue';
import ApiKeyModal from './components/modals/ApiKeyModal.vue';

const sessionStore = useSessionStore();
const auth = useAuthStore();
const config = useConfigStore();
const ui = useUIStore();
const chat = useChatStore();
const router = useRouter();

const handleShortcuts = (e: KeyboardEvent) => {
  const code = e.code;

  // 1. ОСТАНОВКА ГЕНЕРАЦИИ: Клавиша Escape
  if (e.key === 'Escape') {
    if (chat.isGenerating) {
      chat.stopGeneration();
      console.log('Generation stopped via Escape');
    }
  }

  // 1. Создать чат: CTRL + ALT + N
  if ((e.ctrlKey || e.metaKey) && e.altKey && code === 'KeyN') {
    e.preventDefault();
    chat.createNewChat();
    if (router.currentRoute.value.name !== 'chat') router.push('/');
    return; // Выходим, чтобы не сработали другие условия
  }

  // 2. Навигация: ТОЛЬКО ALT (без Ctrl)
  if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
    // Вверх по списку: Alt + W
    if (code === 'KeyW') {
      e.preventDefault();
      chat.prevSession();
      if (router.currentRoute.value.name !== 'chat') router.push('/');
    }

    // Вниз по списку: Alt + S
    if (code === 'KeyS') {
      e.preventDefault();
      chat.nextSession();
      if (router.currentRoute.value.name !== 'chat') router.push('/');
    }

    // Перегенерация последнего сообщения: Alt + R
    if (code === 'KeyR') {
      e.preventDefault();
      chat.retryLastMessage();
      if (router.currentRoute.value.name !== 'chat') router.push('/');
    }
  }
};

onMounted(async () => {
  // 1. ЖДЕМ ЗАГРУЗКИ БАЗЫ ДАННЫХ ПЕРЕД ОТРИСОВКОЙ ИНТЕРФЕЙСА
  await sessionStore.initDB();

  if (auth.apiKey) config.refreshModels();
  window.addEventListener('keydown', handleShortcuts);
});

onUnmounted(() => {
  window.removeEventListener('keydown', handleShortcuts);
});

</script>

<template>
  <div v-if="!sessionStore.isLoaded" class="db-loading-screen">
    <div class="spinner"></div>
    <p>Loading secure storage...</p>
  </div>

  <div class="app-container">
    <ApiKeyModal v-if="auth.showAuthModal" />

    <!--
      BACKDROP для мобилок:
      Появляется только если сайдбар открыт и экран маленький.
      Клик по нему закрывает меню.
    -->
    <div
        class="mobile-backdrop"
        :class="{ 'is-visible': ui.isLeftSidebarOpen }"
        @click="ui.closeAll"
    ></div>

    <!-- Обертка сайдбара -->
    <div class="sidebar-left-wrapper" :class="{ 'collapsed': !ui.isLeftSidebarOpen }">
      <SidebarLeft />
    </div>

    <main class="main-content">
      <RouterView />
    </main>
  </div>
</template>

<style scoped>
.app-container {
  display: flex;
  width: 100vw;
  height: 100vh; /* Оставляем как фолбэк для старых браузеров */
  height: 100dvh; /* 🔥 Учитывает адресную строку */
  overflow: hidden;
  background: #121212;
  position: relative;
}

.db-loading-screen {
  display: flex;
  flex-direction: column;
  width: 100vw;
  height: 100vh;
  height: 100dvh;
  align-items: center;
  justify-content: center;
  background: #121212;
  color: var(--accent-color);
  font-family: system-ui, sans-serif;
}

.db-loading-screen .spinner {
  width: 40px;
  height: 40px;
  border: 3px solid rgba(var(--accent-rgb), 0.2);
  border-top-color: var(--accent-color);
  border-radius: 50%;
  animation: spin 1s linear infinite;
  margin-bottom: 16px;
}

.db-loading-screen p {
  color: #888;
  font-size: 0.9rem;
}
@keyframes spin { to { transform: rotate(360deg); } }

/* --- САЙДБАР --- */
.sidebar-left-wrapper {
  width: 260px;
  height: 100%;
  flex-shrink: 0;
  border-right: 1px solid #2a2a2a;
  background: #171717;
  transition: transform 0.3s cubic-bezier(0.25, 0.8, 0.25, 1), width 0.3s ease;
  z-index: 50; /* Поверх контента на мобильном */
}

/* Состояние "Свернуто" */
.sidebar-left-wrapper.collapsed {
  width: 0;
  border-right: none;
  /* На десктопе скрываем через width, чтобы сдвигать контент */
}

.main-content {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  position: relative;
  z-index: 1;
}

/* --- BACKDROP (Затемнение) --- */
.mobile-backdrop {
  display: none; /* На десктопе скрыт */
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.6);
  backdrop-filter: blur(2px);
  z-index: 40; /* Под сайдбаром, но над контентом */
  opacity: 0;
  transition: opacity 0.3s;
  pointer-events: none;
}

/* --- МОБИЛЬНЫЕ СТИЛИ (< 768px) --- */
@media (max-width: 768px) {
  .mobile-backdrop {
    display: block; /* Включаем блок */
  }

  .mobile-backdrop.is-visible {
    opacity: 1;
    pointer-events: auto; /* Разрешаем клик */
  }

  .sidebar-left-wrapper {
    position: absolute; /* Вырываем из потока */
    left: 0;
    top: 0;
    bottom: 0;
    width: 280px; /* Фиксированная ширина шторки */

    /* На мобильном скрываем не через width, а через transform (сдвиг влево) */
    transform: translateX(0);
    box-shadow: 5px 0 15px rgba(0,0,0,0.5);
  }

  .sidebar-left-wrapper.collapsed {
    width: 280px; /* Ширина остается, чтобы контент внутри не ломался */
    transform: translateX(-100%); /* Уезжает за левый край */
    border-right: 1px solid #2a2a2a; /* Возвращаем бордер */
  }
}
</style>