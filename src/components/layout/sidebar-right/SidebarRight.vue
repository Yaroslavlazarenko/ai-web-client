<!-- src/components/layout/SidebarRight.vue -->
<script setup lang="ts">
import { useRouter } from 'vue-router';
import { useConfigStore } from '../../../stores/config';
import { useUIStore } from '../../../stores/ui';

import BaseButton from '../../ui/BaseButton.vue';
import PanelTitleModel from './PanelTitleModel.vue';
import { X, Settings2 } from 'lucide-vue-next';
import PanelGrokSearch from './PanelGrokSearch.vue';

// Импорт разбитых панелей
import PanelSystemPrompt from './PanelSystemPrompt.vue';
import PanelReasoning from './PanelReasoning.vue';
import PanelFileStorage from './PanelFileStorage.vue';
import PanelCloudSync from './PanelCloudSync.vue';
import PanelEnvironment from './PanelEnvironment.vue';
import PanelChatFiles from './PanelChatFiles.vue';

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
      <div class="panel-header">Configuration</div>
      <BaseButton variant="ghost" size="icon" class="mobile-close-btn" @click="ui.toggleRight">
        <X :size="22" />
      </BaseButton>
    </div>

    <!-- 1. System Prompt -->
    <PanelSystemPrompt />

    <!-- Chat Files Button -->
    <PanelChatFiles />

    <!-- 4. Proxies -->
    <div class="settings-group">
      <label class="group-label">Proxy Settings</label>
      <BaseButton variant="secondary" size="md" @click="router.push({ name: 'cookies' })" style="justify-content: space-between; width: 100%;">
        <div style="display: flex; align-items: center; gap: 0.5rem;">
          <Settings2 :size="16" />
          Manage Cookie Accounts
        </div>
      </BaseButton>
    </div>

    <PanelGrokSearch />

    <!-- 2. Reasoning (Thinking Process) -->
    <PanelReasoning />

    <PanelTitleModel />

    <PanelFileStorage />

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
  border-left: 0.0625rem solid #2a2a2a;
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
.panel-header { font-size: 0.7rem; font-weight: 700; color: #444; text-transform: uppercase; letter-spacing: 0.125rem; }
.mobile-close-btn { display: none; @media (max-width: 48rem) { display: flex; } }
.settings-group { display: flex; flex-direction: column; }
.group-label { font-size: 0.8rem; color: #888; font-weight: 600; margin-bottom: 0.5rem; }
.card-box { background: #1e1e1e; border: 0.0625rem solid #2a2a2a; padding: 1rem; border-radius: 0.75rem; }
.row-between { display: flex; align-items: center; justify-content: space-between; }
</style>