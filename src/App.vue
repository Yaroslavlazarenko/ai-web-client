<script setup lang="ts">
import {onMounted, onUnmounted, ref} from 'vue';
import { useAuthStore } from './stores/auth';
import { useConfigStore } from './stores/config';
import { useUIStore } from './stores/ui';
import { useChatStore } from './stores/chat';
import { useRouter } from 'vue-router';
import { useSessionStore } from './stores/sessions';

import SidebarLeft from './components/layout/SidebarLeft.vue';
import ApiKeyModal from './components/modals/ApiKeyModal.vue';

// --- НОВЫЕ ИМПОРТЫ (РЕФАКТОРИНГ) ---
import { printChat } from './utils/printService';
import { useResizable } from './composables/useResizable';

const sessionStore = useSessionStore();
const auth = useAuthStore();
const config = useConfigStore();
const ui = useUIStore();
const chat = useChatStore();
const router = useRouter();
const sharedChatId = ref<string | null>(null);
const isImporting = ref(false);

// --- ЛОГИКА РЕСАЙЗА ЛЕВОЙ ПАНЕЛИ (через Composable) ---
// Мы переименовываем isDragging в isDraggingLeft для совместимости с шаблоном
const { isDragging: isDraggingLeft, startDrag: startDragLeft } = useResizable(
    'left',
    (newWidth) => { ui.leftSidebarWidth = newWidth; },
    200, // Мин. ширина
    500  // Макс. ширина
);

// --- ШОРТКАТЫ ---
const handleShortcuts = (e: KeyboardEvent) => {
  const code = e.code;

  // Escape - остановить генерацию
  if (e.key === 'Escape') {
    if (chat.isGenerating) chat.stopGeneration();
  }

  // Ctrl+P / Cmd+P - Перехват печати (ИСПОЛЬЗУЕМ НОВЫЙ СЕРВИС)
  if ((e.ctrlKey || e.metaKey) && code === 'KeyP' && !e.altKey && !e.shiftKey) {
    e.preventDefault();
    printChat(chat.messages, chat.currentSession?.title);
    return;
  }

  // Ctrl+Alt+N - Новый чат
  if ((e.ctrlKey || e.metaKey) && e.altKey && code === 'KeyN') {
    e.preventDefault();
    chat.createNewChat();
    if (router.currentRoute.value.name !== 'chat') router.push('/');
    return;
  }

  // Навигация Alt + W/S/R
  if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
    if (code === 'KeyW') {
      e.preventDefault();
      chat.prevSession();
      if (router.currentRoute.value.name !== 'chat') router.push('/');
    }
    if (code === 'KeyS') {
      e.preventDefault();
      chat.nextSession();
      if (router.currentRoute.value.name !== 'chat') router.push('/');
    }
    if (code === 'KeyR') {
      e.preventDefault();
      chat.retryLastMessage();
      if (router.currentRoute.value.name !== 'chat') router.push('/');
    }
  }
};

onMounted(async () => {
  await sessionStore.initDB();
  if (auth.apiKey) config.refreshModels();
  window.addEventListener('keydown', handleShortcuts);

  // Отключаем режим печати в сторе UI, когда системный диалог закроется
  window.addEventListener('afterprint', () => {
    ui.isPrinting = false;
  });

  const urlParams = new URLSearchParams(window.location.search);
  const chatId = urlParams.get('chat');
  if (chatId) {
    sharedChatId.value = chatId;
    // Очищаем URL, чтобы при обновлении страницы импорт не повторялся
    window.history.replaceState({}, document.title, window.location.pathname);

    // Если Гугл уже подключен, сразу импортируем
    if (auth.googleToken) {
      await handleImport();
    }
  }
});

const handleImport = async () => {
  if (!sharedChatId.value) return;

  if (!auth.googleToken) {
    await auth.loginWithGoogle();
  }

  if (auth.googleToken) {
    isImporting.value = true; // Включаем крутилку
    try {
      await sessionStore.importSharedChat(sharedChatId.value);
    } finally {
      isImporting.value = false; // Выключаем крутилку
      sharedChatId.value = null; // Закрываем оверлей
    }
  }
};


onUnmounted(() => {
  window.removeEventListener('keydown', handleShortcuts);
  window.removeEventListener('afterprint', () => ui.isPrinting = false);
  // stopDragLeft() теперь вызывается автоматически внутри useResizable при unmounted
});
</script>

<template>
  <div v-if="!sessionStore.isLoaded" class="db-loading-screen">
    <div class="spinner"></div>
    <p>Loading secure storage...</p>
  </div>

  <!-- CSS переменная --left-width передается в главный контейнер -->
  <div class="app-container" :style="{ '--left-width': ui.leftSidebarWidth + 'px' }">
    <ApiKeyModal v-if="auth.showAuthModal" />

    <div v-if="sharedChatId" class="share-overlay">
      <div class="share-box">

        <!-- Состояние 1: Идет скачивание -->
        <template v-if="isImporting">
          <div class="import-spinner"></div>
          <h2>Downloading Chat...</h2>
          <p>Please wait while we fetch the messages from Google Drive.</p>
        </template>

        <!-- Состояние 2: Нужна авторизация -->
        <template v-else>
          <h2>Shared Chat Detected</h2>
          <p>Someone shared a Gemini chat with you. Connect your Google Drive to download and view it.</p>
          <div style="display: flex; gap: 12px; margin-top: 20px;">
            <button class="primary-btn" @click="handleImport" :disabled="auth.isGoogleSyncing">
              {{ auth.isGoogleSyncing ? 'Connecting...' : 'Connect & Open' }}
            </button>
            <button class="cancel-btn" @click="sharedChatId = null">Cancel</button>
          </div>
        </template>

      </div>
    </div>

    <div
        class="mobile-backdrop"
        :class="{ 'is-visible': ui.isLeftSidebarOpen }"
        @click="ui.closeAll"
    ></div>

    <!-- Обертка сайдбара с динамическим классом для отключения анимации во время драга -->
    <div
        class="sidebar-left-wrapper"
        :class="{
          'collapsed': !ui.isLeftSidebarOpen,
          'no-transition': isDraggingLeft
        }"
    >
      <SidebarLeft />

      <!-- ПОЛЗУНОК РЕСАЙЗА -->
      <div class="sidebar-resizer" @mousedown="startDragLeft"></div>
    </div>

    <main class="main-content">
      <RouterView />
    </main>
  </div>
</template>

<style lang="scss" scoped>
// --- АНИМАЦИИ ---
@keyframes spin {
  to { transform: rotate(360deg); }
}

// --- ГЛОБАЛЬНЫЙ КОНТЕЙНЕР ПРИЛОЖЕНИЯ ---
.app-container {
  display: flex;
  /* ЖЕСТКАЯ ФИКСАЦИЯ: приложение всегда будет занимать только видимую область */
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  overflow: hidden;
  background: #121212;
}

// --- ЦЕНТРАЛЬНАЯ ЗОНА ---
.main-content {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  position: relative;
  z-index: 1;
}

// ==========================================
// --- ЭКРАН ЗАГРУЗКИ БАЗЫ ДАННЫХ ---
// ==========================================
.db-loading-screen {
  display: flex;
  flex-direction: column;
  width: 100vw;
  height: 100vh;
  align-items: center;
  justify-content: center;
  background: #121212;
  color: var(--accent-color);
  font-family: system-ui, sans-serif;
  z-index: 9999;

  .spinner {
    width: 40px;
    height: 40px;
    border: 3px solid rgba(var(--accent-rgb), 0.2);
    border-top-color: var(--accent-color);
    border-radius: 50%;
    animation: spin 1s linear infinite;
    margin-bottom: 16px;
  }

  p {
    color: #888;
    font-size: 0.9rem;
  }
}

// ==========================================
// --- ЛЕВЫЙ САЙДБАР ---
// ==========================================
.sidebar-left-wrapper {
  width: var(--left-width); /* Используем CSS переменную */
  height: 100%;
  flex-shrink: 0;
  border-right: 1px solid #2a2a2a;
  background: #171717;
  transition: transform 0.3s cubic-bezier(0.25, 0.8, 0.25, 1), width 0.3s ease;
  z-index: 50;
  position: relative;

  // Отключаем плавность при перетаскивании
  &.no-transition {
    transition: none !important;
  }

  // Состояние: Свернут
  &.collapsed {
    width: 0 !important;
    border-right: none;

    // Скрываем ползунок
    .sidebar-resizer {
      display: none;
      pointer-events: none;
    }

    @media (max-width: 768px) {
      transform: translateX(-100%);
      border-right: 1px solid #2a2a2a;
    }
  }

  // Мобильный вид
  @media (max-width: 768px) {
    position: absolute;
    left: 0;
    top: 0;
    bottom: 0;
    width: 280px !important; /* На мобилке жестко фиксируем */
    transform: translateX(0);
    box-shadow: 5px 0 15px rgba(0,0,0,0.5);
  }
}

// --- ПОЛЗУНОК РЕСАЙЗА ---
.sidebar-resizer {
  position: absolute;
  top: 0;
  right: -3px; /* Центрируем поверх границы */
  bottom: 0;
  width: 6px;
  cursor: col-resize;
  z-index: 55;
  background: transparent;
  transition: background 0.2s ease;

  // Подсвечиваем при наведении ИЛИ когда родитель перетаскивается
  &:hover,
  .sidebar-left-wrapper.no-transition & {
    background: var(--accent-color);
    opacity: 0.5;
  }

  // Скрываем на мобилках
  @media (max-width: 768px) {
    display: none;
  }
}

// --- МОБИЛЬНЫЙ ФОН (OVERLAY) ---
.mobile-backdrop {
  display: none;
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.6);
  backdrop-filter: blur(2px);
  z-index: 40;
  opacity: 0;
  transition: opacity 0.3s;
  pointer-events: none;

  @media (max-width: 768px) {
    display: block;

    &.is-visible {
      opacity: 1;
      pointer-events: auto;
    }
  }
}

// ==========================================
// --- ОКНО ИМПОРТА (SHARED CHAT) ---
// ==========================================
.share-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0,0,0,0.8);
  backdrop-filter: blur(5px);
  z-index: 100000;
  display: flex;
  align-items: center;
  justify-content: center;
}

.share-box {
  background: #1e1e1e;
  padding: 30px;
  border-radius: 16px;
  border: 1px solid #333;
  max-width: 400px;
  text-align: center;

  h2 {
    margin: 0 0 10px 0;
    color: #fff;
  }

  p {
    margin: 0;
    color: #aaa;
    font-size: 0.9rem;
    line-height: 1.5;
  }

  .import-spinner {
    width: 40px;
    height: 40px;
    border: 4px solid rgba(var(--accent-rgb), 0.2);
    border-top-color: var(--accent-color);
    border-radius: 50%;
    animation: spin 1s linear infinite;
    margin: 0 auto 16px auto;
  }

  // Кнопки внутри окна импорта
  .primary-btn {
    background: var(--accent-color);
    color: white;
    border: none;
    padding: 10px 20px;
    border-radius: 8px;
    cursor: pointer;
    font-weight: bold;
    flex: 1;
  }

  .cancel-btn {
    background: transparent;
    color: #888;
    border: 1px solid #444;
    padding: 10px 20px;
    border-radius: 8px;
    cursor: pointer;
    flex: 1;

    &:hover {
      background: #333;
      color: #fff;
    }
  }
}

// ==========================================
// --- СТИЛИ ПЕЧАТИ (GLOBAL) ---
// ==========================================
@media print {
  // Сбрасываем жесткую фиксацию у корневых элементов страницы
  :global(html), :global(body), :global(#app) {
    height: auto !important;
    overflow: visible !important;
    position: static !important;
    background: #121212 !important;
  }

  // Разрешаем главному контейнеру расти бесконечно вниз
  :global(.app-container), :global(.main-content) {
    position: static !important;
    height: auto !important;
    overflow: visible !important;
    display: block !important;
  }

  // Прячем всё лишнее
  :global(.sidebar-left-wrapper),
  :global(.sidebar-right-wrapper),
  :global(.sidebar-resizer),
  :global(.mobile-backdrop),
  :global(.ApiKeyModal),
  :global(.db-loading-screen) {
    display: none !important;
  }

  // Форсируем темную тему на бумаге/в PDF
  :global(*) {
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
  }
}
</style>