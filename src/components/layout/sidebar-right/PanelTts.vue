<!-- src/components/layout/sidebar-right/PanelTts.vue -->
<script setup lang="ts">
/**
 * PanelTts — right-sidebar configuration panel for Edge Neural Text-to-Speech (TTS).
 * Dynamically loads available languages and neural voices directly from the backend API.
 * Allows configuring language filter, voice selection (default "Auto"), speech rate / speed,
 * and pitch, with an instant voice audition / preview button.
 */
import { ref, computed, onMounted } from 'vue';
import { useConfigStore } from '../../../stores/config';
import { useTts } from '../../../composables/useTts';
import BaseDropdown, { type DropdownOption } from '../../ui/BaseDropdown.vue';
import BaseRange from '../../ui/BaseRange.vue';
import BaseButton from '../../ui/BaseButton.vue';
import { Loader2, Play, Square } from 'lucide-vue-next';

const config = useConfigStore();
const tts = useTts();

onMounted(async () => {
  await Promise.all([
    tts.fetchLanguages(),
    tts.fetchVoices()
  ]);
});

// Dynamic language options loaded from backend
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

// Dynamic voice options loaded from backend and filtered by selected language
const voiceOptions = computed<DropdownOption[]>(() => {
  const list: DropdownOption[] = [
    { value: 'auto', label: 'Auto (Default / Detected)', description: 'Automatically pick best neural voice' }
  ];

  let rawVoices = tts.voices.value;
  const lang = selectedLanguage.value.toLowerCase();

  if (lang !== 'auto') {
    rawVoices = rawVoices.filter(v => v.locale.toLowerCase().startsWith(lang));
  }

  rawVoices.forEach(v => {
    const genderTag = v.gender ? ` • ${v.gender}` : '';
    list.push({
      value: v.short_name,
      label: `${v.friendly_name || v.short_name}`,
      description: `${v.locale_name || v.locale}${genderTag}`
    });
  });

  return list;
});

// Speed multiplier (0.5x to 2.0x, mapped to percentage "+X%" / "-X%")
const speedMultiplier = computed({
  get: () => {
    const raw = config.ttsRate || '+0%';
    const match = raw.match(/([+-]?\d+)%/);
    if (match) {
      const pct = parseInt(match[1], 10);
      return Math.round((1.0 + pct / 100) * 100) / 100;
    }
    return 1.0;
  },
  set: (speed: number) => {
    const pct = Math.round((speed - 1.0) * 100);
    config.ttsRate = `${pct >= 0 ? '+' : ''}${pct}%`;
  }
});

const isPreviewPlaying = computed(() => {
  return tts.currentMessageId.value === '__preview_voice__' && (tts.isPlaying.value || tts.isLoading.value);
});

const handlePreviewVoice = () => {
  if (isPreviewPlaying.value) {
    tts.stop();
  } else {
    tts.previewVoice(config.ttsVoice);
  }
};
</script>

<template>
  <div class="settings-group">
    <div class="header-with-badge">
      <label class="group-label">Text-to-Speech (Edge TTS)</label>
      <span class="badge-free">Free</span>
    </div>

    <div class="card-box">
      <!-- Language Selection -->
      <div class="setting-item">
        <div class="item-title-row">
          <label class="item-title">Language</label>
          <span v-if="tts.isLoadingLanguages.value" class="loading-hint">Loading...</span>
        </div>
        <BaseDropdown
          v-model="selectedLanguage"
          :options="languageOptions"
          :disabled="tts.isLoadingLanguages.value"
        />
      </div>

      <!-- Voice Selection -->
      <div class="setting-item mt-3">
        <div class="item-title-row">
          <label class="item-title">Voice</label>
          <span v-if="tts.isLoadingVoices.value" class="loading-hint">Loading...</span>
        </div>
        <BaseDropdown
          v-model="selectedVoice"
          :options="voiceOptions"
          :disabled="tts.isLoadingVoices.value"
        />
      </div>

      <!-- Speech Speed (Rate) -->
      <div class="setting-item mt-3">
        <div class="item-title-row">
          <label class="item-title">Speed</label>
          <span class="speed-value">{{ speedMultiplier.toFixed(2) }}x ({{ config.ttsRate }})</span>
        </div>
        <BaseRange
          v-model="speedMultiplier"
          :min="0.5"
          :max="2.0"
          :step="0.05"
        />
        <div class="range-labels">
          <span>0.5x</span>
          <span>1.0x (Normal)</span>
          <span>2.0x</span>
        </div>
      </div>

      <!-- Test Preview Button -->
      <div class="setting-item mt-4 pt-3 border-t">
        <BaseButton
          variant="secondary"
          size="md"
          class="preview-btn"
          @click="handlePreviewVoice"
          :disabled="tts.isLoadingVoices.value || tts.isLoadingLanguages.value"
        >
          <Loader2 v-if="tts.isLoading.value && isPreviewPlaying" :size="16" class="spin-icon" />
          <Square v-else-if="isPreviewPlaying" :size="16" />
          <Play v-else :size="16" />
          <span>{{ isPreviewPlaying ? 'Stop Preview' : 'Test Voice' }}</span>
        </BaseButton>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.settings-group { display: flex; flex-direction: column; }
.header-with-badge { display: flex; align-items: center; justify-content: space-between; margin-bottom: 0.5rem; }
.group-label { font-size: 0.8rem; color: var(--color-text-muted); font-weight: 600; margin: 0; }
.badge-free {
  font-size: 0.65rem;
  font-weight: 800;
  color: var(--color-success, #10b981);
  background: rgba(16, 185, 129, 0.12);
  border: 1px solid rgba(16, 185, 129, 0.3);
  padding: 0.1rem 0.35rem;
  border-radius: var(--radius-sm);
  text-transform: uppercase;
  letter-spacing: 0.05rem;
}

.card-box {
  background: var(--color-card);
  border: 0.0625rem solid rgba(var(--color-text-muted-rgb, 120, 120, 120), 0.3);
  padding: 1rem;
  border-radius: var(--radius-xl);
}

.setting-item {
  display: flex;
  flex-direction: column;
}

.item-title {
  font-size: 0.75rem;
  color: var(--color-text-secondary);
  font-weight: 600;
  margin-bottom: 0.375rem;
}

.item-title-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 0.375rem;
}

.speed-value {
  font-size: 0.75rem;
  font-weight: 700;
  font-family: 'Fira Code', monospace;
  color: var(--accent-color);
}

.loading-hint {
  font-size: 0.7rem;
  color: var(--color-text-muted);
}

.range-labels {
  display: flex;
  justify-content: space-between;
  font-size: 0.7rem;
  color: var(--color-text-muted);
  font-family: 'Fira Code', monospace;
  margin-top: 0.25rem;
}

.preview-btn {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  background: var(--color-background-soft) !important;
  border: 1px solid var(--color-border) !important;

  &:hover {
    background: var(--color-border) !important;
    border-color: var(--color-text-muted) !important;
  }
}

.spin-icon {
  animation: spin 1s linear infinite;
}

@keyframes spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}

.mt-3 { margin-top: 0.75rem; }
.mt-4 { margin-top: 1rem; }
.pt-3 { padding-top: 0.75rem; }
.border-t { border-top: 0.0625rem solid rgba(var(--color-text-muted-rgb, 120, 120, 120), 0.2); }
</style>
