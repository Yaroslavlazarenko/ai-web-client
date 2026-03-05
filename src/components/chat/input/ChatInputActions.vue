<script setup lang="ts">
/**
 * Компонент панели действий для ChatInput.
 * Содержит кнопку вложений, счетчик файлов, выбор модели и кнопку отправки.
 */
import { useConfigStore } from '../../../stores/config';
import ModelSelector from '../../shared/ModelSelector.vue';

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
      <button type="button" class="attach-btn" @click="emit('attach')" title="Attach file or image">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/>
        </svg>
      </button>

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
      <button
          type="button"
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
      </button>
    </div>
  </div>
</template>

<style scoped>
.controls-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 0; /* Обертка chat-input-wrapper уже задает отступы */
  min-height: 40px;
  gap: 12px;
}

/* --- БЛОК СЛЕВА (Скрепка + Файлы) --- */
.actions-left {
  display: flex;
  align-items: center;
  gap: 8px; /* Расстояние между скрепкой и текстом */
}

/* Кнопка прикрепления файла */
.attach-btn {
  background: transparent;
  border: none;
  color: #888;
  cursor: pointer;
  padding: 8px; /* Удобная зона для клика */
  border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.2s ease;
}

.attach-btn:hover {
  color: #ececec;
  background: rgba(255, 255, 255, 0.08);
}

.info-text {
  font-size: 0.75rem;
  color: #666;
  font-weight: 500;
  margin: 0;
  white-space: nowrap;
}

/* --- БЛОК СПРАВА --- */
.actions-right {
  display: flex;
  align-items: center;
  gap: 16px;
  margin-left: auto;
}

/* Селектор моделей (Вложенный) */
.model-select-wrapper {
  width: 220px;
}

.model-select-wrapper :deep(.dropdown-menu) {
  top: auto;
  bottom: calc(100% + 8px);
  box-shadow: 0 -10px 25px rgba(0, 0, 0, 0.4);
}

.model-select-wrapper :deep(.selector-trigger) {
  height: 38px;
  padding: 0 12px;
  background: transparent;
  border: 1px solid #444;
  border-radius: 10px;
}

.model-select-wrapper :deep(.selector-trigger:hover) {
  background: rgba(255, 255, 255, 0.05);
  border-color: #666;
}

.model-select-wrapper :deep(.model-label) {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 140px;
}

/* --- КНОПКА ОТПРАВКИ --- */
.send-btn {
  height: 38px;
  padding: 0 14px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 10px;
  cursor: pointer;
  transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
  border: 1px solid #444;
  background: #2a2a2a;
  color: #888;
  z-index: 1;
  flex-shrink: 0;
}

.send-btn:not(:disabled):not(.generating) {
  background: #ececec;
  border-color: #fff;
  color: #000;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.2);
}

.send-btn:not(:disabled):not(.generating):hover {
  background: #fff;
  transform: translateY(-1px);
}

.send-btn.generating {
  background: rgba(255, 107, 107, 0.1) !important;
  border-color: #ff6b6b !important;
  color: #ff6b6b !important;
}

.send-btn.generating:hover {
  background: rgba(255, 107, 107, 0.2) !important;
}

.send-btn:disabled:not(.generating) {
  background: #1e1e1e;
  border-color: #333;
  color: #444;
  cursor: not-allowed;
}

.btn-content { display: flex; align-items: center; gap: 10px; }
.run-text { font-weight: 700; font-size: 0.85rem; letter-spacing: 0.2px; }
.loader-wrapper { display: flex; margin-left: 8px; }
.shortcut-keys { display: flex; align-items: center; gap: 4px; opacity: 0.5; }

.key {
  font-size: 0.65rem;
  font-family: system-ui, sans-serif;
  font-weight: 800;
  padding: 1px 4px;
  border-radius: 4px;
  background: rgba(0, 0, 0, 0.1);
  border: 1px solid rgba(0, 0, 0, 0.1);
}
.key.icon { font-size: 0.85rem; }

/* --- АДАПТИВНОСТЬ ДЛЯ МОБИЛЬНЫХ ЭКРАНОВ --- */
@media (max-width: 600px) {
  .mobile-hide { display: none !important; }

  .controls-row {
    justify-content: space-between;
    gap: 8px;
  }

  /* Делаем правую часть гибкой, чтобы она заняла всё свободное место */
  .actions-right {
    flex: 1;
    gap: 8px;
    justify-content: flex-end;
  }

  /* Селектор моделей ужимается, но не пропадает */
  .model-select-wrapper {
    flex: 1;
    width: auto;
    min-width: 120px;
    max-width: 220px;
  }

  /* Прячем горячие клавиши (Ctrl+Enter) в кнопке отправки для экономии места */
  .shortcut-keys {
    display: none !important;
  }

  .send-btn {
    padding: 0 12px;
  }
}
</style>