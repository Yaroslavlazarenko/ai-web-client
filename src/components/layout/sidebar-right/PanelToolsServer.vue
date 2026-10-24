<!-- src/components/layout/sidebar-right/PanelToolsServer.vue -->
<script setup lang="ts">
/**
 * PanelToolsServer — unified configuration panel in the Extra tab for all auxiliary
 * tools server capabilities:
 * - Tools Backend URL & Tools API Key (overriding environment defaults)
 * - Cloud Bucket (GCS presigned uploads & sandbox links)
 * - Google Drive (Cloud Sync, OAuth backup, and sharing)
 * - Text-to-Speech (Edge Neural TTS voice, speed, pitch, audition preview)
 * - Speech-to-Text (Voice dictation status and real-time WebSocket transcription)
 */
import { ref, computed, onMounted, watch } from 'vue';
import { useConfigStore } from '../../../stores/config';
import { useAuthStore } from '../../../stores/auth';
import { useSessionStore } from '../../../stores/sessions';
import { useTts } from '../../../composables/useTts';

import BaseSwitch from '../../ui/BaseSwitch.vue';
import BaseButton from '../../ui/BaseButton.vue';
import BaseBadge from '../../ui/BaseBadge.vue';
import BaseSpinner from '../../ui/BaseSpinner.vue';
import BaseDropdown, { type DropdownOption } from '../../ui/BaseDropdown.vue';
import BaseRange from '../../ui/BaseRange.vue';

import {
  Wrench,
  CloudUpload,
  Cloud,
  Volume2,
  Mic,
  CheckCircle2,
  MonitorDown,
  RefreshCw,
  Eye,
  EyeOff,
  Unplug,
  Play,
  Square,
  KeyRound,
  Globe
} from 'lucide-vue-next';

const config = useConfigStore();
const auth = useAuthStore();
const sessionStore = useSessionStore();
const tts = useTts();

// ---------------------------------------------------------------------------
// Google Drive State
// ---------------------------------------------------------------------------
const syncModeOptions = [
  { value: 'auto', label: 'Auto Save', description: 'Automatically syncs to Drive' },
  { value: 'manual', label: 'Manual', description: 'Save manually via toggle' }
];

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
    return `${parts[0][0]}••••••@${parts[1]}`;
  }
  return '••••••••••••';
});

// ---------------------------------------------------------------------------
// TTS State
// ---------------------------------------------------------------------------
onMounted(async () => {
  await Promise.all([
    tts.fetchLanguages(),
    tts.fetchVoices()
  ]);
});

const languageOptions = computed<DropdownOption[]>(() => {
  if (tts.languages.value.length === 0) {
    return [
      { value: 'auto', label: 'Auto (Detect from text)', description: 'Automatically select voice based on language' }
    ];
  }
  return tts.languages.value.map(l => ({
    value: l.code,
    label: l.name,
    description: l.description
  }));
});

const selectedLanguage = computed({
  get: () => config.ttsLanguage || 'auto',
  set: (val: string) => {
    config.ttsLanguage = val;
    if (val === 'auto') {
      config.ttsVoice = 'auto';
    } else {
      const matchingVoices = tts.voices.value.filter(v => v.locale.toLowerCase().startsWith(val.toLowerCase()));
      if (matchingVoices.length > 0 && !matchingVoices.some(v => v.short_name === config.ttsVoice)) {
        config.ttsVoice = matchingVoices[0].short_name;
      }
    }
  }
});

const selectedVoice = computed({
  get: () => config.ttsVoice || 'auto',
  set: (val: string) => {
    config.ttsVoice = val;
    if (val === 'auto') {
      config.ttsLanguage = 'auto';
    } else {
      const matched = tts.voices.value.find(v => v.short_name === val);
      if (matched && matched.locale) {
        const langPrefix = matched.locale.split('-')[0].toLowerCase();
        if (tts.languages.value.some(opt => opt.code === langPrefix)) {
          config.ttsLanguage = langPrefix;
        }
      }
    }
  }
});

const voiceOptions = computed<DropdownOption[]>(() => {
  let list = tts.voices.value;
  if (selectedLanguage.value !== 'auto') {
    list = list.filter(v => v.locale.toLowerCase().startsWith(selectedLanguage.value.toLowerCase()));
  }
  const items: DropdownOption[] = [
    { value: 'auto', label: 'Auto Voice', description: 'Selected automatically based on text language' }
  ];
  list.forEach(v => {
    items.push({
      value: v.short_name,
      label: `${v.friendly_name} (${v.gender})`,
      description: v.locale_name || v.locale
    });
  });
  return items;
});

const rateNumeric = computed({
  get: () => {
    const raw = config.ttsRate || '+0%';
    const match = raw.match(/([+-]?\d+)/);
    return match ? parseInt(match[1], 10) : 0;
  },
  set: (val: number) => {
    config.ttsRate = `${val >= 0 ? '+' : ''}${val}%`;
  }
});

const pitchNumeric = computed({
  get: () => {
    const raw = config.ttsPitch || '+0Hz';
    const match = raw.match(/([+-]?\d+)/);
    return match ? parseInt(match[1], 10) : 0;
  },
  set: (val: number) => {
    config.ttsPitch = `${val >= 0 ? '+' : ''}${val}Hz`;
  }
});

const handleAudition = async () => {
  if (tts.isPlaying.value) {
    tts.stop();
  } else {
    await tts.auditionVoice();
  }
};

// ---------------------------------------------------------------------------
// Ripple Effect
// ---------------------------------------------------------------------------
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

  const container = target.querySelector('.ripple-container');
  if (container) {
    container.appendChild(circle);
  }
  setTimeout(() => circle.remove(), 600);
};

const toggleBucketUpload = (e: MouseEvent | TouchEvent) => {
  if ((e.target as HTMLElement).closest('.base-switch')) return;
  createRipple(e);
  config.useGcsBucket = !config.useGcsBucket;
};
</script>

<template>
  <div class="settings-group tools-server-panel">
    <div class="group-header-row">
      <div class="header-title-box">
        <Wrench :size="16" class="header-icon" />
        <label class="group-label">Tools Server & Services</label>
      </div>
      <BaseBadge variant="secondary" size="sm">Extra Tools</BaseBadge>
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
          <span class="field-hint">Backend host for GCS Bucket, Drive OAuth, Edge-TTS, and Voice Dictation.</span>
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
      
      <!-- A. Cloud Bucket Upload (File Storage & Sandbox) -->
      <div class="service-card interactive-card" @click="toggleBucketUpload">
        <div class="ripple-container"></div>
        <div class="service-header-row">
          <div class="tool-info">
            <CloudUpload class="tool-icon accent-blue" :size="18" />
            <div class="tool-text">
              <span class="tool-title">Cloud Bucket (GCS)</span>
              <span class="tool-desc">Upload files to bucket as download links for sandbox</span>
            </div>
          </div>
          <BaseSwitch v-model="config.useGcsBucket" size="md" />
        </div>
      </div>

      <!-- B. Google Drive (Cloud Sync & Backup) -->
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
              <BaseSpinner v-if="auth.isGoogleSyncing" size="sm" color="var(--vt-c-white)" />
              <template v-else>
                <svg class="drive-logo" viewBox="0 0 87.3 78" xmlns="http://www.w3.org/2000/svg">
                  <path d="m6.6 66.85 3.85 6.65c.8 1.4 1.95 2.5 3.3 3.3l13.75-23.8h-27.5c0 1.55.4 3.1 1.2 4.5z" fill="#0066da"/>
                  <path d="m43.65 25-13.75-23.8c-1.35.8-2.5 1.9-3.3 3.3l-25.4 44a9.06 9.06 0 0 0 -1.2 4.5h27.5z" fill="#00ac47"/>
                  <path d="m73.55 76.8 3.85-6.65c.8-1.4 1.2-2.95 1.2-4.5h-55l13.75 23.8c1.35-.8 2.5-1.9 3.3-3.3z" fill="#ea4335"/>
                  <path d="m43.65 25 13.75-23.8c-1.35-.8-2.95-1.2-4.5-1.2h-18.5c-1.55 0-3.15.4-4.5 1.2z" fill="#00832d"/>
                  <path d="m59.8 53.1h27.5c0-1.55-.4-3.1-1.2-4.5l-13.75-23.8c-.8-1.4-1.95-2.5-3.3-3.3l-13.75 23.8z" fill="#ffba00"/>
                  <path d="m73.55 76.8 13.75-23.7c.8-1.4 1.2-2.95 1.2-4.5h-27.5l-13.75 23.8c.8 1.4 1.95 2.5 3.3 3.3z" fill="#2684fc"/>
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

      <!-- C. Text-to-Speech (Текст в голос / Edge Neural TTS) -->
      <div class="service-card tts-card">
        <div class="service-header-row">
          <div class="tool-info">
            <Volume2 class="tool-icon accent-purple" :size="18" />
            <div class="tool-text">
              <span class="tool-title">Text-to-Speech (Edge TTS)</span>
              <span class="tool-desc">Neural speech generation for reading chat messages</span>
            </div>
          </div>
          <BaseButton
            variant="secondary"
            size="sm"
            class="audition-btn"
            :disabled="tts.isLoading.value"
            @click="handleAudition"
            title="Preview current voice settings"
          >
            <BaseSpinner v-if="tts.isLoading.value" size="sm" color="var(--accent-color)" />
            <template v-else-if="tts.isPlaying.value">
              <Square :size="13" class="text-red-500 fill-current" /> Stop
            </template>
            <template v-else>
              <Play :size="13" class="fill-current" /> Test
            </template>
          </BaseButton>
        </div>

        <div class="tts-controls">
          <div class="tts-field-row">
            <div class="tts-dropdown-item">
              <label class="control-label">Language</label>
              <BaseDropdown
                v-model="selectedLanguage"
                :options="languageOptions"
                trigger-padding="0.35rem 0.65rem"
              />
            </div>

            <div class="tts-dropdown-item">
              <label class="control-label">Neural Voice</label>
              <BaseDropdown
                v-model="selectedVoice"
                :options="voiceOptions"
                trigger-padding="0.35rem 0.65rem"
              />
            </div>
          </div>

          <div class="tts-sliders-row">
            <div class="slider-box">
              <div class="slider-header">
                <span class="control-label">Speed</span>
                <span class="slider-val">{{ config.ttsRate }}</span>
              </div>
              <BaseRange v-model="rateNumeric" :min="-50" :max="100" :step="5" />
            </div>

            <div class="slider-box">
              <div class="slider-header">
                <span class="control-label">Pitch</span>
                <span class="slider-val">{{ config.ttsPitch }}</span>
              </div>
              <BaseRange v-model="pitchNumeric" :min="-50" :max="50" :step="5" />
            </div>
          </div>
        </div>
      </div>

      <!-- D. Speech-to-Text (Голос в текст / Realtime Dictation) -->
      <div class="service-card stt-card">
        <div class="service-header-row">
          <div class="tool-info">
            <Mic class="tool-icon accent-orange" :size="18" />
            <div class="tool-text">
              <span class="tool-title">Speech-to-Text (Voice Dictation)</span>
              <span class="tool-desc">16kHz real-time streaming audio transcription (WebSocket)</span>
            </div>
          </div>
          <BaseBadge variant="secondary" size="sm">Active</BaseBadge>
        </div>
        <div class="stt-status-row">
          <span class="field-hint">
            Voice input streams directly to <code>{{ config.getEffectiveToolsUrl().replace(/^http/, 'ws') }}/ws/transcribe</code> via the mic button in the chat input.
          </span>
        </div>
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
  border-color: rgba(var(--accent-color-rgb, 120, 100, 255), 0.35);
  background: linear-gradient(180deg, rgba(var(--accent-color-rgb, 120, 100, 255), 0.04) 0%, var(--color-card) 100%);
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
  overflow: hidden;
}

.interactive-card {
  cursor: pointer;
  user-select: none;
  transition: border-color var(--transition-normal), background-color var(--transition-normal);

  &:hover {
    border-color: rgba(var(--color-text-muted-rgb, 120, 120, 120), 0.5);
  }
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
  background: #1a73e8;
  color: #fff;
  border: none;
  border-radius: var(--radius-md);
  padding: 0.45rem 0.85rem;
  font-size: 0.78rem;
  font-weight: 600;
  cursor: pointer;
  width: 100%;
  transition: background 0.15s ease;

  &:hover:not(:disabled) {
    background: #1557b0;
  }
}

.drive-logo {
  width: 16px;
  height: 16px;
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

/* TTS Controls */
.tts-controls {
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
  margin-top: 0.25rem;
}

.tts-field-row {
  display: flex;
  gap: 0.5rem;

  .tts-dropdown-item {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    min-width: 0;
  }
}

.tts-sliders-row {
  display: flex;
  gap: 0.75rem;

  .slider-box {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }
}

.slider-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.slider-val {
  font-size: 0.7rem;
  font-weight: 600;
  color: var(--accent-color);
}

.audition-btn {
  height: 28px;
  padding: 0 0.55rem;
}

.stt-status-row {
  margin-top: 0.1rem;
}

.spinning {
  animation: spin 1s linear infinite;
}

@keyframes spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}

.ripple-container {
  position: absolute;
  top: 0; left: 0; right: 0; bottom: 0;
  overflow: hidden;
  pointer-events: none;
}
</style>
