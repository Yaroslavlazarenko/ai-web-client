<!-- src/components/layout/SidebarRight.vue -->
<script setup lang="ts">
import { useRouter } from 'vue-router';
import { useConfigStore } from '../../../stores/config';
import { useUIStore } from '../../../stores/ui';

import BaseButton from '../../ui/BaseButton.vue';
import BaseSwitch from '../../ui/BaseSwitch.vue';
import PanelTitleModel from './PanelTitleModel.vue';
import { X, Globe, Settings2 } from 'lucide-vue-next';

// Импорт разбитых панелей
import PanelSystemPrompt from './PanelSystemPrompt.vue';
import PanelReasoning from './PanelReasoning.vue';
import PanelCloudSync from './PanelCloudSync.vue';
import PanelEnvironment from './PanelEnvironment.vue';

const router = useRouter();
const config = useConfigStore();
const ui = useUIStore();
</script>

<template>
  <aside class="sidebar-right">
    <!-- Шапка -->
    <div class="sidebar-header-row">
      <div class="panel-header">Configuration</div>
      <BaseButton variant="ghost" size="icon" class="mobile-close-btn" @click="ui.toggleRight">
        <X :size="20" />
      </BaseButton>
    </div>

    <!-- 1. System Prompt -->
    <PanelSystemPrompt />

    <PanelTitleModel />

    <!-- 2. Reasoning (Thinking Process) -->
    <PanelReasoning />

    <!-- 3. Tools (Слишком мелкий блок, чтобы выносить в отдельный файл) -->
    <div class="settings-group">
      <label class="group-label">Tools</label>
      <div class="card-box row-between">
        <div class="tool-info">
          <Globe class="tool-icon" :size="18" />
          <div class="tool-text">
            <span class="tool-title">Google Search</span>
            <span class="tool-desc">Allow AI to search the web</span>
          </div>
        </div>
        <BaseSwitch v-model="config.useGoogleSearch" size="md" />
      </div>
    </div>

    <!-- 4. Proxies -->
    <div class="settings-group">
      <label class="group-label">Proxy Settings</label>
      <div style="display: flex; flex-direction: column; gap: 8px;">
        <BaseButton variant="secondary" size="md" @click="router.push({ name: 'cookies' })" style="justify-content: space-between; width: 100%;">
          <div style="display: flex; align-items: center; gap: 8px;">
            <Settings2 :size="16" /> Manage Cookie Accounts
          </div>
        </BaseButton>
        <BaseButton variant="ghost" size="md" @click="router.push({ name: 'metrics' })" style="justify-content: space-between; width: 100%;">
          <div style="display: flex; align-items: center; gap: 8px;">
            <Activity :size="16" /> View Telemetry
          </div>
        </BaseButton>
      </div>
    </div>

    <!-- 5. Cloud Sync -->
    <PanelCloudSync />

    <!-- 6. Environment -->
    <PanelEnvironment />

  </aside>
</template>

<style scoped lang="scss">
.sidebar-right {
  width: 100%;
  height: 100%;
  background: #171717;
  border-left: 1px solid #2a2a2a;
  padding: 24px 20px;
  display: flex;
  flex-direction: column;
  gap: 28px;
  overflow-y: auto;

  /* Скрываем скроллбар для эстетики, но оставляем скролл */
  scrollbar-width: none;
  &::-webkit-scrollbar { display: none; }
}

.sidebar-header-row { display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px; }
.panel-header { font-size: 0.7rem; font-weight: 700; color: #444; text-transform: uppercase; letter-spacing: 2px; }
.mobile-close-btn { display: none; @media (max-width: 768px) { display: flex; } }

.settings-group { display: flex; flex-direction: column; }
.group-label { font-size: 0.8rem; color: #888; font-weight: 600; margin-bottom: 8px; }
.card-box { background: #1e1e1e; border: 1px solid #2a2a2a; padding: 16px; border-radius: 12px; }
.row-between { display: flex; align-items: center; justify-content: space-between; }

.tool-info { display: flex; align-items: center; gap: 12px; }
.tool-icon { color: var(--accent-color); flex-shrink: 0; }
.tool-text { display: flex; flex-direction: column; }
.tool-title { font-size: 0.85rem; color: #fff; font-weight: 500; }
.tool-desc { font-size: 0.7rem; color: #888; margin: 0; }
</style>