<script setup lang="ts">
import { ref, watch, nextTick } from 'vue';
import { useChatStore } from '../stores/chat';

const chat = useChatStore();
const text = ref('');
const textareaRef = ref<HTMLTextAreaElement | null>(null);

/**
 * Автоматическая регулировка высоты текстового поля
 */
const adjustHeight = () => {
  if (!textareaRef.value) return;
  textareaRef.value.style.height = 'auto';
  // Ограничиваем максимальную высоту (200px)
  const newHeight = Math.min(textareaRef.value.scrollHeight, 200);
  textareaRef.value.style.height = newHeight + 'px';
};

// Следим за текстом для изменения высоты
watch(text, () => {
  nextTick(adjustHeight);
});

/**
 * Логика отправки сообщения
 */
const handleSend = () => {
  const trimmedText = text.value.trim();
  if (!trimmedText || chat.isGenerating) return;

  chat.sendMessage(trimmedText);
  text.value = '';

  nextTick(() => {
    if (textareaRef.value) {
      textareaRef.value.style.height = 'auto';
    }
  });
};

/**
 * Обработка клавиш:
 * Enter -> Перенос строки
 * Ctrl + Enter (или Cmd + Enter) -> Отправка
 */
const onKeydown = (e: KeyboardEvent) => {
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
    e.preventDefault();
    handleSend();
  }
};
</script>

<template>
  <div class="input-container">

    <!-- 1. Область ввода текста -->
    <div class="input-box" :class="{ 'is-focused': text.length > 0 }">
      <textarea
          ref="textareaRef"
          v-model="text"
          @keydown="onKeydown"
          placeholder="Message Gemini..."
          :disabled="chat.isGenerating"
          rows="1"
      ></textarea>
    </div>

    <!-- 2. Нижняя панель (Дисклеймер слева, Кнопка справа) -->
    <div class="controls-row">
      <p class="info-text">Gemini can make mistakes. Check important info.</p>

      <button
          @click="handleSend"
          :disabled="!text.trim() || chat.isGenerating"
          class="send-btn"
          :class="{ 'generating': chat.isGenerating }"
      >
        <!-- Лоадер -->
        <div v-if="chat.isGenerating" class="loader-wrapper">
          <svg class="spinner" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
            <path d="M12 2v4m0 12v4M4.93 4.93l2.83 2.83m8.48 8.48l2.83 2.83M2 12h4m12 0h4M4.93 19.07l2.83-2.83m8.48-8.48l2.83-2.83"></path>
          </svg>
        </div>

        <!-- Текст кнопки -->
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
.input-container {
  width: 100%;
  max-width: 800px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

/* Стили текстового блока */
.input-box {
  display: flex;
  background: #2f2f2f;
  border: 1px solid #424242;
  border-radius: 12px;
  padding: 12px;
  transition: all 0.2s ease;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.1);
}

.input-box:focus-within {
  border-color: #555;
  background: #353535;
}

textarea {
  width: 100%;
  background: transparent;
  border: none;
  color: #ececec;
  font-family: inherit;
  font-size: 1rem;
  line-height: 1.5;
  padding: 0;
  resize: none;
  outline: none;
  max-height: 200px;
  overflow-y: auto;
}

textarea::placeholder {
  color: #8e8e8e;
}

/* Нижняя панель */
.controls-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 0 4px;
}

/* Дисклеймер */
.info-text {
  font-size: 0.75rem;
  color: #666;
  margin: 0;
}

/* Кнопка отправки */
.send-btn {
  height: 32px; /* Уменьшенная высота */
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 6px;

  /* Темный фон вместо белого */
  background: #2a2a2a;
  border: 1px solid #444;
  color: #ccc;

  cursor: pointer;
  transition: all 0.2s ease;
  padding: 0 10px;
  font-size: 0.8rem;
}

.send-btn:hover:not(:disabled) {
  background: #333;
  border-color: #666;
  color: #fff;
  transform: translateY(-1px);
}

.send-btn:disabled {
  background: #222;
  border-color: #333;
  color: #555;
  cursor: not-allowed;
}

/* Контент внутри кнопки */
.btn-content {
  display: flex;
  align-items: center;
  gap: 8px;
}

.run-text {
  font-weight: 600;
  letter-spacing: 0.5px;
}

/* Горячие клавиши */
.shortcut-keys {
  display: flex;
  align-items: center;
  gap: 3px;
  opacity: 0.5;
}

.key {
  font-size: 0.7rem;
  font-family: monospace;
}

.key.icon {
  font-size: 0.8rem;
  line-height: 1;
}

/* Лоадер */
.send-btn.generating {
  min-width: 60px;
  color: #4facfe;
  border-color: #4facfe;
}

.spinner {
  animation: rotate 2s linear infinite;
}

@keyframes rotate {
  100% { transform: rotate(360deg); }
}

/* Скроллбар внутри textarea */
textarea::-webkit-scrollbar {
  width: 5px;
}
textarea::-webkit-scrollbar-track {
  background: transparent;
}
textarea::-webkit-scrollbar-thumb {
  background: #444;
  border-radius: 10px;
}
</style>