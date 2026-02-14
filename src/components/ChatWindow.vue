<script setup lang="ts">
import { ref, watch, nextTick, onMounted, onUnmounted } from 'vue';
import type { Message } from '../types/chat';
import ChatMessage from './ChatMessage.vue';

const props = defineProps<{ messages: Message[]; isLoading: boolean; }>();
const emit = defineEmits<{
  (e: 'retry', id: string): void;
  (e: 'edit', id: string, text: string): void;
  (e: 'delete', id: string): void;
}>();

const containerRef = ref<HTMLDivElement | null>(null);

// Состояние для маркеров
interface Marker {
  id: string;
  top: string;
  height: string;
  role: 'user' | 'model' | 'error' | 'system';
}
const markers = ref<Marker[]>([]);

// Функция расчета позиций маркеров
const updateMarkers = () => {
  if (!containerRef.value) return;

  const container = containerRef.value;
  const scrollHeight = container.scrollHeight;
  const clientHeight = container.clientHeight;

  // Если скролла нет, маркеры не нужны
  if (scrollHeight <= clientHeight) {
    markers.value = [];
    return;
  }

  // Находим все элементы сообщений
  // Важно: ChatMessage рендерит div с классом .message-wrapper
  const messageElements = Array.from(container.children).filter(el =>
      el.classList.contains('message-wrapper') ||
      // На случай, если ChatMessage обернут во что-то (но в вашем коде он корневой)
      el.querySelector('.message-wrapper')
  ) as HTMLElement[];

  const newMarkers: Marker[] = [];

  messageElements.forEach((el, index) => {
    // Сопоставляем DOM элемент с данными сообщения по индексу
    const msg = props.messages[index];
    if (!msg) return;

    // Рассчитываем проценты
    const topPercent = (el.offsetTop / scrollHeight) * 100;
    const heightPercent = (el.offsetHeight / scrollHeight) * 100;

    // Минимальная высота маркера, чтобы его было видно (например, 2px)
    // Преобразуем 2px в проценты относительно высоты скролла, если нужно,
    // но проще задать min-height в CSS.

    newMarkers.push({
      id: msg.id,
      top: `${topPercent}%`,
      height: `${heightPercent}%`,
      role: msg.role
    });
  });

  markers.value = newMarkers;
};

// Scroll to bottom logic + update markers
watch(() => props.messages.length, async () => {
  await nextTick();
  if (!containerRef.value) return;

  const lastMessage = props.messages[props.messages.length - 1];

  if (lastMessage && lastMessage.role === 'user') {
    containerRef.value.scrollTop = containerRef.value.scrollHeight;
  }

  // Маркеры обновляем в любом случае
  updateMarkers();
});

// Наблюдатель за изменением размеров контейнера (например, если текст "печатается" или окно ресайзится)
let resizeObserver: ResizeObserver | null = null;

onMounted(() => {
  if (containerRef.value) {
    resizeObserver = new ResizeObserver(() => {
      updateMarkers();
    });
    // Наблюдаем за самим контейнером, так как изменение его scrollHeight нам важно
    // Но ResizeObserver срабатывает на изменение размеров элемента, а не контента внутри.
    // Поэтому лучше наблюдать за детьми или просто вызывать update почаще.
    // Простой вариант: наблюдать за контейнером
    resizeObserver.observe(containerRef.value);
  }
  // Дополнительно вешаем listener на окно
  window.addEventListener('resize', updateMarkers);
  // Первичный расчет
  updateMarkers();
});

onUnmounted(() => {
  if (resizeObserver) resizeObserver.disconnect();
  window.removeEventListener('resize', updateMarkers);
});

// Так как контент может меняться динамически (печатание ответа, редактирование),
// можно добавить watch на содержимое сообщений, но это может быть ресурсоемко.
// Простой хак: обновлять маркеры при любом скролле или через интервал во время загрузки,
// но пока ограничимся длиной массива.
</script>

<template>
  <div class="chat-container-wrapper">
    <div class="chat-window" ref="containerRef" @scroll="updateMarkers">
      <div v-if="messages.length === 0" class="empty">✨ Начните диалог</div>

      <ChatMessage
          v-for="msg in messages"
          :key="msg.id"
          :message="msg"
          :disabled="isLoading"
          @retry="emit('retry', $event)"
          @edit="(id, text) => emit('edit', id, text)"
          @delete="emit('delete', $event)"
      />

      <div v-if="isLoading" class="loading-bar">
        <div class="dot"></div><div class="dot"></div><div class="dot"></div>
      </div>
    </div>

    <!-- Колонка с маркерами (Миникарта) -->
    <div class="scrollbar-map" v-if="markers.length > 0">
      <div
          v-for="marker in markers"
          :key="marker.id"
          class="marker"
          :class="marker.role"
          :style="{ top: marker.top, height: marker.height }"
      ></div>
    </div>
  </div>
</template>

<style scoped>
/* Обертка нужна для позиционирования карты скролла */
.chat-container-wrapper {
  flex: 1;
  display: flex;
  position: relative; /* Важно для absolute позиционирования карты */
  overflow: hidden;
  height: 100%;
}

.chat-window {
  flex: 1;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  position: relative;
  /* Делаем скроллбар тоньше, чтобы не перекрывал маркеры слишком сильно */
  scrollbar-width: thin;
  scrollbar-color: #444 #212121;
}

/* Стилизация нативного скроллбара (Webkit) */
.chat-window::-webkit-scrollbar {
  width: 8px; /* Ширина чуть больше, чтобы вместить маркеры визуально */
}
.chat-window::-webkit-scrollbar-track {
  background: #212121;
}
.chat-window::-webkit-scrollbar-thumb {
  background-color: #444;
  border-radius: 4px;
  border: 2px solid #212121; /* Отступ чтобы маркеры было видно рядом */
}

.empty { margin: auto; color: #444; font-size: 1.2rem; }
.loading-bar { display: flex; gap: 4px; padding: 20px 20px 20px 72px; }
.dot { width: 6px; height: 6px; background: #444; border-radius: 50%; animation: pulse 1.5s infinite; }
@keyframes pulse { 0%, 100% { opacity: 0.3; } 50% { opacity: 1; } }

/* === Стили для карты маркеров === */
.scrollbar-map {
  position: absolute;
  top: 0;
  right: 0;
  width: 6px; /* Ширина полоски маркеров */
  height: 100%;
  pointer-events: none; /* Чтобы клики проходили сквозь маркеры к скроллбару */
  z-index: 10;
  background: rgba(0,0,0,0.1); /* Легкая подложка (опционально) */
}

.marker {
  position: absolute;
  width: 100%;
  right: 0;
  min-height: 4px; /* Чтобы даже короткие сообщения было видно */
  opacity: 0.6;
  transition: opacity 0.2s;
}

/* Цвета для ролей */
.marker.user {
  background-color: #4caf50; /* Зеленый для пользователя */
}

.marker.model {
  background-color: #2196f3; /* Синий для модели */
}

.marker.error {
  background-color: #f44336; /* Красный для ошибок */
}

/* При наведении делаем ярче */
.chat-container-wrapper:hover .marker {
  opacity: 0.9;
}
</style>