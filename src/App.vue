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

// --- ПЕЧАТЬ ЧАТА ---
const printChat = () => {
  if (!chat.messages || chat.messages.length === 0) return;

  const title = chat.currentSession?.title || 'Chat Transcript';

  // Генерируем чистый HTML для печати
  let printHtml = `
    <!DOCTYPE html>
    <html>
    <head>
      <title>${title}</title>
      <style>
        body { font-family: system-ui, -apple-system, sans-serif; line-height: 1.6; color: #000; max-width: 800px; margin: 0 auto; padding: 20px; }
        h1 { border-bottom: 2px solid #000; padding-bottom: 10px; margin-bottom: 30px; }
        .message { margin-bottom: 24px; padding-bottom: 24px; border-bottom: 1px solid #ddd; page-break-inside: avoid; }
        .role { font-weight: bold; margin-bottom: 8px; font-size: 1.1em; }
        .user .role { color: #1a73e8; }
        .model .role { color: #188038; }
        .content { font-size: 1rem; }
        pre, code { background: #f1f3f4; padding: 12px; border-radius: 8px; white-space: pre-wrap; word-wrap: break-word; font-family: monospace; font-size: 0.9em; }
        code { padding: 2px 4px; }
        img { max-width: 100%; height: auto; border-radius: 8px; margin-top: 10px; }
        .attachment { background: #f8f9fa; border: 1px solid #dadce0; padding: 10px; border-radius: 8px; margin-top: 10px; }
        .attachment-title { font-weight: bold; font-size: 0.85em; color: #5f6368; margin-bottom: 5px; }
        /* Прячем кнопки копирования, которые генерирует Markdown */
        .copy-btn, .code-header button { display: none !important; }
        .code-header { font-weight: bold; background: #e8eaed; padding: 5px 10px; border-radius: 8px 8px 0 0; font-size: 0.8em; }
        .code-wrapper pre { margin-top: 0; border-radius: 0 0 8px 8px; }
      </style>
    </head>
    <body>
      <h1>${title}</h1>
  `;

  chat.messages.forEach(m => {
    if (m.role === 'error') return;

    const roleName = m.role === 'user' ? 'You' : 'Gemini';
    printHtml += `<div class="message ${m.role}">`;
    printHtml += `<div class="role">${roleName}</div>`;
    printHtml += `<div class="content">`;

    // Если это ответ модели (рендерим сохраненный HTML)
    if (m.role === 'model' && m.html) {
      printHtml += m.html;
    } else {
      // Текст пользователя (экранируем HTML-теги)
      const escapedText = m.text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br>');
      printHtml += escapedText;

      // Прикрепленные файлы пользователя
      if (m.attachments && m.attachments.length > 0) {
        m.attachments.forEach(att => {
          if (att.type === 'image') {
            printHtml += `<img src="data:${att.mimeType};base64,${att.content}" alt="attached image" />`;
          } else {
            const escapedContent = att.content.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
            printHtml += `
              <div class="attachment">
                <div class="attachment-title">📎 ${att.name}</div>
                <pre>${escapedContent}</pre>
              </div>`;
          }
        });
      }
    }
    printHtml += `</div></div>`;
  });

  printHtml += `</body></html>`;

  // Создаем скрытое окно для печати
  const printWindow = window.open('', '_blank');
  if (printWindow) {
    printWindow.document.open();
    printWindow.document.write(printHtml);
    printWindow.document.close();

    // Ждем загрузки изображений и применяем стили перед вызовом печати
    setTimeout(() => {
      printWindow.focus();
      printWindow.print();
      // Закрываем окно после печати (пользователь может отменить, но окно закроется)
      printWindow.onafterprint = () => printWindow.close();
    }, 250);
  }
};

// --- ШОРТКАТЫ ---
const handleShortcuts = (e: KeyboardEvent) => {
  const code = e.code;

  if (e.key === 'Escape') {
    if (chat.isGenerating) chat.stopGeneration();
  }

  if ((e.ctrlKey || e.metaKey) && code === 'KeyP' && !e.altKey && !e.shiftKey) {
    e.preventDefault();
    if (!ui.isPrinting) {
      ui.isPrinting = true;
      // Даем Vue время отрендерить все скрытые компоненты чата
      setTimeout(() => {
        window.print();
      }, 400);
    }
    return;
  }

  // Ctrl+P / Cmd+P - Перехват печати
  if ((e.ctrlKey || e.metaKey) && code === 'KeyP' && !e.altKey && !e.shiftKey) {
    e.preventDefault(); // Блокируем стандартное окно печати браузера
    printChat();
    return;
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

  // Отключаем режим печати, когда системный диалог закроется
  window.addEventListener('afterprint', () => {
    ui.isPrinting = false;
  });
});

onUnmounted(() => {
  window.removeEventListener('keydown', handleShortcuts);
  window.removeEventListener('afterprint', () => ui.isPrinting = false);
  stopDragLeft();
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

.sidebar-left-wrapper.collapsed .sidebar-resizer {
  display: none;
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

@media print {
  /* Сбрасываем жесткую фиксацию у корневых элементов страницы */
  :global(html), :global(body), :global(#app) {
    height: auto !important;
    overflow: visible !important;
    position: static !important;
    background: #121212 !important;
  }

  /* Разрешаем главному контейнеру расти бесконечно вниз */
  :global(.app-container), :global(.main-content) {
    position: static !important;
    height: auto !important;
    overflow: visible !important;
    display: block !important;
  }

  /* Прячем всё лишнее */
  :global(.sidebar-left-wrapper),
  :global(.sidebar-right-wrapper),
  :global(.sidebar-resizer),
  :global(.mobile-backdrop),
  :global(.ApiKeyModal),
  :global(.db-loading-screen) {
    display: none !important;
  }

  /* Форсируем темную тему на бумаге/в PDF */
  :global(*) {
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
  }
}

</style>