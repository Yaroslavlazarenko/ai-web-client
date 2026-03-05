<script setup lang="ts">
import { ref, watch, nextTick, computed, onUnmounted, onMounted, onBeforeUnmount } from 'vue';
import { useChatStore } from '../../stores/chat';
import ChatMessage from './message/ChatMessage.vue';
import { useUIStore } from '../../stores/ui';
import { useVirtualizer } from '@tanstack/vue-virtual';
import ChatTimeline from './ChatTimeline.vue';
import { useTimeline } from '../../composables/chat/useTimeline';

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

const isAutoScrolling = ref(false);
const isPinningAvatar = ref(false);

const handleUserInteraction = (e: Event) => {
  if (!e.isTrusted) return;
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
        const activeEl = document.querySelector('.active-generation-item');
        if (activeEl) {
          const containerRect = container.getBoundingClientRect();
          const elRect = activeEl.getBoundingClientRect();
          const currentDistanceToTop = elRect.top - containerRect.top;
          const desiredScrollTop = container.scrollTop + currentDistanceToTop - 20;

          if (maxScroll >= desiredScrollTop) {
            container.scrollTop = desiredScrollTop;
          } else {
            container.scrollTop = maxScroll;
          }
        } else {
          container.scrollTop = maxScroll;
        }
      } else {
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

// ==========================================
// ПОДКЛЮЧАЕМ КОМПОУЗЛ ТАЙМЛАЙНА
// ==========================================
const {
  activeMessageIndex,
  isTimelineScrolling,
  isTimelinePreviewing,
  updateActiveMessageIndex,
  handleTimelinePreview,
  handleTimelinePreviewEnd,
  handleTimelineScroll,
  handleScrollToPrev,
  handleScrollToNext
} = useTimeline(containerRef, virtualizer, chat, isAutoScrolling, isPinningAvatar);
// ==========================================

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

let scrollTicking = false;

const handleScroll = () => {
  if (!scrollTicking) {
    window.requestAnimationFrame(() => {
      performScrollLogic();
      scrollTicking = false;
    });
    scrollTicking = true;
  }
};

const performScrollLogic = () => {
  if (!containerRef.value || chat.messages.length === 0) return;

  if (isTimelinePreviewing.value) return;

  if (!isTimelineScrolling.value) {
    updateActiveMessageIndex();
  }

  const { scrollTop, scrollHeight, clientHeight } = containerRef.value;
  const distanceToBottom = scrollHeight - scrollTop - clientHeight;
  const threshold = Math.max(50, clientHeight * 0.1);

  isUserReadingHistory.value = distanceToBottom > threshold;
  showScrollDownBtn.value = isUserReadingHistory.value;

  if (!isUserReadingHistory.value) {
    hasUnread.value = false;
    unreadMessageIndex.value = null;
  } else {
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

const forceScrollToBottom = async () => {
  if (!containerRef.value || chat.messages.length === 0) return;
  lockScrollSaving();
  isAutoScrolling.value = true;
  isPinningAvatar.value = false;

  await nextTick();

  // Берем индекс последнего виртуализированного элемента
  const targetIndex = virtualItemCount.value - 1;
  if (targetIndex >= 0) {
    // Отдаем команду виртуализатору докрутить до этого элемента
    virtualizer.value.scrollToIndex(targetIndex, { align: 'end' });
  }
};

const scrollToBottom = async () => {
  if (!containerRef.value || chat.messages.length === 0) return;
  lockScrollSaving();

  if (chat.isGenerating) {
    isAutoScrolling.value = true;
    isPinningAvatar.value = true;

    await nextTick();
    const activeEl = document.querySelector('.active-generation-item') as HTMLElement;
    if (activeEl) {
      // Здесь оставляем smooth, так как это нативный скролл браузера, а не виртуализатор
      containerRef.value.scrollTo({ top: activeEl.offsetTop - 20, behavior: 'smooth' });
    } else {
      const targetIndex = virtualItemCount.value - 1;
      if (targetIndex >= 0) {
        // ЗАМЕНА ЗДЕСЬ
        virtualizer.value.scrollToIndex(targetIndex, { align: 'end', behavior: 'auto' });
      }
    }
  }
  else if (hasUnread.value && unreadMessageIndex.value !== null) {
    const idx = unreadMessageIndex.value;
    isAutoScrolling.value = false;
    isPinningAvatar.value = false;
    // ЗАМЕНА ЗДЕСЬ
    virtualizer.value.scrollToIndex(idx, { align: 'start', behavior: 'auto' });
  }
  else {
    isAutoScrolling.value = true;
    isPinningAvatar.value = false;

    await nextTick();
    const targetIndex = virtualItemCount.value - 1;
    if (targetIndex >= 0) {
      // ЗАМЕНА ЗДЕСЬ
      virtualizer.value.scrollToIndex(targetIndex, { align: 'end', behavior: 'auto' });
    }
  }

  showScrollDownBtn.value = false;
  hasUnread.value = false;
  unreadMessageIndex.value = null;
};


const startNewMessageScroll = async () => {
  if (!containerRef.value || chat.messages.length === 0) return;
  lockScrollSaving();
  isAutoScrolling.value = true;
  isPinningAvatar.value = true;

  await nextTick();
  const targetIndex = virtualItemCount.value - 1;
  if (targetIndex >= 0) {
    // ЗАМЕНА ЗДЕСЬ
    virtualizer.value.scrollToIndex(targetIndex, { align: 'end', behavior: 'auto' });
  }
};

const restoreScrollPosition = (targetPos: number) => {
  lockScrollSaving();
  let attempts = 0;
  const interval = setInterval(() => {
    if (containerRef.value) {
      virtualizer.value.scrollToOffset(targetPos);
      containerRef.value.scrollTop = targetPos;
      updateActiveMessageIndex();
    }
    attempts++;
    if (attempts > 5) {
      clearInterval(interval);
      handleScroll();
    }
  }, 20);
};

const lastRenderedSessionId = ref<string | null>(null);
const lastMessageId = ref<string | null>(null);

watch(() => chat.messages, async (newMsgs) => {
  const currentId = chat.currentSessionId;
  if (!currentId || newMsgs.length === 0) return;

  if (lastRenderedSessionId.value !== currentId) {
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
      setTimeout(updateActiveMessageIndex, 100);
    }
  } else {
    const lastMsg = newMsgs[newMsgs.length - 1];

    if (lastMessageId.value !== lastMsg.id) {
      lastMessageId.value = lastMsg.id;

      if (!isUserReadingHistory.value) {
        startNewMessageScroll();
        setTimeout(updateActiveMessageIndex, 100);
      } else {
        if (!hasUnread.value) unreadMessageIndex.value = newMsgs.length - 1;
        hasUnread.value = true;

        const savedScroll = containerRef.value ? containerRef.value.scrollTop : 0;
        await nextTick();
        if (containerRef.value) containerRef.value.scrollTop = savedScroll;
      }
    }
  }
}, { flush: 'post' });

watch(() => chat.isGenerating, async (isGen) => {
  if (isGen) {
    if (timerFrame) cancelAnimationFrame(timerFrame);
    timerFrame = requestAnimationFrame(loopDuringGeneration);
  } else {
    if (timerFrame) cancelAnimationFrame(timerFrame);
    let savedScroll = 0;
    let shouldRestore = false;

    if (containerRef.value && isUserReadingHistory.value) {
      savedScroll = containerRef.value.scrollTop;
      shouldRestore = true;
    }

    isAutoScrolling.value = false;
    isPinningAvatar.value = false;

    if (shouldRestore) {
      await nextTick();
      if (containerRef.value) containerRef.value.scrollTop = savedScroll;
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

  await nextTick();
  const currentId = chat.currentSessionId;

  if (currentId) {
    lastRenderedSessionId.value = currentId;
    if (chat.messages.length > 0) {
      lastMessageId.value = chat.messages[chat.messages.length - 1].id;
    }

    const session = chat.sessions.find(s => s.id === currentId);
    if (session && session.lastScrollTop !== undefined && session.lastScrollTop > 0) {
      restoreScrollPosition(session.lastScrollTop);
    } else {
      forceScrollToBottom();
      setTimeout(updateActiveMessageIndex, 100);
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
  if (chat.currentSessionId && containerRef.value && !isRestoring.value) {
    chat.saveSessionScroll(chat.currentSessionId, containerRef.value.scrollTop);
  }
});
</script>

<template>
  <div class="chat-container-wrapper" ref="wrapperRef">

    <!-- === ТАЙМЛАЙН (ШКАЛА) ИМПОРТИРОВАН ИЗ ОТДЕЛЬНОГО КОМПОНЕНТА === -->
    <ChatTimeline
        v-if="chat.messages.length > 0 && !ui.isPrinting"
        :active-index="activeMessageIndex"
        @scroll-to="handleTimelineScroll"
        @preview="handleTimelinePreview"
        @preview-end="handleTimelinePreviewEnd"
        @prev="handleScrollToPrev"
        @next="handleScrollToNext"
    />

    <!-- Основной скролл-контейнер -->
    <div
        class="chat-window"
        ref="containerRef"
        @scroll.passive="handleScroll"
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

        <!-- 1. ИСТОРИЯ ЧАТА (Виртуальный список) -->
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

        <!-- 2. ГЕНЕРИРУЕМОЕ СООБЩЕНИЕ -->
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
          :class="{
              'has-unread': hasUnread,
              'hidden-by-panels': ui.isLeftSidebarOpen || ui.isRightSidebarOpen
            }"
          @click="scrollToBottom"
          :style="{ right: dynamicRightPosition }"
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3">
          <path d="M7 13l5 5 5-5M7 6l5 5 5-5"/>
        </svg>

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
  z-index: 30; /* <--- ИЗМЕНИЛИ СО 100 НА 30 */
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

/* --- МОБИЛЬНЫЕ СТИЛИ --- */
@media (max-width: 768px) {
  /* Плавно скрываем кнопку, если открыта левая или правая панель */
  .scroll-down-btn.hidden-by-panels {
    opacity: 0 !important;
    pointer-events: none !important;
    transform: translateY(10px) scale(0.8) !important;
  }
}
</style>