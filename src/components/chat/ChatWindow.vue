<script setup lang="ts">
import { ref, watch, nextTick, computed, onUnmounted, onMounted, onBeforeUnmount } from 'vue';
import { useChatStore } from '../../stores/chat';
import ChatMessage from './message/ChatMessage.vue';
import { useUIStore } from '../../stores/ui';
import { useVirtualizer } from '@tanstack/vue-virtual';

const chat = useChatStore();
const ui = useUIStore();
const containerRef = ref<HTMLDivElement | null>(null);
const wrapperRef = ref<HTMLDivElement | null>(null);

const showScrollDownBtn = ref(false);
const isUserReadingHistory = ref(false);
const liveTimerMs = ref(0);
let timerFrame: number;
const hasUnread = ref(false);
const unreadMessageIndex = ref<number | null>(null);

// === УМНАЯ СИСТЕМА ФИКСАЦИИ ===
const isAutoScrolling = ref(false);
const isPinningAvatar = ref(false);

// Если пользователь сам крутит колесико, тащит ползунок или жмет стрелки - отдаем ему контроль
const handleUserInteraction = (e: Event) => {
  if (!e.isTrusted) return; // Игнорируем программные скроллы браузера

  // Жестко отключаем слежение при любом ручном вмешательстве
  isAutoScrolling.value = false;
  isPinningAvatar.value = false;
};

const loopDuringGeneration = () => {
  if (chat.isGenerating) {
    if (chat.generationStartTime > 0) {
      liveTimerMs.value = Date.now() - chat.generationStartTime;
    }

    if (isAutoScrolling.value && containerRef.value) {
      const container = containerRef.value;
      const maxScroll = container.scrollHeight - container.clientHeight;

      if (isPinningAvatar.value) {
        // РЕЖИМ 1: Пытаемся зацепить аватарку за верх экрана
        const activeEl = document.querySelector('.active-generation-item');
        if (activeEl) {
          const containerRect = container.getBoundingClientRect();
          const elRect = activeEl.getBoundingClientRect();

          // Вычисляем, на какой позиции скролла аватарка будет ровно в 20px от верха
          const currentDistanceToTop = elRect.top - containerRect.top;
          const desiredScrollTop = container.scrollTop + currentDistanceToTop - 20;

          // Если сообщение выросло достаточно, чтобы дотянуться до верха - фиксируем!
          if (maxScroll >= desiredScrollTop) {
            container.scrollTop = desiredScrollTop;
          } else {
            // Сообщение еще короткое, просто тянем ко дну
            container.scrollTop = maxScroll;
          }
        } else {
          container.scrollTop = maxScroll;
        }
      } else {
        // РЕЖИМ 2: Пользователь нажал кнопку "вниз", просто следим за бегущими буквами
        container.scrollTop = maxScroll;
      }
    }

    timerFrame = requestAnimationFrame(loopDuringGeneration);
  } else {
    liveTimerMs.value = 0;
  }
};

const virtualItemCount = computed(() => {
  if (chat.isGenerating && chat.messages.length > 0) {
    const lastMsg = chat.messages[chat.messages.length - 1];
    if (lastMsg.role === 'model') {
      return Math.max(0, chat.messages.length - 1);
    }
  }
  return chat.messages.length;
});

const virtualizerOptions = computed(() => ({
  count: virtualItemCount.value,
  getScrollElement: () => containerRef.value,
  estimateSize: () => 100,
  overscan: 10,
}));

const virtualizer = useVirtualizer(virtualizerOptions);
const virtualItems = computed(() => virtualizer.value.getVirtualItems());
const totalSize = computed(() => virtualizer.value.getTotalSize());

const measureElement = (el: Element | unknown | null) => {
  virtualizer.value.measureElement(el as Element | null);
};

// --- ЛОГИКА СОХРАНЕНИЯ СКРОЛЛА ---
let scrollSaveTimer: ReturnType<typeof setTimeout> | null = null;
let ignoreScrollTimer: ReturnType<typeof setTimeout> | null = null;
const isRestoring = ref(false);

const lockScrollSaving = () => {
  isRestoring.value = true;
  if (ignoreScrollTimer) clearTimeout(ignoreScrollTimer);
  ignoreScrollTimer = setTimeout(() => {
    isRestoring.value = false;
  }, 500);
};

const handleScroll = () => {
  if (!containerRef.value || chat.messages.length === 0) return;

  const { scrollTop, scrollHeight, clientHeight } = containerRef.value;
  const distanceToBottom = scrollHeight - scrollTop - clientHeight;

  // Считаем "низом" нижние 10% экрана (но не менее 50px)
  const threshold = Math.max(50, clientHeight * 0.1);

  isUserReadingHistory.value = distanceToBottom > threshold;
  showScrollDownBtn.value = isUserReadingHistory.value;

  if (!isUserReadingHistory.value) {
    hasUnread.value = false;
    unreadMessageIndex.value = null; // <--- Очищаем индекс
  } else {
    // Если мы читаем историю, железно отключаем автоскролл!
    // ИСКЛЮЧЕНИЕ: когда мы фиксируем аватарку (сообщение растет вниз)
    if (!isPinningAvatar.value) {
      isAutoScrolling.value = false;
    }
  }

  if (isRestoring.value) return;

  const activeId = chat.currentSessionId;
  if (!activeId) return;

  if (scrollSaveTimer) clearTimeout(scrollSaveTimer);
  scrollSaveTimer = setTimeout(() => {
    if (activeId === chat.currentSessionId && containerRef.value && !isRestoring.value) {
      chat.saveSessionScroll(activeId, containerRef.value.scrollTop);
    }
  }, 200);
};

// Вызывается, когда мы хотим просто упасть на дно (например, клик по кнопке скролла)
const forceScrollToBottom = async () => {
  if (!containerRef.value || chat.messages.length === 0) return;
  lockScrollSaving();

  isAutoScrolling.value = true;
  isPinningAvatar.value = false; // Отключаем фиксацию на аватарке, идем в самый низ

  await nextTick();
  containerRef.value.scrollTo({
    top: containerRef.value.scrollHeight,
    behavior: 'smooth'
  });
};

const scrollToBottom = async () => {
  if (!containerRef.value) return;
  lockScrollSaving();

  // СЦЕНАРИЙ 1: Идет генерация ответа
  // Если нейронка печатает, кнопка ВСЕГДА должна везти нас к ней и включать слежение!
  if (chat.isGenerating) {
    isAutoScrolling.value = true;
    isPinningAvatar.value = true; // Включаем умный захват аватарки

    await nextTick();
    const activeEl = document.querySelector('.active-generation-item') as HTMLElement;
    if (activeEl) {
      containerRef.value.scrollTo({
        top: activeEl.offsetTop - 20, // 20px отступ сверху
        behavior: 'smooth'
      });
    } else {
      containerRef.value.scrollTo({ top: containerRef.value.scrollHeight, behavior: 'smooth' });
    }
  }
  // СЦЕНАРИЙ 2: Генерации нет, но есть старое непрочитанное сообщение в истории
  else if (hasUnread.value && unreadMessageIndex.value !== null) {
    const idx = unreadMessageIndex.value;
    isAutoScrolling.value = false;
    isPinningAvatar.value = false;
    virtualizer.value.scrollToIndex(idx, { align: 'start', behavior: 'smooth' });
  }
  // СЦЕНАРИЙ 3: Просто падаем в самый низ (нет ни генерации, ни непрочитанных)
  else {
    isAutoScrolling.value = true;
    isPinningAvatar.value = false;

    await nextTick();
    containerRef.value.scrollTo({
      top: containerRef.value.scrollHeight,
      behavior: 'smooth'
    });
  }

  // В любом случае сбрасываем бейджи и скрываем кнопку
  showScrollDownBtn.value = false;
  hasUnread.value = false;
  unreadMessageIndex.value = null;
};

// Вызывается ТОЛЬКО когда появляется новое сообщение (от вас или от ИИ)
const startNewMessageScroll = async () => {
  if (!containerRef.value || chat.messages.length === 0) return;
  lockScrollSaving();

  isAutoScrolling.value = true;
  isPinningAvatar.value = true; // ВКЛЮЧАЕМ умную фиксацию аватарки

  await nextTick();
  containerRef.value.scrollTo({
    top: containerRef.value.scrollHeight,
    behavior: 'smooth'
  });
};

const restoreScrollPosition = (targetPos: number) => {
  lockScrollSaving();
  let attempts = 0;
  const interval = setInterval(() => {
    if (containerRef.value) {
      virtualizer.value.scrollToOffset(targetPos);
      containerRef.value.scrollTop = targetPos;
    }
    attempts++;
    if (attempts > 5) {
      clearInterval(interval);
      handleScroll();
    }
  }, 20);
};


// --- СТРОГИЕ ВОТЧЕРЫ ---
const lastRenderedSessionId = ref<string | null>(null);
const lastMessageId = ref<string | null>(null);

watch(() => chat.messages, async (newMsgs) => {
  const currentId = chat.currentSessionId;
  if (!currentId || newMsgs.length === 0) return;

  if (lastRenderedSessionId.value !== currentId) {
    // Смена чата
    lastRenderedSessionId.value = currentId;
    lastMessageId.value = newMsgs[newMsgs.length - 1].id;
    isAutoScrolling.value = false;
    isPinningAvatar.value = false;
    lockScrollSaving();
    await nextTick();

    const session = chat.sessions.find(s => s.id === currentId);
    if (session && session.lastScrollTop !== undefined && session.lastScrollTop > 0) {
      restoreScrollPosition(session.lastScrollTop);
    } else {
      forceScrollToBottom();
    }
  } else {
    const lastMsg = newMsgs[newMsgs.length - 1];

    if (lastMessageId.value !== lastMsg.id) {
      lastMessageId.value = lastMsg.id;

      if (!isUserReadingHistory.value) {
        // Мы внизу - скроллим к новому сообщению
        startNewMessageScroll();
      } else {
        // МЫ ЧИТАЕМ ИСТОРИЮ
        if (!hasUnread.value) {
          // Если это ПЕРВОЕ непрочитанное сообщение, запоминаем его индекс
          unreadMessageIndex.value = newMsgs.length - 1;
        }
        hasUnread.value = true;

        // 1. Запоминаем точную позицию скролла ДО рендера
        const savedScroll = containerRef.value ? containerRef.value.scrollTop : 0;

        // 2. Ждем, пока Vue добавит ваше сообщение
        await nextTick();

        // 3. Жестко возвращаем скролл на место
        if (containerRef.value) {
          containerRef.value.scrollTop = savedScroll;
        }
      }
    }
  }
}, { flush: 'post' });

watch(() => chat.isGenerating, async (isGen) => {
  if (isGen) {
    // На всякий случай очищаем предыдущий кадр, чтобы не плодить дубликаты
    if (timerFrame) cancelAnimationFrame(timerFrame);
    timerFrame = requestAnimationFrame(loopDuringGeneration);
  } else {
    if (timerFrame) cancelAnimationFrame(timerFrame);

    // === ФИКС ПРЫЖКА СКРОЛЛА ПРИ ЗАВЕРШЕНИИ ГЕНЕРАЦИИ ===
    let savedScroll = 0;
    let shouldRestore = false;

    // Если пользователь читает историю (скроллил вверх), запоминаем точную позицию
    if (containerRef.value && isUserReadingHistory.value) {
      savedScroll = containerRef.value.scrollTop;
      shouldRestore = true;
    }

    // Сбрасываем флаги принудительного скролла по завершению генерации
    isAutoScrolling.value = false;
    isPinningAvatar.value = false;

    if (shouldRestore) {
      // Ждем перестроения DOM (исчезновение лоадера и перенос сообщения в виртуальный список)
      await nextTick();
      if (containerRef.value) containerRef.value.scrollTop = savedScroll;

      // Даем виртуализатору 2 кадра на рендер и измерение реальной высоты нового блока
      requestAnimationFrame(() => {
        if (containerRef.value) containerRef.value.scrollTop = savedScroll;
        requestAnimationFrame(() => {
          if (containerRef.value) containerRef.value.scrollTop = savedScroll;
        });
      });
    }
  }
}, { immediate: true });

watch(() => chat.currentSessionId, (newId, oldId) => {
  if (oldId && containerRef.value && !isRestoring.value) {
    chat.saveSessionScroll(oldId, containerRef.value.scrollTop);
  }
  lockScrollSaving();
}, { flush: 'sync' });

// --- ПОЗИЦИОНИРОВАНИЕ КНОПКИ СКРОЛЛА ---
const dynamicRightPosition = ref('24px');

const updateButtonPosition = () => {
  if (wrapperRef.value) {
    const wrapperWidth = wrapperRef.value.clientWidth;
    const contentMaxWidth = 840;
    const desiredPadding = 24;
    let newRight = desiredPadding;

    if (wrapperWidth > contentMaxWidth) {
      const spaceFromWrapperRightToContentRight = (wrapperWidth - contentMaxWidth) / 2;
      newRight = spaceFromWrapperRightToContentRight + desiredPadding;
    }
    dynamicRightPosition.value = `${newRight}px`;
  }
};

let resizeObserver: ResizeObserver | null = null;

onMounted(async () => {
  if (wrapperRef.value) {
    resizeObserver = new ResizeObserver(updateButtonPosition);
    resizeObserver.observe(wrapperRef.value);
  }
  updateButtonPosition();

  // === ДОБАВЛЕНО: Восстановление скролла при возврате со страницы куки ===
  await nextTick();
  const currentId = chat.currentSessionId;

  if (currentId) {
    // Синхронизируем локальные переменные, чтобы избежать ложных срабатываний watcher'а
    lastRenderedSessionId.value = currentId;
    if (chat.messages.length > 0) {
      lastMessageId.value = chat.messages[chat.messages.length - 1].id;
    }

    // Ищем сохраненную позицию в БД сессий
    const session = chat.sessions.find(s => s.id === currentId);
    if (session && session.lastScrollTop !== undefined && session.lastScrollTop > 0) {
      restoreScrollPosition(session.lastScrollTop);
    } else {
      forceScrollToBottom();
    }
  }
});

onUnmounted(() => {
  cancelAnimationFrame(timerFrame);
  if (scrollSaveTimer) clearTimeout(scrollSaveTimer);
  if (ignoreScrollTimer) clearTimeout(ignoreScrollTimer);
  if (resizeObserver) {
    resizeObserver.disconnect();
    resizeObserver = null;
  }
});

onBeforeUnmount(() => {
  // Жестко сохраняем скролл перед переходом на другую страницу (например, в куки)
  if (chat.currentSessionId && containerRef.value && !isRestoring.value) {
    chat.saveSessionScroll(chat.currentSessionId, containerRef.value.scrollTop);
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
        @wheel.passive="handleUserInteraction"
        @touchmove.passive="handleUserInteraction"
        @mousedown.passive="handleUserInteraction"
        @keydown.passive="handleUserInteraction"
    >

      <!-- Пустое состояние -->
      <div v-if="chat.messages.length === 0" class="empty-state">
        <div class="empty-content">
          <h3>How can I help you today?</h3>
          <p>Select a model in settings and start typing below.</p>
        </div>
      </div>

      <!-- Внутренний контейнер виртуального списка -->
      <div v-else v-show="!ui.isPrinting" class="chat-lists-container">

        <!-- 1. ИСТОРИЯ ЧАТА (Виртуальный список: всё кроме текущей генерации) -->
        <div class="virtual-list-inner" :style="{ height: `${totalSize}px` }">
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

        <!-- 2. ГЕНЕРИРУЕМОЕ СООБЩЕНИЕ (Нативный рендер, ВНЕ виртуализатора) -->
        <div
            v-if="chat.isGenerating && chat.messages.length > 0 && chat.messages[chat.messages.length - 1].role === 'model'"
            class="active-generation-item"
        >
          <ChatMessage
              :message="chat.messages[chat.messages.length - 1]"
              :data-message-id="chat.messages[chat.messages.length - 1].id"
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
  overflow-anchor: none;
}

/* МАГИЧЕСКИЙ ФИКС: Жестко запрещаем браузеру цепляться за любые текстовые ноды внутри чата */
.chat-window *,
.virtual-list-inner *,
.virtual-row-item * {
  overflow-anchor: none !important;
}

.virtual-list-inner {
  width: 100%;
  position: relative;
  flex-shrink: 0;
  overflow-anchor: none;
}

.virtual-row-item {
  box-sizing: border-box;
  overflow-anchor: none;
}

.chat-lists-container {
  width: 100%;
  position: relative;
  display: flex;
  flex-direction: column;
}

.active-generation-item {
  width: 100%;
  flex-shrink: 0;
}

/* --- СТИЛИ КНОПКИ СКРОЛЛА --- */
.scroll-down-btn {
  position: absolute;
  bottom: 24px;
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
  flex-shrink: 0;
  position: relative;
  z-index: 10;
}

.loading-content {
  width: 100%;
  max-width: 840px;
  display: flex;
  align-items: center;
  gap: 12px;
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
  flex-shrink: 0;
}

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
  .scroll-down-btn, .loading-bar, .bottom-spacer { display: none !important; }
  .print-only-list { display: block !important; width: 100% !important; }
}
</style>