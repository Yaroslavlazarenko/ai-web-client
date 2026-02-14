<script setup lang="ts">
import ModelSelector from './ModelSelector.vue';
import type { GeminiModel } from '../types/chat';

/**
 * Пропсы для правой панели
 */
defineProps<{
  models: GeminiModel[];
  selectedModel: string;
  isLoading: boolean;
  baseUrl: string;
  apiKey: string;
}>();

defineEmits<{
  (e: 'update:selectedModel', value: string): void
}>();
</script>

<template>
  <aside class="sidebar-right">
    <div class="panel-header">Configuration</div>

    <div class="settings-group">
      <div class="group-title">
        <label>Selected Model</label>
        <span class="count-badge">{{ models.length }}</span>
      </div>
      <ModelSelector
          :modelValue="selectedModel"
          @update:modelValue="$emit('update:selectedModel', $event)"
          :models="models"
          :is-loading="isLoading"
      />
    </div>

    <div class="settings-group">
      <label>System Environment</label>
      <div class="env-card">
        <div class="env-row">
          <span class="label">API Status</span>
          <span class="status-badge" :class="{ active: apiKey }">
            {{ apiKey ? 'Authorized' : 'Missing' }}
          </span>
        </div>
        <div class="env-row">
          <span class="label">Base URL</span>
          <span class="url-text" :title="baseUrl">{{ baseUrl.replace('https://', '') }}</span>
        </div>
        <div class="env-row">
          <span class="label">SDK Version</span>
          <span class="val">@google/genai 2025</span>
        </div>
      </div>
    </div>
  </aside>
</template>

<style scoped>
.sidebar-right {
  width: 320px;
  background: #171717;
  border-left: 1px solid #2a2a2a;
  padding: 24px 20px;
  display: flex;
  flex-direction: column;
  gap: 32px;
  overflow-y: auto;
  flex-shrink: 0;
}

.panel-header {
  font-size: 0.7rem;
  font-weight: 700;
  color: #444;
  text-transform: uppercase;
  letter-spacing: 2px;
}

.settings-group {
  display: flex;
  flex-direction: column;
}

.group-title {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 12px;
}

.settings-group label {
  font-size: 0.8rem;
  color: #888;
  font-weight: 600;
}

.count-badge {
  background: #252525;
  color: #666;
  font-size: 0.7rem;
  padding: 2px 6px;
  border-radius: 4px;
}

.env-card {
  background: #1e1e1e;
  border-radius: 12px;
  padding: 16px;
  border: 1px solid #2a2a2a;
}

.env-row {
  display: flex;
  justify-content: space-between;
  font-size: 0.75rem;
  padding: 8px 0;
  border-bottom: 1px solid #252525;
}

.env-row:last-child { border-bottom: none; }

.env-row .label { color: #555; }
.env-row .val { color: #888; }

.status-badge { color: #ff6b6b; font-weight: bold; }
.status-badge.active { color: #4caf50; }

.url-text {
  color: #555;
  max-width: 140px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>