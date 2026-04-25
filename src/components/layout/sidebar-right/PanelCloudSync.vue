=== ./components/layout/sidebar-right/PanelCloudSync.vue ===
<!-- src/components/layout/sidebar-right/PanelCloudSync.vue -->
<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import { useAuthStore } from '../../../stores/auth';
import { useConfigStore } from '../../../stores/config';
import { useSessionStore } from '../../../stores/sessions';

import BaseButton from '../../ui/BaseButton.vue';
import BaseBadge from '../../ui/BaseBadge.vue';
import BaseSpinner from '../../ui/BaseSpinner.vue';
import BaseDropdown from '../../ui/BaseDropdown.vue';

// Добавили Unplug для кнопки отключения
import { Cloud, CheckCircle2, MonitorDown, RefreshCw, Eye, EyeOff, Unplug } from 'lucide-vue-next';

const auth = useAuthStore();
const config = useConfigStore();
const sessionStore = useSessionStore();

const syncModeOptions =[
  { value: 'auto', label: 'Auto Save', description: 'Automatically syncs to Drive' },
  { value: 'manual', label: 'Manual', description: 'Save manually via toggle' }
];

// Скрытие/Отображение Email (По умолчанию скрыто для трансляций)
const isEmailVisible = ref(localStorage.getItem('gemini_email_visible') === 'true');

watch(isEmailVisible, (val) => {
  localStorage.setItem('gemini_email_visible', String(val));
});

const displayedEmail = computed(() => {
  const email = auth.googleEmail;
  if (!email) return 'Loading...';
  if (isEmailVisible.value) return email;

  const parts = email.split('@');
  if (parts.length === 2) {
    // Оставляем только первую букву, остальное скрываем
    return `${parts[0][0]}••••••@${parts[1]}`;
  }
  return '••••••••••••';
});
</script>

<template>
  <div class="settings-group">
    <label class="group-label">Cloud Sync & Share</label>

    <div class="card-box">
      <!-- СОСТОЯНИЕ: НЕ ПОДКЛЮЧЕН (Google Drive) -->
      <template v-if="!auth.googleToken">
        <div class="empty-drive-state">
          <div class="icon-stack">
            <MonitorDown :size="24" class="icon back" />
            <Cloud :size="28" class="icon front" />
          </div>
          <p class="tool-desc">
            Connect Google Drive to automatically backup chats and create shareable links.
          </p>

          <button
              class="google-connect-btn"
              :class="{ 'is-loading': auth.isGoogleSyncing }"
              :disabled="auth.isGoogleSyncing"
              @click="auth.loginWithGoogle()"
          >
            <BaseSpinner v-if="auth.isGoogleSyncing" size="sm" color="#fff" />
            <template v-else>
              <svg class="drive-logo" viewBox="0 0 87.3 78" xmlns="http://www.w3.org/2000/svg">
                <path d="m6.6 66.85 3.85 6.65c.8 1.4 1.95 2.5 3.3 3.3l13.75-23.8h-27.5c0 1.55.4 3.1 1.2 4.5z" fill="#0066da"/>
                <path d="m43.65 25-13.75-23.8c-1.35.8-2.5 1.9-3.3 3.3l-25.4 44a9.06 9.06 0 0 0 -1.2 4.5h27.5z" fill="#00ac47"/>
                <path d="m73.55 76.8c1.35-.8 2.5-1.9 3.3-3.3l1.6-2.75 7.65-13.25c.8-1.4 1.2-2.95 1.2-4.5h-27.502l5.852 11.5z" fill="#ea4335"/>
                <path d="m43.65 25 13.75-23.8c-1.35-.8-2.9-1.2-4.5-1.2h-18.5c-1.6 0-3.15.45-4.5 1.2z" fill="#00832d"/>
                <path d="m59.8 53h-32.3l-13.75 23.8c1.35.8 2.9 1.2 4.5 1.2h50.8c1.6 0 3.15-.45 4.5-1.2z" fill="#2684fc"/>
                <path d="m73.4 26.5-12.7-22c-.8-1.4-1.95-2.5-3.3-3.3l-13.75 23.8 16.15 27h27.45c0-1.55-.4-3.1-1.2-4.5z" fill="#ffba00"/>
              </svg>
              <span>Connect Drive</span>
            </template>
          </button>
        </div>
      </template>

      <!-- СОСТОЯНИЕ: ПОДКЛЮЧЕН (Google Drive) -->
      <template v-else>
        <div class="row-between mb-2">

          <!-- Статичный бейдж (всегда зеленый) -->
          <BaseBadge variant="success" size="sm" class="drive-badge">
            <template #icon>
              <CheckCircle2 :size="14" />
            </template>
            Drive Connected
          </BaseBadge>

          <BaseButton
              variant="ghost"
              size="sm"
              class="disconnect-btn"
              @click="auth.logoutGoogle()"
          >
            <Unplug :size="14" />
            Disconnect
          </BaseButton>
        </div>

        <div class="account-info">

          <div class="email-wrapper">
            <div class="email-text" :title="isEmailVisible ? auth.googleEmail : 'Hidden'">
              {{ displayedEmail }}
            </div>
            <button class="visibility-btn" @click="isEmailVisible = !isEmailVisible" title="Toggle email visibility">
              <Eye v-if="!isEmailVisible" :size="14" />
              <EyeOff v-else :size="14" />
            </button>
          </div>

          <!-- Единственная крутилка: крутится при скачивании чатов или при фоновом обновлении токена -->
          <button
              class="sync-now-btn"
              title="Pull latest chats from Google Drive"
              :disabled="sessionStore.isCloudSyncing || auth.isGoogleSyncing"
              @click="sessionStore.syncAllFromDrive()"
          >
            <RefreshCw
                :size="16"
                :class="{ 'spinning': sessionStore.isCloudSyncing || auth.isGoogleSyncing }"
            />
          </button>
        </div>

        <div class="sync-settings">
          <label class="sub-label">Default Sync Mode</label>
          <BaseDropdown v-model="config.cloudSyncMode" :options="syncModeOptions" />
        </div>
      </template>
    </div>
  </div>
</template>

<style scoped lang="scss">
@keyframes spin {
  100% { transform: rotate(360deg); }
}

.settings-group {
  display: flex;
  flex-direction: column;
}

.group-label {
  font-size: 0.8rem;
  color: #888;
  font-weight: 600;
  margin-bottom: 0.5rem;
}

.card-box {
  background: #1e1e1e;
  border: 0.0625rem solid #2a2a2a;
  padding: 1rem;
  border-radius: var(--radius-xl);
}

/* --- СОСТОЯНИЕ: НЕ ПОДКЛЮЧЕН --- */
.empty-drive-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  padding: 0.625rem 0;

  .icon-stack {
    position: relative;
    width: 3rem;
    height: 3rem;
    margin-bottom: 0.75rem;
    color: #555;

    .icon { position: absolute; }
    .back { bottom: 0; left: 0; opacity: 0.5; }
    .front { top: 0; right: 0; color: #888; }
  }

  .tool-desc {
    font-size: 0.75rem;
    color: #888;
    line-height: 1.4;
    margin: 0 0 1rem 0;
  }
}

.google-connect-btn {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.625rem;
  background: linear-gradient(135deg, #1e1e1e 0%, #2a2a2a 100%);
  border: 0.0625rem solid #444;
  color: #fff;
  padding: 0.75rem 1rem;
  border-radius: var(--radius-lg);
  font-family: inherit;
  font-size: 0.9rem;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.3s cubic-bezier(0.25, 0.8, 0.25, 1);
  box-shadow: 0 0.25rem 0.75rem rgba(0, 0, 0, 0.2);
  position: relative;
  overflow: hidden;

  &::before {
    content: '';
    position: absolute;
    inset: 0;
    background: radial-gradient(circle at center, rgba(38, 132, 252, 0.15) 0%, transparent 70%);
    opacity: 0;
    transition: opacity 0.3s;
  }

  .drive-logo { width: 1.25rem; height: 1.25rem; z-index: 1; }
  span { z-index: 1; letter-spacing: 0.0187rem; }

  &:hover:not(:disabled) {
    border-color: #555;
    transform: translateY(-0.125rem);
    box-shadow: 0 0.5rem 1.25rem rgba(0, 0, 0, 0.3);
    &::before { opacity: 1; }
  }

  &:active:not(:disabled) {
    transform: translateY(0);
    box-shadow: 0 0.25rem 0.625rem rgba(0, 0, 0, 0.2);
  }

  &.is-loading {
    background: #252525;
    color: #888;
    border-color: #333;
    cursor: wait;
  }
}

/* --- СОСТОЯНИЕ: ПОДКЛЮЧЕН --- */
.row-between {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap; /* Разрешаем перенос элементов */
  gap: 0.5rem; /* Добавляем отступ при переносе */
}

.mb-2 {
  margin-bottom: 0.75rem;
}

.drive-badge {
  background: rgba(15, 157, 88, 0.15) !important;
  color: #0f9d58 !important;
  border-color: rgba(15, 157, 88, 0.3) !important;
  white-space: nowrap; /* Запрещаем перенос текста внутри бейджа */
}

/* Обновленная кнопка отключения с рамкой и фоном */
.disconnect-btn {
  display: flex;
  align-items: center;
  gap: 0.375rem;
  background: rgba(255, 107, 107, 0.08) !important;
  color: #ff6b6b !important;
  border: 0.0625rem solid rgba(255, 107, 107, 0.2) !important;
  white-space: nowrap;
  padding: 0.25rem 0.625rem !important;
  border-radius: var(--radius-md);
  transition: all var(--transition-normal);

  &:hover {
    background: rgba(255, 107, 107, 0.15) !important;
    border-color: rgba(255, 107, 107, 0.4) !important;
  }
}

.account-info {
  display: flex;
  align-items: center;
  gap: 0.625rem;
  background: #171717;
  padding: 0.625rem 0.875rem;
  border-radius: 0.5rem;
  border: 0.0625rem solid #2a2a2a;
  margin-bottom: 1rem;

  .email-wrapper {
    display: flex;
    align-items: center;
    gap: 0.375rem;
    overflow: hidden;
    flex: 1;

    .email-text {
      font-size: 0.85rem;
      color: #ccc;
      font-weight: 500;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .visibility-btn {
      background: none;
      border: none;
      padding: 0.25rem;
      cursor: pointer;
      color: #888;
      display: flex;
      align-items: center;
      justify-content: center;
      border-radius: var(--radius-sm);
      transition: all var(--transition-normal);
      flex-shrink: 0;

      &:hover {
        color: #fff;
        background: rgba(255, 255, 255, 0.1);
      }
    }
  }

  .sync-now-btn {
    display: flex;
    align-items: center;
    justify-content: center;
    background: transparent;
    border: none;
    color: #888;
    cursor: pointer;
    padding: 0.375rem;
    margin: -0.375rem;
    border-radius: var(--radius-md);
    transition: all var(--transition-normal);

    &:hover:not(:disabled) {
      color: var(--accent-color);
      background: rgba(255, 255, 255, 0.05);
    }

    &:disabled {
      opacity: 0.5;
      cursor: default;
    }

    .spinning {
      animation: spin 1s linear infinite;
      transform-origin: center;
    }
  }
}

.sync-settings {
  border-top: 0.0625rem dashed #333;
  padding-top: 0.75rem;

  .sub-label {
    display: block;
    font-size: 0.75rem;
    color: #666;
    font-weight: 600;
    text-transform: uppercase;
    margin-bottom: 0.5rem;
  }
}
</style>