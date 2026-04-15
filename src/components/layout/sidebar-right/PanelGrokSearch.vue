<!-- src/components/layout/sidebar-right/PanelGrokSearch.vue -->
<script setup lang="ts">
import { useConfigStore } from '../../../stores/config';
import BaseSwitch from '../../ui/BaseSwitch.vue';
import BaseDropdown from '../../ui/BaseDropdown.vue';
import { Search } from 'lucide-vue-next';

const config = useConfigStore();

const grokModels = [
  { value: 'grok-3-auto', label: 'grok-3-auto', description: 'Auto-select (Default)' },
  { value: 'grok-3-fast', label: 'grok-3-fast', description: 'Fast responses' },
  { value: 'grok-4', label: 'grok-4', description: 'Expert mode' },
  { value: 'grok-4-mini-thinking-tahoe', label: 'grok-4-mini-thinking', description: 'Chain of thought' }
];
</script>

<template>
  <div class="settings-group">
    <label class="group-label">Grok AI</label>
    <div class="card-box">

      <div class="row-between">
        <div class="tool-info">
          <Search class="tool-icon" :size="18" />
          <div class="tool-text">
            <span class="tool-title">Enable Grok Search</span>
            <span class="tool-desc">Pre-process via xAI</span>
          </div>
        </div>
        <BaseSwitch v-model="config.useGrokSearch" size="md" />
      </div>

      <div v-if="config.useGrokSearch" class="grok-model-select">
        <label class="sub-label">Grok Model</label>
        <BaseDropdown v-model="config.grokModel" :options="grokModels" />
      </div>

    </div>
  </div>
</template>

<style scoped lang="scss">
/* Базовые стили, идентичные SidebarRight.vue */
.settings-group {
  display: flex;
  flex-direction: column;
  position: relative;
  z-index: 10;
}

.group-label {
  font-size: 0.8rem;
  color: #888;
  font-weight: 600;
  margin-bottom: 8px;
}

.card-box {
  background: #1e1e1e;
  border: 1px solid #2a2a2a;
  padding: 16px;
  border-radius: 12px;
}

.row-between {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.tool-info {
  display: flex;
  align-items: center;
  gap: 12px;
}

.tool-icon {
  color: var(--accent-color, #3498db);
  flex-shrink: 0;
}

.tool-text {
  display: flex;
  flex-direction: column;
}

.tool-title {
  font-size: 0.85rem;
  color: #fff;
  font-weight: 500;
}

.tool-desc {
  font-size: 0.7rem;
  color: #888;
  margin: 0;
}

/* Специфичные стили для выпадающего списка Grok */
.grok-model-select {
  margin-top: 16px;
  padding-top: 16px;
  border-top: 1px solid #2a2a2a;
  animation: slideDownFade 0.3s ease-out forwards;
}

.sub-label {
  display: block;
  font-size: 0.75rem;
  color: #888;
  margin-bottom: 8px;
}

/* Плавное появление списка при включении тумблера */
@keyframes slideDownFade {
  from {
    opacity: 0;
    transform: translateY(-8px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}
</style>