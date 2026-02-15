<script setup lang="ts">
import { useChatStore } from '../stores/chat';
import { useConfigStore } from '../stores/config';
import ChatWindow from './ChatWindow.vue';
import ChatInput from './ChatInput.vue';

/**
 * Инициализируем сторы.
 * Теперь нам не нужно передавать данные через пропсы сверху вниз (Prop Drilling),
 * так как дочерние компоненты (ChatWindow) могут сами обращаться к ChatStore.
 */
const chat = useChatStore();
const config = useConfigStore();
</script>

<template>
  <section class="chat-interface">
    <!-- Верхняя панель с информацией о текущей модели -->
    <header class="chat-header">
      <div class="header-left">
        <div class="model-badge" :title="config.selectedModelId">
          <span class="status-dot" :class="{ 'is-active': chat.isGenerating }"></span>
          <span class="model-name">
            {{ config.selectedModelId.replace('models/', '') || 'Select a model' }}
          </span>
        </div>

        <!-- НОВЫЙ БЛОК: СЧЕТЧИК ТОКЕНОВ -->
        <div class="token-counter">
          <span class="token-label">Total:</span>
          <span class="token-value total">{{ chat.totalSessionTokens }}</span>
          <span class="token-separator">/</span>
          <span class="token-label">Prompt:</span>
          <span class="token-value">{{ chat.totalSessionPromptTokens }}</span>
          <span class="token-separator">/</span>
          <span class="token-label">Completion:</span>
          <span class="token-value">{{ chat.totalSessionCompletionTokens }}</span>
        </div>
      </div>

      <div class="header-right">
        <div v-if="chat.isGenerating" class="typing-indicator">
          Gemini is thinking...
        </div>
      </div>
    </header>

    <!--
      Окно сообщений.
      В текущей реализации ChatWindow сам может брать данные из стора,
      но мы оставляем передачу пропсов, если ваш ChatWindow настроен как "презентационный".
    -->
    <div class="messages-viewport">
      <ChatWindow />
    </div>

    <!-- Нижняя область ввода -->
    <footer class="input-area">
      <div class="input-wrapper">
        <ChatInput />
        <p class="disclaimer">
          Gemini provides information "as is". Critical data should be verified.
        </p>
      </div>
    </footer>
  </section>
</template>

<style scoped>
/**
 * ГЛАВНЫЙ КОНТЕЙНЕР
 * Занимает всю доступную область справа от сайдбара
 */
.chat-interface {
  display: flex;
  flex-direction: column;
  height: 100%;
  width: 100%;
  background-color: #212121; /* Основной темный фон чата */
  overflow: hidden;
}

/**
 * ХЕДЕР ЧАТА
 */
.chat-header {
  height: 60px;
  min-height: 60px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 24px;
  background-color: rgba(33, 33, 33, 0.8);
  backdrop-filter: blur(10px);
  border-bottom: 1px solid #333;
  z-index: 10;
}

.header-left {
  display: flex;
  align-items: center;
  gap: 16px; /* Добавляем отступ между элементами */
}

.model-badge {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 6px 12px;
  background: #2f2f2f;
  border: 1px solid #444;
  border-radius: 20px;
  font-size: 0.85rem;
  color: #ececec;
}

.status-dot {
  width: 8px;
  height: 8px;
  background-color: #4caf50;
  border-radius: 50%;
  transition: all 0.3s ease;
}

.status-dot.is-active {
  background-color: #fb1;
  box-shadow: 0 0 8px #fb1;
  animation: pulse 1.5s infinite;
}

@keyframes pulse {
  0% { transform: scale(1); opacity: 1; }
  50% { transform: scale(1.2); opacity: 0.5; }
  100% { transform: scale(1); opacity: 1; }
}

.typing-indicator {
  font-size: 0.8rem;
  color: #888;
  font-style: italic;
}

/**
 * ОБЛАСТЬ СООБЩЕНИЙ
 */
.messages-viewport {
  flex-grow: 1;
  position: relative;
  overflow: hidden; /* Скролл управляется внутри ChatWindow */
}

/**
 * ОБЛАСТЬ ВВОДА (ФУТЕР)
 */
.input-area {
  padding: 0 24px 24px 24px;
  display: flex;
  justify-content: center;
  background: linear-gradient(to top, #212121 80%, transparent);
}

.input-wrapper {
  width: 100%;
  max-width: 800px; /* Ограничиваем ширину для удобства чтения */
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.disclaimer {
  font-size: 0.7rem;
  color: #666;
  text-align: center;
  margin: 0;
}
.token-counter {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 0.75rem;
  background: #2f2f2f;
  padding: 4px 10px;
  border-radius: 12px;
  border: 1px solid #444;
}

.token-label {
  color: #777;
  font-weight: 500;
}

.token-value {
  color: #4facfe;
  font-weight: 700;
  font-family: monospace;
}

.token-separator {
  color: #444;
}
.token-value.total {
  color: #81c784; /* Зеленый цвет для общего количества */
  font-weight: 700;
}
/* Стили для мобильных устройств (если нужно) */
@media (max-width: 768px) {
  .chat-header {
    padding: 0 16px;
  }
  .input-area {
    padding: 12px;
  }
}
</style>