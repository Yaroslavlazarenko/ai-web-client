<script setup lang="ts">
import { ref, watch, nextTick, onMounted, onUnmounted } from 'vue';
import { useChatStore } from '../../stores/chat';
import ChatMessage from './message/ChatMessage.vue';

const chat = useChatStore();
const containerRef = ref<HTMLDivElement | null>(null);
const markers = ref<any[]>([]);

// Состояние для отображения кнопки скролла
const showScrollDownBtn = ref(false);
const hasNewMessagesWhileScrolled = ref(false);
// ID первого нового сообщения, появившегося пока мы наверху. Ключевая переменная.
const newUnreadMessageId = ref<string | null>(null);

/**
 * Определяет, находится ли пользователь выше "зоны потока".
 */
const isUserReadingHistory = () => {
  if (!containerRef.value) return false;
  const c = containerRef.value;
  const distanceFromBottom = c.scrollHeight - c.scrollTop - c.clientHeight;
  return distanceFromBottom > 200; // Порог появления кнопки
};

/**
 * УМНЫЙ СКРОЛЛ ВНИЗ
 * Проверяет, есть ли конкретное сообщение, к которому надо перейти.
 */
const smartScrollDown = () => {
  if (!containerRef.value) return;

  // Если есть ID нового сообщения — скроллим к нему
  if (hasNewMessagesWhileScrolled.value && newUnreadMessageId.value) {
    const newMsgEl = containerRef.value.querySelector(`[data-message-id="${newUnreadMessageId.value}"]`);
    if (newMsgEl) {
      newMsgEl.scrollIntoView({
        behavior: 'smooth',
        block: 'start' // <-- ВОТ КЛЮЧЕВОЙ МОМЕНТ: К НАЧАЛУ СООБЩЕНИЯ
      });
    } else {
      // Fallback на случай, если элемент не найден (маловероятно)
      containerRef.value.scrollTo({ top: containerRef.value.scrollHeight, behavior: 'smooth' });
    }
  } else {
    // Стандартное поведение: в самый низ
    containerRef.value.scrollTo({ top: containerRef.value.scrollHeight, behavior: 'smooth' });
  }

  // Сбрасываем состояния после клика
  showScrollDownBtn.value = false;
  hasNewMessagesWhileScrolled.value = false;
  newUnreadMessageId.value = null;
};

/**
 * Обработчик скролла для показа/скрытия кнопки
 */
const handleScroll = () => {
  updateMarkers();
  const isUp = isUserReadingHistory();
  showScrollDownBtn.value = isUp;

  if (!isUp) {
    hasNewMessagesWhileScrolled.value = false;
    newUnreadMessageId.value = null;
  }

  // Сохраняем позицию в стор (чтобы зафиксировать в localStorage через watch)
  if (chat.currentSessionId && containerRef.value) {
    chat.saveSessionScroll(chat.currentSessionId, containerRef.value.scrollTop);
  }
};

/**
 * Обновление маркеров на миникарте
 */
const updateMarkers = () => {
  if (!containerRef.value) return;
  const container = containerRef.value;
  const scrollHeight = container.scrollHeight;
  const nodes = container.querySelectorAll('.message-wrapper');
  markers.value = Array.from(nodes).map((el: any, i) => {
    const msg = chat.messages[i];
    return { id: msg?.id || i, top: `${(el.offsetTop / scrollHeight) * 100}%`, height: `${(el.offsetHeight / scrollHeight) * 100}%`, role: msg?.role || 'user' };
  });
};

/**
 * Главный наблюдатель за сообщениями
 */
watch(() => chat.messages.length, async (newLen, oldLen) => {
  if (newLen <= oldLen) {
    updateMarkers();
    return;
  }

  const isReading = isUserReadingHistory();
  const lastMsgData = chat.messages[newLen - 1];

  // Если мы наверху, просто показываем индикатор, но не скроллим
  if (isReading) {
    hasNewMessagesWhileScrolled.value = true;
    // Запоминаем ID первого нового сообщения
    if (!newUnreadMessageId.value) {
      newUnreadMessageId.value = lastMsgData.id;
    }
  }

  await nextTick();

  // Скроллим автоматически, только если пользователь находится внизу
  if (containerRef.value && !isReading) {
    const lastEl = containerRef.value.querySelector('.message-wrapper:last-child') as HTMLElement;
    if (lastEl) {
      if (lastMsgData.role === 'model') {
        lastEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else { // Если сообщение от пользователя
        smartScrollDown(); // просто скроллим вниз
      }
    }
  }

  updateMarkers();
}, { deep: true });

watch(() => chat.currentSessionId, async (newId, oldId) => {
  // 1. Перед уходом из старого чата — сохраняем его позицию
  if (oldId && containerRef.value) {
    chat.saveSessionScroll(oldId, containerRef.value.scrollTop);
  }

  // Ждем, пока Vue отрисует сообщения нового чата
  await nextTick();

  // 2. При входе в новый чат — восстанавливаем позицию
  if (newId && containerRef.value) {
    const session = chat.sessions.find(s => s.id === newId);
    if (session && typeof session.lastScrollTop === 'number') {
      containerRef.value.scrollTop = session.lastScrollTop;
    } else {
      // Если позиции нет (новый чат) — скроллим в самый низ
      containerRef.value.scrollTop = containerRef.value.scrollHeight;
    }
  }

  // Обновляем маркеры на миникарте для нового контекста
  updateMarkers();
}, { immediate: true });


let observer: ResizeObserver;

onMounted(() => {
  updateMarkers();
  observer = new ResizeObserver(() => {
    updateMarkers();
    // Авто-скролл при изменении размера (например, загрузка картинок),
    // но только если мы внизу и не идет генерация текста
    if (!chat.isGenerating && !isUserReadingHistory() && containerRef.value) {
      containerRef.value.scrollTop = containerRef.value.scrollHeight;
    }
  });

  if (containerRef.value) observer.observe(containerRef.value);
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
    <div class="chat-window" ref="containerRef" @scroll="handleScroll">

      <div v-if="chat.messages.length === 0" class="empty-state">
        <div class="empty-content">
          <h3>How can I help you today?</h3>
          <p>Select a model in settings and start typing below.</p>
        </div>
      </div>

      <!-- Добавляем data-атрибут для легкого поиска элемента -->
      <ChatMessage
          v-for="msg in chat.messages"
          :key="msg.id"
          :message="msg"
          :data-message-id="msg.id"
      />

      <div v-if="chat.isGenerating" class="loading-bar">
        <div class="loading-content">
          <div class="typing-dots"><span></span><span></span><span></span></div>
          <span class="loading-text">Gemini is typing...</span>

          <!-- ДОБАВЛЕНО: Живой таймер -->
          <span class="live-timer">{{ (chat.generationElapsedTime / 1000).toFixed(1) }}s</span>
        </div>
      </div>

      <div class="bottom-spacer"></div>
    </div>

    <!-- КНОПКА СКРОЛЛА ВНИЗ -->
    <Transition name="fade-up">
      <button
          v-if="showScrollDownBtn"
          class="scroll-down-btn"
          @click="smartScrollDown"
          :class="{ 'has-new': hasNewMessagesWhileScrolled }"
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="M7 13l5 5 5-5M7 6l5 5 5-5"/></svg>
        <span v-if="hasNewMessagesWhileScrolled" class="new-msg-dot"></span>
      </button>
    </Transition>

    <!-- Миникарта -->
    <div class="scrollbar-map" v-if="markers.length > 1">
      <div v-for="m in markers" :key="m.id" class="marker" :class="m.role" :style="{ top: m.top, height: m.height }"></div>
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
  padding-top: 20px;
}

:deep(.message-wrapper) {
  scroll-margin-top: 80px; /* Запас под шапку */
}

.live-timer {
  font-size: 0.8rem;
  color: var(--accent-color); /* Используем наш бардовый цвет */
  font-family: 'Fira Code', 'Cascadia Code', monospace;
  font-weight: 600;
  margin-left: 8px;
  font-variant-numeric: tabular-nums; /* Чтобы цифры не прыгали по ширине */
}

/* --- СТИЛИ КНОПКИ СКРОЛЛА --- */
.scroll-down-btn {
  position: absolute;
  bottom: 24px;
  right: 24px;
  width: 42px;
  height: 42px;
  border-radius: 50%;
  background: #2f2f2f;
  border: 1px solid #444;
  color: #fff;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 100;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.4);
  transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
}

.scroll-down-btn:hover {
  background: #383838;
  border-color: #555;
  transform: translateY(-2px);
}

.scroll-down-btn:active {
  transform: translateY(0);
}

/* Индикатор нового сообщения на кнопке */
.new-msg-dot {
  position: absolute;
  top: -2px;
  right: -2px;
  width: 12px;
  height: 12px;
  background: var(--accent-color);
  border: 2px solid #212121;
  border-radius: 50%;
  box-shadow: 0 0 10px rgba(var(--accent-rgb), 0.5);
}

.scroll-down-btn.has-new {
  border-color: var(--accent-color);
  animation: pulse-border 2s infinite;
}

@keyframes pulse-border {
  0% { box-shadow: 0 0 0 0 rgba(var(--accent-rgb), 0.4); }
  70% { box-shadow: 0 0 0 10px rgba(var(--accent-rgb), 0); }
  100% { box-shadow: 0 0 0 0 rgba(var(--accent-rgb), 0); }
}

/* Анимация появления кнопки */
.fade-up-enter-active, .fade-up-leave-active {
  transition: all 0.3s ease;
}
.fade-up-enter-from, .fade-up-leave-to {
  opacity: 0;
  transform: translateY(10px) scale(0.8);
}

/* --- ОСТАЛЬНЫЕ СТИЛИ --- */
.chat-window::-webkit-scrollbar { width: 6px; }
.chat-window::-webkit-scrollbar-track { background: transparent; }
.chat-window::-webkit-scrollbar-thumb { background-color: #333; border-radius: 10px; }
.empty-state { margin: auto; text-align: center; padding: 40px; }
.empty-state h3 { color: #fff; margin-bottom: 8px; font-weight: 500; }
.empty-state p { color: #666; font-size: 0.9rem; }
.loading-bar {
  width: 100%;
  display: flex;
  justify-content: center; /* Центрируем внутренний контент */
}
.loading-content {
  width: 100%;
  max-width: 800px; /* Установите ту же ширину, что в ChatMessage (обычно 700-900px) */
  padding: 12px 24px; /* Горизонтальные отступы как у сообщений */
  display: flex;
  align-items: center;
  gap: 12px;
  padding-left: 72px;
}
.typing-dots { display: flex; gap: 4px; }
.typing-dots span { width: 6px; height: 6px; background: var(--accent-color); border-radius: 50%; animation: bounce 1.4s infinite ease-in-out both; }
.typing-dots span:nth-child(1) { animation-delay: -0.32s; }
.typing-dots span:nth-child(2) { animation-delay: -0.16s; }
@keyframes bounce { 0%, 80%, 100% { transform: scale(0); } 40% { transform: scale(1); } }
.loading-text { font-size: 0.8rem; color: #555; font-style: italic; }
.bottom-spacer { height: 20px; min-height: 20px; }
.scrollbar-map { position: absolute; top: 0; right: 0; width: 4px; height: 100%; pointer-events: none; z-index: 10; background: rgba(255, 255, 255, 0.02); }
.marker { position: absolute; width: 100%; min-height: 2px; opacity: 0.5; transition: opacity 0.2s; }
.marker.user { background: var(--accent-color); }
.marker.model { background: #444; }
.marker.error { background: #ff6b6b; }
.chat-container-wrapper:hover .marker { opacity: 0.8; }
</style>