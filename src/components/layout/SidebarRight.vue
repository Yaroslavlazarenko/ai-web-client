<script setup lang="ts">
import { useRouter } from 'vue-router';
import { useAuthStore } from '../../stores/auth';
import { useConfigStore } from '../../stores/config';
import { useUIStore } from '../../stores/ui';

const router = useRouter();
const auth = useAuthStore();
const config = useConfigStore();
const ui = useUIStore();

function goToCookies() {
  router.push({ name: 'cookies' });
}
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

    <!-- 2. Настройки прокси -->
    <div class="settings-group">
      <label>Proxy Settings</label>
      <button class="nav-btn" @click="goToCookies">
        <span class="btn-text">Manage Cookie Accounts</span>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M9 18l6-6-6-6"/>
        </svg>
      </button>
    </div>

    <!-- Новое: Tools (Google Search) -->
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

    <!-- 3. Инфо об окружении -->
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

/* Системный ввод */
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

/* Кнопки */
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

/* Карточка окружения */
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

.bottom-group {
  margin-top: auto;
}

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