<script setup lang="ts">
import { ref } from 'vue';
import { useChatStore } from '../../../stores/chat';
import { stripMarkdown } from '../../../utils/textUtils';
import { printSingleMessageAsPdf } from '../../../utils/printService';

const props = defineProps<{
  messageId: string;
  text: string;
  html?: string; // Добавили новый проп
  isEditing: boolean;
  isGenerating: boolean;
  isVertical?: boolean;
}>();

const emit = defineEmits(['edit', 'branch']);
const chat = useChatStore();

const copyState = ref<0 | 1 | 2 | 3>(0);
let copyResetTimer: ReturnType<typeof setTimeout> | null = null;
const showDeleteConfirm = ref(false);
let deleteTimeout: ReturnType<typeof setTimeout> | null = null;

const handleSmartCopy = async () => {
  if (copyResetTimer) clearTimeout(copyResetTimer);

  try {
    // 3-Й КЛИК: Генерируем PDF и сбрасываем состояние
    if (copyState.value === 2) {
      copyState.value = 3;
      // Отправляем отрендеренный HTML (или обычный текст как фолбэк)
      printSingleMessageAsPdf(props.html || `<p>${props.text}</p>`);

      copyResetTimer = setTimeout(() => { copyState.value = 0; }, 3000);
      return;
    }

    // 1-Й И 2-Й КЛИК: Копирование в буфер обмена
    const textToCopy = (copyState.value === 0 || copyState.value === 3)
        ? stripMarkdown(props.text) // 1 клик: Чистый текст
        : props.text;               // 2 клик: Сырой Markdown

    await navigator.clipboard.writeText(textToCopy);

    // Переключаем состояния: 0 -> 1 -> 2
    copyState.value = copyState.value === 0 || copyState.value === 3 ? 1 : 2;
    copyResetTimer = setTimeout(() => { copyState.value = 0; }, 3000);
  } catch (err) {
    console.error('Copy failed:', err);
    copyState.value = 0;
  }
};

const handleDelete = () => {
  if (!showDeleteConfirm.value) {
    showDeleteConfirm.value = true;
    if (deleteTimeout) clearTimeout(deleteTimeout);
    deleteTimeout = setTimeout(() => { showDeleteConfirm.value = false; }, 3000);
  } else {
    chat.deleteMessage(props.messageId);
    showDeleteConfirm.value = false;
  }
};
</script>

<template>
  <div v-if="!isEditing" class="action-buttons" :class="{ 'is-vertical': isVertical }">
    <!-- Умное копирование -->
    <button class="action-btn copy-smart-btn" :class="{ 'copied-clean': copyState === 1, 'copied-raw': copyState === 2, 'copied-pdf': copyState === 3 }" @click="handleSmartCopy">
      <svg v-if="copyState === 0" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
        <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
      </svg>
      <div v-else class="state-icon">
        <span class="txt-label" v-if="copyState === 1">TXT</span>
        <span class="txt-label" v-else-if="copyState === 2">MD</span>
        <span class="txt-label" v-else-if="copyState === 3">PDF</span>

        <svg v-if="copyState === 1 || copyState === 2" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3">
          <polyline v-if="copyState === 1" points="20 6 9 17 4 12"></polyline>
          <path v-else d="M18 6L7 17l-5-5M22 10l-7.5 7.5L13 16"></path>
        </svg>
        <svg v-if="copyState === 3" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M6 14h12v8H6z"/>
        </svg>
      </div>
    </button>

    <!-- Редактировать -->
    <button class="action-btn" @click="emit('edit')" :disabled="isGenerating">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
      </svg>
    </button>

    <!-- Ветка (Branch) - УБРАЛИ :disabled="isGenerating" -->
    <button class="action-btn" @click="emit('branch')" title="Branch from here">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M6 3v12"></path>
        <circle cx="18" cy="6" r="3"></circle>
        <circle cx="6" cy="18" r="3"></circle>
        <path d="M18 9a9 9 0 0 1-9 9"></path>
      </svg>
    </button>

    <!-- Перегенерировать -->
    <button class="action-btn" @click="chat.retry(messageId)" :disabled="isGenerating">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M23 4v6h-6M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path>
      </svg>
    </button>

    <!-- Удалить -->
    <button class="action-btn delete-btn" :class="{ 'confirm-state': showDeleteConfirm }" @click="handleDelete">
      <svg v-if="!showDeleteConfirm" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <polyline points="3 6 5 6 21 6"></polyline>
        <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
      </svg>
      <svg v-else width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M20 6L9 17l-5-5"></path>
      </svg>
    </button>
  </div>
</template>

<style lang="scss" scoped>
// --- Анимации ---
@keyframes popIn {
  from { transform: scale(0.6); opacity: 0; }
  to { transform: scale(1); opacity: 1; }
}

@keyframes shake {
  0%, 100% { transform: translateX(0); }
  25% { transform: translateX(-2px); }
  75% { transform: translateX(2px); }
}

// --- Контейнер кнопок ---
.action-buttons {
  display: flex;
  flex-direction: row;
  justify-content: flex-end;
  align-items: flex-start;
  gap: 6px;

  position: sticky;
  top: 0;
  padding: 0;

  opacity: 0;
  pointer-events: auto;
  z-index: 10;

  transform: translateX(-44px) translateY(-6px);
  transition: all 0.35s cubic-bezier(0.34, 1.56, 0.64, 1);

  // --- СОСТОЯНИЕ ВЕРТИКАЛЬНОГО СТОЛБИКА ---
  &.is-vertical {
    flex-direction: column;
    justify-content: flex-start;
    align-items: flex-end;
    transform: translateX(0) translateY(4px);

    // Красивое "стекло" для плавающих кнопок
    .action-btn {
      background: rgba(35, 35, 35, 0.85);
      backdrop-filter: blur(8px);
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.2);
      border-color: rgba(255, 255, 255, 0.08);

      &:hover:not(:disabled) {
        background: rgba(70, 70, 70, 0.95);
        border-color: #888;
      }
    }
  }

  // --- Адаптив для мобилок ---
  @media (max-width: 768px) {
    // Применяем как к базовому, так и к вертикальному состоянию
    &,
    &.is-vertical {
      position: static;
      opacity: 1 !important; /* Кнопки всегда видны */
      transform: none !important;
      flex-direction: row !important; /* Всегда в ряд */
      justify-content: flex-start;
      flex-wrap: wrap; /* Если не влезут, перенесутся на новую строку */
      gap: 8px;
      padding: 0;
    }
  }
}

// --- САМИ КНОПКИ ---
.action-btn {
  background: #2a2a2a;
  border: 1px solid #444;
  color: #aaa;

  min-width: 28px;
  width: auto;
  height: 28px;
  padding: 0 6px;
  flex-shrink: 0;

  border-radius: 6px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.2s ease;

  // Иконка внутри кнопки
  svg {
    width: 14px;
    height: 14px;
    stroke: currentColor;
    fill: none;
    display: block;
  }

  // Состояния
  &:hover:not(:disabled) {
    color: #fff;
    border-color: #666;
    background: #333;
  }

  &:active:not(:disabled) {
    transform: scale(0.85);
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  // Внутренние элементы умного копирования
  .state-icon {
    display: flex;
    align-items: center;
    gap: 4px;
    font-size: 0.7rem;
    font-weight: 700;
    animation: popIn 0.25s cubic-bezier(0.175, 0.885, 0.32, 1.275);
  }

  .txt-label {
    font-family: 'Fira Code', monospace;
    font-size: 0.65rem;
    font-weight: 800;
    white-space: nowrap;
  }

  // --- СПЕЦИФИЧНЫЕ СТИЛИ: КНОПКА УДАЛЕНИЯ ---
  &.delete-btn {
    &:hover {
      color: #ff6b6b;
      border-color: #ff6b6b;
    }

    &.confirm-state {
      background: #442222;
      color: #ff6b6b;
      border-color: #ff6b6b;
      animation: shake 0.3s ease-in-out;
    }
  }

  // Адаптив размера кнопок
  @media (max-width: 768px) {
    min-width: 34px;
    height: 34px;
    background: #252525; /* Чуть темнее для контраста */
    border-color: #333;
  }
}
</style>