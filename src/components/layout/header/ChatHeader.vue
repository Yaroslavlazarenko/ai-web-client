<script setup lang="ts">
import { useUIStore } from '../../../stores/ui';
import { useChatStore } from '../../../stores/chat';
import { useAuthStore } from '../../../stores/auth';

import BaseButton from '../../ui/BaseButton.vue';
import BaseSwitch from '../../ui/BaseSwitch.vue';
import { Cloud } from 'lucide-vue-next';

import HeaderTitle from './HeaderTitle.vue';
import HeaderTokenCounter from './HeaderTokenCounter.vue';
import HeaderExportMenu from './HeaderExportMenu.vue';

const ui = useUIStore();
const chat = useChatStore();
const auth = useAuthStore();
</script>

<template>
  <header class="chat-header">
    <!-- ЛЕВАЯ ЧАСТЬ -->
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

    <!-- ПРАВАЯ ЧАСТЬ -->
    <div class="header-right">
      <div v-if="chat.isGenerating" class="typing-indicator mobile-hide">Thinking...</div>

      <!-- Блок синхронизации с Google Drive -->
      <div v-if="auth.googleToken && chat.currentSession" class="header-sync-toggle" :title="chat.currentSession.cloudSync ? 'Auto-syncing to Drive' : 'Sync paused'">
        <Cloud
            :size="18"
            :class="{ 'synced-icon': chat.currentSession.cloudSync }"
        />
        <BaseSwitch
            :model-value="chat.currentSession.cloudSync || false"
            @update:model-value="val => chat.setCloudSync(chat.currentSessionId!, val)"
            size="sm"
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
  height: 60px; min-height: 60px; display: flex; align-items: center; justify-content: space-between; padding: 0 16px; background-color: rgba(33, 33, 33, 0.8); backdrop-filter: blur(10px); border-bottom: 1px solid #333; z-index: 10;
  @media (max-width: 600px) { padding: 0 10px; }
  @media print { display: none !important; }
}
.header-left { display: flex; align-items: center; gap: 12px; flex: 1; min-width: 0; padding-right: 16px; }
.header-right { display: flex; align-items: center; gap: 12px; flex-shrink: 0; }

.toggle-sidebar-btn { background: transparent !important; border: none !important; color: #888 !important; padding: 8px !important; border-radius: 8px !important; width: auto; height: auto; &:hover { background: rgba(255, 255, 255, 0.05) !important; color: #fff !important; } }
.typing-indicator { font-size: 0.8rem; color: #888; font-style: italic; white-space: nowrap; }

.header-sync-toggle {
  display: flex; align-items: center; gap: 8px; background: rgba(255, 255, 255, 0.03); padding: 4px 8px; border-radius: 8px; border: 1px solid rgba(255, 255, 255, 0.08);
  &:hover { background: rgba(255, 255, 255, 0.08); }
  svg {
    color: #888; transition: color 0.3s;
    &.synced-icon { color: #4caf50; }
  }
}
.mobile-hide { @media (max-width: 600px) { display: none !important; } }
</style>