<script setup lang="ts">
import { useUIStore } from '../../../stores/ui';
import { useChatStore } from '../../../stores/chat';
import { useAuthStore } from '../../../stores/auth';
import { useSessionStore } from '../../../stores/sessions'; // <--- Добавили прямое подключение

import BaseButton from '../../ui/BaseButton.vue';
import BaseSwitch from '../../ui/BaseSwitch.vue';
import BaseSpinner from '../../ui/BaseSpinner.vue';
import { Cloud, RefreshCw } from 'lucide-vue-next';

import HeaderTitle from './HeaderTitle.vue';
import HeaderTokenCounter from './HeaderTokenCounter.vue';
import HeaderExportMenu from './HeaderExportMenu.vue';

const ui = useUIStore();
const chat = useChatStore();
const auth = useAuthStore();
const sessionStore = useSessionStore(); // <--- Инициализировали
</script>

<template>
  <header 
      class="chat-header"
      :class="{ 
          'contrast-light': ui.isGlassmorphismEnabled && ui.isBackgroundLight === true,
          'contrast-dark': ui.isGlassmorphismEnabled && ui.isBackgroundLight === false,
          'no-transition': ui.isDraggingLeft || ui.isDraggingRight
      }"
      :style="{
          left: ui.isLeftSidebarOpen && !ui.isReadMode ? `${ui.leftSidebarWidth}px` : '0px',
          right: ui.isRightSidebarOpen ? `${ui.rightSidebarWidth}px` : '0px'
      }"
  >
    <div class="header-left">
      <BaseButton class="toggle-sidebar-btn" @click="ui.toggleLeft" title="Toggle Sidebar">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path v-if="ui.isLeftSidebarOpen" d="M19 12H5M12 19l-7-7 7-7"/>
          <path v-else d="M3 12h18M3 6h18M3 18h18"/>
        </svg>
      </BaseButton>

      <HeaderTitle />
      <HeaderTokenCounter />
    </div>

    <div class="header-right">
      <div v-if="chat.isGenerating" class="typing-indicator mobile-hide">Thinking...</div>

      <!-- Блок синхронизации с Google Drive -->
      <div v-if="auth.googleToken && chat.currentSession" class="header-sync-toggle">

        <button
            v-if="chat.currentSession.driveFileId"
            class="sync-icon-btn pull-btn"
            :disabled="sessionStore.pullingSessions[chat.currentSessionId!]"
            @click="sessionStore.pullSessionFromDrive(chat.currentSessionId!)"
            title="Pull latest changes for this chat from Drive"
        >
          <RefreshCw
              :size="16"
              :class="{ 'active-sync-spinner': sessionStore.pullingSessions[chat.currentSessionId!] }"
          />
        </button>

        <div v-if="chat.currentSession.driveFileId && !chat.currentSession.cloudSync" class="sync-divider"></div>

        <!-- КНОПКА РУЧНОГО СОХРАНЕНИЯ (КЛИКАБЕЛЬНОЕ ОБЛАКО) -->
        <!-- Запрашиваем статус напрямую у sessionStore -->
        <button
            v-if="!chat.currentSession.cloudSync"
            class="sync-icon-btn"
            :disabled="sessionStore.isSessionSaving(chat.currentSessionId)"
            @click="sessionStore.forceSyncToDrive(chat.currentSessionId!)"
            title="Save to Drive now (Ctrl+S)"
        >
          <BaseSpinner
              v-if="sessionStore.isSessionSaving(chat.currentSessionId)"
              size="sm"
              class="active-sync-spinner"
          />
          <Cloud
              v-else
              :size="18"
              :class="{ 'synced-icon': chat.currentSession.isCloudSynced }"
          />
        </button>

        <div v-if="!chat.currentSession.cloudSync || chat.currentSession.driveFileId" class="sync-divider"></div>

        <BaseSwitch
            :model-value="chat.currentSession.cloudSync || false"
            @update:model-value="val => sessionStore.setCloudSync(chat.currentSessionId!, val)"
            size="sm"
            title="Toggle Auto-sync"
        />
      </div>

      <HeaderExportMenu />

      <BaseButton class="toggle-sidebar-btn" @click="ui.toggleRight" title="Toggle Settings">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path v-if="ui.isRightSidebarOpen" d="M5 12h14M12 5l7 7-7 7"/>
          <path v-else d="M19 12H5M12 19l-7-7 7-7"/>
        </svg>
      </BaseButton>
    </div>
  </header>
</template>

<style scoped lang="scss">
.chat-header {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: var(--header-height); min-height: var(--header-height); display: flex; align-items: center; justify-content: space-between; padding: 0 1rem; background-color: color-mix(in srgb, var(--color-header) 65%, transparent); backdrop-filter: blur(16px); -webkit-backdrop-filter: blur(16px); border-bottom: 0.0625rem solid var(--color-border); z-index: var(--z-header);
  transition: left 0.3s cubic-bezier(0.25, 0.8, 0.25, 1), right 0.3s cubic-bezier(0.25, 0.8, 0.25, 1), background-color 0.2s ease;

  &.no-transition {
    transition: none !important;
  }

  @media (max-width: 48rem) {
    left: 0 !important;
    right: 0 !important;
  }
}

.header-left { display: flex; align-items: center; gap: 0.75rem; flex: 1; min-width: 0; padding-right: 1rem; }
.header-right { display: flex; align-items: center; gap: 0.75rem; flex-shrink: 0; }

.toggle-sidebar-btn { background: transparent !important; border: none !important; color: var(--color-text-muted) !important; padding: 0.5rem !important; border-radius: 0.5rem !important; width: auto; height: auto; &:hover { background: var(--color-background-soft) !important; color: var(--color-text-primary) !important; } }
.typing-indicator { font-size: 0.8rem; color: var(--color-text-muted); font-style: italic; white-space: nowrap; }

.header-sync-toggle {
  display: flex; align-items: center; gap: 0.375rem; 
  background: var(--color-background); 
  padding: 0.25rem 0.5rem 0.25rem 0.25rem; 
  border-radius: 0.5rem; 
  border: 0.0625rem solid rgba(var(--color-text-muted-rgb, 120, 120, 120), 0.3);
  &:hover { background: var(--color-background-soft); border-color: var(--color-text-muted); }
}

.sync-icon-btn {
  display: flex; align-items: center; justify-content: center; width: 1.625rem; height: 1.625rem; 
  background: transparent; 
  border: none; 
  padding: 0; border-radius: var(--radius-md); cursor: pointer; transition: all var(--transition-normal);
  &:hover:not(:disabled) { 
    background: var(--color-background-mute); 
    border-color: var(--accent-color);
    svg { color: var(--color-text-primary); } 
    .synced-icon { color: var(--color-success); } 
  }
  &:disabled { cursor: default; }
  .active-sync-spinner { color: var(--accent-color); width: 0.875rem; height: 0.875rem; animation: spin 1s linear infinite; }
  svg { color: var(--color-text-muted); transition: color 0.3s; &.synced-icon { color: var(--color-success); } }
}

.sync-divider { width: 0.0625rem; height: 0.875rem; background: rgba(var(--accent-rgb), 0.1); margin: 0 0.125rem; }

@keyframes spin {
  100% { transform: rotate(360deg); }
}

.mobile-hide { @media (max-width: 37.5rem) { display: none !important; } }

/* --- ЖЕСТКИЙ АДАПТИВ ДЛЯ МОБИЛОК --- */
@media (max-width: 37.5rem) {
  /* Убираем лишние боковые отступы у самой шапки */
  .chat-header { padding: 0 0.375rem; }

  /* Прижимаем элементы левой и правой части друг к другу */
  .header-left { gap: 0.25rem; padding-right: 0.25rem; }
  .header-right { gap: 0.25rem; }

  /* Уменьшаем невидимые отступы у прозрачных кнопок (меню, настройки, экспорт) */
  .toggle-sidebar-btn { padding: 0.25rem !important; }

  /* Уменьшаем блок синхронизации пропорционально на 15% */
  .header-sync-toggle {
    transform: scale(0.85);
    transform-origin: center right;
    margin: 0 -0.25rem; /* Компенсируем сдвиг от скейла */
  }
}
</style>