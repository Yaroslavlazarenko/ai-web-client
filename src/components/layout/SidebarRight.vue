<!-- src/components/layout/SidebarRight.vue -->
<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { useAuthStore } from '../../stores/auth';
import { useConfigStore } from '../../stores/config';
import { useUIStore } from '../../stores/ui';
import { useSessionStore } from '../../stores/sessions';
import { getModelCapabilities, getAllowedThinkingLevels } from "../../utils/modelUtils";

// --- БАЗОВЫЕ КОМПОНЕНТЫ ---
import BaseButton from '../ui/BaseButton.vue';
import BaseTextarea from '../ui/BaseTextarea.vue';
import BaseDropdown from '../ui/BaseDropdown.vue';
import BaseCheckbox from '../ui/BaseCheckbox.vue';
import BaseRange from '../ui/BaseRange.vue';
import BaseSwitch from '../ui/BaseSwitch.vue';
import BaseBadge from '../ui/BaseBadge.vue';
import BaseSpinner from '../ui/BaseSpinner.vue';

// --- ИКОНКИ ---
import { X, Globe, Settings2, Cloud, CheckCircle2, KeyRound, LogOut } from 'lucide-vue-next';

const router = useRouter();
const auth = useAuthStore();
const config = useConfigStore();
const ui = useUIStore();
const sessionStore = useSessionStore();

const availableThinkingLevels = computed(() => getAllowedThinkingLevels(config.selectedModelId));

watch(() => config.selectedModelId, () => {
  const validValues = availableThinkingLevels.value.map(l => l.value);
  if (!validValues.includes(config.thinkingLevel)) config.thinkingLevel = 'high';
});

const modelCaps = computed(() => getModelCapabilities(config.selectedModelId));

const isDynamicBudget = computed({
  get: () => config.thinkingBudget === -1,
  set: (val: boolean) => { if (val) config.thinkingBudget = -1; else config.thinkingBudget = 1024; }
});

const syncModeOptions =[
  { value: 'auto', label: 'Auto Save', description: 'Automatically syncs to Drive' },
  { value: 'manual', label: 'Manual', description: 'Save manually via floppy icon' }
];

function goToCookies() {
  router.push({ name: 'cookies' });
}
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
    <BaseTextarea
        v-model="config.systemPrompt"
        label="System Instructions"
        placeholder="e.g. You are a helpful assistant..."
        hint="Defines how the model should behave."
        :rows="5"
        auto-resize
    />

    <!-- 2. Reasoning (Thinking Process) -->
    <div class="settings-group" v-if="modelCaps.supportsThinking">
      <label class="group-label">Reasoning (Thinking Process)</label>
      <div class="card-box">

        <!-- Модели v3+ (Levels) -->
        <div v-if="modelCaps.thinkingType === 'level'">
          <p class="tool-desc mb-3">Controls depth of thought for <b>{{ config.selectedModelId.split('/').pop() }}</b>.</p>
          <BaseDropdown
              v-model="config.thinkingLevel"
              :options="availableThinkingLevels"
          />
        </div>

        <!-- Модели v2.5 (Budget) -->
        <div v-else-if="modelCaps.thinkingType === 'budget'">
          <p class="tool-desc mb-3">Token budget for internal reasoning.</p>
          <BaseCheckbox v-model="isDynamicBudget" label="Dynamic (Auto budget)" class="mb-2" />

          <BaseRange
              v-model="config.thinkingBudget"
              :min="0" :max="24576" :step="512"
              :disabled="isDynamicBudget"
          />

          <div class="range-labels">
            <span>0 (Off)</span>
            <span>{{ isDynamicBudget ? 'Auto' : config.thinkingBudget + ' tkns' }}</span>
            <span>Max</span>
          </div>
        </div>

      </div>
    </div>

    <!-- 3. Tools -->
    <div class="settings-group">
      <label class="group-label">Tools</label>
      <div class="card-box row-between">
        <div class="tool-info">
          <Globe class="tool-icon" :size="18" />
          <div class="tool-text">
            <span class="tool-title">Google Search Grounding</span>
            <span class="tool-desc">Allow AI to search the web</span>
          </div>
        </div>
        <BaseSwitch v-model="config.useGoogleSearch" size="md" />
      </div>
    </div>

    <!-- 4. Proxies -->
    <div class="settings-group">
      <label class="group-label">Proxy Settings</label>
      <BaseButton variant="secondary" size="md" @click="goToCookies" style="justify-content: space-between; width: 100%;">
        <div style="display: flex; align-items: center; gap: 8px;">
          <Settings2 :size="16" />
          Manage Cookie Accounts
        </div>
      </BaseButton>
    </div>

    <!-- 5. Cloud Sync -->
    <div class="settings-group">
      <label class="group-label">Cloud Sync & Share</label>
      <div class="card-box">

        <!-- Not Connected -->
        <template v-if="!auth.googleToken">
          <p class="tool-desc mb-3">Connect Google Drive to backup chats and create shareable links.</p>
          <BaseButton variant="primary" :loading="auth.isGoogleSyncing" @click="auth.loginWithGoogle()" style="width: 100%;">
            <Cloud :size="16" v-if="!auth.isGoogleSyncing" />
            Connect Google Drive
          </BaseButton>
        </template>

        <!-- Connected -->
        <template v-else>
          <div class="row-between mb-2">
            <BaseBadge v-if="sessionStore.isCloudSyncing" variant="accent" size="sm">
              <template #icon><BaseSpinner size="sm" /></template>
              Syncing chats...
            </BaseBadge>
            <BaseBadge v-else variant="success" size="sm">
              <template #icon><CheckCircle2 :size="14" /></template>
              Drive Connected
            </BaseBadge>

            <BaseButton variant="ghost" size="sm" @click="auth.logoutGoogle()" style="color: #ff6b6b;">Disconnect</BaseButton>
          </div>

          <p class="tool-desc mb-3">Signed in as: <strong>{{ auth.googleEmail || 'Loading...' }}</strong></p>

          <div style="border-top: 1px solid #333; padding-top: 12px;">
            <label class="group-label" style="font-size: 0.75rem; margin-bottom: 8px;">Default Sync Mode</label>
            <BaseDropdown v-model="config.cloudSyncMode" :options="syncModeOptions" />
          </div>
        </template>
      </div>
    </div>

    <!-- 6. Environment -->
    <div class="settings-group mt-auto">
      <label class="group-label">Environment</label>
      <div class="card-box p-0">
        <div class="env-row">
          <span class="label">API Status</span>
          <BaseBadge :variant="auth.apiKey ? 'success' : 'error'" size="sm">
            {{ auth.apiKey ? 'Authorized' : 'Missing' }}
          </BaseBadge>
        </div>
        <div class="env-row">
          <span class="label">Provider</span>
          <span class="val-text">Google AI Studio</span>
        </div>
        <div class="env-row">
          <span class="label">Endpoint</span>
          <span class="url-text" :title="auth.baseUrl">{{ auth.baseUrl.replace('https://', '') }}</span>
        </div>

        <div class="env-row justify-center" v-if="auth.apiKey" style="border-bottom: none; padding-top: 12px;">
          <BaseButton variant="danger" size="sm" @click="auth.logout">
            <LogOut :size="14" /> Reset API Credentials
          </BaseButton>
        </div>
      </div>
    </div>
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
}

.sidebar-header-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 4px;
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
  @media (max-width: 768px) { display: flex; }
}

.settings-group {
  display: flex;
  flex-direction: column;
}

.group-label {
  font-size: 0.8rem;
  color: #888;
  font-weight: 600;
  margin-bottom: 8px;
}

/* Общая карточка для блоков настроек */
.card-box {
  background: #1e1e1e;
  border: 1px solid #2a2a2a;
  padding: 16px;
  border-radius: 12px;

  &.p-0 { padding: 0 16px; }
}

.row-between {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.mb-2 { margin-bottom: 8px; }
.mb-3 { margin-bottom: 12px; }
.mt-auto { margin-top: auto; }

.tool-info {
  display: flex;
  align-items: center;
  gap: 12px;
}

.tool-icon { color: var(--accent-color); flex-shrink: 0; }
.tool-text { display: flex; flex-direction: column; }
.tool-title { font-size: 0.85rem; color: #fff; font-weight: 500; }
.tool-desc { font-size: 0.7rem; color: #888; margin: 0; }

.range-labels {
  display: flex;
  justify-content: space-between;
  font-size: 0.7rem;
  color: #666;
  font-family: 'Fira Code', monospace;
}

.env-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 12px 0;
  border-bottom: 1px solid #252525;
  font-size: 0.75rem;

  &.justify-center { justify-content: center; }
  .label { color: #555; }
  .val-text { color: #aaa; }
  .url-text { color: #444; max-width: 130px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
}
</style>