<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { useAuthStore } from '../../stores/auth';
import { useConfigStore } from '../../stores/config';
import { useUIStore } from '../../stores/ui';
// ИМПОРТИРУЕМ НОВУЮ ФУНКЦИЮ
import { getModelCapabilities, getAllowedThinkingLevels } from "../../utils/modelUtils";
import {useSessionStore} from "../../stores/sessions";

const router = useRouter();
const auth = useAuthStore();
const config = useConfigStore();
const ui = useUIStore();
const sessionStore = useSessionStore();

// --- ИСПОЛЬЗУЕМ ВЫНЕСЕННУЮ ЛОГИКУ ---
const availableThinkingLevels = computed(() => {
  return getAllowedThinkingLevels(config.selectedModelId);
});

// АВТО-СБРОС: Если выбранный уровень недоступен для текущей модели -> сбрасываем на High
watch(() => config.selectedModelId, () => {
  const validValues = availableThinkingLevels.value.map(l => l.value);
  // @ts-ignore
  if (!validValues.includes(config.thinkingLevel)) {
    config.thinkingLevel = 'high';
  }
});
// -------------------------------------

const isLevelMenuOpen = ref(false);
const levelMenuRef = ref<HTMLElement | null>(null);

const toggleLevelMenu = () => {
  isLevelMenuOpen.value = !isLevelMenuOpen.value;
};

const selectLevel = (val: string) => {
  config.thinkingLevel = val as any;
  isLevelMenuOpen.value = false;
};

const handleOutsideClick = (e: MouseEvent) => {
  if (levelMenuRef.value && !levelMenuRef.value.contains(e.target as Node)) {
    isLevelMenuOpen.value = false;
  }
};

onMounted(() => document.addEventListener('click', handleOutsideClick));
onUnmounted(() => document.removeEventListener('click', handleOutsideClick));

const modelCaps = computed(() => getModelCapabilities(config.selectedModelId));

function goToCookies() {
  router.push({ name: 'cookies' });
}

// Вспомогательная логика для слайдера бюджета (Gemini 2.5)
const isDynamicBudget = computed({
  get: () => config.thinkingBudget === -1,
  set: (val) => { if (val) config.thinkingBudget = -1; else config.thinkingBudget = 1024; }
});
</script>

<template>
  <aside class="sidebar-right">
    <!-- ... (Верхняя часть без изменений) ... -->
    <div class="sidebar-header-row">
      <div class="panel-header">Configuration</div>
      <button class="mobile-close-btn" @click="ui.toggleRight">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <line x1="18" y1="6" x2="6" y2="18"></line>
          <line x1="6" y1="6" x2="18" y2="18"></line>
        </svg>
      </button>
    </div>

    <!-- 1. System Prompt -->
    <div class="settings-group">
      <label>System Instructions</label>
      <textarea
          v-model="config.systemPrompt"
          class="system-input"
          placeholder="e.g. You are a helpful assistant..."
          rows="5"
      ></textarea>
      <p class="field-hint">Defines how the model should behave.</p>
    </div>

    <!-- 2. Thinking settings -->
    <div class="settings-group" v-if="modelCaps.supportsThinking">
      <label>Reasoning (Thinking Process)</label>

      <div class="tool-card reasoning-card">

        <!-- UI для моделей v3+ (Levels) -->
        <div v-if="modelCaps.thinkingType === 'level'" class="reasoning-controls">
          <p class="tool-desc mb-2">
            Controls depth of thought for <b>{{ config.selectedModelId.split('/').pop() }}</b>.
          </p>

          <div class="custom-dropdown" ref="levelMenuRef">
            <button class="dropdown-trigger" :class="{'is-active': isLevelMenuOpen}" @click="toggleLevelMenu">
              <span>
                {{ availableThinkingLevels.find(l => l.value === config.thinkingLevel)?.label || 'High (Default)' }}
              </span>
              <svg class="chevron" :class="{'is-rotated': isLevelMenuOpen}" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <polyline points="6 9 12 15 18 9"></polyline>
              </svg>
            </button>

            <Transition name="dropdown-fade">
              <div v-if="isLevelMenuOpen" class="dropdown-list">
                <button
                    v-for="lvl in availableThinkingLevels"
                    :key="lvl.value"
                    class="dropdown-item"
                    :class="{ 'is-selected': config.thinkingLevel === lvl.value }"
                    @click="selectLevel(lvl.value)"
                >
                  {{ lvl.label }}
                </button>
              </div>
            </Transition>
          </div>
        </div>

        <!-- UI для моделей v2.5 (Budget) -->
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

    <!-- ... (Остальной код без изменений) ... -->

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

    <div class="settings-group">
      <label>Proxy Settings</label>
      <button class="nav-btn" @click="goToCookies">
        <span class="btn-text">Manage Cookie Accounts</span>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M9 18l6-6-6-6"/>
        </svg>
      </button>
    </div>

    <div class="settings-group">
      <label>Cloud Sync & Share</label>
      <div class="env-card" style="padding: 12px;">
        <div v-if="!auth.googleToken" style="display: flex; flex-direction: column; gap: 8px;">
          <p class="tool-desc" style="margin: 0;">Connect Google Drive to backup chats and create shareable links.</p>
          <button class="nav-btn" @click="auth.loginWithGoogle()" :disabled="auth.isGoogleSyncing" style="justify-content: center; background: var(--accent-color); color: #fff; border: none;">
            <span v-if="auth.isGoogleSyncing">Connecting...</span>
            <span v-else style="display: flex; align-items: center; gap: 8px;">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21.54 20.28L12 3.66a2 2 0 0 0-3.46 0L2.5 13.9c-.83 1.45.22 3.3 1.89 3.3h15.11c1.67 0 2.72-1.85 1.89-3.3v0z"/><path d="M12 10v4"/><path d="M12 18h.01"/></svg>
              Connect Google Drive
            </span>
          </button>
        </div>

        <div v-else style="display: flex; flex-direction: column; gap: 8px;">
          <div style="display: flex; justify-content: space-between; align-items: center;">

            <span v-if="sessionStore.isCloudSyncing" style="font-size: 0.85rem; color: var(--accent-color); font-weight: bold; display: flex; align-items: center; gap: 6px;">
              <svg class="spinner-mini" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>
              Syncing chats...
            </span>
            <span v-else style="font-size: 0.85rem; color: #4caf50; font-weight: bold; display: flex; align-items: center; gap: 6px;">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"></polyline></svg>
              Drive Connected
            </span>

            <button @click="auth.logoutGoogle()" style="background: transparent; border: none; color: #ff6b6b; cursor: pointer; font-size: 0.75rem;">Disconnect</button>
          </div>

          <p class="tool-desc" style="margin: 0; font-size: 0.7rem;">
            Signed in as: <strong style="color: #aaa;">{{ auth.googleEmail || 'Loading...' }}</strong>
          </p>

          <!-- НОВОЕ: ВЫБОР РЕЖИМА СИНХРОНИЗАЦИИ -->
          <div style="margin-top: 8px; border-top: 1px solid #333; padding-top: 12px;">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
              <span class="tool-title" style="font-size: 0.8rem; color: #ccc;">Default Sync Mode</span>
              <select v-model="config.cloudSyncMode" class="styled-select" style="width: auto; padding: 4px 28px 4px 10px; font-size: 0.75rem;">
                <option value="auto">Auto Save</option>
                <option value="manual">Manual</option>
              </select>
            </div>
            <p class="tool-desc" style="margin: 0; font-size: 0.7rem;">
              {{ config.cloudSyncMode === 'auto' ? 'New chats automatically sync to Drive.' : 'Use the floppy icon in chat to save manually.' }}
            </p>
          </div>

        </div>
      </div>
    </div>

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

.custom-dropdown {
  position: relative;
  width: 100%;
}

.dropdown-trigger {
  width: 100%;
  background: #252525;
  border: 1px solid #333;
  color: #ddd;
  padding: 10px 14px;
  border-radius: 10px;
  font-size: 0.85rem;
  text-align: left;
  display: flex;
  justify-content: space-between;
  align-items: center;
  cursor: pointer;
  transition: all 0.2s ease;
}

.dropdown-trigger:hover {
  background: #2a2a2a;
  border-color: #555;
}

.dropdown-trigger.is-active {
  background: #1a1a1a;
  border-color: var(--accent-color);
  box-shadow: 0 0 0 3px rgba(var(--accent-rgb), 0.15);
}

.chevron {
  transition: transform 0.3s ease;
  color: #888;
}

.chevron.is-rotated {
  transform: rotate(180deg);
}

.dropdown-list {
  position: absolute;
  top: calc(100% + 4px);
  left: 0;
  right: 0;
  background: #1e1e1e;
  border: 1px solid #333;
  border-radius: 10px;
  box-shadow: 0 10px 25px rgba(0,0,0,0.5);
  z-index: 100;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  padding: 4px;
}

.dropdown-item {
  background: transparent;
  border: none;
  color: #ccc;
  padding: 10px 12px;
  text-align: left;
  font-size: 0.85rem;
  border-radius: 6px;
  cursor: pointer;
  transition: all 0.2s ease;
  margin-bottom: 2px;
}

.dropdown-item:last-child {
  margin-bottom: 0;
}

.dropdown-item:hover {
  background: #2a2a2a;
  color: #fff;
}

.dropdown-item.is-selected {
  background: rgba(var(--accent-rgb), 0.15);
  color: var(--accent-color);
  font-weight: 500;
}

/* Анимация появления списка */
.dropdown-fade-enter-active, .dropdown-fade-leave-active {
  transition: all 0.2s cubic-bezier(0.25, 0.8, 0.25, 1);
}
.dropdown-fade-enter-from, .dropdown-fade-leave-to {
  opacity: 0;
  transform: translateY(-10px);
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
  background-color: #252525;
  border: 1px solid #333;
  color: #ddd;
  padding: 10px 14px;
  border-radius: 10px;
  font-size: 0.85rem;
  font-family: inherit;
  outline: none;
  cursor: pointer;
  appearance: none;
  /* Красивая кастомная иконка стрелочки (Lucide Chevron) */
  background-image: url("data:image/svg+xml;charset=US-ASCII,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%2224%22%20height%3D%2224%22%20viewBox%3D%220%200%2024%2024%22%20fill%3D%22none%22%20stroke%3D%22%23aaaaaa%22%20stroke-width%3D%222%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%3E%3Cpolyline%20points%3D%226%209%2012%2015%2018%209%22%3E%3C%2Fpolyline%3E%3C%2Fsvg%3E");
  background-repeat: no-repeat;
  background-position: right 10px center;
  background-size: 16px;
  transition: all 0.2s ease;
}

.styled-select:focus {
  border-color: var(--accent-color);
  background-color: #1a1a1a;
  box-shadow: 0 0 0 3px rgba(var(--accent-rgb), 0.15);
}

.styled-select:hover {
  border-color: #555;
  background-color: #2a2a2a;
}

.styled-select option {
  background-color: #1e1e1e;
  color: #ececec;
  padding: 8px;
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
  gap: 8px;
  opacity: 1;
  transition: opacity 0.2s;
  width: 100%;
}

.range-wrapper.is-disabled {
  opacity: 0.4;
  pointer-events: none;
}


.range-wrapper input[type=range] {
  -webkit-appearance: none;
  width: 100%;
  background: transparent;
  margin: 6px 0; /* Отступы для тени ползунка */
}

.range-wrapper input[type=range]:focus {
  outline: none;
}

.range-wrapper input[type=range]::-webkit-slider-runnable-track {
  width: 100%;
  height: 6px;
  cursor: pointer;
  background: #333;
  border-radius: 4px;
  transition: background 0.2s ease;
}

.range-wrapper:hover input[type=range]::-webkit-slider-runnable-track {
  background: #444; /* Подсветка при наведении */
}

.range-wrapper input[type=range]::-webkit-slider-thumb {
  height: 16px;
  width: 16px;
  border-radius: 50%;
  background: var(--accent-color);
  cursor: pointer;
  -webkit-appearance: none;
  margin-top: -5px; /* Выравнивание: (Высота_полосы 6px - Высота_кружка 16px) / 2 */
  box-shadow: 0 2px 5px rgba(0, 0, 0, 0.5);
  transition: transform 0.15s ease, box-shadow 0.15s ease;
}

.range-wrapper input[type=range]::-webkit-slider-thumb:hover {
  transform: scale(1.2);
  box-shadow: 0 0 12px rgba(var(--accent-rgb), 0.6);
}

.range-wrapper input[type=range]:active::-webkit-slider-thumb {
  transform: scale(1.1);
  background: #fff;
}

/* 3. Полоса (Track) для Firefox */
.range-wrapper input[type=range]::-moz-range-track {
  width: 100%;
  height: 6px;
  cursor: pointer;
  background: #333;
  border-radius: 4px;
  transition: background 0.2s ease;
}

.range-wrapper:hover input[type=range]::-moz-range-track {
  background: #444;
}

/* 4. Кружок (Thumb) для Firefox */
.range-wrapper input[type=range]::-moz-range-thumb {
  height: 16px;
  width: 16px;
  border-radius: 50%;
  background: var(--accent-color);
  cursor: pointer;
  border: none; /* Убираем рамку FF по умолчанию */
  box-shadow: 0 2px 5px rgba(0, 0, 0, 0.5);
  transition: transform 0.15s ease, box-shadow 0.15s ease;
}

.range-wrapper input[type=range]::-moz-range-thumb:hover {
  transform: scale(1.2);
  box-shadow: 0 0 12px rgba(var(--accent-rgb), 0.6);
}

.range-wrapper input[type=range]:active::-moz-range-thumb {
  transform: scale(1.1);
  background: #fff;
}

.range-labels {
  display: flex;
  justify-content: space-between;
  font-size: 0.7rem;
  color: #666;
  font-family: 'Fira Code', monospace;
  padding: 0 2px;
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

.spinner-mini {
  animation: spin 1s linear infinite;
  transform-origin: center; /* Важно для SVG, чтобы крутилась ровно по центру */
}

@keyframes spin {
  from {
    transform: rotate(0deg);
  }
  to {
    transform: rotate(360deg);
  }
}
</style>