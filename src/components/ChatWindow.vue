<script setup lang="ts">
import { ref, watch, nextTick, onMounted, onUnmounted } from 'vue';
import { useChatStore } from '../stores/chat';
import ChatMessage from './ChatMessage.vue';

const chat = useChatStore();
const containerRef = ref<HTMLDivElement | null>(null);
const markers = ref<any[]>([]);

/**
 * Определяет, находится ли пользователь выше "зоны потока".
 * Если пользователь прокрутил вверх более чем на 150px от дна,
 * мы не будем принудительно скроллить его вниз при получении новых сообщений.
 */
const isUserReadingHistory = () => {
  if (!containerRef.value) return false;
  const c = containerRef.value;
  const distanceFromBottom = c.scrollHeight - c.scrollTop - c.clientHeight;
  return distanceFromBottom > 150;
};

/**
 * Пересчитывает позиции маркеров для кастомной полосы прокрутки (миникарты).
 * Вызывается при скролле, изменении состава сообщений или их размера.
 */
const updateMarkers = () => {
  if (!containerRef.value) return;
  const container = containerRef.value;
  const scrollHeight = container.scrollHeight;

  const nodes = container.querySelectorAll('.message-wrapper');
  markers.value = Array.from(nodes).map((el: any, i) => {
    const msg = chat.messages[i];
    return {
      id: msg?.id || i,
      top: `${(el.offsetTop / scrollHeight) * 100}%`,
      height: `${(el.offsetHeight / scrollHeight) * 100}%`,
      role: msg?.role || 'user'
    };
  });
};

/**
 * Следим за изменениями в массиве сообщений.
 */
watch(() => chat.messages.length, async () => {
  const isReading = isUserReadingHistory();

  // Ждем, пока Vue обновит DOM (отрендерит новое сообщение)
  await nextTick();

  if (containerRef.value) {
    if (!isReading) {
      // Если пользователь внизу — плавно докручиваем до нового сообщения
      containerRef.value.scrollTo({
        top: containerRef.value.scrollHeight,
        behavior: 'smooth'
      });
    }
  }
  updateMarkers();
}, { deep: true });

/**
 * ResizeObserver следит за изменением высоты контента внутри чата.
 * Это критично, когда Gemini "печатает" ответ и высота блока растет.
 */
let observer: ResizeObserver;

onMounted(() => {
  updateMarkers();
  observer = new ResizeObserver(() => {
    updateMarkers();
    // Если пользователь не читает историю, подравниваем скролл при росте текста
    if (!isUserReadingHistory() && containerRef.value) {
      containerRef.value.scrollTop = containerRef.value.scrollHeight;
    }
  });

  if (containerRef.value) {
    observer.observe(containerRef.value);
  }
  window.addEventListener('resize', updateMarkers);
});

onUnmounted(() => {
  observer?.disconnect();
  window.removeEventListener('resize', updateMarkers);
});
</script>

<template>
  <div class="chat-container-wrapper">
    <!-- Основное окно скролла -->
    <div class="chat-window" ref="containerRef" @scroll="updateMarkers">

      <!-- Пустое состояние -->
      <div v-if="chat.messages.length === 0" class="empty-state">
        <div class="empty-content">
          <div class="ai-icon">✨</div>
          <h3>How can I help you today?</h3>
          <p>Select a model in settings and start typing below.</p>
        </div>
      </div>

      <!-- Список сообщений -->
      <ChatMessage
          v-for="msg in chat.messages"
          :key="msg.id"
          :message="msg"
      />

      <!-- Индикатор загрузки/генерации -->
      <div v-if="chat.isGenerating" class="loading-bar">
        <div class="typing-dots">
          <span></span><span></span><span></span>
        </div>
        <span class="loading-text">Gemini is typing...</span>
      </div>

      <!-- Технический отступ снизу для красоты -->
      <div class="bottom-spacer"></div>
    </div>

    <!-- Миникарта (визуальные маркеры на полосе прокрутки) -->
    <div class="scrollbar-map" v-if="markers.length > 1">
      <div
          v-for="m in markers"
          :key="m.id"
          class="marker"
          :class="m.role"
          :style="{ top: m.top, height: m.height }"
      ></div>
    </div>
  </div>
</template>

<style scoped>
.chat-container-wrapper {
  flex: 1;
  display: flex;
  position: relative;
  overflow: hidden;
  height: 100%;
  background: #212121;
}

.chat-window {
  flex: 1;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  position: relative;
  scroll-behavior: smooth;
  /* Стилизация скроллбара */
  scrollbar-width: thin;
  scrollbar-color: #333 transparent;
}

/* Webkit скроллбар */
.chat-window::-webkit-scrollbar {
  width: 6px;
}
.chat-window::-webkit-scrollbar-track {
  background: transparent;
}
.chat-window::-webkit-scrollbar-thumb {
  background-color: #333;
  border-radius: 10px;
}

/* Пустое состояние */
.empty-state {
  margin: auto;
  text-align: center;
  padding: 40px;
}

.ai-icon {
  font-size: 3rem;
  margin-bottom: 16px;
  filter: drop-shadow(0 0 10px rgba(79, 172, 254, 0.3));
}

.empty-state h3 {
  color: #fff;
  margin-bottom: 8px;
  font-weight: 500;
}

.empty-state p {
  color: #666;
  font-size: 0.9rem;
}

/* Индикатор загрузки */
.loading-bar {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 24px 20px 24px 72px; /* Выравнивание под текстом сообщений */
}

.typing-dots {
  display: flex;
  gap: 4px;
}

.typing-dots span {
  width: 6px;
  height: 6px;
  background: #4facfe;
  border-radius: 50%;
  animation: bounce 1.4s infinite ease-in-out both;
}

.typing-dots span:nth-child(1) { animation-delay: -0.32s; }
.typing-dots span:nth-child(2) { animation-delay: -0.16s; }

@keyframes bounce {
  0%, 80%, 100% { transform: scale(0); }
  40% { transform: scale(1); }
}

.loading-text {
  font-size: 0.8rem;
  color: #555;
  font-style: italic;
}

.bottom-spacer {
  height: 20px;
  min-height: 20px;
}

/* МИНИКАРТА */
.scrollbar-map {
  position: absolute;
  top: 0;
  right: 0;
  width: 4px;
  height: 100%;
  pointer-events: none;
  z-index: 10;
  background: rgba(255, 255, 255, 0.02);
}

.marker {
  position: absolute;
  width: 100%;
  min-height: 2px;
  opacity: 0.5;
  transition: opacity 0.2s;
}

.marker.user {
  background: #4facfe; /* Голубой для пользователя */
}

.marker.model {
  background: #444; /* Серый для модели */
}

.marker.error {
  background: #ff6b6b; /* Красный для ошибок */
}

.chat-container-wrapper:hover .marker {
  opacity: 0.8;
}
</style>