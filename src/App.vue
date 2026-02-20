<script setup lang="ts">
import { ref, onMounted, onUnmounted } from 'vue';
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

// --- ЛОГИКА РЕСАЙЗА ЛЕВОЙ ПАНЕЛИ ---
const isDraggingLeft = ref(false);

const startDragLeft = (e: MouseEvent) => {
  if (window.innerWidth < 768) return; // Отключаем на мобилках
  isDraggingLeft.value = true;
  document.body.style.cursor = 'col-resize';
  document.body.style.userSelect = 'none'; // Запрещаем выделение текста при свайпе
  window.addEventListener('mousemove', onDragLeft);
  window.addEventListener('mouseup', stopDragLeft);
};

const onDragLeft = (e: MouseEvent) => {
  if (!isDraggingLeft.value) return;

  // Координата X мыши и есть ширина левой панели
  let newWidth = e.clientX;

  // Ограничения (минимум 200px, максимум 500px или половина экрана)
  if (newWidth < 200) newWidth = 200;
  const maxWidth = Math.min(500, window.innerWidth / 2);
  if (newWidth > maxWidth) newWidth = maxWidth;

  ui.leftSidebarWidth = newWidth;
};

const stopDragLeft = () => {
  isDraggingLeft.value = false;
  document.body.style.cursor = '';
  document.body.style.userSelect = '';
  window.removeEventListener('mousemove', onDragLeft);
  window.removeEventListener('mouseup', stopDragLeft);
};

// --- ШОРТКАТЫ ---
const handleShortcuts = (e: KeyboardEvent) => {
  const code = e.code;

  if (e.key === 'Escape') {
    if (chat.isGenerating) chat.stopGeneration();
  }

  if ((e.ctrlKey || e.metaKey) && e.altKey && code === 'KeyN') {
    e.preventDefault();
    chat.createNewChat();
    if (router.currentRoute.value.name !== 'chat') router.push('/');
    return;
  }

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
});

onUnmounted(() => {
  window.removeEventListener('keydown', handleShortcuts);
  stopDragLeft(); // Очистка эвентов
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

<style scoped>
.app-container {
  display: flex;
  /* ЖЕСТКАЯ ФИКСАЦИЯ: приложение всегда будет занимать только видимую область,
     никогда не залезая под прячущуюся адресную строку */
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  overflow: hidden;
  background: #121212;
}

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
.db-loading-screen p { color: #888; font-size: 0.9rem; }
@keyframes spin { to { transform: rotate(360deg); } }

/* --- САЙДБАР --- */
.sidebar-left-wrapper {
  width: var(--left-width); /* Используем CSS переменную */
  height: 100%;
  flex-shrink: 0;
  border-right: 1px solid #2a2a2a;
  background: #171717;
  transition: transform 0.3s cubic-bezier(0.25, 0.8, 0.25, 1), width 0.3s ease;
  z-index: 50;
  position: relative;
}

/* Отключаем плавность при перетаскивании, чтобы курсор не "убегал" от границы */
.sidebar-left-wrapper.no-transition {
  transition: none !important;
}

.sidebar-left-wrapper.collapsed {
  width: 0 !important;
  border-right: none;
}

/* --- ПОЛЗУНОК РЕСАЙЗА --- */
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
}

.sidebar-resizer:hover,
.sidebar-left-wrapper.no-transition .sidebar-resizer {
  background: var(--accent-color);
  opacity: 0.5;
}

.main-content {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  position: relative;
  z-index: 1;
}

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
}

/* --- МОБИЛЬНЫЕ СТИЛИ --- */
@media (max-width: 768px) {
  .mobile-backdrop { display: block; }
  .mobile-backdrop.is-visible { opacity: 1; pointer-events: auto; }

  .sidebar-left-wrapper {
    position: absolute;
    left: 0;
    top: 0;
    bottom: 0;
    width: 280px !important; /* На мобилке жестко фиксируем */
    transform: translateX(0);
    box-shadow: 5px 0 15px rgba(0,0,0,0.5);
  }

  .sidebar-left-wrapper.collapsed {
    transform: translateX(-100%);
    border-right: 1px solid #2a2a2a;
  }

  /* Скрываем ползунок на мобилках */
  .sidebar-resizer {
    display: none;
  }
}
</style>