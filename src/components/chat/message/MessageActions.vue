<script setup lang="ts">
import { ref } from 'vue';
import { useChatStore } from '../../../stores/chat';
import { stripMarkdown } from '../../../utils/textUtils';

const props = defineProps<{
  messageId: string;
  text: string;
  isEditing: boolean;
  isGenerating: boolean;
}>();

const emit = defineEmits(['edit', 'simpleSave', 'branch']);
const chat = useChatStore();

const copyState = ref<0 | 1 | 2>(0);
let copyResetTimer: ReturnType<typeof setTimeout> | null = null;
const showDeleteConfirm = ref(false);
let deleteTimeout: ReturnType<typeof setTimeout> | null = null;

const handleSmartCopy = async () => {
  if (copyResetTimer) clearTimeout(copyResetTimer);
  try {
    const textToCopy = (copyState.value === 0 || copyState.value === 2)
        ? stripMarkdown(props.text)
        : props.text;

    await navigator.clipboard.writeText(textToCopy);
    copyState.value = copyState.value === 1 ? 2 : 1;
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
  <div class="action-buttons">
    <!-- Кнопка сохранения при редактировании -->
    <button v-if="isEditing" class="action-btn save-check-btn" @click="emit('simpleSave')" title="Save (Alt + Enter)">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#4caf50" stroke-width="3">
        <polyline points="20 6 9 17 4 12"></polyline>
      </svg>
    </button>

    <template v-else>
      <!-- Умное копирование -->
      <button class="action-btn copy-smart-btn" :class="{ 'copied-clean': copyState === 1, 'copied-raw': copyState === 2 }" @click="handleSmartCopy">
        <svg v-if="copyState === 0" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
          <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
        </svg>
        <div v-else class="state-icon">
          <span class="txt-label">{{ copyState === 1 ? 'TXT' : 'MD' }}</span>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3">
            <polyline v-if="copyState === 1" points="20 6 9 17 4 12"></polyline>
            <path v-else d="M18 6L7 17l-5-5M22 10l-7.5 7.5L13 16"></path>
          </svg>
        </div>
      </button>

      <!-- Редактировать -->
      <button class="action-btn" @click="emit('edit')" :disabled="isGenerating">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
        </svg>
      </button>

      <!-- Ветка (Branch) -->
      <button class="action-btn" @click="emit('branch')" :disabled="isGenerating" title="Branch from here">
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
      <button class="action-btn delete-btn" :class="{ 'confirm-state': showDeleteConfirm }" @click="handleDelete" :disabled="isGenerating">
        <svg v-if="!showDeleteConfirm" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <polyline points="3 6 5 6 21 6"></polyline>
          <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
        </svg>
        <svg v-else width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M20 6L9 17l-5-5"></path>
        </svg>
      </button>
    </template>
  </div>
</template>

<style scoped>
/* Контейнер кнопок */
.action-buttons {
  display: flex;
  gap: 6px;
  /* Важно: кнопки прилипают к верху сообщения при скролле длинных текстов */
  position: sticky;
  top: -4px;
  padding: 0 0 8px 20px;
  /* Изначально скрыты, проявляются при наведении на .message-wrapper (в родителе) */
  opacity: 0;
  transition: opacity 0.2s ease;
  pointer-events: auto;
}

/* Базовый стиль кнопки */
.action-btn {
  background: #2a2a2a;
  border: 1px solid #444;
  color: #aaa;
  padding: 6px;
  border-radius: 6px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
}

.action-btn svg {
  stroke: currentColor;
  fill: none;
  display: block;
}

/* Ховер эффекты */
.action-btn:hover:not(:disabled) {
  color: #fff;
  border-color: #666;
  background: #333;
}

.action-btn:active:not(:disabled) {
  transform: scale(0.92);
}

.action-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

/* --- УМНОЕ КОПИРОВАНИЕ --- */
.copy-smart-btn {
  min-width: 34px; /* Чтобы ширина не прыгала при появлении текста TXT/MD */
}

/* Состояние 1: Скопирован чистый текст (Зеленый) */
.copy-smart-btn.copied-clean {
  background: rgba(76, 175, 80, 0.15);
  border-color: rgba(76, 175, 80, 0.5);
  color: #81c784;
}

/* Состояние 2: Скопирован Markdown (Фиолетовый) */
.copy-smart-btn.copied-raw {
  background: rgba(123, 31, 162, 0.15);
  border-color: rgba(123, 31, 162, 0.5);
  color: #ce93d8;
}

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
  letter-spacing: -0.5px;
}

/* --- УДАЛЕНИЕ --- */
.action-btn.delete-btn:hover {
  color: #ff6b6b;
  border-color: #ff6b6b;
}

.delete-btn.confirm-state {
  background: #442222;
  color: #ff6b6b;
  border-color: #ff6b6b;
  animation: shake 0.3s ease-in-out;
}

/* --- РЕДАКТИРОВАНИЕ --- */
.save-check-btn {
  border-color: rgba(76, 175, 80, 0.4);
  background: rgba(76, 175, 80, 0.1);
}

.save-check-btn:hover {
  background: rgba(76, 175, 80, 0.2);
  border-color: #4caf50;
}

/* --- АНИМАЦИИ --- */
@keyframes popIn {
  from { transform: scale(0.6); opacity: 0; }
  to { transform: scale(1); opacity: 1; }
}

@keyframes shake {
  0%, 100% { transform: translateX(0); }
  25% { transform: translateX(-2px); }
  75% { transform: translateX(2px); }
}

/* Плавное вращение иконки регенерации (если нужно будет добавить класс при загрузке) */
.is-busy {
  animation: rotate 1s linear infinite;
  pointer-events: none;
  opacity: 0.6;
}

@keyframes rotate {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}
</style>