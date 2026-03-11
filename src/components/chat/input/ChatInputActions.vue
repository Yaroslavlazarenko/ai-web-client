<script setup lang="ts">
import { useConfigStore } from '../../../stores/config';
import ModelSelector from '../../shared/ModelSelector.vue';
import BaseButton from '../../ui/BaseButton.vue';

const props = defineProps<{
  isGenerating: boolean;
  attachmentCount: number;
  canSend: boolean;
}>();

const emit = defineEmits<{
  (e: 'send'): void;
  (e: 'stop'): void;
  (e: 'attach'): void;
}>();

const config = useConfigStore();
</script>

<template>
  <div class="controls-row">
    <!-- ЛЕВАЯ ЧАСТЬ: Скрепка + Инфо о файлах -->
    <div class="actions-left">
      <BaseButton class="attach-btn" @click="emit('attach')" title="Attach file or image">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/>
        </svg>
      </BaseButton>

      <p v-if="attachmentCount > 0" class="info-text mobile-hide">
        {{ attachmentCount }} file{{ attachmentCount > 1 ? 's' : '' }} attached
      </p>
    </div>

    <!-- ПРАВАЯ ЧАСТЬ: Выбор модели + Кнопка -->
    <div class="actions-right">
      <div class="model-select-wrapper">
        <ModelSelector
            v-model="config.selectedModelId"
            :models="config.sortedModels"
            :is-loading="config.isLoading"
            @refresh="config.refreshModels(true)"
        />
      </div>

      <!-- Динамическая кнопка Run / Stop -->
      <BaseButton
          class="send-btn"
          :class="{ 'generating': isGenerating }"
          :disabled="!canSend && !isGenerating"
          @click="isGenerating ? emit('stop') : emit('send')"
      >
        <div v-if="isGenerating" class="btn-content">
          <span class="run-text">Stop</span>
          <div class="loader-wrapper">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
              <rect x="6" y="6" width="12" height="12" rx="2"/>
            </svg>
          </div>
        </div>

        <div v-else class="btn-content">
          <span class="run-text">Run</span>
          <div class="shortcut-keys">
            <span class="key">Ctrl</span>
            <span class="key icon">↵</span>
          </div>
        </div>
      </BaseButton>
    </div>
  </div>
</template>

<style lang="scss" scoped>
.controls-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 0;
  min-height: 40px;
  gap: 12px;
  width: 100%; /* ВАЖНО: Заставляем строку не выходить за рамки */

  @media (max-width: 600px) { gap: 8px; }
}

.mobile-hide {
  @media (max-width: 600px) { display: none !important; }
}

.actions-left {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0; /* ВАЖНО: Запрещаем левой части (скрепке) сжиматься */

  .base-button.attach-btn {
    background: transparent !important;
    border: none !important;
    color: #888 !important;
    padding: 8px !important;
    border-radius: 8px !important;
    width: auto; height: auto;

    &:hover {
      color: #ececec !important;
      background: rgba(255, 255, 255, 0.08) !important;
    }
  }

  .info-text {
    font-size: 0.75rem;
    color: #666;
    font-weight: 500;
    margin: 0;
    white-space: nowrap;
  }
}

.actions-right {
  display: flex;
  align-items: center;
  gap: 16px;
  margin-left: auto;

  /* НОВЫЕ ПРАВИЛА: Позволяем правому блоку сжиматься */
  flex: 1;
  justify-content: flex-end;
  min-width: 0;

  @media (max-width: 600px) {
    gap: 8px;
  }
}


/* ЗАМЕНИ ЭТОТ БЛОК */
.model-select-wrapper {
  flex: 1; /* Занимает доступное свободное пространство */
  max-width: 280px; /* Позволяем кнопке стать шире на десктопе */
  min-width: 0; /* ВАЖНО: Разрешаем контейнеру сжиматься на мобилках */
  display: flex;
  justify-content: flex-end; /* Прижимаем к правой кнопке Send */

  :deep(.model-selector) {
    width: 100%;
  }

  :deep() {
    .dropdown-menu { top: auto; bottom: calc(100% + 8px); box-shadow: 0 -10px 25px rgba(0, 0, 0, 0.4); }
    .selector-trigger {
      height: 38px; padding: 0 12px; background: transparent; border: 1px solid #444; border-radius: 10px;
      &:hover { background: rgba(255, 255, 255, 0.05); border-color: #666; }
    }
  }
}

.base-button.send-btn {
  height: 38px !important;
  padding: 0 14px !important;
  border-radius: 10px !important;
  border: 1px solid #444 !important;
  background: #2a2a2a !important;
  color: #888 !important;
  flex-shrink: 0;

  @media (max-width: 600px) { padding: 0 12px !important; }

  &:not(:disabled):not(.generating) {
    background: #ececec !important;
    border-color: #fff !important;
    color: #000 !important;
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.2) !important;

    &:hover { background: #fff !important; transform: translateY(-1px); }
  }

  &.generating {
    background: rgba(255, 107, 107, 0.1) !important;
    border-color: #ff6b6b !important;
    color: #ff6b6b !important;
    &:hover { background: rgba(255, 107, 107, 0.2) !important; }
  }

  &:disabled:not(.generating) {
    background: #1e1e1e !important;
    border-color: #333 !important;
    color: #444 !important;
    cursor: not-allowed;
  }

  .btn-content { display: flex; align-items: center; gap: 10px; }
  .run-text { font-weight: 700; font-size: 0.85rem; letter-spacing: 0.2px; }
  .loader-wrapper { display: flex; margin-left: 8px; }

  .shortcut-keys {
    display: flex; align-items: center; gap: 4px; opacity: 0.5;
    @media (max-width: 600px) { display: none !important; }
    .key {
      font-size: 0.65rem; font-family: system-ui, sans-serif; font-weight: 800;
      padding: 1px 4px; border-radius: 4px; background: rgba(0, 0, 0, 0.1); border: 1px solid rgba(0, 0, 0, 0.1);
      &.icon { font-size: 0.85rem; }
    }
  }
}
</style>