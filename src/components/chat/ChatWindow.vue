<script setup lang="ts">
import { ref, watch, nextTick, computed, onUnmounted, onMounted } from 'vue'; // Добавили onMounted
import { useChatStore } from '../../stores/chat';
import ChatMessage from './message/ChatMessage.vue';
import { useUIStore } from '../../stores/ui';
import { useVirtualizer } from '@tanstack/vue-virtual';

const chat = useChatStore();
const ui = useUIStore();
const containerRef = ref<HTMLDivElement | null>(null); // Это ссылка на .chat-window (область прокрутки)
const wrapperRef = ref<HTMLDivElement | null>(null);   // НОВОЕ: Это ссылка на .chat-container-wrapper

const showScrollDownBtn = ref(false);
const isUserReadingHistory = ref(false);
const liveTimerMs = ref(0);
let timerFrame: number;
const hasUnread = ref(false); // Состояние для подсветки кнопки

const updateTimer = () => {
  if (chat.isGenerating && chat.generationStartTime > 0) {
    liveTimerMs.value = Date.now() - chat.generationStartTime;
    timerFrame = requestAnimationFrame(updateTimer);
  } else {
    liveTimerMs.value = 0;
  }
};

const virtualizerOptions = computed(() => ({
  count: chat.messages.length,
  getScrollElement: () => containerRef.value,
  estimateSize: () => 100, // Примерная высота элементов до рендера
  overscan: 10,
}));

const virtualizer = useVirtualizer(virtualizerOptions);
const virtualItems = computed(() => virtualizer.value.getVirtualItems());
const totalSize = computed(() => virtualizer.value.getTotalSize());

const measureElement = (el: Element | unknown | null) => {
  virtualizer.value.measureElement(el as Element | null);
};

// --- ЛОГИКА СКРОЛЛА ---
let scrollSaveTimer: ReturnType<typeof setTimeout> | null = null;
let ignoreScrollTimer: ReturnType<typeof setTimeout> | null = null;
const isRestoring = ref(false);

// Включаем "слепоту" к событиям @scroll на 500мс, пока элементы прыгают по экрану
const lockScrollSaving = () => {
  isRestoring.value = true;
  if (ignoreScrollTimer) clearTimeout(ignoreScrollTimer);
  ignoreScrollTimer = setTimeout(() => {
    isRestoring.value = false;
  }, 500);
};

const checkScrollBtnState = () => {
  if (!containerRef.value) return;
  const { scrollTop, scrollHeight, clientHeight } = containerRef.value;
  const distanceToBottom = scrollHeight - scrollTop - clientHeight;
  isUserReadingHistory.value = distanceToBottom > 100;
  showScrollDownBtn.value = isUserReadingHistory.value;

  // ДОБАВЛЕНО: Сбрасываем подсветку, если докрутили до самого низа
  if (!isUserReadingHistory.value) {
    hasUnread.value = false;
  }
};

// 1. НАДЕЖНОЕ СОХРАНЕНИЕ
const handleScroll = () => {
  if (!containerRef.value || chat.messages.length === 0) return;

  checkScrollBtnState();

  // Если мы сейчас восстанавливаем позицию - игнорируем (защита от мусорных сохранений)
  if (isRestoring.value) return;

  const activeId = chat.currentSessionId;
  if (!activeId) return;

  if (scrollSaveTimer) clearTimeout(scrollSaveTimer);
  scrollSaveTimer = setTimeout(() => {
    // Двойная защита: сохраняем только если юзер не переключил чат за эти 200мс
    if (activeId === chat.currentSessionId && containerRef.value && !isRestoring.value) {
      chat.saveSessionScroll(activeId, containerRef.value.scrollTop);
    }
  }, 200);
};

// 2. ПРОКРУТКА В САМЫЙ НИЗ
const forceScrollToBottom = () => {
  if (!containerRef.value || chat.messages.length === 0) return;
  lockScrollSaving();

  virtualizer.value.scrollToIndex(chat.messages.length - 1, { align: 'end' });

  setTimeout(() => {
    if (containerRef.value) {
      containerRef.value.scrollTop = containerRef.value.scrollHeight;
      checkScrollBtnState();
    }
  }, 50);
};

// ВОЗВРАЩЕНО: функция для кнопки прокрутки вниз в шаблоне
const scrollToBottom = () => {
  forceScrollToBottom();
  showScrollDownBtn.value = false;
  hasUnread.value = false; // ДОБАВЛЕНО: Сброс при клике на кнопку
};

// 3. ВОССТАНОВЛЕНИЕ КОНКРЕТНОЙ ПОЗИЦИИ (ХАК ДЛЯ VUE-VIRTUAL)
const restoreScrollPosition = (targetPos: number) => {
  lockScrollSaving();

  let attempts = 0;
  // Мы вдалбливаем позицию 5 раз подряд (каждые 20мс), чтобы перебить попытки браузера
  // обрезать скролл из-за еще не прогрузившегося размера Markdown и картинок.
  const interval = setInterval(() => {
    if (containerRef.value) {
      virtualizer.value.scrollToOffset(targetPos);
      containerRef.value.scrollTop = targetPos;
    }
    attempts++;
    if (attempts > 5) {
      clearInterval(interval);
      checkScrollBtnState();
    }
  }, 20);
};

// --- СИНХРОННОЕ СОХРАНЕНИЕ ПРИ УХОДЕ ИЗ ЧАТА ---
watch(() => chat.currentSessionId, (newId, oldId) => {
  // Вызывается МГНОВЕННО, ДО того как массив сообщений очистится и схлопнется
  if (oldId && containerRef.value && !isRestoring.value) {
    chat.saveSessionScroll(oldId, containerRef.value.scrollTop);
  }
  lockScrollSaving();
}, { flush: 'sync' });


// --- ВОССТАНОВЛЕНИЕ ПРИ ОТКРЫТИИ НОВОГО ЧАТА ---
const lastRenderedSessionId = ref<string | null>(null);

watch(() => chat.messages, async (newMsgs, oldMsgs) => {
  const currentId = chat.currentSessionId;
  if (!currentId || newMsgs.length === 0) return;

  if (lastRenderedSessionId.value !== currentId) {
    lastRenderedSessionId.value = currentId;
    lockScrollSaving();

    // Ждем один тик, чтобы Vue вставил DOM-узлы
    await nextTick();

    const session = chat.sessions.find(s => s.id === currentId);
    if (session && session.lastScrollTop !== undefined && session.lastScrollTop > 0) {
      restoreScrollPosition(session.lastScrollTop);
    } else {
      forceScrollToBottom();
    }
  } else {
    // Обычное добавление нового сообщения
    const isNewMessage = newMsgs.length > (oldMsgs?.length || 0);
    if (isNewMessage) { // Изменено: всегда проверяем isNewMessage
      if (!isUserReadingHistory.value) {
        forceScrollToBottom();
      } else {
        // ДОБАВЛЕНО: Если юзер читает историю - зажигаем подсветку кнопки
        hasUnread.value = true;
      }
    }
  }
}, { flush: 'post' });

watch(() => chat.isGenerating, async (isGen) => {
  if (isGen) {
    timerFrame = requestAnimationFrame(updateTimer);
    if (!isUserReadingHistory.value) {
      await nextTick();
      forceScrollToBottom();
    }
  } else {
    cancelAnimationFrame(timerFrame);
  }
});

// НОВОЕ: Для динамического позиционирования кнопки
const dynamicRightPosition = ref('24px'); // Дефолтное значение

const updateButtonPosition = () => {
  if (wrapperRef.value) { // Используем wrapperRef для получения ширины контейнера
    const wrapperWidth = wrapperRef.value.clientWidth;
    const contentMaxWidth = 840; // Максимальная ширина контента сообщений
    const desiredPadding = 24; // Желаемый отступ от края контента

    let newRight = desiredPadding; // По умолчанию: 24px от правого края обертки

    // Если ширина контейнера больше максимальной ширины контента,
    // это означает, что контент центрирован, и есть пустые отступы по бокам.
    if (wrapperWidth > contentMaxWidth) {
      // Вычисляем расстояние от правого края контейнера до правого края центрированного контента
      const spaceFromWrapperRightToContentRight = (wrapperWidth - contentMaxWidth) / 2;
      // Позиция кнопки будет: это расстояние + желаемый отступ от края контента
      newRight = spaceFromWrapperRightToContentRight + desiredPadding;
    }
    dynamicRightPosition.value = `${newRight}px`;
  }
};

let resizeObserver: ResizeObserver | null = null;

onMounted(() => {
  // При монтировании устанавливаем ResizeObserver на обертку для отслеживания изменений размера
  if (wrapperRef.value) {
    resizeObserver = new ResizeObserver(updateButtonPosition);
    resizeObserver.observe(wrapperRef.value);
  }
  updateButtonPosition(); // Первоначальный расчет позиции

  // ... существующие слушатели, если есть ...
});

onUnmounted(() => {
  cancelAnimationFrame(timerFrame);
  if (scrollSaveTimer) clearTimeout(scrollSaveTimer);
  if (ignoreScrollTimer) clearTimeout(ignoreScrollTimer);

  // Отключаем ResizeObserver при размонтировании
  if (resizeObserver) {
    resizeObserver.disconnect();
    resizeObserver = null;
  }
});
</script>

<template>
  <div class="chat-container-wrapper" ref="wrapperRef"> <!-- ДОБАВЛЕНО ref="wrapperRef" -->
    <!-- Основной скролл-контейнер -->
    <div
        class="chat-window"
        ref="containerRef"
        @scroll="handleScroll"
    >

      <!-- Пустое состояние -->
      <div v-if="chat.messages.length === 0" class="empty-state">
        <div class="empty-content">
          <h3>How can I help you today?</h3>
          <p>Select a model in settings and start typing below.</p>
        </div>
      </div>

      <!-- Внутренний контейнер виртуального списка -->
      <div v-else v-show="!ui.isPrinting" class="virtual-list-inner" :style="{ height: `${totalSize}px` }">
        <div
            v-for="virtualRow in virtualItems"
            :key="virtualRow.index"
            :data-index="virtualRow.index"
            :ref="measureElement"
            class="virtual-row-item"
            :style="{
              position: 'absolute',
              top: `${virtualRow.start}px`,
              left: 0,
              width: '100%'
            }"
        >
          <ChatMessage
              :message="chat.messages[virtualRow.index]"
              :data-message-id="chat.messages[virtualRow.index].id"
          />
        </div>
      </div>

      <!-- НОВОЕ: СТАТИЧЕСКИЙ СПИСОК ТОЛЬКО ДЛЯ ПЕЧАТИ -->
      <div v-if="ui.isPrinting" class="print-only-list">
        <ChatMessage
            v-for="msg in chat.messages"
            :key="msg.id"
            :message="msg"
            :data-message-id="msg.id"
        />
      </div>

      <!-- Индикатор загрузки -->
      <div v-if="chat.isGenerating" class="loading-bar">
        <div class="loading-content">
          <div class="typing-dots"><span></span><span></span><span></span></div>
          <span class="loading-text">Gemini is typing...</span>
          <span class="live-timer">{{ (liveTimerMs / 1000).toFixed(1) }}s</span>
        </div>
      </div>

      <!-- Распорка снизу -->
      <div class="bottom-spacer"></div>
    </div>

    <!-- КНОПКА СКРОЛЛА ВНИЗ -->
    <Transition name="fade-up">
      <button
          v-if="showScrollDownBtn"
          class="scroll-down-btn"
          :class="{ 'has-unread': hasUnread }"
          @click="scrollToBottom"
          :style="{ right: dynamicRightPosition }"
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3">
          <path d="M7 13l5 5 5-5M7 6l5 5 5-5"/>
        </svg>

        <!-- Красная/акцентная точка при новом сообщении -->
        <span v-if="hasUnread" class="unread-dot"></span>
      </button>
    </Transition>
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
  padding-top: 20px;
}

/* Контейнер для виртуальных элементов */
.virtual-list-inner {
  width: 100%;
  position: relative;
  flex-shrink: 0; /* ДОБАВИТЬ: запрещаем сжатие виртуального блока */
}

.virtual-row-item {
  box-sizing: border-box;
}

/* --- СТИЛИ КНОПКИ СКРОЛЛА --- */
.scroll-down-btn {
  position: absolute;
  bottom: 24px;
  /* УДАЛЕНО: right: 24px; -- теперь задается динамически инлайн-стилем */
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

/* ДОБАВЛЕНО: Стили активной подсветки */
.scroll-down-btn.has-unread {
  border-color: var(--accent-color);
  color: var(--accent-color);
  animation: pulse-unread 2s infinite;
}

.unread-dot {
  position: absolute;
  top: -2px;
  right: -2px;
  width: 12px;
  height: 12px;
  background-color: var(--accent-color);
  border-radius: 50%;
  border: 2px solid #212121;
}

@keyframes pulse-unread {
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

/* --- ПУСТОЕ СОСТОЯНИЕ --- */
.empty-state { margin: auto; text-align: center; padding: 40px; }
.empty-state h3 { color: #fff; margin-bottom: 8px; font-weight: 500; }
.empty-state p { color: #666; font-size: 0.9rem; }

/* --- ИНДИКАТОР ЗАГРУЗКИ --- */
.loading-bar {
  width: 100%;
  display: flex;
  justify-content: center;
  margin-top: 10px;

  flex-shrink: 0; /* ДОБАВИТЬ: лоадер больше не будет схлопываться в 0px */
  position: relative; /* ДОБАВИТЬ: для работы z-index */
  z-index: 10; /* ДОБАВИТЬ: поднимаем над абсолютными сообщениями */
}

.loading-content {
  width: 100%;
  max-width: 840px; /* 1. Синхронизируем ширину с блоком сообщений (было 800) */
  display: flex;
  align-items: center;
  gap: 12px;

  /* 2. Убираем padding-left: 72px и ставим такие же отступы, как у сообщений */
  padding: 12px 4px 12px 20px;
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

.bottom-spacer {
  height: 20px;
  min-height: 20px;
  flex-shrink: 0; /* ДОБАВИТЬ: сохраняем отступ железобетонным */
}

/* Кастомный скроллбар */
.chat-window::-webkit-scrollbar { width: 6px; }
.chat-window::-webkit-scrollbar-track { background: transparent; }
.chat-window::-webkit-scrollbar-thumb { background-color: #333; border-radius: 10px; }

@media print {
  .chat-container-wrapper, .chat-window {
    display: block !important;
    height: auto !important;
    overflow: visible !important;
    position: static !important;
    padding: 0 !important;
  }

  /* Прячем кнопку скролла, лоадеры и пустые отступы */
  .scroll-down-btn, .loading-bar, .bottom-spacer {
    display: none !important;
  }

  .print-only-list {
    display: block !important;
    width: 100% !important;
  }
}
</style>