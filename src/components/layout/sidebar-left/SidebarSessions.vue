<!-- src/components/layout/sidebar-left/SidebarSessions.vue -->
<script setup lang="ts">
import { ref } from 'vue';
import { useRouter, useRoute } from 'vue-router';
import { useChatStore } from '../../../stores/chat';
import { useUIStore } from '../../../stores/ui';
import { useStorageStats } from '../../../composables/useStorageStats';
import { getMessagesBySession } from '../../../utils/db';
import BaseButton from '../../ui/BaseButton.vue';

const chat = useChatStore();
const ui = useUIStore();
const router = useRouter();
const route = useRoute();
const { formatBytes } = useStorageStats();

const confirmingDeleteId = ref<string | null>(null);
let deleteTimeout: ReturnType<typeof setTimeout> | null = null;

const handleSessionClick = (sessionId: string) => {
  chat.switchSession(sessionId);
  if (route.name !== 'chat') router.push({ name: 'chat' });
  if (window.innerWidth < 768) ui.closeAll();
};

const handleDeleteClick = (e: Event, id: string) => {
  e.stopPropagation();
  handleMouseLeave(); // Скрываем тултип при клике

  if (confirmingDeleteId.value === id) {
    chat.deleteSession(id);
    confirmingDeleteId.value = null;
    if (deleteTimeout) clearTimeout(deleteTimeout);
  } else {
    confirmingDeleteId.value = id;
    if (deleteTimeout) clearTimeout(deleteTimeout);
    deleteTimeout = setTimeout(() => { confirmingDeleteId.value = null; }, 3000);
  }
};

// === ЖЕЛЕЗОБЕТОННАЯ ЛОГИКА ТУЛТИПА ===
const hoveredSession = ref<any>(null);
const fullTitle = ref('');
const tooltipPos = ref({ top: 0, left: 0 });
let hoverTimer: ReturnType<typeof setTimeout> | null = null;

const handleMouseEnter = (e: MouseEvent, session: any) => {
  if (hoverTimer) clearTimeout(hoverTimer);

  // 1. ЗАХВАТЫВАЕМ КООРДИНАТЫ СРАЗУ ЖЕ (иначе внутри setTimeout e.currentTarget станет null)
  const target = e.currentTarget as HTMLElement;
  const rect = target.getBoundingClientRect();

  let top = rect.top;
  const left = rect.right + 12; // Смещение вправо от сайдбара

  // Защита: если элемент в самом низу экрана, поднимаем тултип выше
  if (top + 150 > window.innerHeight) {
    top = Math.max(10, window.innerHeight - 150);
  }

  // 2. ЗАПУСКАЕМ ТАЙМЕР ПОЯВЛЕНИЯ (400мс)
  hoverTimer = setTimeout(async () => {
    tooltipPos.value = { top, left };
    fullTitle.value = session.title; // Сразу показываем то, что есть
    hoveredSession.value = session;

    // 3. ЕСЛИ ТЕКСТ ОБРЕЗАН (...) -> ИДЕМ В БАЗУ ЗА ОРИГИНАЛОМ
    if (session.title.includes('...')) {
      try {
        const msgs = await getMessagesBySession(session.id);
        // Проверяем, не убрал ли юзер мышку, пока мы ходили в базу
        if (hoveredSession.value?.id === session.id && msgs && msgs.length > 0) {
          fullTitle.value = msgs[0].text || session.title;
        }
      } catch (err) {
        console.error("Tooltip DB fetch error:", err);
      }
    }
  }, 400);
};

const handleMouseLeave = () => {
  if (hoverTimer) clearTimeout(hoverTimer);
  hoveredSession.value = null;
  fullTitle.value = '';
};

// Скрываем тултип при скролле списка
const handleScroll = () => {
  if (hoveredSession.value || hoverTimer) {
    handleMouseLeave();
  }
};
</script>

<template>
  <nav class="sessions-nav">
    <div class="nav-label">Recent Conversations</div>

    <div class="sessions-scroll-area" @scroll.passive="handleScroll">
      <div v-if="!chat.sessions || chat.sessions.length === 0" class="empty-nav">
        No chats yet
      </div>

      <div
          v-for="session in chat.sessions"
          :key="session.id"
          class="session-item"
          :class="{ 'is-active': chat.currentSessionId === session.id }"
          :title="!hoveredSession ? session.title : ''"
          @click="handleSessionClick(session.id)"
          @mouseenter="handleMouseEnter($event, session)"
          @mouseleave="handleMouseLeave"
      >
        <!-- Системный :title добавлен как запасной план, он скроется, когда появится наш красивый -->

        <div class="session-icon">
          <svg v-if="chat.isSessionGenerating(session.id)" class="spinner-mini" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M21 12a9 9 0 1 1-6.219-8.56"/>
          </svg>
          <svg v-else width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
          </svg>
        </div>

        <div class="session-info">
          <span class="session-title">{{ session.title }}</span>
          <span class="session-meta">{{ session.messageCount || 0 }} msgs • {{ formatBytes(session.sizeBytes || 0, 1) }}</span>
        </div>

        <div class="action-zone">
          <div
              v-if="session.unreadCount"
              class="unread-badge"
              :class="{ 'is-hidden': confirmingDeleteId === session.id }"
          >
            {{ session.unreadCount > 99 ? '99+' : session.unreadCount }}
          </div>

          <BaseButton
              class="delete-session-btn"
              :class="{ 'confirm-state': confirmingDeleteId === session.id }"
              @click="handleDeleteClick($event, session.id)"
              title="Delete chat"
          >
            <svg v-if="confirmingDeleteId !== session.id" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <polyline points="3 6 5 6 21 6"></polyline>
              <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
            </svg>
            <svg v-else width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
              <path d="M20 6L9 17l-5-5"></path>
            </svg>
          </BaseButton>
        </div>

      </div>
    </div>

    <!-- КРАСИВЫЙ ТУЛТИП (Рендерится поверх всего приложения) -->
    <Teleport to="body">
      <Transition name="tooltip-fade">
        <div
            v-if="hoveredSession"
            class="session-tooltip"
            :style="{ top: tooltipPos.top + 'px', left: tooltipPos.left + 'px' }"
        >
          <h4>{{ fullTitle }}</h4>
          <span class="tt-date">{{ new Date(hoveredSession.createdAt).toLocaleString() }}</span>
        </div>
      </Transition>
    </Teleport>

  </nav>
</template>

<style scoped lang="scss">
@keyframes spin { to { transform: rotate(360deg); } }
@keyframes shake { 0%, 100% { transform: translateY(0) translateX(0); } 25% { transform: translateY(0) translateX(-2px); } 75% { transform: translateY(0) translateX(2px); } }

.spinner-mini { animation: spin 1s linear infinite; transform-origin: center; }

.sessions-nav {
  flex: 1; display: flex; flex-direction: column; min-height: 0;
  .nav-label { flex-shrink: 0; font-size: 0.7rem; text-transform: uppercase; color: #555; font-weight: 800; letter-spacing: 0.8px; padding: 0 16px 10px; }

  .sessions-scroll-area {
    flex: 1; overflow-y: auto; padding: 0 10px;
    scrollbar-width: thin; scrollbar-color: #2a2a2a transparent;
    &::-webkit-scrollbar { width: 4px; }
    &::-webkit-scrollbar-thumb { background: #2a2a2a; border-radius: 10px; &:hover { background: #444; } }

    .empty-nav { padding: 20px; text-align: center; color: #444; font-size: 0.85rem; font-style: italic; }

    .session-item {
      position: relative; display: flex; align-items: center; gap: 12px; padding: 10px 12px; border-radius: 10px; cursor: pointer; margin-bottom: 2px; transition: background 0.2s; border: 1px solid transparent;

      &.is-active { background: #252525; border-color: #333; .session-icon { color: var(--accent-color); } }

      .session-icon { color: #555; flex-shrink: 0; display: flex; align-items: center; justify-content: center; width: 20px; }

      .session-info {
        flex: 1; min-width: 0; display: flex; flex-direction: column;
        /* padding-right удален, flexbox теперь сам рассчитывает отступы */

        .session-title { font-size: 0.85rem; color: #ddd; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-weight: 500; }
        .session-meta { font-size: 0.7rem; color: #666; font-family: 'Fira Code', monospace; }
      }

      .action-zone {
        /* Теперь элементы стоят в ряд и не наслаиваются */
        display: flex;
        align-items: center;
        justify-content: flex-end;
        gap: 6px;
        flex-shrink: 0;
      }

      .unread-badge {
        background: var(--accent-color);
        color: #fff;
        font-size: 0.65rem;
        font-weight: 700;
        padding: 2px 6px;
        border-radius: 10px;
        min-width: 20px;
        text-align: center;
        line-height: 1;
        display: flex;
        align-items: center;
        justify-content: center;
        transition: opacity 0.2s, transform 0.2s;

        &.is-hidden {
          opacity: 0 !important;
          pointer-events: none;
        }
      }

      .delete-session-btn {
        opacity: 0 !important;
        position: relative !important;
        width: 28px !important;
        height: 28px !important;
        display: flex !important;
        align-items: center !important;
        justify-content: center !important;
        background: transparent !important;
        border: none !important;
        color: #666 !important;
        padding: 0 !important;
        border-radius: 6px !important;
        transition: all 0.2s ease !important;
        pointer-events: none; /* Запрет клика, пока скрыта на ПК */

        &:hover { color: #ff6b6b !important; background: rgba(255, 255, 255, 0.05) !important; }

        &.confirm-state {
          opacity: 1 !important;
          pointer-events: auto !important;
          color: #ff6b6b !important;
          background: rgba(255, 107, 107, 0.15) !important;
          animation: shake 0.3s ease-in-out !important;
          z-index: 5;
        }

        /* МАГИЯ ЗДЕСЬ: на мобильных устройствах или тач-скринах кнопка видна всегда */
        @media (max-width: 768px), (hover: none) {
          opacity: 1 !important;
          pointer-events: auto !important;
        }
      }

      @media (hover: hover) {
        &:hover {
          background: #212121;
          /* Больше не скрываем бейдж наведения, кнопка просто появляется рядом */
          .delete-session-btn {
            opacity: 1 !important;
            pointer-events: auto !important;
            z-index: 10;
          }
        }
      }
    }
  }
}

/* === СТИЛИ ТУЛТИПА === */
.tooltip-fade-enter-active, .tooltip-fade-leave-active { transition: opacity 0.15s, transform 0.15s; }
.tooltip-fade-enter-from, .tooltip-fade-leave-to { opacity: 0; transform: translateX(-5px) scale(0.98); }

.session-tooltip {
  position: fixed;
  z-index: 999999;
  max-width: 380px;
  width: max-content;
  background: rgba(25, 25, 25, 0.98);
  backdrop-filter: blur(12px);
  border: 1px solid #444;
  border-radius: 10px;
  box-shadow: 0 10px 40px rgba(0, 0, 0, 0.7);
  padding: 14px 18px;
  pointer-events: none; /* ВАЖНО: не перехватывает клики и мышку */
  display: flex;
  flex-direction: column;
  gap: 8px;

  /* Небольшой треугольничек-указатель слева */
  &::before {
    content: '';
    position: absolute;
    left: -6px;
    top: 18px;
    width: 10px;
    height: 10px;
    background: rgba(25, 25, 25, 0.98);
    border-left: 1px solid #444;
    border-bottom: 1px solid #444;
    transform: rotate(45deg);
  }

  h4 {
    margin: 0;
    font-size: 0.9rem;
    color: #fff;
    line-height: 1.5;
    white-space: pre-wrap;
    word-wrap: break-word;

    /* Обрезаем, если текст ну ОЧЕНЬ длинный (больше 8 строк) */
    display: -webkit-box;
    -webkit-line-clamp: 8;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  .tt-date {
    font-size: 0.75rem;
    color: #888;
    border-top: 1px solid #333;
    padding-top: 8px;
    font-family: 'Fira Code', monospace;
  }
}
</style>