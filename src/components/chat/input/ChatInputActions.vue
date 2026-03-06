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

<style lang="scss" scoped>
// --- ОСНОВНОЙ КОНТЕЙНЕР ---
.controls-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 0; // Обертка chat-input-wrapper уже задает отступы
  min-height: 40px;
  gap: 12px;

  @media (max-width: 600px) {
    gap: 8px;
  }
}

// Утилита для скрытия на мобилках
.mobile-hide {
  @media (max-width: 600px) {
    display: none !important;
  }
}

// ==========================================
// --- БЛОК СЛЕВА (Скрепка + Файлы) ---
// ==========================================
.actions-left {
  display: flex;
  align-items: center;
  gap: 8px; // Расстояние между скрепкой и текстом

  .attach-btn {
    background: transparent;
    border: none;
    color: #888;
    cursor: pointer;
    padding: 8px; // Удобная зона для клика
    border-radius: 8px;
    display: flex;
    align-items: center;
    justify-content: center;
    transition: all 0.2s ease;

    &:hover {
      color: #ececec;
      background: rgba(255, 255, 255, 0.08);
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

// ==========================================
// --- БЛОК СПРАВА (Модель + Кнопка) ---
// ==========================================
.actions-right {
  display: flex;
  align-items: center;
  gap: 16px;
  margin-left: auto;

  @media (max-width: 600px) {
    flex: 1;
    gap: 8px;
    justify-content: flex-end;
  }
}

// --- СЕЛЕКТОР МОДЕЛЕЙ ---
.model-select-wrapper {
  width: 220px;

  @media (max-width: 600px) {
    flex: 1;
    width: auto;
    min-width: 120px;
    max-width: 220px;
  }

  // Стилизуем внутренности дочернего компонента ModelSelector
  :deep() {
    .dropdown-menu {
      top: auto;
      bottom: calc(100% + 8px);
      box-shadow: 0 -10px 25px rgba(0, 0, 0, 0.4);
    }

    .selector-trigger {
      height: 38px;
      padding: 0 12px;
      background: transparent;
      border: 1px solid #444;
      border-radius: 10px;

      &:hover {
        background: rgba(255, 255, 255, 0.05);
        border-color: #666;
      }
    }

    .model-label {
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      max-width: 140px;
    }
  }
}

// --- КНОПКА ОТПРАВКИ (RUN / STOP) ---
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

  @media (max-width: 600px) {
    padding: 0 12px;
  }

  // --- Состояние: ГОТОВ К ОТПРАВКЕ ---
  &:not(:disabled):not(.generating) {
    background: #ececec;
    border-color: #fff;
    color: #000;
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.2);

    &:hover {
      background: #fff;
      transform: translateY(-1px);
    }
  }

  // --- Состояние: ГЕНЕРАЦИЯ (Кнопка Stop) ---
  &.generating {
    background: rgba(255, 107, 107, 0.1) !important;
    border-color: #ff6b6b !important;
    color: #ff6b6b !important;

    &:hover {
      background: rgba(255, 107, 107, 0.2) !important;
    }
  }

  // --- Состояние: ОТКЛЮЧЕНО (Пустой инпут) ---
  &:disabled:not(.generating) {
    background: #1e1e1e;
    border-color: #333;
    color: #444;
    cursor: not-allowed;
  }

  // --- Внутренние элементы кнопки ---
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

    @media (max-width: 600px) {
      display: none !important; // Прячем шорткаты на мобилках
    }

    .key {
      font-size: 0.65rem;
      font-family: system-ui, sans-serif;
      font-weight: 800;
      padding: 1px 4px;
      border-radius: 4px;
      background: rgba(0, 0, 0, 0.1);
      border: 1px solid rgba(0, 0, 0, 0.1);

      &.icon {
        font-size: 0.85rem;
      }
    }
  }
}
</style>