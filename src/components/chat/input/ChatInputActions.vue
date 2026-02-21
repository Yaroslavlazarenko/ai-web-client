<script setup lang="ts">
/**
 * Компонент панели действий для ChatInput.
 * Содержит счетчик файлов, выбор модели и кнопку отправки/остановки.
 */
import { useConfigStore } from '../../../stores/config';
import ModelSelector from '../../shared/ModelSelector.vue';

const props = defineProps<{
  /** Флаг процесса генерации ответа моделью */
  isGenerating: boolean;
  /** Количество текущих вложений (черновиков) */
  attachmentCount: number;
  /** Разрешена ли отправка (есть ли текст или файлы) */
  canSend: boolean;
}>();

const emit = defineEmits<{
  /** Событие отправки сообщения */
  (e: 'send'): void;
  /** Событие принудительной остановки генерации */
  (e: 'stop'): void;
}>();

const config = useConfigStore();
</script>

<template>
  <div class="controls-row">
    <!-- Счетчик вложений слева -->
    <p class="info-text">
      {{ attachmentCount > 0 ? `${attachmentCount} files attached` : '' }}
    </p>

    <!-- ПРАВЫЙ БЛОК: Выбор модели + Кнопка -->
    <div class="actions-right">

      <!-- Селектор моделей -->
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
        <!-- Состояние: Идет генерация (кнопка Stop) -->
        <div v-if="isGenerating" class="btn-content">
          <span class="run-text">Stop</span>
          <div class="loader-wrapper">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
              <rect x="6" y="6" width="12" height="12" rx="2"/>
            </svg>
          </div>
        </div>

        <!-- Состояние: Ожидание (кнопка Run) -->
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
  padding: 4px 2px;
  min-height: 40px;
  gap: 12px;
}

.info-text {
  font-size: 0.75rem;
  color: #555;
  font-weight: 500;
  margin: 0;
  white-space: nowrap;
}

/* --- БЛОК СПРАВА --- */
.actions-right {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-left: auto;
}

/* --- СЕЛЕКТОР МОДЕЛЕЙ (Вложенный) --- */
.model-select-wrapper {
  width: 220px;
}

/* ПЕРЕОПРЕДЕЛЯЕМ ВЫПАДАШКУ ВВЕРХ */
.model-select-wrapper :deep(.dropdown-menu) {
  top: auto;
  bottom: calc(100% + 8px); /* Открывается вверх от кнопки */
  box-shadow: 0 -10px 25px rgba(0, 0, 0, 0.4);
}

/* Делаем кнопку селектора одной высоты с кнопкой Run (38px) */
.model-select-wrapper :deep(.selector-trigger) {
  height: 38px;
  padding: 0 12px;
  background: #2a2a2a;
  border: 1px solid #444;
  border-radius: 10px;
}

.model-select-wrapper :deep(.selector-trigger:hover) {
  background: #333;
}

/* Обрезаем длинные названия моделей, если они не влезают */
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

/* Активное состояние кнопки */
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

/* Состояние генерации (Stop) */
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

.btn-content {
  display: flex;
  align-items: center;
  gap: 10px;
}

.run-text {
  font-weight: 700;
  font-size: 0.85rem;
  letter-spacing: 0.2px;
}

.loader-wrapper {
  display: flex;
  margin-left: 8px;
}

.shortcut-keys {
  display: flex;
  align-items: center;
  gap: 4px;
  opacity: 0.5;
}

.key {
  font-size: 0.65rem;
  font-family: system-ui, sans-serif;
  font-weight: 800;
  padding: 1px 4px;
  border-radius: 4px;
  background: rgba(0, 0, 0, 0.1);
  border: 1px solid rgba(0, 0, 0, 0.1);
}

.key.icon {
  font-size: 0.85rem;
}

/* --- АДАПТИВНОСТЬ ДЛЯ МОБИЛЬНЫХ ЭКРАНОВ --- */
@media (max-width: 600px) {
  .info-text {
    display: none; /* Скрываем текст о файлах, если места совсем нет */
  }
  .actions-right {
    width: 100%; /* Растягиваем блок управления на всю ширину */
  }
  .model-select-wrapper {
    flex: 1; /* Селектор занимает оставшееся место */
  }
  .model-select-wrapper :deep(.model-label) {
    max-width: 100px;
  }
}
</style>