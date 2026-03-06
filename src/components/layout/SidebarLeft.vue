<!-- src/components/layout/SidebarLeft.vue -->
<script setup lang="ts">
import { useRouter, useRoute } from 'vue-router';
import { useChatStore } from '../../stores/chat';
import { useAuthStore } from '../../stores/auth';
import { useUIStore } from '../../stores/ui';
import { ref, onMounted, onUnmounted, watch } from "vue";
import BaseButton from '../ui/BaseButton.vue';

const chat = useChatStore();
const auth = useAuthStore();
const ui = useUIStore();
const router = useRouter();
const route = useRoute();

const confirmingDeleteId = ref<string | null>(null);
let deleteTimeout: ReturnType<typeof setTimeout> | null = null;

// --- ЛОГИКА ПОДСЧЕТА ПАМЯТИ ---
const formatBytes = (bytes: number, decimals = 2) => {
  if (!+bytes) return '0 B';
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(dm))} ${sizes[i]}`;
};

const lsUsage = ref({ used: 0, total: 5 * 1024 * 1024, percent: 0 });
const dbUsage = ref({ used: 0, total: 0, percent: 0 });

const updateStorageStats = async () => {
  let lsBytes = 0;
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key) {
      const val = localStorage.getItem(key) || '';
      lsBytes += (key.length + val.length) * 2;
    }
  }
  lsUsage.value.used = lsBytes;
  lsUsage.value.percent = Math.min((lsBytes / lsUsage.value.total) * 100, 100);

  if (navigator.storage && navigator.storage.estimate) {
    const estimate = await navigator.storage.estimate();
    dbUsage.value.used = estimate.usage || 0;
    dbUsage.value.total = estimate.quota || 0;
    if (dbUsage.value.total > 0) {
      dbUsage.value.percent = Math.min((dbUsage.value.used / dbUsage.value.total) * 100, 100);
    }
  }
};

const handleClearChats = () => {
  if (chat.sessions.length === 0) return;

  if (confirm('Are you sure you want to delete ALL chats? This action cannot be undone.')) {
    const ids = chat.sessions.map(s => s.id);
    ids.forEach(id => chat.deleteSession(id));
    updateStorageStats();
    if (route.name !== 'chat') router.push({ name: 'chat' });
    if (window.innerWidth < 768) ui.closeAll();
  }
};

const handleClearConfig = () => {
  if (confirm('Reset ALL settings? This will wipe your API key, prompts, and UI preferences, then reload the page.')) {
    auth.logout();
  }
};

let statsInterval: ReturnType<typeof setInterval> | null = null;

onMounted(() => {
  updateStorageStats();
  statsInterval = setInterval(updateStorageStats, 5000);
});

onUnmounted(() => {
  if (statsInterval) clearInterval(statsInterval);
});

watch(() => chat.sessions.length, () => {
  updateStorageStats();
});

const handleNewChat = () => {
  chat.createNewChat();
  if (route.name !== 'chat') router.push({ name: 'chat' });
  if (window.innerWidth < 768) ui.closeAll();
};

const handleSessionClick = (sessionId: string) => {
  chat.switchSession(sessionId);
  if (route.name !== 'chat') router.push({ name: 'chat' });
  if (window.innerWidth < 768) ui.closeAll();
};

const handleDeleteClick = (e: Event, id: string) => {
  e.stopPropagation();

  if (confirmingDeleteId.value === id) {
    chat.deleteSession(id);
    confirmingDeleteId.value = null;
    if (deleteTimeout) clearTimeout(deleteTimeout);
    updateStorageStats();
  } else {
    confirmingDeleteId.value = id;
    if (deleteTimeout) clearTimeout(deleteTimeout);
    deleteTimeout = setTimeout(() => {
      confirmingDeleteId.value = null;
    }, 3000);
  }
};
</script>

<template>
  <aside class="sidebar-left">
    <!-- ВЕРХНЯЯ ЧАСТЬ -->
    <div class="top-section">
      <!-- Логотип и кнопка Плюс -->
      <div class="header-actions">
        <div class="logo-wrapper">
          <img src="/favicon.svg" alt="Gemini AI logo">
          <span class="logo-text">Gemini AI</span>
        </div>
        <BaseButton
            class="new-chat-btn"
            @click="handleNewChat"
            title="New Chat (Alt + Q)"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
            <path d="M12 5v14M5 12h14"/>
          </svg>
        </BaseButton>

        <BaseButton
            class="mobile-close-btn"
            @click="ui.toggleLeft"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <line x1="18" y1="6" x2="6" y2="18"></line>
            <line x1="6" y1="6" x2="18" y2="18"></line>
          </svg>
        </BaseButton>
      </div>

      <!-- СПИСОК ЧАТОВ -->
      <nav class="sessions-nav">
        <div class="nav-label">Recent Conversations</div>

        <div class="sessions-scroll-area">
          <div v-if="!chat.sessions || chat.sessions.length === 0" class="empty-nav">
            No chats yet
          </div>

          <div
              v-for="session in chat.sessions"
              :key="session.id"
              class="session-item"
              title="Switch with Alt+W / Alt+S"
              :class="{ 'is-active': chat.currentSessionId === session.id }"
              @click="handleSessionClick(session.id)"
          >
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
              <span class="session-meta">
                {{ session.messageCount || 0 }} msgs • {{ formatBytes(session.sizeBytes || 0, 1) }}
              </span>
            </div>

            <BaseButton
                class="delete-session-btn"
                :class="{ 'confirm-state': confirmingDeleteId === session.id }"
                @click="handleDeleteClick($event, session.id)"
                :title="confirmingDeleteId === session.id ? 'Click again to delete' : 'Delete chat'"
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
      </nav>
    </div>

    <!-- НИЖНЯЯ ЧАСТЬ: ИНФО О ПАМЯТИ -->
    <div class="storage-panel">
      <!-- Database (IndexedDB) -->
      <div class="storage-item">
        <div class="storage-header">
          <span class="storage-label">Database (Chats)</span>
          <div class="storage-actions">
            <span class="storage-value">{{ formatBytes(dbUsage.used) }} / {{ dbUsage.total ? formatBytes(dbUsage.total) : '∞' }}</span>
            <BaseButton
                class="clear-storage-btn"
                @click="handleClearChats"
                :disabled="chat.sessions.length === 0"
                title="Delete all chats"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <polyline points="3 6 5 6 21 6"></polyline>
                <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
              </svg>
            </BaseButton>
          </div>
        </div>
        <div class="progress-bar">
          <div
              class="progress-fill db-fill"
              :style="{ width: `${dbUsage.percent}%` }"
              :class="{ 'warning': dbUsage.percent > 80, 'danger': dbUsage.percent > 95 }"
          ></div>
        </div>
      </div>

      <!-- Local Store (Config) -->
      <div class="storage-item">
        <div class="storage-header">
          <span class="storage-label">Local Store (Config)</span>
          <div class="storage-actions">
            <span class="storage-value">{{ formatBytes(lsUsage.used) }} / 5 MB</span>
            <BaseButton
                class="clear-storage-btn"
                @click="handleClearConfig"
                title="Reset all settings"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <polyline points="3 6 5 6 21 6"></polyline>
                <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
              </svg>
            </BaseButton>
          </div>
        </div>
        <div class="progress-bar">
          <div
              class="progress-fill ls-fill"
              :style="{ width: `${lsUsage.percent}%` }"
              :class="{ 'warning': lsUsage.percent > 80, 'danger': lsUsage.percent > 95 }"
          ></div>
        </div>
      </div>
    </div>
  </aside>
</template>

<style scoped lang="scss">
// Переменные
$bg-main: #171717;
$bg-panel: #1e1e1e;
$border-color: #2a2a2a;
$text-main: #ececec;
$text-muted: #888;
$text-dark: #666;
$text-light: #ddd;

$color-danger: #ff6b6b;
$color-warning: #fb8c00;
$color-error: #e53935;
$color-ls-fill: #ce93d8;

@mixin scrollbar {
  scrollbar-width: thin;
  scrollbar-color: $border-color transparent;

  &::-webkit-scrollbar { width: 4px; }
  &::-webkit-scrollbar-track { background: transparent; }
  &::-webkit-scrollbar-thumb {
    background: $border-color;
    border-radius: 10px;
    &:hover { background: #444; }
  }
}

// Миксин для прозрачных кнопок BaseButton
@mixin icon-btn-override($hover-bg, $hover-color: #fff) {
  background: transparent !important;
  border: none !important;
  color: $text-dark !important;
  padding: 0 !important;
  border-radius: 6px !important;
  display: flex !important;
  align-items: center !important;
  justify-content: center !important;
  transition: all 0.2s ease !important;

  &:hover:not(:disabled) {
    color: $hover-color !important;
    background: $hover-bg !important;
  }

  &:disabled {
    opacity: 0.3 !important;
    cursor: not-allowed !important;
  }
}

.sidebar-left {
  width: 100%;
  background-color: $bg-main;
  border-right: 1px solid $border-color;
  display: flex;
  flex-direction: column;
  height: 100%;
  flex-shrink: 0;
  color: $text-main;
  overflow: hidden;

  .top-section {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-height: 0;
  }

  .header-actions {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 16px;
    margin-bottom: 4px;

    .logo-wrapper {
      display: flex;
      align-items: center;
      gap: 10px;

      img {
        width: 32px;
        height: 32px;
        margin-right: 8px;
      }

      .logo-text {
        font-weight: 700;
        font-size: 1rem;
        letter-spacing: -0.2px;
      }
    }

    .base-button.new-chat-btn {
      width: 34px !important;
      height: 34px !important;
      border-radius: 8px !important;
      background: #252525 !important;
      border: 1px solid #333 !important;
      color: #fff !important;
      padding: 0 !important;
      display: flex !important;
      align-items: center !important;
      justify-content: center !important;

      &:hover {
        background: #333 !important;
        border-color: var(--accent-color) !important;
        color: var(--accent-color) !important;
      }
    }

    .base-button.mobile-close-btn {
      display: none !important;
      width: 34px !important;
      height: 34px !important;
      background: transparent !important;
      border: 1px solid #333 !important;
      border-radius: 8px !important;
      color: $text-muted !important;
      padding: 0 !important;
      align-items: center !important;
      justify-content: center !important;

      &:hover { color: #fff !important; }

      @media (max-width: 768px) {
        display: flex !important;
      }
    }
  }

  .sessions-nav {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-height: 0;

    .nav-label {
      flex-shrink: 0;
      font-size: 0.7rem;
      text-transform: uppercase;
      color: #555;
      font-weight: 800;
      letter-spacing: 0.8px;
      padding: 0 16px 10px;
    }

    .sessions-scroll-area {
      flex: 1;
      overflow-y: auto;
      overflow-x: hidden;
      padding: 0 10px;
      @include scrollbar;

      .empty-nav {
        padding: 20px;
        text-align: center;
        color: #444;
        font-size: 0.85rem;
        font-style: italic;
      }

      .session-item {
        position: relative;
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 10px 12px;
        border-radius: 10px;
        cursor: pointer;
        margin-bottom: 2px;
        transition: background 0.2s;
        border: 1px solid transparent;

        &:hover {
          background: #212121;
          .base-button.delete-session-btn { opacity: 1 !important; }
        }

        &.is-active {
          background: #252525;
          border-color: #333;
          .session-icon { color: var(--accent-color); }
        }

        .session-icon {
          color: #555;
          flex-shrink: 0;
          display: flex;
          align-items: center;
          justify-content: center;
          width: 20px;
        }

        .session-info {
          flex: 1;
          min-width: 0;
          display: flex;
          flex-direction: column;
          padding-right: 28px;

          .session-title {
            font-size: 0.85rem;
            color: $text-light;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
            font-weight: 500;
          }

          .session-meta {
            font-size: 0.7rem;
            color: $text-dark;
            font-family: 'Fira Code', monospace;
          }
        }

        .base-button.delete-session-btn {
          opacity: 0 !important;
          position: absolute !important;
          right: 8px !important;
          top: 50% !important;
          transform: translateY(-50%) !important;
          width: 28px !important;
          height: 28px !important;
          @include icon-btn-override(rgba(255, 255, 255, 0.05), $color-danger);
          z-index: 10 !important;

          &.confirm-state {
            opacity: 1 !important;
            color: $color-danger !important;
            background: rgba(255, 107, 107, 0.15) !important;
            animation: shake 0.3s ease-in-out !important;
          }

          @media (max-width: 768px) {
            opacity: 1 !important;
          }
        }
      }
    }
  }

  // Панель памяти
  .storage-panel {
    flex-shrink: 0;
    padding: 16px;
    background: $bg-panel;
    border-top: 1px solid $border-color;
    display: flex;
    flex-direction: column;
    gap: 12px;

    .storage-item {
      display: flex;
      flex-direction: column;
      gap: 6px;

      .storage-header {
        display: flex;
        justify-content: space-between;
        align-items: center;
        font-size: 0.7rem;

        .storage-label {
          color: $text-muted;
          text-transform: uppercase;
          letter-spacing: 0.5px;
          font-weight: 600;
        }

        .storage-actions {
          display: flex;
          align-items: center;
          gap: 8px;

          .storage-value {
            color: #bbb;
            font-family: 'Fira Code', monospace;
          }

          .base-button.clear-storage-btn {
            width: 24px !important;
            height: 24px !important;
            @include icon-btn-override(rgba(255, 107, 107, 0.1), $color-danger);
          }
        }
      }

      .progress-bar {
        width: 100%;
        height: 6px;
        background: $border-color;
        border-radius: 4px;
        overflow: hidden;

        .progress-fill {
          height: 100%;
          border-radius: 4px;
          transition: width 0.5s ease, background-color 0.3s ease;

          &.db-fill { background-color: var(--accent-color); }
          &.ls-fill { background-color: $color-ls-fill; }
          &.warning { background-color: $color-warning !important; }
          &.danger { background-color: $color-error !important; }
        }
      }
    }
  }
}

// Глобальные анимации
.spinner-mini {
  animation: spin 1s linear infinite;
  transform-origin: center;
}

@keyframes spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}

@keyframes shake {
  0%, 100% { transform: translateY(-50%) translateX(0); }
  25% { transform: translateY(-50%) translateX(-2px); }
  75% { transform: translateY(-50%) translateX(2px); }
}
</style>