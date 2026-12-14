<!-- src/components/layout/SidebarRight.vue -->
<script setup lang="ts">
/**
 * SidebarRight — the right-hand "Configuration" sidebar. Splits settings across Main and
 * Extra tabs, composing the individual Panel* components (system prompt, chat files,
 * accounts, MCP, providers, reasoning, cloud sync, environment, etc.) plus ThemeSettings.
 * Pure container/layout; each panel owns its own state via the relevant stores.
 */
import { ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { useConfigStore } from '../../../stores/config';
import { useUIStore } from '../../../stores/ui';

import BaseButton from '../../ui/BaseButton.vue';
import PanelTitleModel from './PanelTitleModel.vue';
import { X, Snowflake } from 'lucide-vue-next';
import PanelMcpServers from './PanelMcpServers.vue';
import ThemeSettings from '../header/ThemeSettings.vue';
import PanelSnow from './PanelSnow.vue';

// Import of the split-out panels
import PanelSystemPrompt from './PanelSystemPrompt.vue';
import PanelReasoning from './PanelReasoning.vue';
import PanelChatFiles from './PanelChatFiles.vue';
import PanelSubwaySurfers from './PanelSubwaySurfers.vue';
import PanelToolsServer from './PanelToolsServer.vue';
import PanelCustomProviders from './PanelCustomProviders.vue';
import PanelSkills from './PanelSkills.vue';

const router = useRouter();
const config = useConfigStore();
const ui = useUIStore();

const activeTab = ref<'main' | 'extra'>('main');

// Spawn a material-style ripple at the pointer position on the clicked element.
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
    <div class="sidebar-right-inner">
      <!-- Header -->
      <div class="sidebar-header-row">
        <div class="header-main-info">
          <div class="panel-header">Configuration</div>
        </div>
        
        <BaseButton variant="ghost" size="icon" class="mobile-close-btn" @click="ui.toggleRight">
          <X :size="22" />
        </BaseButton>
      </div>

      <!-- Tabs -->
      <div class="nav-tabs">
        <button :class="{ active: activeTab === 'main' }" @click="activeTab = 'main'">Main</button>
        <button :class="{ active: activeTab === 'extra' }" @click="activeTab = 'extra'">Extra</button>
      </div>

      <div v-show="activeTab === 'main'" class="tab-content">
        <!-- 1. System Prompt -->
        <PanelSystemPrompt />

        <!-- 2. Chat Files -->
        <PanelChatFiles />

        <!-- 3. MCP Servers -->
        <PanelMcpServers />

        <!-- 5. Subway Surfers -->
        <PanelSubwaySurfers />
      </div>

      <div v-show="activeTab === 'extra'" class="tab-content">
        <!-- Theme & UI -->
        <div class="settings-group">
          <label class="group-label">Appearance</label>
          <div class="appearance-row">
            <ThemeSettings class="appearance-theme-btn" />
            <BaseButton
              variant="secondary"
              size="icon"
              class="snow-toggle-btn"
              :class="{ active: ui.isSnowEnabled }"
              :title="ui.isSnowEnabled ? 'Turn off snow' : 'Turn on snow'"
              :aria-pressed="ui.isSnowEnabled"
              @click="ui.isSnowEnabled = !ui.isSnowEnabled"
            >
              <Snowflake :size="17" class="snow-icon" />
            </BaseButton>
          </div>
          <PanelSnow v-if="ui.isSnowEnabled" />
        </div>

        <!-- Custom Providers -->
        <PanelCustomProviders />

        <!-- Skills -->
        <PanelSkills />

        <!-- Main Model Reasoning -->
        <PanelReasoning />

        <PanelTitleModel />

        <!-- Tools Server (Backend URL, API Key, Google Drive) -->
        <PanelToolsServer />
      </div>
    </div>
  </aside>
</template>

<style scoped lang="scss">
.sidebar-right {
  width: 100%;
  height: 100%;
  background: transparent;
  border-left: none;
  padding: 1.5rem 1.25rem;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
  overscroll-behavior-y: contain;

  /* Hide the scrollbar for aesthetics, but keep scrolling */
  scrollbar-width: none;
  &::-webkit-scrollbar { display: none; }
}

.sidebar-right-inner {
  display: flex;
  flex-direction: column;
  gap: 1.75rem;
  width: 100%;
}

.tab-content {
  display: flex;
  flex-direction: column;
  gap: 1.75rem;
}

.sidebar-header-row { display: flex; justify-content: space-between; align-items: center; }
.header-main-info { display: flex; align-items: center; gap: 0.75rem; }
.panel-header { font-size: 0.7rem; font-weight: 700; color: var(--color-text-muted); text-transform: uppercase; letter-spacing: 0.125rem; }

.nav-tabs {
  display: flex; gap: 0.5rem; margin-top: -0.75rem;
  button {
    background: none; border: 0.0625rem solid transparent; color: var(--color-text-muted); font-size: 0.75rem; text-transform: uppercase; font-weight: 800; letter-spacing: 0.0313rem; cursor: pointer; padding: 0.25rem 0.5rem; border-radius: var(--radius-md); transition: all var(--transition-normal);
    &.active {
      color: var(--color-text-primary);
      background: var(--color-active-item-bg);
      border-color: var(--color-border);
    }
    &:hover:not(.active) { color: var(--color-text-primary); background: var(--color-background-soft); border-color: var(--color-border); }
  }
}

.tab-content {
  display: flex;
  flex-direction: column;
  gap: 1.75rem;
}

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
.appearance-row {
  display: flex;
  align-items: stretch;
  gap: 0.5rem;
}
.appearance-theme-btn {
  flex: 1;
  min-width: 0;
}
.snow-toggle-btn {
  flex-shrink: 0;
  width: 2.625rem;
  padding: 0 !important;
  color: var(--color-text-secondary) !important;
  background: var(--color-card) !important;
  border: 0.0625rem solid rgba(var(--color-text-muted-rgb, 120, 120, 120), 0.3) !important;

  &:hover {
    background: var(--color-background) !important;
    border-color: var(--color-text-muted) !important;
    color: var(--color-text-primary) !important;
  }

  &.active {
    color: var(--accent-color) !important;
    background: rgba(var(--accent-rgb), 0.12) !important;
    border-color: var(--accent-color) !important;

    .snow-icon {
      animation: snow-spin 12s linear infinite;
    }
  }
}
@keyframes snow-spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}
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