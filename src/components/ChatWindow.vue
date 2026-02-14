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
const markers = ref<any[]>([]);

/**
 * Проверка: находится ли пользователь в "режиме чтения" (далеко от низа).
 * Если до низа больше одного экрана — мы не имеем права трогать скролл.
 */
const isUserReadingHistory = () => {
  if (!containerRef.value) return false;
  const container = containerRef.value;
  // Расстояние до дна чата
  const distanceFromBottom = container.scrollHeight - container.scrollTop - container.clientHeight;
  // Если пользователь поднялся выше чем на 80% высоты экрана, считаем это чтением
  return distanceFromBottom > (container.clientHeight * 0.8);
};

// Расчет миникарты
const updateMarkers = () => {
  if (!containerRef.value) return;
  const container = containerRef.value;
  const scrollHeight = container.scrollHeight;
  if (scrollHeight <= container.clientHeight) { markers.value = []; return; }

  const messageElements = Array.from(container.children).filter(el =>
      el.classList.contains('message-wrapper')
  ) as HTMLElement[];

  markers.value = messageElements.map((el, index) => {
    const msg = props.messages[index];
    return {
      id: msg?.id,
      top: `${(el.offsetTop / scrollHeight) * 100}%`,
      height: `${(el.offsetHeight / scrollHeight) * 100}%`,
      role: msg?.role
    };
  });
};

// ГЛАВНАЯ ЛОГИКА СКРОЛЛА
watch(() => props.messages.length, async () => {
  // 1. ПРОВЕРЯЕМ: Читает ли пользователь чат в данный момент (ДО обновления высоты)
  const userWasReadingAbove = isUserReadingHistory();
  const lastMessage = props.messages[props.messages.length - 1];

  await nextTick();
  if (!containerRef.value) return;

  // 2. ЕСЛИ ПОЛЬЗОВАТЕЛЬ ЧИТАЕТ ВЫШЕ — ВООБЩЕ НИЧЕГО НЕ ДЕЛАЕМ
  // Скролл останется ровно там, где его оставил пользователь,
  // даже если он отправил сообщение или пришел ответ.
  if (userWasReadingAbove) {
    updateMarkers();
    return;
  }

  // 3. ЕСЛИ ПОЛЬЗОВАТЕЛЬ БЫЛ ВНИЗУ (В ПОТОКЕ ДИАЛОГА)
  if (lastMessage?.role === 'user') {
    // Резко перекидываем вниз к его новому короткому вопросу
    containerRef.value.scrollTop = containerRef.value.scrollHeight;
  }
  else if (lastMessage?.role === 'model') {
    // Плавно примагничиваем к НАЧАЛУ длинного ответа модели
    const messageElements = containerRef.value.querySelectorAll('.message-wrapper');
    const lastEl = messageElements[messageElements.length - 1];
    if (lastEl) {
      lastEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  updateMarkers();
});

// Слушатель для "печатающегося" текста (когда высота сообщения растет в реальном времени)
let resizeObserver: ResizeObserver | null = null;
onMounted(() => {
  if (containerRef.value) {
    resizeObserver = new ResizeObserver(() => {
      // Если мы внизу и текст печатается — можно мягко удерживать низ,
      // но если пользователь хоть чуть-чуть отскроллил вверх — перестаем.
      updateMarkers();
    });
    resizeObserver.observe(containerRef.value);
  }
  window.addEventListener('resize', updateMarkers);
  updateMarkers();
});

onUnmounted(() => {
  if (resizeObserver) resizeObserver.disconnect();
  window.removeEventListener('resize', updateMarkers);
});
</script>

<template>
  <div class="chat-container-wrapper">
    <div class="chat-window" ref="containerRef" @scroll="updateMarkers">
      <div v-if="messages.length === 0" class="empty">✨ Начните диалог</div>

      <!-- Важно: ChatMessage не должен иметь своей логики скролла внутри -->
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

    <!-- Миникарта -->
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