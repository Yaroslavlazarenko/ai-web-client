<!-- src/components/layout/sidebar-right/PanelToolsServer.vue -->
<script setup lang="ts">
/**
 * PanelToolsServer — unified configuration panel in the Extra tab for all auxiliary
 * tools server capabilities:
 * - Tools Backend URL & Tools API Key (overriding environment defaults)
 * - Google Drive (Cloud Sync, OAuth backup, and sharing)
 */
import { computed } from 'vue';
import { useConfigStore } from '../../../stores/config';
import { useAuthStore } from '../../../stores/auth';
import { useSessionStore } from '../../../stores/sessions';
import { useUIStore } from '../../../stores/ui';

import BaseButton from '../../ui/BaseButton.vue';
import BaseSpinner from '../../ui/BaseSpinner.vue';
import BaseDropdown from '../../ui/BaseDropdown.vue';

import {
  Wrench,
  Cloud,
  CheckCircle2,
  RefreshCw,
  Eye,
  EyeOff,
  Unplug,
  KeyRound,
  Globe
} from 'lucide-vue-next';

const config = useConfigStore();
const auth = useAuthStore();
const sessionStore = useSessionStore();
const ui = useUIStore();

// ---------------------------------------------------------------------------
// Google Drive State
// ---------------------------------------------------------------------------
const syncModeOptions = [
  { value: 'auto', label: 'Auto Save', description: 'Automatically syncs to Drive' },
  { value: 'manual', label: 'Manual', description: 'Save manually via toggle' }
];

const isEmailVisible = computed({
  get: () => ui.isEmailVisible,
  set: (val: boolean) => { ui.isEmailVisible = val; }
});

const displayedEmail = computed(() => {
  const email = auth.googleEmail;
  if (!email) return 'Loading...';
  if (isEmailVisible.value) return email;

  const parts = email.split('@');
  if (parts.length === 2) {
    return `${parts[0][0]}••••••@${parts[1]}`;
  }
  return '••••••••••••';
});
</script>

<template>
  <div class="settings-group tools-server-panel">
    <div class="group-header-row">
      <div class="header-title-box">
        <Wrench :size="16" class="header-icon" />
        <label class="group-label">Tools Server & Services</label>
      </div>
    </div>

    <!-- 1. Master Server Connection Box -->
    <div class="card-box server-connection-card">
      <div class="connection-fields">
        <div class="field-item">
          <label class="field-label">
            <Globe :size="14" />
            Tools Backend URL
          </label>
          <input
            type="text"
            v-model="config.toolsBackendUrl"
            class="text-input"
            :placeholder="`Default: ${config.getEffectiveToolsUrl() || 'http://localhost:8899'}`"
          />
          <span class="field-hint">Backend host for Drive OAuth and Voice Dictation.</span>
        </div>

        <div class="field-item">
          <label class="field-label">
            <KeyRound :size="14" />
            Tools API Key (Optional)
          </label>
          <input
            type="password"
            v-model="config.toolsApiKey"
            class="text-input"
            placeholder="Default: using primary API key"
          />
          <span class="field-hint">Sent via X-API-Key to authorize requests on the tools backend.</span>
        </div>
      </div>
    </div>

    <!-- 2. Services Grid / Sections -->
    <div class="services-container">

      <!-- A. Google Drive (Cloud Sync & Backup) -->
      <div class="service-card drive-card">
        <div class="service-header-row">
          <div class="tool-info">
            <Cloud class="tool-icon accent-green" :size="18" />
            <div class="tool-text">
              <span class="tool-title">Google Drive</span>
              <span class="tool-desc">Backup sessions and generate shareable links</span>
            </div>
          </div>
        </div>

        <!-- Drive State: Connected vs Disconnected -->
        <template v-if="!auth.googleToken">
          <div class="drive-disconnected-box">
            <p class="tool-desc">Connect Drive to auto-backup chats across devices.</p>
            <button
              class="google-connect-btn"
              :class="{ 'is-loading': auth.isGoogleSyncing }"
              :disabled="auth.isGoogleSyncing"
              @click="auth.loginWithGoogle()"
            >
              <BaseSpinner v-if="auth.isGoogleSyncing" size="sm" color="var(--accent-color)" />
              <template v-else>
                <svg class="drive-logo" viewBox="0 0 87.3 78" xmlns="http://www.w3.org/2000/svg">
                  <path d="m6.6 66.85 3.85 6.65c.8 1.4 1.95 2.5 3.3 3.3l13.75-23.8h-27.5c0 1.55.4 3.1 1.2 4.5z" fill="#0066da"/>
                  <path d="m43.65 25-13.75-23.8c-1.35.8-2.5 1.9-3.3 3.3l-25.4 44a9.06 9.06 0 0 0 -1.2 4.5h27.5z" fill="#00ac47"/>
                  <path d="m73.55 76.8c1.35-.8 2.5-1.9 3.3-3.3l1.6-2.75 7.65-13.25c.8-1.4 1.2-2.95 1.2-4.5h-27.502l5.852 11.5z" fill="#ea4335"/>
                  <path d="m43.65 25 13.75-23.8c-1.35-.8-2.9-1.2-4.5-1.2h-18.5c-1.6 0-3.15.45-4.5 1.2z" fill="#00832d"/>
                  <path d="m59.8 53h-32.3l-13.75 23.8c1.35.8 2.9 1.2 4.5 1.2h50.8c1.6 0 3.15-.45 4.5-1.2z" fill="#2684fc"/>
                  <path d="m73.4 26.5-12.7-22c-.8-1.4-1.95-2.5-3.3-3.3l-13.75 23.8 16.15 27h27.45c0-1.55-.4-3.1-1.2-4.5z" fill="#ffba00"/>
                </svg>
                Connect Drive
              </template>
            </button>
          </div>
        </template>

        <template v-else>
          <div class="drive-connected-box">
            <div class="account-row">
              <div class="account-left">
                <CheckCircle2 :size="16" class="text-green-500" />
                <span class="user-email" :title="auth.googleEmail">{{ displayedEmail }}</span>
                <button
                  type="button"
                  class="icon-action-btn eye-btn"
                  @click="isEmailVisible = !isEmailVisible"
                  :title="isEmailVisible ? 'Hide Email' : 'Show Email'"
                >
                  <EyeOff v-if="isEmailVisible" :size="14" />
                  <Eye v-else :size="14" />
                </button>
              </div>
              <button
                type="button"
                class="icon-action-btn disconnect-btn"
                @click="auth.logoutGoogle()"
                title="Disconnect Google Drive"
              >
                <Unplug :size="14" />
              </button>
            </div>

            <div class="drive-controls-row">
              <div class="sync-mode-selector">
                <label class="control-label">Sync Mode</label>
                <BaseDropdown
                  v-model="config.cloudSyncMode"
                  :options="syncModeOptions"
                  trigger-padding="0.35rem 0.65rem"
                />
              </div>

              <BaseButton
                variant="secondary"
                size="sm"
                class="pull-drive-btn"
                :class="{ 'is-loading': sessionStore.isPullingAllFromDrive }"
                :disabled="sessionStore.isPullingAllFromDrive"
                @click="sessionStore.pullAllFromDrive()"
                title="Pull and restore all chat sessions stored in Google Drive"
              >
                <RefreshCw :size="14" :class="{ 'spinning': sessionStore.isPullingAllFromDrive }" />
                Pull All
              </BaseButton>
            </div>
          </div>
        </template>
      </div>

    </div>
  </div>
</template>

<style scoped lang="scss">
.tools-server-panel {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.group-header-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.header-title-box {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.header-icon {
  color: var(--accent-color);
}

.group-label {
  font-size: 0.8rem;
  color: var(--color-text-primary);
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05rem;
}

.card-box {
  background: var(--color-card);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-xl);
  padding: 0.85rem;
}

.server-connection-card {
  border: 1px solid var(--color-border);
  background: var(--color-card);
}

.connection-fields {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.field-item {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.field-label {
  font-size: 0.75rem;
  font-weight: 600;
  color: var(--color-text-secondary);
  display: flex;
  align-items: center;
  gap: 0.35rem;
}

.text-input {
  background: var(--color-input);
  border: 1px solid var(--color-border);
  color: var(--color-text-primary);
  border-radius: var(--radius-md);
  padding: 0.45rem 0.65rem;
  font-size: 0.8rem;
  width: 100%;
  transition: border-color var(--transition-normal);

  &:focus {
    border-color: var(--accent-color);
    outline: none;
  }
}

.field-hint {
  font-size: 0.7rem;
  color: var(--color-text-muted);
  line-height: 1.3;

  code {
    background: var(--color-active-item-bg);
    padding: 0.1rem 0.3rem;
    border-radius: 4px;
    font-size: 0.68rem;
  }
}

.services-container {
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
}

.service-card {
  background: var(--color-card);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-xl);
  padding: 0.75rem 0.85rem;
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
  position: relative;
}

.drive-card {
  z-index: 5;
}

.tts-card {
  z-index: 4;
}

.service-header-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.5rem;
}

.tool-info {
  display: flex;
  align-items: flex-start;
  gap: 0.65rem;
}

.tool-icon {
  margin-top: 0.15rem;
  flex-shrink: 0;

  &.accent-blue { color: #3b82f6; }
  &.accent-green { color: #10b981; }
  &.accent-purple { color: #a855f7; }
  &.accent-orange { color: #f97316; }
}

.tool-text {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
}

.tool-title {
  font-size: 0.82rem;
  font-weight: 600;
  color: var(--color-text-primary);
}

.tool-desc {
  font-size: 0.72rem;
  color: var(--color-text-muted);
  line-height: 1.35;
}

/* Google Drive details */
.drive-disconnected-box {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  margin-top: 0.25rem;
}

.google-connect-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  background: var(--color-input);
  color: var(--color-text-primary);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  padding: 0.5rem 0.85rem;
  font-size: 0.8rem;
  font-weight: 600;
  cursor: pointer;
  width: 100%;
  transition: background 0.15s ease, border-color 0.15s ease;

  &:hover:not(:disabled) {
    background: var(--color-border);
    border-color: var(--color-text-muted);
  }

  &.is-loading {
    opacity: 0.75;
    cursor: wait;
  }
}

.drive-logo {
  width: 18px;
  height: 16px;
  flex-shrink: 0;
}

.drive-connected-box {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
  margin-top: 0.2rem;
}

.account-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  background: var(--color-input);
  border: 1px solid var(--color-border);
  padding: 0.4rem 0.6rem;
  border-radius: var(--radius-md);
}

.account-left {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  min-width: 0;
}

.user-email {
  font-size: 0.75rem;
  font-weight: 600;
  color: var(--color-text-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 130px;
}

.icon-action-btn {
  background: none;
  border: none;
  cursor: pointer;
  color: var(--color-text-muted);
  padding: 0.2rem;
  display: flex;
  align-items: center;
  border-radius: 4px;

  &:hover {
    color: var(--color-text-primary);
  }

  &.disconnect-btn:hover {
    color: #ef4444;
  }
}

.drive-controls-row {
  display: flex;
  align-items: flex-end;
  gap: 0.5rem;
}

.sync-mode-selector {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
}

.control-label {
  font-size: 0.72rem;
  font-weight: 600;
  color: var(--color-text-secondary);
}

.pull-drive-btn {
  height: 32px;
  white-space: nowrap;
}

.spinning {
  animation: spin 1s linear infinite;
}

@keyframes spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}
</style>
