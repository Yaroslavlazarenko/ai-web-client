<script setup lang="ts">
import { useChatStore } from '../../stores/chat';
import { useConfigStore } from '../../stores/config';
import { useUIStore } from '../../stores/ui'; // <--- Импорт
import ChatWindow from '../chat/ChatWindow.vue';
import ChatInput from '../chat/input/ChatInput.vue';

const chat = useChatStore();
const config = useConfigStore();
const ui = useUIStore(); // <--- Инит

// Функция для форматирования токенов (разделение тысяч пробелами)
const formatTokens = (num: number) => num.toLocaleString('en-US')
</script>

<template>
  <section class="chat-interface">
    <header class="chat-header">
      <div class="header-left">

        <!-- КНОПКА ЛЕВОГО САЙДБАРА -->
        <button class="toggle-sidebar-btn" @click="ui.toggleLeft" title="Toggle Sidebar">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <!-- Иконка меняется в зависимости от состояния -->
            <path v-if="ui.isLeftSidebarOpen" d="M19 12H5M12 19l-7-7 7-7"/>
            <path v-else d="M3 12h18M3 6h18M3 18h18"/>
          </svg>
        </button>

        <div class="model-badge" :title="config.selectedModelId">
          <span class="status-dot" :class="{ 'is-active': chat.isGenerating }"></span>
          <span class="model-name">
            {{ config.selectedModelId.replace('models/', '') || 'Select a model' }}
          </span>
        </div>

        <!-- Токены (скрываем на совсем маленьких экранах, если мешает) -->
        <div
            class="token-counter"
            title="Click to recalculate tokens"
            @click="chat.updateSessionTokens(true)"
        >
          <!-- КРУТИЛКА (показывается во время запроса) -->
          <svg v-if="chat.isCountingTokens" class="spinner-mini token-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M21 12a9 9 0 1 1-6.219-8.56"/>
          </svg>

          <!-- ОБЫЧНАЯ ИКОНКА (показывается в покое) -->
          <svg v-else class="token-icon static-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/>
            <path d="M21 3v5h-5"/>
          </svg>

          <span class="token-label">Tokens:</span>
          <span class="token-value">{{ formatTokens(chat.totalSessionTokens) }}</span>

          <!-- Если в инпуте что-то есть, можно показать "будущие" токены (+N) -->
          <span v-if="chat.promptTokens > 0" class="token-plus">
            +{{ formatTokens(chat.promptTokens) }}
          </span>
        </div>
      </div>

      <div class="header-right">
        <div v-if="chat.isGenerating" class="typing-indicator">
          Thinking...
        </div>

        <!-- КНОПКА ПРАВОГО САЙДБАРА -->
        <button class="toggle-sidebar-btn" @click="ui.toggleRight" title="Toggle Settings">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path v-if="ui.isRightSidebarOpen" d="M5 12h14M12 5l7 7-7 7"/>
            <path v-else d="M19 12H5M12 19l-7-7 7-7"/> <!-- Или иконка настроек -->
          </svg>
        </button>
      </div>
    </header>

    <!-- ... остальной код (ChatWindow, Footer) ... -->
    <div class="messages-viewport">
      <ChatWindow />
    </div>

    <footer class="input-area">
      <div class="input-wrapper">
        <ChatInput />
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
  background-color: #212121;
  overflow: hidden;
}

.chat-header {
  height: 60px;
  min-height: 60px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 16px; /* Чуть меньше паддинг, чтобы кнопки влезали */
  background-color: rgba(33, 33, 33, 0.8);
  backdrop-filter: blur(10px);
  border-bottom: 1px solid #333;
  z-index: 10;
}

.header-left, .header-right {
  display: flex;
  align-items: center;
  gap: 12px;
}

/* Стили для кнопок переключения */
.toggle-sidebar-btn {
  background: transparent;
  border: none;
  color: #888;
  cursor: pointer;
  padding: 8px;
  border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.2s;
}

.toggle-sidebar-btn:hover {
  background: rgba(255, 255, 255, 0.05);
  color: #fff;
}

/* Адаптив: скрываем счетчик токенов, если места мало */
@media (max-width: 600px) {
  .token-counter.mobile-hide {
    display: none;
  }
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
  padding: 0 24px 6px 24px;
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
  padding: 4px 10px;
  background: rgba(255, 255, 255, 0.03);
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 8px;
  font-size: 0.75rem;
  color: #888;
  transition: all 0.2s cubic-bezier(0.25, 0.8, 0.25, 1);
  cursor: pointer; /* Делает курсор как у кнопки */
  user-select: none; /* Запрещает выделение текста при двойном клике */
}

.token-value {
  color: var(--accent-color); /* Голубой */
  font-weight: 700;
  margin-left: 4px;
  font-family: 'Fira Code', 'Cascadia Code', monospace;
}

.token-plus {
  display: inline-flex;
  align-items: center;
  margin-left: 6px;
  padding: 1px 5px;
  background: rgba(16, 185, 129, 0.1); /* Очень слабый зеленый фон */
  color: #10b981; /* Мягкий изумрудный цвет */
  border-radius: 4px;
  font-weight: 600;
  font-family: 'Fira Code', monospace;
  font-size: 0.7rem;

  /* Анимация появления */
  animation: tokenPop 0.3s cubic-bezier(0.175, 0.885, 0.32, 1.275);
}

.token-plus::before {
  content: '';
  /* Можно добавить микро-иконку или оставить только текст */
}

@keyframes tokenPop {
  0% {
    opacity: 0;
    transform: scale(0.8) translateX(-5px);
  }
  100% {
    opacity: 1;
    transform: scale(1) translateX(0);
  }
}

.token-counter:hover {
  background: rgba(255, 255, 255, 0.08);
  border-color: rgba(255, 255, 255, 0.3);
  color: #ddd; /* Делает текст чуть ярче */
}

.token-counter:active {
  transform: scale(0.96);
}

.token-icon {
  margin-right: 6px;
  color: var(--accent-color);
}

.static-icon {
  opacity: 0.6;
  transition: opacity 0.2s;
}

.token-counter:hover .static-icon {
  opacity: 1;
}

/* Анимация крутилки */
.spinner-mini {
  animation: spin 1s linear infinite;
  transform-origin: center;
}

@keyframes spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}

.token-label {
  color: inherit;
  font-weight: 500;
  transition: color 0.2s;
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

@media (max-width: 600px) {
  .token-counter {
    display: none; /* Скрываем токены, места мало */
  }

  .chat-header {
    padding: 0 10px; /* Чуть компактнее отступы */
  }

  .model-name {
    max-width: 120px; /* Обрезаем длинные названия моделей */
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .input-area {
    padding: 0 10px 10px; /* Меньше отступов внизу */
  }
}
</style>