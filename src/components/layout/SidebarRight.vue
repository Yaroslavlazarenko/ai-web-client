<script setup lang="ts">
import { computed } from 'vue';
import { useRouter } from 'vue-router';
import { useAuthStore } from '../../stores/auth';
import { useConfigStore } from '../../stores/config';
import { useUIStore } from '../../stores/ui';
import {getModelCapabilities} from "../../utils/modelUtils";

const router = useRouter();
const auth = useAuthStore();
const config = useConfigStore();
const ui = useUIStore();


const modelCaps = computed(() => getModelCapabilities(config.selectedModelId));

// Вспомогательная логика для слайдера бюджета (для моделей типа budget)

function goToCookies() {
  router.push({ name: 'cookies' });
}

// Проверяем поколение модели для отображения правильных настроек мышления
const isGemini3 = computed(() => config.selectedModelId?.includes('gemini-3'));
const isGemini25 = computed(() => config.selectedModelId?.includes('gemini-2.5'));
const supportsThinking = computed(() => isGemini3.value || isGemini25.value);

// Вспомогательная логика для слайдера бюджета (Gemini 2.5)
const isDynamicBudget = computed({
  get: () => config.thinkingBudget === -1,
  set: (val) => { if (val) config.thinkingBudget = -1; else config.thinkingBudget = 1024; }
});

</script>

<template>
  <aside class="sidebar-right">
    <div class="sidebar-header-row">
      <div class="panel-header">Configuration</div>

      <button class="mobile-close-btn" @click="ui.toggleRight">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <line x1="18" y1="6" x2="6" y2="18"></line>
          <line x1="6" y1="6" x2="18" y2="18"></line>
        </svg>
      </button>
    </div>

    <!-- 1. Системные инструкции (Контекст) -->
    <div class="settings-group">
      <label>System Instructions</label>
      <textarea
          v-model="config.systemPrompt"
          class="system-input"
          placeholder="e.g. You are a helpful assistant that speaks only in JSON..."
          rows="5"
      ></textarea>
      <p class="field-hint">Defines how the model should behave.</p>
    </div>

    <!-- НОВОЕ: 2. Настройки мышления (Reasoning) -->
    <div class="settings-group" v-if="modelCaps.supportsThinking">
      <label>Reasoning (Thinking Process)</label>

      <div class="tool-card reasoning-card">

        <!-- UI для моделей v3+ (Уровни) -->
        <div v-if="modelCaps.thinkingType === 'level'" class="reasoning-controls">
          <p class="tool-desc mb-2">Controls the depth of thought for next-gen models.</p>
          <select v-model="config.thinkingLevel" class="styled-select">
            <option value="minimal">Minimal (Fastest)</option>
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High (Dynamic, Default)</option>
          </select>
        </div>

        <!-- UI для моделей v2.5 (Бюджет токенов) -->
        <div v-else-if="modelCaps.thinkingType === 'budget'" class="reasoning-controls">
          <p class="tool-desc mb-2">Token budget for internal reasoning.</p>

          <label class="checkbox-label mb-2">
            <input type="checkbox" v-model="isDynamicBudget" class="custom-checkbox">
            Dynamic (Auto budget)
          </label>

          <div class="range-wrapper" :class="{ 'is-disabled': isDynamicBudget }">
            <input
                type="range"
                min="0"
                max="24576"
                step="512"
                v-model.number="config.thinkingBudget"
                :disabled="isDynamicBudget"
            >
            <div class="range-labels">
              <span>0 (Off)</span>
              <span>{{ isDynamicBudget ? 'Auto' : config.thinkingBudget + ' tkns' }}</span>
              <span>Max</span>
            </div>
          </div>
        </div>

      </div>
    </div>

    <!-- 3. Tools (Google Search) -->
    <div class="settings-group">
      <label>Tools</label>
      <div class="tool-card">
        <div class="tool-info">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="tool-icon">
            <circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/>
          </svg>
          <div class="tool-text">
            <span class="tool-title">Google Search Grounding</span>
            <span class="tool-desc">Allow AI to search the web</span>
          </div>
        </div>
        <label class="switch">
          <input type="checkbox" v-model="config.useGoogleSearch">
          <span class="slider"></span>
        </label>
      </div>
    </div>

    <!-- 4. Настройки прокси -->
    <div class="settings-group">
      <label>Proxy Settings</label>
      <button class="nav-btn" @click="goToCookies">
        <span class="btn-text">Manage Cookie Accounts</span>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M9 18l6-6-6-6"/>
        </svg>
      </button>
    </div>

    <!-- 5. Инфо об окружении -->
    <div class="settings-group bottom-group">
      <label>Environment</label>
      <div class="env-card">
        <div class="env-row">
          <span class="label">API Status</span>
          <span class="status-badge" :class="{ active: auth.apiKey }">
               {{ auth.apiKey ? 'Authorized' : 'Missing' }}
          </span>
        </div>

        <div class="env-row">
          <span class="label">Provider</span>
          <span class="val-text">Google AI Studio</span>
        </div>

        <div class="env-row">
          <span class="label">Endpoint</span>
          <span class="url-text" :title="auth.baseUrl">
            {{ auth.baseUrl.replace('https://', '') }}
          </span>
        </div>

        <div class="env-row logout-row" v-if="auth.apiKey">
          <button class="reset-btn" @click="auth.logout">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M18.36 6.64a9 9 0 1 1-12.73 0M12 2v10"/>
            </svg>
            Reset API Credentials
          </button>
        </div>
      </div>
    </div>
  </aside>
</template>

<style scoped>
/* (Предыдущие стили оставляем как были) */
.sidebar-header-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 4px;
}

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
  flex-shrink: 0;
}

.panel-header {
  font-size: 0.7rem;
  font-weight: 700;
  color: #444;
  text-transform: uppercase;
  letter-spacing: 2px;
}

.mobile-close-btn {
  display: none;
  background: transparent;
  border: none;
  color: #888;
  cursor: pointer;
  padding: 4px;
}

@media (max-width: 768px) {
  .mobile-close-btn { display: block; }
}

.settings-group {
  display: flex;
  flex-direction: column;
}

.settings-group label {
  font-size: 0.8rem;
  color: #888;
  font-weight: 600;
  margin-bottom: 8px;
}

.system-input {
  background: #252525;
  border: 1px solid #333;
  border-radius: 10px;
  color: #ddd;
  padding: 12px;
  font-size: 0.85rem;
  resize: vertical;
  min-height: 80px;
  font-family: inherit;
  line-height: 1.5;
  outline: none;
  transition: border-color 0.2s;
}

.system-input:focus {
  border-color: var(--accent-color);
  background: #1a1a1a;
  box-shadow: 0 0 0 3px rgba(var(--accent-rgb), 0.1);
}

.field-hint {
  font-size: 0.7rem;
  color: #555;
  margin: 6px 0 0 0;
}

/* --- СТИЛИ ДЛЯ НОВОГО БЛОКА МЫШЛЕНИЯ --- */
.reasoning-card {
  flex-direction: column;
  align-items: flex-start !important;
  gap: 12px;
}

.reasoning-controls {
  width: 100%;
}

.mb-2 { margin-bottom: 8px; }

.styled-select {
  width: 100%;
  background: #1a1a1a;
  border: 1px solid #444;
  color: #ececec;
  padding: 8px 12px;
  border-radius: 8px;
  font-size: 0.85rem;
  outline: none;
  cursor: pointer;
  appearance: none; /* Убираем стандартную стрелочку */
  background-image: url("data:image/svg+xml;charset=US-ASCII,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22292.4%22%20height%3D%22292.4%22%3E%3Cpath%20fill%3D%22%23888888%22%20d%3D%22M287%2069.4a17.6%2017.6%200%200%200-13-5.4H18.4c-5%200-9.3%201.8-12.9%205.4A17.6%2017.6%200%200%200%200%2082.2c0%205%201.8%209.3%205.4%2012.9l128%20127.9c3.6%203.6%207.8%205.4%2012.8%205.4s9.2-1.8%2012.8-5.4L287%2095c3.5-3.5%205.4-7.8%205.4-12.8%200-5-1.9-9.2-5.5-12.8z%22%2F%3E%3C%2Fsvg%3E");
  background-repeat: no-repeat;
  background-position: right 12px top 50%;
  background-size: 10px auto;
}

.styled-select:focus {
  border-color: var(--accent-color);
}

.checkbox-label {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 0.85rem !important;
  color: #ccc !important;
  cursor: pointer;
  text-transform: none !important;
}

.custom-checkbox {
  accent-color: var(--accent-color);
  width: 16px;
  height: 16px;
}

.range-wrapper {
  display: flex;
  flex-direction: column;
  gap: 4px;
  opacity: 1;
  transition: opacity 0.2s;
}

.range-wrapper.is-disabled {
  opacity: 0.4;
  pointer-events: none;
}

.range-wrapper input[type=range] {
  width: 100%;
  accent-color: var(--accent-color);
  cursor: pointer;
}

.range-labels {
  display: flex;
  justify-content: space-between;
  font-size: 0.7rem;
  color: #666;
  font-family: 'Fira Code', monospace;
}

/* --- ОСТАЛЬНЫЕ СТИЛИ --- */

.nav-btn {
  width: 100%;
  background: #252525;
  color: #ccc;
  border: 1px solid #333;
  padding: 12px;
  border-radius: 10px;
  cursor: pointer;
  font-size: 0.85rem;
  display: flex;
  justify-content: space-between;
  align-items: center;
  transition: all 0.2s;
}

.nav-btn:hover {
  background: #2a2a2a;
  border-color: #555;
  color: #fff;
}

.env-card {
  background: #1e1e1e;
  border-radius: 14px;
  padding: 16px;
  border: 1px solid #2a2a2a;
}

.env-row {
  display: flex;
  justify-content: space-between;
  font-size: 0.75rem;
  padding: 10px 0;
  border-bottom: 1px solid #252525;
}

.env-row:last-child { border-bottom: none; }
.env-row .label { color: #555; }
.val-text { color: #aaa; }

.status-badge { color: #ff6b6b; font-weight: 700; }
.status-badge.active { color: #4caf50; }

.url-text {
  color: #444;
  max-width: 130px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.logout-row {
  padding-top: 14px;
  justify-content: center;
}

.reset-btn {
  background: transparent;
  border: 1px solid #333;
  color: #666;
  font-size: 0.75rem;
  padding: 8px 16px;
  border-radius: 8px;
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 8px;
  transition: all 0.2s;
}

.reset-btn:hover {
  border-color: rgba(255, 107, 107, 0.3);
  color: #ff6b6b;
  background: rgba(255, 107, 107, 0.1);
}

.bottom-group { margin-top: auto; }

.tool-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  background: #252525;
  border: 1px solid #333;
  padding: 12px;
  border-radius: 10px;
  transition: border-color 0.2s;
}
.tool-card:hover { border-color: #555; }
.tool-info { display: flex; align-items: center; gap: 12px; }
.tool-icon { color: var(--accent-color); flex-shrink: 0; }
.tool-text { display: flex; flex-direction: column; }
.tool-title { font-size: 0.85rem; color: #fff; font-weight: 500; }
.tool-desc { font-size: 0.7rem; color: #888; }

.switch {
  position: relative;
  display: inline-block;
  width: 36px;
  height: 20px;
  flex-shrink: 0;
}
.switch input { opacity: 0; width: 0; height: 0; }
.slider {
  position: absolute; cursor: pointer;
  top: 0; left: 0; right: 0; bottom: 0;
  background-color: #444; transition: .3s; border-radius: 20px;
}
.slider:before {
  position: absolute; content: "";
  height: 14px; width: 14px; left: 3px; bottom: 3px;
  background-color: white; transition: .3s; border-radius: 50%;
}
input:checked + .slider { background-color: var(--accent-color); }
input:checked + .slider:before { transform: translateX(16px); }
</style>