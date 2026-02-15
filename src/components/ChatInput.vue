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
  // Ограничиваем максимальную высоту (например, 200px), чтобы поле не уходило за экран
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

  // Очищаем поле
  text.value = '';

  // Сбрасываем высоту к начальной (rows="1") после очистки
  nextTick(() => {
    if (textareaRef.value) {
      textareaRef.value.style.height = 'auto';
    }
  });
};

/**
 * Обработка клавиш: Enter отправляет, Shift+Enter создает новую строку
 */
const onKeydown = (e: KeyboardEvent) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    handleSend();
  }
};
</script>

<template>
  <div class="input-container">
    <div class="input-box" :class="{ 'is-focused': text.length > 0 }">
      <textarea
          ref="textareaRef"
          v-model="text"
          @keydown="onKeydown"
          placeholder="Message Gemini..."
          :disabled="chat.isGenerating"
          rows="1"
      ></textarea>

      <button
          @click="handleSend"
          :disabled="!text.trim() || chat.isGenerating"
          class="send-btn"
          :class="{ 'generating': chat.isGenerating }"
      >
        <!-- Иконка стрелки (когда готов к отправке) -->
        <svg v-if="!chat.isGenerating" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
          <line x1="12" y1="19" x2="12" y2="5"></line>
          <polyline points="5 12 12 5 19 12"></polyline>
        </svg>

        <!-- Иконка лоадера (когда идет генерация) -->
        <svg v-else class="spinner" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
          <path d="M12 2v4m0 12v4M4.93 4.93l2.83 2.83m8.48 8.48l2.83 2.83M2 12h4m12 0h4M4.93 19.07l2.83-2.83m8.48-8.48l2.83-2.83"></path>
        </svg>
      </button>
    </div>
    <p class="info-text">Gemini can make mistakes. Check important info.</p>
  </div>
</template>

<style scoped>
.input-container {
  width: 100%;
  max-width: 800px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.input-box {
  display: flex;
  align-items: flex-end;
  gap: 12px;
  background: #2f2f2f;
  border: 1px solid #424242;
  border-radius: 16px;
  padding: 10px 12px;
  transition: all 0.2s ease;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.1);
}

.input-box:focus-within {
  border-color: #666;
  background: #353535;
}

textarea {
  flex: 1;
  background: transparent;
  border: none;
  color: #ececec;
  font-family: inherit;
  font-size: 1rem;
  line-height: 1.5;
  padding: 8px 4px;
  resize: none;
  outline: none;
  max-height: 200px;
  overflow-y: auto;
}

textarea::placeholder {
  color: #8e8e8e;
}

textarea:disabled {
  cursor: not-allowed;
  opacity: 0.6;
}

.send-btn {
  width: 36px;
  height: 36px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 10px;
  background: #fff;
  color: #000;
  border: none;
  cursor: pointer;
  transition: all 0.2s ease;
  flex-shrink: 0;
  margin-bottom: 2px;
}

.send-btn:hover:not(:disabled) {
  background: #e0e0e0;
  transform: scale(1.05);
}

.send-btn:disabled {
  background: #494949;
  color: #2a2a2a;
  cursor: not-allowed;
}

.send-btn.generating {
  background: transparent;
  color: #4facfe;
}

.spinner {
  animation: rotate 2s linear infinite;
}

@keyframes rotate {
  100% { transform: rotate(360deg); }
}

.info-text {
  font-size: 0.75rem;
  color: #666;
  text-align: center;
  margin: 0;
}

/* Кастомизация скроллбара внутри textarea */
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