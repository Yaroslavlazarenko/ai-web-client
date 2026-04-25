<!-- src/components/chat/input/ChatInputActions.vue -->
<script setup lang="ts">
import { ref, onMounted, inject } from 'vue';
import { useChatStore } from '../../../stores/chat';
import { useConfigStore } from '../../../stores/config';
import ModelSelector from '../../shared/ModelSelector.vue';
import BaseButton from '../../ui/BaseButton.vue';
import BaseSpinner from '../../ui/BaseSpinner.vue';
import { Mic, Square } from 'lucide-vue-next';

const chat = useChatStore();
const config = useConfigStore();

// Деструктурируем напрямую! Так как мы передали обычный объект с Refs, они остаются реактивными.
const {
  attachments, canSend, isRecording, isTranscribing,
  isGrokSearching,
  triggerFileInput, handleOpenLinkModal, handleToggleMic, handleSend, stopGeneration
} = inject<any>('chatInputContext');

const isMac = ref(false);
onMounted(() => {
  isMac.value = /Mac|iPod|iPhone|iPad/.test(navigator.platform) || /Mac OS X/.test(navigator.userAgent);
});
</script>

<template>
  <div class="controls-row">
    <!-- ЛЕВАЯ ЧАСТЬ -->
    <div class="actions-left">
      <BaseButton class="action-icon-btn" @click="triggerFileInput" title="Attach file or image" :disabled="config.isBanana">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/>
        </svg>
      </BaseButton>

      <BaseButton class="action-icon-btn" @click="handleOpenLinkModal" title="Attach Cloud Link or YouTube" :disabled="config.isBanana">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path>
          <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path>
        </svg>
      </BaseButton>

      <p v-if="isRecording" class="info-text recording-text">
        <span class="recording-dot"></span> Listening...
      </p>
      <p v-else-if="attachments.length > 0" class="info-text mobile-hide">
        {{ attachments.length }} file{{ attachments.length > 1 ? 's' : '' }} attached
      </p>
    </div>

    <!-- ПРАВАЯ ЧАСТЬ -->
    <div class="actions-right">
      <div class="model-select-wrapper" v-if="!chat.isNotesSession">
        <ModelSelector
            v-model="config.selectedModelId"
            :models="config.sortedModels"
            :is-loading="config.isLoading"
            @refresh="config.refreshModels(true)"
        />
      </div>

      <BaseButton
          class="action-icon-btn mic-btn"
          :class="{ 'is-recording': isRecording, 'is-transcribing': isTranscribing }"
          @click="handleToggleMic"
          :disabled="isTranscribing || config.isBanana"
          :title="config.isBanana ? 'Voice disabled for Nano Banana' : (isRecording ? 'Stop recording' : 'Voice input (Whisper)')"
      >
        <BaseSpinner v-if="isTranscribing" size="sm" />
        <Square v-else-if="isRecording" :size="18" fill="currentColor" />
        <Mic v-else :size="20" />
      </BaseButton>

      <BaseButton
          class="send-btn"
          :class="{ 'generating': chat.isGenerating || isGrokSearching }"
          :disabled="(!canSend && !chat.isGenerating && !isRecording && !isGrokSearching)"
          @click="(chat.isGenerating || isGrokSearching) ? stopGeneration() : handleSend()"
      >
        <div v-if="chat.isGenerating || isGrokSearching" class="btn-content">
          <span class="run-text">{{ isGrokSearching ? 'Grok...' : 'Stop' }}</span>
          <div class="loader-wrapper">
            <BaseSpinner v-if="isGrokSearching" size="sm" />
            <svg v-else width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
              <rect x="6" y="6" width="12" height="12" rx="2"/>
            </svg>
          </div>
        </div>

        <div v-else class="btn-content">
          <span class="run-text">Run</span>
          <div class="shortcut-keys">
            <span class="key" :class="{ 'mac-key': isMac }">{{ isMac ? '⌘' : 'Ctrl' }}</span>
            <span class="key icon">↵</span>
          </div>
        </div>
      </BaseButton>
    </div>
  </div>
</template>

<style lang="scss" scoped>
/* Добавляем небольшой фикс шрифта для значка ⌘, чтобы он смотрелся ровно */
.key.mac-key {
  font-size: 0.75rem !important;
  padding: 0rem 0.25rem !important;
}

.controls-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 0;
  min-height: 2.5rem;
  gap: 0.75rem;
  width: 100%;

  @media (max-width: 37.5rem) { gap: 0.5rem; }
}

.mobile-hide {
  @media (max-width: 37.5rem) { display: none !important; }
}

.actions-left {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-shrink: 0;

  .info-text {
    font-size: 0.75rem;
    color: var(--color-text-muted);
    font-weight: 500;
    margin: 0;
    white-space: nowrap;
  }

  .recording-text {
    color: var(--color-error) !important;
    display: flex;
    align-items: center;
    gap: 0.375rem;
    font-weight: 600;

    .recording-dot {
      width: 0.5rem;
      height: 0.5rem;
      background-color: var(--color-error);
      border-radius: var(--radius-round);
      animation: pulse-dot 1.5s infinite;
    }
  }
}

@keyframes pulse-dot {
  0% { transform: scale(0.95); box-shadow: 0 0 0 0 rgba(255, 107, 107, 0.7); }
  70% { transform: scale(1); box-shadow: 0 0 0 0.375rem rgba(255, 107, 107, 0); }
  100% { transform: scale(0.95); box-shadow: 0 0 0 0 rgba(255, 107, 107, 0); }
}

.actions-right {
  display: flex;
  align-items: center;
  gap: 0.625rem;
  margin-left: auto;
  flex: 1;
  justify-content: flex-end;
  min-width: 0;

  @media (max-width: 37.5rem) {
    gap: 0.375rem;
  }
}

.base-button.action-icon-btn {
  background: transparent !important;
  border: none !important;
  color: var(--color-text-muted) !important;
  padding: 0.5rem !important;
  border-radius: 0.5rem !important;
  width: auto; height: auto;
  transition: all var(--transition-normal) ease;

  &:hover:not(:disabled) {
    color: var(--color-text-primary) !important;
    background: var(--color-background-soft) !important;
  }

  &.mic-btn {
    flex-shrink: 0;

    &.is-recording {
      color: var(--color-error) !important;
      animation: pulse-red 1.5s infinite;
    }
    &.is-transcribing {
      color: var(--accent-color) !important;
    }
  }
}

@keyframes pulse-red {
  0% { transform: scale(1); box-shadow: 0 0 0 0 rgba(255, 107, 107, 0.4); }
  70% { transform: scale(1.05); box-shadow: 0 0 0 0.5rem rgba(255, 107, 107, 0); }
  100% { transform: scale(1); box-shadow: 0 0 0 0 rgba(255, 107, 107, 0); }
}

.model-select-wrapper {
  flex: 1;
  max-width: 17.5rem;
  min-width: 0;
  display: flex;
  justify-content: flex-end;

  :deep(.model-selector) {
    width: 100%;
  }

  :deep() {
    .dropdown-menu { top: auto; bottom: calc(100% + 0.5rem); box-shadow: 0 -0.625rem 1.5625rem rgba(0, 0, 0, 0.4); }
    .selector-trigger {
      height: 2.375rem; padding: 0 0.75rem; background: transparent; 
      border: 0.0625rem solid rgba(var(--color-text-muted-rgb, 120, 120, 120), 0.3); 
      border-radius: var(--radius-lg);
      &:hover { background: var(--color-background-soft); border-color: var(--color-text-muted); }
    }
  }
}

.base-button.send-btn {
  height: 2.375rem !important;
  padding: 0 0.875rem !important;
  border-radius: var(--radius-lg) !important;
  border: 0.0625rem solid var(--color-border) !important;
  background: var(--color-border) !important;
  color: var(--color-text-muted) !important;
  flex-shrink: 0;
  min-width: 5rem; /* Чтобы кнопка "Grok..." не сужалась/расширялась резко */
  justify-content: center;

  @media (max-width: 37.5rem) { padding: 0 0.75rem !important; }

  &:not(:disabled):not(.generating) {
    background: var(--vt-c-white-mute) !important;
    border-color: var(--color-run-btn-border) !important;
    color: var(--vt-c-black) !important;
    box-shadow: 0 0.25rem 0.75rem rgba(0, 0, 0, 0.2) !important;

    &:hover { background: var(--vt-c-white) !important; transform: translateY(-0.0625rem); }
  }

  &.generating {
    background: rgba(var(--accent-rgb), 0.1) !important;
    border-color: var(--color-error) !important;
    color: var(--color-error) !important;
    &:hover { background: rgba(var(--accent-rgb), 0.2) !important; }
  }

  &:disabled:not(.generating) {
    background: var(--color-card) !important;
    border-color: var(--color-border) !important;
    color: var(--color-text-muted) !important;
    cursor: not-allowed;
  }

  .btn-content { display: flex; align-items: center; gap: 0.5rem; justify-content: center; width: 100%; }
  .run-text { font-weight: 700; font-size: 0.85rem; letter-spacing: 0.0125rem; }
  .loader-wrapper { display: flex; align-items: center; justify-content: center; }

  .shortcut-keys {
    display: flex; align-items: center; gap: 0.25rem; opacity: 0.5;
    @media (max-width: 37.5rem) { display: none !important; }
    .key {
      font-size: 0.65rem; font-family: system-ui, sans-serif; font-weight: 800;
      padding: 0.0625rem 0.25rem; border-radius: var(--radius-sm); background: rgba(0, 0, 0, 0.1); border: 0.0625rem solid rgba(0, 0, 0, 0.1);
      &.icon { font-size: 0.85rem; }
    }
  }
}
</style>