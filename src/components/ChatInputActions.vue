<script setup lang="ts">
/**
 * Компонент панели действий для ChatInput.
 * Содержит счетчик файлов, дисклеймер и кнопку отправки/остановки.
 */
import { computed } from 'vue';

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
</script>

<template>
  <div class="controls-row">
    <!-- Счетчик вложений слева -->
    <p class="info-text">
      {{ attachmentCount > 0 ? `${attachmentCount} files attached` : '' }}
    </p>

    <!-- Центральный дисклеймер -->
    <p class="disclaimer-text">
      Gemini provides information "as is". Critical data should be verified.
    </p>

    <!-- Динамическая кнопка Run / Stop справа -->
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
</template>

<style scoped>
.controls-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 4px 2px;
  position: relative; /* Необходимо для абсолютного позиционирования дисклеймера */
  min-height: 40px;
}

.info-text {
  font-size: 0.75rem;
  color: #555;
  font-weight: 500;
  margin: 0;
  flex: 1; /* Занимает место слева */
}

.disclaimer-text {
  position: absolute;
  left: 50%;
  transform: translateX(-50%);
  font-size: 0.75rem;
  color: #666;
  white-space: nowrap;
  pointer-events: none;
  margin: 0;
  opacity: 0.8;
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
  margin-left: auto; /* Прижимает кнопку к правому краю */
  z-index: 1;
}

/* Активное состояние кнопки (когда можно нажать Run) */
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
  cursor: pointer;
}

.send-btn.generating:hover {
  background: rgba(255, 107, 107, 0.2) !important;
}

/* Отключенная кнопка */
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

/* Шорткаты */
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

/* Адаптивность */
@media (max-width: 600px) {
  .disclaimer-text {
    display: none; /* Скрываем дисклеймер на маленьких экранах, чтобы не мешал */
  }
}
</style>