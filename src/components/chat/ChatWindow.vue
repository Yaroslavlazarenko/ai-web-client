<script setup lang="ts">
import { ref, watch, nextTick, onMounted, onUnmounted } from 'vue';
import { useChatStore } from '../../stores/chat';
import ChatMessage from './message/ChatMessage.vue';

const chat = useChatStore();
const containerRef = ref<HTMLDivElement | null>(null);
const markers = ref<any[]>([]);

let isRestoring = false;

// Хранилища таймеров для отмены при быстром переключении
let restoreTimeout: ReturnType<typeof setTimeout> | null = null;
let unlockTimeout: ReturnType<typeof setTimeout> | null = null;

// Состояние кнопки скролла вниз и индикатора новых сообщений
const showScrollDownBtn = ref(false);
const hasNewMessagesWhileScrolled = ref(false);
const newUnreadMessageId = ref<string | null>(null);

/**
 * ПРОСТАЯ ПРОВЕРКА: Читает ли пользователь историю?
 */
const isUserReadingHistory = () => {
  if (!containerRef.value) return false;
  const { scrollTop, scrollHeight, clientHeight } = containerRef.value;
  // Safari может выдавать дробные числа (например, разница 0.5px),
  // поэтому добавляем небольшую погрешность в вычисления
  return (scrollHeight - scrollTop - clientHeight) > (clientHeight * 0.75);
};

/**
 * Умный прыжок вниз
 */
const smartScrollDown = () => {
  if (!containerRef.value) return;

  if (hasNewMessagesWhileScrolled.value && newUnreadMessageId.value) {
    const newMsgEl = containerRef.value.querySelector(`[data-message-id="${newUnreadMessageId.value}"]`);
    if (newMsgEl) {
      newMsgEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else {
      containerRef.value.scrollTo({ top: containerRef.value.scrollHeight, behavior: 'smooth' });
    }
  } else {
    containerRef.value.scrollTo({ top: containerRef.value.scrollHeight, behavior: 'smooth' });
  }

  showScrollDownBtn.value = false;
  hasNewMessagesWhileScrolled.value = false;
  newUnreadMessageId.value = null;
};

/**
 * ОБРАБОТЧИК РУЧНОГО СКРОЛЛА
 */
const handleScroll = () => {
  updateMarkers();
  const isUp = isUserReadingHistory();
  showScrollDownBtn.value = isUp;

  if (!isUp) {
    hasNewMessagesWhileScrolled.value = false;
    newUnreadMessageId.value = null;
  }

  // Сохраняем скролл, ТОЛЬКО если сейчас не идет процесс его восстановления
  // Это решает баг перезаписи скролла при быстром переключении чатов
  if (chat.currentSessionId && containerRef.value && !isRestoring) {
    chat.saveSessionScroll(chat.currentSessionId, containerRef.value.scrollTop);
  }
};

/**
 * Отрисовка миникарты скроллбара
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

// --- ГЛАВНАЯ ЛОГИКА АВТОСКРОЛЛА ---

// 1. Появление новых сообщений
watch(() => chat.messages.length, async (newLen, oldLen) => {
  if (newLen <= oldLen) {
    updateMarkers();
    return;
  }

  const wasReading = isUserReadingHistory();
  const lastMsgData = chat.messages[newLen - 1];

  if (wasReading) {
    hasNewMessagesWhileScrolled.value = true;
    if (!newUnreadMessageId.value) {
      newUnreadMessageId.value = lastMsgData.id;
    }
  }

  await nextTick();

  if (!wasReading && containerRef.value) {
    const messagesEl = containerRef.value.querySelectorAll('.message-wrapper');
    const lastEl = messagesEl[messagesEl.length - 1] as HTMLElement;

    if (lastEl) {
      lastEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else {
      containerRef.value.scrollTo({ top: containerRef.value.scrollHeight, behavior: 'smooth' });
    }
  }

  updateMarkers();
});

// 2. Появление "Gemini is typing..."
watch(() => chat.isGenerating, async (isGen) => {
  if (!isGen) return;

  const wasReading = isUserReadingHistory();
  await nextTick();

  if (!wasReading && containerRef.value) {
    containerRef.value.scrollTo({ top: containerRef.value.scrollHeight, behavior: 'smooth' });
  }
});

// 3. Восстановление позиции при смене чата (ИСПРАВЛЕНА ЛОГИКА ДЛЯ SAFARI И БЫСТРОГО КЛИКА)
watch(() => chat.currentSessionId, async (newId, oldId) => {
  // Отменяем предыдущие таймеры, если юзер кликает очень быстро
  if (restoreTimeout) clearTimeout(restoreTimeout);
  if (unlockTimeout) clearTimeout(unlockTimeout);

  // Сохраняем позицию старого чата ПЕРЕД уходом, но только если мы не были в процессе восстановления
  if (oldId && containerRef.value && !isRestoring) {
    chat.saveSessionScroll(oldId, containerRef.value.scrollTop);
  }

  isRestoring = true; // Блокируем ResizeObserver
  await nextTick();

  // Даем время на рендер Markdown / KaTeX
  restoreTimeout = setTimeout(() => {
    // Если юзер уже успел переключиться на 3-й чат, пока мы ждали рендера 2-го — отменяем!
    if (chat.currentSessionId !== newId) return;

    if (newId && containerRef.value) {
      const session = chat.sessions.find(s => s.id === newId);

      if (session && typeof session.lastScrollTop === 'number') {
        // Прямое присваивание scrollTop работает в Safari гораздо надежнее, чем scrollTo
        containerRef.value.scrollTop = session.lastScrollTop;
      } else {
        containerRef.value.scrollTop = containerRef.value.scrollHeight;
      }
    }
    updateMarkers();

    // Снимаем блокировку чуть позже
    unlockTimeout = setTimeout(() => {
      // Проверяем, что за это время чат не сменился
      if (chat.currentSessionId === newId) {
        isRestoring = false;
      }
    }, 50);

  }, 100);
}, { immediate: true });

let observer: ResizeObserver;

onMounted(() => {
  updateMarkers();
  observer = new ResizeObserver(() => {
    if (isRestoring) return;

    updateMarkers();
    if (containerRef.value && !isUserReadingHistory()) {
      // И здесь для надежности в Safari лучше использовать прямое присваивание
      // при подгрузке тяжелых блоков кода/картинок
      containerRef.value.scrollTop = containerRef.value.scrollHeight;
    }
  });

  if (containerRef.value) observer.observe(containerRef.value);
  window.addEventListener('resize', updateMarkers);
});

onUnmounted(() => {
  if (restoreTimeout) clearTimeout(restoreTimeout);
  if (unlockTimeout) clearTimeout(unlockTimeout);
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

      <ChatMessage
          v-for="msg in chat.messages"
          :key="msg.id"
          :message="msg"
          :data-message-id="msg.id"
      />

      <!-- Индикатор загрузки с живым таймером -->
      <div v-if="chat.isGenerating" class="loading-bar">
        <div class="loading-content">
          <div class="typing-dots"><span></span><span></span><span></span></div>
          <span class="loading-text">Gemini is typing...</span>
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

    <!-- Миникарта сбоку -->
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
  scroll-margin-top: 80px; /* Запас под шапку при умном скролле */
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

/* Индикатор нового сообщения на кнопке (использует новые CSS-переменные) */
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
  justify-content: center;
}
.loading-content {
  width: 100%;
  max-width: 800px;
  padding: 12px 24px;
  display: flex;
  align-items: center;
  gap: 12px;
  padding-left: 72px; /* Выравнивание с текстом ответов */
}

.typing-dots { display: flex; gap: 4px; }
.typing-dots span {
  width: 6px;
  height: 6px;
  background: var(--accent-color);
  border-radius: 50%;
  animation: bounce 1.4s infinite ease-in-out both;
}
.typing-dots span:nth-child(1) { animation-delay: -0.32s; }
.typing-dots span:nth-child(2) { animation-delay: -0.16s; }
@keyframes bounce { 0%, 80%, 100% { transform: scale(0); } 40% { transform: scale(1); } }

.loading-text { font-size: 0.8rem; color: #555; font-style: italic; }

.live-timer {
  font-size: 0.8rem;
  color: var(--accent-color);
  font-family: 'Fira Code', 'Cascadia Code', monospace;
  font-weight: 600;
  margin-left: 8px;
  font-variant-numeric: tabular-nums;
}

.bottom-spacer { height: 20px; min-height: 20px; }

/* Миникарта */
.scrollbar-map { position: absolute; top: 0; right: 0; width: 4px; height: 100%; pointer-events: none; z-index: 10; background: rgba(255, 255, 255, 0.02); }
.marker { position: absolute; width: 100%; min-height: 2px; opacity: 0.5; transition: opacity 0.2s; }
.marker.user { background: var(--accent-color); }
.marker.model { background: #444; }
.marker.error { background: #ff6b6b; }
.chat-container-wrapper:hover .marker { opacity: 0.8; }
</style>