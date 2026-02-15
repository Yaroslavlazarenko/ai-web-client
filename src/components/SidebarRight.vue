<script setup lang="ts">
import { useRouter } from 'vue-router';
import { useAuthStore } from '../stores/auth';
import { useConfigStore } from '../stores/config';
import { useUIStore } from '../stores/ui';
import ModelSelector from './ModelSelector.vue';

const router = useRouter();

// Подключаем сторы
const auth = useAuthStore();
const config = useConfigStore();
const ui = useUIStore();

function goToCookies() {
  router.push({ name: 'cookies' });
}

/**
 * Ручное обновление списка моделей
 */
const handleRefreshModels = async () => {
  await config.refreshModels(true);
};

</script>

<template>
  <aside class="sidebar-right">
    <div class="sidebar-header-row">
      <div class="panel-header">Configuration</div>

      <!-- 3. КНОПКА ЗАКРЫТИЯ -->
      <button class="mobile-close-btn" @click="ui.toggleRight">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <line x1="18" y1="6" x2="6" y2="18"></line>
          <line x1="6" y1="6" x2="18" y2="18"></line>
        </svg>
      </button>
    </div>
    <div class="panel-header">Configuration</div>

    <!-- 1. Выбор модели и обновление -->
    <div class="settings-group">
      <div class="group-title">
        <label>Selected Model</label>
        <div class="actions">
          <button
              class="icon-refresh-btn"
              @click="handleRefreshModels"
              :disabled="config.isLoading || !auth.apiKey"
              title="Refresh models list"
          >
            <svg :class="{ 'spinning': config.isLoading }" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M23 4v6h-6M1 20v-6h6M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>
            </svg>
          </button>
          <span class="count-badge">{{ config.models.length }}</span>
        </div>
      </div>

      <ModelSelector
          v-model="config.selectedModelId"
          :models="config.models"
          :is-loading="config.isLoading"
      />
    </div>

    <!-- 2. Системные инструкции (Контекст) -->
    <!-- Примечание: предполагается, что вы добавили свойство systemPrompt в configStore или chatStore -->
    <div class="settings-group">
      <label>System Instructions</label>
      <textarea
          v-model="config.systemPrompt"
          class="system-input"
          placeholder="e.g. You are a helpful assistant that speaks only in JSON..."
          rows="4"
      ></textarea>
      <p class="field-hint">Defines how the model should behave.</p>
    </div>

    <!-- 3. Настройки прокси -->
    <div class="settings-group">
      <label>Proxy Settings</label>
      <button class="nav-btn" @click="goToCookies">
        <span class="btn-text">Manage Cookie Accounts</span>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M9 18l6-6-6-6"/>
        </svg>
      </button>
    </div>

    <!-- 4. Инфо об окружении -->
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
  width: 100%; /* БЫЛО: 320px */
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
  display: none; /* Скрыто на ПК */
  background: transparent;
  border: none;
  color: #888;
  cursor: pointer;
  padding: 4px;
}

@media (max-width: 768px) {
  .mobile-close-btn {
    display: block; /* Показываем на мобильном */
  }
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

.actions {
  display: flex;
  align-items: center;
  gap: 8px;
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
  resize: none;
  font-family: inherit;
  line-height: 1.4;
  outline: none;
  transition: border-color 0.2s;
}

.system-input:focus {
  border-color: #4facfe;
}

.field-hint {
  font-size: 0.7rem;
  color: #444;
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
  border-color: #444;
  color: #fff;
}

.icon-refresh-btn {
  background: none;
  border: none;
  color: #444;
  cursor: pointer;
  padding: 0;
  display: flex;
  transition: color 0.2s;
}

.icon-refresh-btn:hover:not(:disabled) {
  color: #4facfe;
}

.spinning {
  animation: spin 1s linear infinite;
}

@keyframes spin { to { transform: rotate(360deg); } }

.count-badge {
  background: #252525;
  color: #666;
  font-size: 0.7rem;
  padding: 2px 8px;
  border-radius: 12px;
  border: 1px solid #333;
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

.status-badge {
  color: #ff6b6b;
  font-weight: 700;
}

.status-badge.active {
  color: #4caf50;
}

.url-text {
  color: #444;
  max-width: 130px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* Кнопка сброса */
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
  border-color: rgba(255, 107, 107, 0.2);
  color: #ff6b6b;
  background: rgba(255, 107, 107, 0.05);
}

.bottom-group {
  margin-top: auto; /* Прижимает блок окружения к низу, если контента мало */
}
</style>