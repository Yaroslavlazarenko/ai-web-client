<!-- src/components/layout/sidebar-left/SidebarSessions.vue -->
<script setup lang="ts">
import { ref, computed, nextTick } from 'vue';
import { useRouter, useRoute } from 'vue-router';
import { useChatStore } from '../../../stores/chat';
import { useSessionStore } from '../../../stores/sessions';
import { useUIStore } from '../../../stores/ui';
import { useStorageStats } from '../../../composables/useStorageStats';
import { getMessagesBySession } from '../../../utils/db';

import BaseButton from '../../ui/BaseButton.vue';
import ConfirmButton from '../../ui/ConfirmButton.vue';
import BaseSpinner from '../../ui/BaseSpinner.vue';
import { Edit2, Sparkles, X, Star, NotebookPen, Cloud, CloudOff } from 'lucide-vue-next';

// Принимаем стейт вкладки из SidebarLeft
const props = defineProps<{ activeTab: 'all' | 'favorites' }>();

const chat = useChatStore();
const sessionStore = useSessionStore();
const ui = useUIStore();
const router = useRouter();
const route = useRoute();
const { formatBytes } = useStorageStats();

const isTouchMode = ref(false);

const filteredSessions = computed(() => {
  if (props.activeTab === 'favorites') {
    return chat.sessions.filter(s => s.isFavorite);
  }
  return chat.sessions;
});

// --- АНИМАЦИЯ ВОЛНЫ (RIPPLE EFFECT) ---
const createRipple = (e: MouseEvent | TouchEvent) => {
  const target = e.currentTarget as HTMLElement;

  const circle = document.createElement('span');
  const diameter = Math.max(target.clientWidth, target.clientHeight);
  const radius = diameter / 2;

  let clientX = 0, clientY = 0;

  if ('touches' in e && e.touches.length > 0) {
    clientX = e.touches[0].clientX;
    clientY = e.touches[0].clientY;
  } else {
    clientX = (e as MouseEvent).clientX;
    clientY = (e as MouseEvent).clientY;
  }

  const rect = target.getBoundingClientRect();

  circle.style.width = circle.style.height = `${diameter}px`;
  circle.style.left = `${clientX - rect.left - radius}px`;
  circle.style.top = `${clientY - rect.top - radius}px`;
  circle.classList.add('ripple');

  // Если уже есть волна, можем удалить её (чтобы не спамить DOM), но для красоты можно оставить наслаивание
  target.appendChild(circle);

  // Удаляем элемент после завершения анимации
  setTimeout(() => {
    circle.remove();
  }, 600);
};

// --- ВСПЛЫВАЮЩЕЕ МЕНЮ (Long Press / Right Click) ---
const activeMenuSession = ref<any>(null);
const activeMenuFullTitle = ref('');
let pressTimer: ReturnType<typeof setTimeout> | null = null;
let isLongPressing = false;

const onTouchStart = (e: TouchEvent, session: any) => {
  isTouchMode.value = true;
  handleMouseLeave();

  isLongPressing = false;
  pressTimer = setTimeout(async () => {
    isLongPressing = true;
    activeMenuSession.value = session;
    activeMenuFullTitle.value = session.title;

    if (navigator.vibrate) navigator.vibrate(50);

    if (session.title.includes('...')) {
      try {
        const msgs = await getMessagesBySession(session.id);
        if (activeMenuSession.value?.id === session.id && msgs && msgs.length > 0) {
          activeMenuFullTitle.value = msgs[0].text || session.title;
        }
      } catch (err) {}
    }
  }, 500);
};

const onTouchMove = () => { if (pressTimer) clearTimeout(pressTimer); };
const onTouchEnd = () => { if (pressTimer) clearTimeout(pressTimer); };

const onContextMenu = (e: MouseEvent, session: any) => {
  createRipple(e); // Вызов волны по ПКМ
  activeMenuSession.value = session;
  activeMenuFullTitle.value = session.title;
};

// --- ПЕРЕИМЕНОВАНИЕ ВНУТРИ САЙДБАРА ---
const editingSessionId = ref<string | null>(null);
const editTitleText = ref('');

const startEdit = async (session: any) => {
  activeMenuSession.value = null;
  editingSessionId.value = session.id;
  editTitleText.value = session.title;
  await nextTick();
  const input = document.getElementById(`edit-input-${session.id}`) as HTMLInputElement;
  if (input) {
    input.focus();
    input.select();
  }
};

const saveTitle = (session: any) => {
  if (editingSessionId.value === session.id) {
    const newTitle = editTitleText.value.trim();
    if (newTitle) {
      session.title = newTitle.substring(0, 50);
      sessionStore.triggerSave(session.id);
      sessionStore.triggerCloudSync(session.id);
    }
    editingSessionId.value = null;
  }
};

const triggerGenerate = async (session: any) => {
  activeMenuSession.value = null;
  await chat.generateChatTitle(session.id);
};

const handleSessionClickWrapper = (e: MouseEvent, session: any) => {
  createRipple(e); // Вызов волны по ЛКМ
  if (isLongPressing) {
    isLongPressing = false;
    return;
  }
  chat.switchSession(session.id);
  if (route.name !== 'chat') router.push({ name: 'chat' });
  if (window.innerWidth < 768) ui.closeAll();
};

// --- ТУЛТИПЫ ПРИ НАВЕДЕНИИ (ТОЛЬКО ПК) ---
const hoveredSession = ref<any>(null);
const fullTitle = ref('');
const tooltipPos = ref({ top: 0, left: 0 });
let hoverTimer: ReturnType<typeof setTimeout> | null = null;

const handleMouseEnter = (e: MouseEvent, session: any) => {
  if (isTouchMode.value) return;

  if (hoverTimer) clearTimeout(hoverTimer);
  const target = e.currentTarget as HTMLElement;
  const rect = target.getBoundingClientRect();
  let top = rect.top;
  const left = rect.right + 12;

  if (top + 150 > window.innerHeight) top = Math.max(10, window.innerHeight - 150);

  hoverTimer = setTimeout(async () => {
    tooltipPos.value = { top, left };
    fullTitle.value = session.title;
    hoveredSession.value = session;

    if (session.title.includes('...')) {
      try {
        const msgs = await getMessagesBySession(session.id);
        if (hoveredSession.value?.id === session.id && msgs && msgs.length > 0) {
          fullTitle.value = msgs[0].text || session.title;
        }
      } catch (err) {}
    }
  }, 400);
};

const handleMouseLeave = () => {
  if (hoverTimer) clearTimeout(hoverTimer);
  hoveredSession.value = null;
  fullTitle.value = '';
};

const handleScroll = () => {
  if (hoveredSession.value || hoverTimer) handleMouseLeave();
};
</script>

<template>
  <nav class="sessions-nav">
    <div class="sessions-scroll-area" @scroll.passive="handleScroll">
      <div v-if="filteredSessions.length === 0" class="empty-nav">
        {{ activeTab === 'favorites' ? 'No favorite chats yet' : 'No chats yet' }}
      </div>

      <div
          v-for="session in filteredSessions"
          :key="session.id"
          class="session-item"
          :class="{ 'is-active': chat.currentSessionId === session.id }"
          :title="(!hoveredSession && !isTouchMode) ? session.title : ''"
          @touchstart="onTouchStart($event, session)"
          @touchmove="onTouchMove"
          @touchend="onTouchEnd"
          @contextmenu.prevent="onContextMenu($event, session)"
          @click="handleSessionClickWrapper($event, session)"
          @mouseenter="handleMouseEnter($event, session)"
          @mouseleave="handleMouseLeave"
      >
        <div class="session-icon-column">
          <div class="session-icon-wrapper">
            <svg v-if="chat.isSessionGenerating(session.id)" class="spinner-mini" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M21 12a9 9 0 1 1-6.219-8.56"/>
            </svg>
            <button
                v-else
                class="favorite-toggle-btn"
                :class="{ 'is-favorite': session.isFavorite }"
                @click.stop="chat.toggleFavorite(session.id)"
                title="Toggle Favorite"
            >
              <Star class="star-icon" :size="16" :fill="session.isFavorite ? 'currentColor' : 'none'" />

              <NotebookPen
                  v-if="session.isNotes"
                  class="chat-icon default-icon"
                  :size="16"
              />

              <svg
                  v-else
                  class="chat-icon default-icon"
                  width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
              >
                <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
              </svg>
            </button>
          </div>
          
          <Cloud v-if="session.isCloudSynced" :size="12" class="cloud-synced-icon-bottom" title="Saved to Drive" />
        </div>

        <div class="session-info">
          <input
              v-if="editingSessionId === session.id"
              :id="'edit-input-' + session.id"
              v-model="editTitleText"
              class="session-title-input"
              @blur="saveTitle(session)"
              @keydown.enter="saveTitle(session)"
              @click.stop
          />
          <span v-else class="session-title">{{ session.title }}</span>
          <span class="session-meta">{{ session.messageCount || 0 }} msgs • {{ formatBytes(session.sizeBytes || 0, 1) }}</span>
        </div>

        <div class="action-zone">
          <div v-if="session.unreadCount" class="unread-badge">
            {{ session.unreadCount > 99 ? '99+' : session.unreadCount }}
          </div>

          <ConfirmButton
              class="delete-session-btn"
              :id="session.id"
              @click.stop="handleMouseLeave"
              @confirm="chat.deleteSession(session.id)"
              title="Delete chat"
          />
        </div>
      </div>
    </div>

    <!-- МЕНЮ ДЕЙСТВИЙ -->
    <Teleport to="body">
      <Transition name="fade-scale">
        <div v-if="activeMenuSession" class="mobile-action-menu-overlay" @click.self="activeMenuSession = null" @touchstart.self="activeMenuSession = null">
          <div class="mobile-action-menu" @click.stop>
            <div class="menu-header">
              <span class="full-text-preview">{{ activeMenuFullTitle }}</span>
            </div>

            <button class="menu-btn" @click="startEdit(activeMenuSession)">
              <Edit2 :size="18" /> Rename Chat
            </button>

            <button class="menu-btn" @click="triggerGenerate(activeMenuSession)" :disabled="chat.isGeneratingTitle">
              <BaseSpinner v-if="chat.isGeneratingTitle" size="sm" />
              <Sparkles v-else :size="18" />
              Auto-generate Name
            </button>

            <button class="menu-btn" @click="chat.toggleFavorite(activeMenuSession.id); activeMenuSession = null">
              <Star :size="18" :fill="activeMenuSession.isFavorite ? 'currentColor' : 'none'" />
              {{ activeMenuSession.isFavorite ? 'Remove from Favorites' : 'Add to Favorites' }}
            </button>

            <button v-if="activeMenuSession.driveFileId || activeMenuSession.isCloudSynced || activeMenuSession.cloudSync" class="menu-btn" @click="sessionStore.unlinkFromDrive(activeMenuSession.id); activeMenuSession = null">
              <CloudOff :size="18" /> Unlink from Drive
            </button>

            <button class="menu-btn cancel" @click="activeMenuSession = null">
              <X :size="18" /> Cancel
            </button>
          </div>
        </div>
      </Transition>
    </Teleport>

    <!-- ТУЛТИП ПК -->
    <Teleport to="body">
      <Transition name="tooltip-fade">
        <div
            v-if="hoveredSession && !isTouchMode"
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
@keyframes slideUp { from { transform: translateY(100%); } to { transform: translateY(0); } }
@keyframes ripple-effect { to { transform: scale(4); opacity: 0; } }

.spinner-mini { animation: spin 1s linear infinite; transform-origin: center; color: #555;}

.sessions-nav {
  flex: 1; display: flex; flex-direction: column; min-height: 0;

  .sessions-scroll-area {
    flex: 1; overflow-y: auto; padding: 0 10px;
    scrollbar-width: thin; scrollbar-color: #2a2a2a transparent;
    &::-webkit-scrollbar { width: 4px; }
    &::-webkit-scrollbar-thumb { background: #2a2a2a; border-radius: 10px; &:hover { background: #444; } }

    .empty-nav { padding: 20px; text-align: center; color: #444; font-size: 0.85rem; font-style: italic; }

    .session-item {
      position: relative;
      display: flex; align-items: flex-start; gap: 12px; padding: 10px 12px;
      border-radius: 10px; cursor: pointer; margin-bottom: 2px;
      transition: background 0.2s; border: 1px solid transparent;
      user-select: none; -webkit-user-select: none; -webkit-touch-callout: none;
      overflow: hidden; /* Важно для скрытия краев волны (Ripple) */

      /* Стили для волны (через :deep, так как генерируется в JS) */
      &:deep(.ripple) {
        position: absolute;
        border-radius: 50%;
        transform: scale(0);
        animation: ripple-effect 0.6s linear;
        background: rgba(255, 255, 255, 0.15); /* Цвет волны */
        pointer-events: none; /* Чтобы волна не перехватывала клики */
        z-index: 1;
      }

      /* Поднимаем контент над волной */
      > * {
        position: relative;
        z-index: 2;
      }

      &.is-active { background: #252525; border-color: #333; .session-icon-wrapper { color: var(--accent-color); } }

      .session-icon-column {
        display: flex; flex-direction: column; align-items: center; justify-content: flex-start; flex-shrink: 0; width: 24px; gap: 4px;
      }

      .cloud-synced-icon-bottom {
        color: #10b981;
        transition: opacity 0.2s;
        margin-top: 2px;
      }

      .session-icon-wrapper {
        color: #555; flex-shrink: 0; display: flex; align-items: center; justify-content: center; width: 24px; height: 24px; margin-top: 0px; margin-left: -2px;
      }

      .favorite-toggle-btn {
        background: none; border: none; padding: 0; display: flex; align-items: center; justify-content: center; width: 100%; height: 100%; color: inherit; cursor: pointer; border-radius: 4px;

        .star-icon {
          display: none;
          transition: transform 0.25s cubic-bezier(0.34, 1.56, 0.64, 1), color 0.2s ease, fill 0.25s ease;
        }
        .chat-icon { display: block; }

        &.is-favorite {
          color: #eab308;
          .star-icon { display: block; }
          .chat-icon { display: none; }
        }
      }

      .session-info {
        flex: 1; min-width: 0; display: flex; flex-direction: column; margin-top: 2px;

        .session-title { font-size: 0.85rem; color: #ddd; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-weight: 500; }

        .session-title-input {
          width: 100%; background: #111; border: 1px solid var(--accent-color); color: #fff; font-size: 0.85rem; padding: 2px 6px; border-radius: 4px; outline: none; font-family: inherit;
        }

        .session-meta { font-size: 0.7rem; color: #666; font-family: 'Fira Code', monospace; margin-top: 2px; }
      }

      .action-zone {
        display: flex; align-items: center; justify-content: flex-end; gap: 4px; flex-shrink: 0; margin-top: 2px;
      }

      .unread-badge {
        background: var(--accent-color); color: #fff; font-size: 0.65rem; font-weight: 700; padding: 2px 6px; border-radius: 10px; min-width: 20px; text-align: center; line-height: 1; display: flex; align-items: center; justify-content: center; transition: opacity 0.2s, transform 0.2s;
      }

      .delete-session-btn {
        opacity: 0 !important; position: relative !important; width: 28px !important; height: 28px !important; display: flex !important; align-items: center !important; justify-content: center !important; background: transparent !important; border: none !important; color: #666 !important; padding: 0 !important; border-radius: 6px !important; transition: all 0.2s ease !important; pointer-events: none;

        &:hover { color: #ff6b6b !important; background: rgba(255, 255, 255, 0.05) !important; }
        &.confirm-state { opacity: 1 !important; pointer-events: auto !important; color: #ff6b6b !important; background: rgba(255, 107, 107, 0.15) !important; animation: shake 0.3s ease-in-out !important; z-index: 5; }

        @media (max-width: 768px), (hover: none) {
          opacity: 1 !important; pointer-events: auto !important;
        }
      }

      @media (hover: hover) {
        &:hover {
          background: #212121;
          .delete-session-btn { opacity: 1 !important; pointer-events: auto !important; z-index: 10; }

          .favorite-toggle-btn:not(.is-favorite) {
            .star-icon { display: block; color: #777; }
            .chat-icon { display: none; }
          }

          .favorite-toggle-btn:hover {
            .star-icon {
              color: #eab308;
              transform: scale(1.25);
            }
          }
        }
      }
    }
  }
}

/* === МЕНЮ ДЕЙСТВИЙ === */
.mobile-action-menu-overlay {
  position: fixed; inset: 0; background: rgba(0,0,0,0.6); backdrop-filter: blur(2px); z-index: 100000; display: flex; align-items: center; justify-content: center;
  @media (max-width: 768px) { align-items: flex-end; }
}

.mobile-action-menu {
  background: #1e1e1e; width: 100%; max-width: 360px; border-radius: 16px; padding: 16px; display: flex; flex-direction: column; gap: 8px; border: 1px solid #333; box-shadow: 0 10px 40px rgba(0,0,0,0.5);
  @media (max-width: 768px) { max-width: 100%; border-radius: 16px 16px 0 0; border-bottom: none; animation: slideUp 0.3s cubic-bezier(0.25, 0.8, 0.25, 1); }

  .menu-header {
    padding: 4px 12px 16px; border-bottom: 1px solid #333; margin-bottom: 8px; color: #e0e0e0; font-size: 0.95rem; line-height: 1.4; text-align: left;
    .full-text-preview { display: -webkit-box; -webkit-line-clamp: 6; -webkit-box-orient: vertical; overflow: hidden; white-space: pre-wrap; word-wrap: break-word; }
  }

  .menu-btn {
    display: flex; align-items: center; gap: 12px; width: 100%; padding: 14px 16px; background: #252525; border: 1px solid transparent; border-radius: 12px; color: #fff; font-size: 0.95rem; font-family: inherit; font-weight: 500; cursor: pointer; transition: all 0.2s;
    &:hover { background: #2a2a2a; border-color: #444; }
    &:active { background: #333; transform: scale(0.98); }
    &:disabled { opacity: 0.5; cursor: not-allowed; transform: none; }
    svg { color: var(--accent-color); }
    &.cancel { margin-top: 8px; background: transparent; color: #ff6b6b; justify-content: center; svg { color: #ff6b6b; } &:hover { background: rgba(255, 107, 107, 0.1); } }
  }
}

.fade-scale-enter-active, .fade-scale-leave-active { transition: opacity 0.2s ease, transform 0.2s cubic-bezier(0.175, 0.885, 0.32, 1.275); }
.fade-scale-enter-from, .fade-scale-leave-to { opacity: 0; transform: scale(0.95); }
@media (max-width: 768px) { .fade-scale-enter-from, .fade-scale-leave-to { opacity: 0; transform: none; } }

/* === ТУЛТИПЫ ПК === */
.tooltip-fade-enter-active, .tooltip-fade-leave-active { transition: opacity 0.15s, transform 0.15s; }
.tooltip-fade-enter-from, .tooltip-fade-leave-to { opacity: 0; transform: translateX(-5px) scale(0.98); }
.session-tooltip {
  position: fixed; z-index: 999999; max-width: 380px; width: max-content; background: rgba(25, 25, 25, 0.98); backdrop-filter: blur(12px); border: 1px solid #444; border-radius: 10px; box-shadow: 0 10px 40px rgba(0, 0, 0, 0.7); padding: 14px 18px; pointer-events: none; display: flex; flex-direction: column; gap: 8px;
  &::before { content: ''; position: absolute; left: -6px; top: 18px; width: 10px; height: 10px; background: rgba(25, 25, 25, 0.98); border-left: 1px solid #444; border-bottom: 1px solid #444; transform: rotate(45deg); }
  h4 { margin: 0; font-size: 0.9rem; color: #fff; line-height: 1.5; white-space: pre-wrap; word-wrap: break-word; display: -webkit-box; -webkit-line-clamp: 8; -webkit-box-orient: vertical; overflow: hidden; }
  .tt-date { font-size: 0.75rem; color: #888; border-top: 1px solid #333; padding-top: 8px; font-family: 'Fira Code', monospace; }
}
</style>