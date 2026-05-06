<!-- src/components/layout/SidebarRight.vue -->
<script setup lang="ts">
import { useRouter } from 'vue-router';
import { useConfigStore } from '../../../stores/config';
import { useUIStore } from '../../../stores/ui';

import BaseButton from '../../ui/BaseButton.vue';
import PanelTitleModel from './PanelTitleModel.vue';
import { X, Settings2 } from 'lucide-vue-next';
import PanelGrokSearch from './PanelGrokSearch.vue';
import ThemeSettings from '../header/ThemeSettings.vue';

// Импорт разбитых панелей
import PanelSystemPrompt from './PanelSystemPrompt.vue';
import PanelReasoning from './PanelReasoning.vue';
import PanelCloudSync from './PanelCloudSync.vue';
import PanelBucketUpload from './PanelBucketUpload.vue';
import PanelEnvironment from './PanelEnvironment.vue';
import PanelChatFiles from './PanelChatFiles.vue';
import PanelSubwaySurfers from './PanelSubwaySurfers.vue';

const router = useRouter();
const config = useConfigStore();
const ui = useUIStore();

const createRipple = (e: MouseEvent | TouchEvent) => {
  const target = e.currentTarget as HTMLElement;

  const circle = document.createElement('span');
  const diameter = Math.max(target.clientWidth, target.clientHeight);
  const radius = diameter / 2;

  let clientX = 0, clientY = 0;

  if ('touches' in e && (e as TouchEvent).touches.length > 0) {
    clientX = (e as TouchEvent).touches[0].clientX;
    clientY = (e as TouchEvent).touches[0].clientY;
  } else {
    clientX = (e as MouseEvent).clientX;
    clientY = (e as MouseEvent).clientY;
  }

  const rect = target.getBoundingClientRect();

  circle.style.width = circle.style.height = `${diameter}px`;
  circle.style.left = `${clientX - rect.left - radius}px`;
  circle.style.top = `${clientY - rect.top - radius}px`;
  circle.classList.add('ripple');

  target.appendChild(circle);

  setTimeout(() => {
    circle.remove();
  }, 600);
};
</script>

<template>
  <aside class="sidebar-right">
    <!-- Шапка -->
    <div class="sidebar-header-row">
      <div class="header-main-info">
        <div class="panel-header">Configuration</div>
        <ThemeSettings class="theme-mgmt-trigger" />
      </div>
      
      <BaseButton variant="ghost" size="icon" class="mobile-close-btn" @click="ui.toggleRight">
        <X :size="22" />
      </BaseButton>
    </div>

    <!-- 1. System Prompt -->
    <PanelSystemPrompt />

    <!-- 2. Proxies & MCP -->
    <div class="settings-group account-management-group">
      <label class="group-label">Proxy & MCP Settings</label>
      <BaseButton variant="secondary" size="md" @click="router.push({ name: 'cookies' })" style="justify-content: space-between; width: 100%; margin-bottom: 0.5rem;">
        <div style="display: flex; align-items: center; gap: 0.5rem;">
          <Settings2 :size="16" />
          Manage Cookie Accounts
        </div>
      </BaseButton>
      <BaseButton variant="secondary" size="md" @click="router.push({ name: 'mcp' })" style="justify-content: space-between; width: 100%;">
        <div style="display: flex; align-items: center; gap: 0.5rem;">
          <Settings2 :size="16" />
          Manage MCP Servers
        </div>
      </BaseButton>
    </div>

    <!-- 3. Chat Files & Bucket Upload -->
    <PanelChatFiles />

    <!-- 4. Cloud Sync & Share -->
    <PanelCloudSync />

    <!-- Bucket Upload -->
    <PanelBucketUpload />

    <!-- 5. Grok AI -->
    <PanelGrokSearch />

    <!-- 6. Reasoning (Thinking Process) -->
    <PanelReasoning />

    <!-- Subway Surfers -->
    <PanelSubwaySurfers />

    <PanelTitleModel />

    <!-- 7. Environment -->
    <PanelEnvironment />

  </aside>
</template>

<style scoped lang="scss">
.sidebar-right {
  width: 100%;
  height: 100%;
  background: var(--color-sidebar);
  border-left: 0.0625rem solid var(--color-border);
  padding: 1.5rem 1.25rem;
  display: flex;
  flex-direction: column;
  gap: 1.75rem;
  overflow-y: auto;

  /* Скрываем скроллбар для эстетики, но оставляем скролл */
  scrollbar-width: none;
  &::-webkit-scrollbar { display: none; }
}

.sidebar-header-row { display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.25rem; }
.header-main-info { display: flex; align-items: center; gap: 0.75rem; }
.panel-header { font-size: 0.7rem; font-weight: 700; color: var(--color-text-muted); text-transform: uppercase; letter-spacing: 0.125rem; }

.theme-mgmt-trigger {
  :deep(.settings-trigger) {
    width: 1.75rem !important;
    height: 1.75rem !important;
    padding: 0 !important;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: var(--radius-md) !important;
  }
}

.mobile-close-btn { display: none; @media (max-width: 48rem) { display: flex; } }
.settings-group { display: flex; flex-direction: column; }
.account-management-group {
  :deep(.base-button) {
    background: var(--color-card) !important;
    border: 0.0625rem solid rgba(var(--color-text-muted-rgb, 120, 120, 120), 0.3) !important;
    &:hover {
      background: var(--color-background) !important;
      border-color: var(--color-text-muted) !important;
    }
  }
}
.group-label { font-size: 0.8rem; color: var(--color-text-muted); font-weight: 600; margin-bottom: 0.5rem; }
.card-box { 
  background: var(--color-card); 
  border: 0.0625rem solid rgba(var(--color-text-muted-rgb, 120, 120, 120), 0.3); 
  padding: 1rem; 
  border-radius: var(--radius-xl); 
}
.row-between { display: flex; align-items: center; justify-content: space-between; }
</style>