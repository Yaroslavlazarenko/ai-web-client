<!-- src/components/chat/ChatWindow.vue -->
<script setup lang="ts">
import { ref, computed, watch, onMounted, onUnmounted } from 'vue';
import { useChatStore } from '../../stores/chat';
import { useUIStore } from '../../stores/ui';
import { useVirtualizer } from '@tanstack/vue-virtual';
import { Quote, BookOpen } from 'lucide-vue-next';

import SearchPreviewOverlay from './window/SearchPreviewOverlay.vue';
import { useTimeline } from '../../composables/chat/useTimeline';
import { useChatScroll } from '../../composables/chat/useChatScroll';
import { useEscapeKey } from '../../composables/useEscapeKey';

import ChatMessage from './message/ChatMessage.vue';
import ChatTimeline from './ChatTimeline.vue';
import ChatEmptyState from './window/ChatEmptyState.vue';
import ChatLoadingBar from './window/ChatLoadingBar.vue';
import ChatScrollButton from './window/ChatScrollButton.vue';
import ChatLocalSearch from './window/ChatLocalSearch.vue';
import { useSearchStore } from '../../stores/search';

const chat = useChatStore();
const ui = useUIStore();
const searchStore = useSearchStore();
const containerRef = ref<HTMLDivElement | null>(null);

const isTeleporting = ref(false);

const virtualItemCount = computed(() => {
  if (chat.isGenerating && chat.messages.length > 0) {
    const lastMsg = chat.messages[chat.messages.length - 1];
    if (lastMsg.role === 'model') return Math.max(0, chat.messages.length - 1);
  }
  return chat.messages.length;
});

const isActiveGenerationEmpty = computed(() => {
  if (!chat.isGenerating || chat.messages.length === 0) return false;
  const lastMsg = chat.messages[chat.messages.length - 1];
  if (lastMsg.role !== 'model') return false;
  return !lastMsg.text?.trim() && !lastMsg.thought?.trim() && !lastMsg.thoughtHtml?.trim() && (!lastMsg.attachments || lastMsg.attachments.length === 0);
});

const virtualizerOptions = computed(() => ({
  count: virtualItemCount.value,
  getScrollElement: () => containerRef.value,
  estimateSize: () => 150,
  overscan: 10,
}));

const virtualizer = useVirtualizer(virtualizerOptions);
const virtualItems = computed(() => virtualizer.value.getVirtualItems());
const totalSize = computed(() => virtualizer.value.getTotalSize());

const measureElement = (el: Element | unknown | null) => {
  virtualizer.value.measureElement(el as Element | null);
};

watch(() => chat.targetScrollMessageId, async (targetId) => {
  if (targetId) {
    const targetIndex = chat.messages.findIndex(m => m.id === targetId);
    if (targetIndex !== -1) {
      handleTimelineScroll(targetIndex);

      setTimeout(() => {
        const el = document.querySelector(`[data-message-id="${targetId}"]`);
        if (el) {
          el.classList.add('search-highlight');
          setTimeout(() => el.classList.remove('search-highlight'), 2000);
        }
      }, 300);
    }
    chat.targetScrollMessageId = null;
  }
});

const {
  activeMessageIndex,
  previewIndex,
  updateActiveMessageIndex,
  handleTimelinePreview,
  handleTimelinePreviewEnd,
  handleTimelineScroll,
  handleScrollToPrev,
  handleScrollToNext
} = useTimeline(containerRef, virtualizer, chat, isTeleporting);

const {
  isAutoScrolling,
  isPinningAvatar,
  showScrollDownBtn,
  handleScroll,
  handleUserInteraction,
  scrollToBottom,
  teleportToIndex
} = useChatScroll(containerRef, virtualizer, chat, updateActiveMessageIndex, isTeleporting);

const handleSearchJump = (messageId: string) => {
  const index = chat.messages.findIndex(m => m.id === messageId);
  if (index !== -1) {
    teleportToIndex(index, 'start');
  }
};

const handleGlobalKeydown = (e: KeyboardEvent) => {
  if ((e.ctrlKey || e.metaKey) && (e.code === 'KeyF' || e.key.toLowerCase() === 'f' || e.key === 'а' || e.key === 'А')) {
    e.preventDefault();
    searchStore.openSearch();
  }
};

onMounted(() => {
  window.addEventListener('keydown', handleGlobalKeydown);
});

onUnmounted(() => {
  window.removeEventListener('keydown', handleGlobalKeydown);
});

// --- ЛОГИКА ВЫДЕЛЕНИЯ И ЦИТИРОВАНИЯ ---
const quoteBtnStyle = ref({ display: 'none', top: '0rem', left: '0rem' });
const quoteData = ref({ text: '', role: '' });

const handleSelectionChange = () => {
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed) {
    quoteBtnStyle.value.display = 'none';
    return;
  }

  const activeEl = document.activeElement;
  if (activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA')) {
    quoteBtnStyle.value.display = 'none';
    return;
  }

  if (!containerRef.value?.contains(selection.anchorNode)) {
    quoteBtnStyle.value.display = 'none';
    return;
  }

  const text = selection.toString().trim();
  if (!text) {
    quoteBtnStyle.value.display = 'none';
    return;
  }

  const range = selection.getRangeAt(0);
  const rect = range.getBoundingClientRect();

  quoteData.value = { text, role: 'unknown' };

  quoteBtnStyle.value = {
    display: 'flex',
    top: `${rect.top - 45}px`,
    left: `${rect.left + (rect.width / 2)}px`
  };
};

const handleAddQuote = () => {
  window.dispatchEvent(new CustomEvent('add-quote', { detail: quoteData.value }));
  window.getSelection()?.removeAllRanges();
  quoteBtnStyle.value.display = 'none';
};

const hideQuoteBtn = () => {
  quoteBtnStyle.value.display = 'none';
};

// --- ДИНАМИЧЕСКИЙ ОТСТУП ПОД ЧАТОМ ---
const dynamicSpacerHeight = ref(150); // Дефолтное значение
let resizeObserver: ResizeObserver | null = null;

import { nextTick } from 'vue';

onMounted(() => {
  document.addEventListener('selectionchange', handleSelectionChange);
  window.addEventListener('scroll', hideQuoteBtn, true);

  // Следим за высотой инпута, чтобы динамически менять размер .bottom-spacer
  nextTick(() => {
    const inputArea = document.querySelector('.input-area');
    if (inputArea) {
      resizeObserver = new ResizeObserver((entries) => {
        for (let entry of entries) {
          // Добавляем небольшой запас (32px), чтобы нижнее сообщение комфортно отрывалось от инпута
          dynamicSpacerHeight.value = entry.contentRect.height + 32;
        }
      });
      resizeObserver.observe(inputArea);
    }
  });
});

useEscapeKey(() => {
  if (ui.isReadMode) {
    ui.isReadMode = false;
  }
}, () => ui.isReadMode);

onUnmounted(() => {
  document.removeEventListener('selectionchange', handleSelectionChange);
  window.removeEventListener('scroll', hideQuoteBtn, true);
  if (resizeObserver) resizeObserver.disconnect();
});
</script>

<template>
  <div 
      class="chat-container-wrapper"
      :class="{ 'no-transition': ui.isDraggingLeft || ui.isDraggingRight }"
      :style="{
          left: ui.isLeftSidebarOpen && !ui.isReadMode ? `${ui.leftSidebarWidth}px` : '0px',
          right: ui.isRightSidebarOpen ? `${ui.rightSidebarWidth}px` : '0px'
      }"
  >
    <div
        v-if="ui.currentSettings?.backgroundImage"
        class="custom-chat-background"
        :style="{
            backgroundImage: `url(${ui.currentSettings.backgroundImage})`,
            opacity: ui.currentSettings.backgroundOpacity ?? 0.15,
            filter: `blur(${ui.currentSettings.backgroundBlur ?? 0}px)`,
            backgroundSize: ui.currentSettings.backgroundSize ?? 'cover'
        }"
    ></div>

    <SearchPreviewOverlay />

    <ChatTimeline
        v-if="chat.messages.length > 0 && !ui.isPrinting"
        :active-index="activeMessageIndex"
        @scroll-to="handleTimelineScroll"
        @preview="handleTimelinePreview"
        @preview-end="handleTimelinePreviewEnd"
        @prev="handleScrollToPrev"
        @next="handleScrollToNext"
    />

    <Transition name="fade-preview">
      <div v-if="previewIndex !== null && chat.messages[previewIndex]" class="timeline-preview-overlay">
        <div class="preview-banner">Preview Mode</div>
        <div class="preview-content">
          <ChatMessage
              :message="chat.messages[previewIndex]"
              :data-message-id="'preview-' + chat.messages[previewIndex].id"
          />
          <ChatMessage
              v-if="chat.messages[previewIndex + 1]"
              :message="chat.messages[previewIndex + 1]"
              :data-message-id="'preview-' + chat.messages[previewIndex + 1].id"
          />
        </div>
      </div>
    </Transition>

    <div
        class="chat-window"
        :class="{ 
            'has-custom-bg': ui.currentSettings?.backgroundImage,
            'contrast-light': ui.isBackgroundLight === true,
            'contrast-dark': ui.isBackgroundLight === false,
            'is-read-mode': ui.isReadMode
        }"
        ref="containerRef"
        @scroll.passive="handleScroll"
        @wheel.passive="handleUserInteraction"
        @touchmove.passive="handleUserInteraction"
        @mousedown.passive="handleUserInteraction"
        @keydown.passive="handleUserInteraction"
    >
      <ChatEmptyState v-if="chat.messages.length === 0" />

      <div v-else v-show="!ui.isPrinting" class="chat-lists-container">
        <div class="virtual-list-inner" :style="{ height: `${totalSize}px` }">
          <div
              v-for="virtualRow in virtualItems"
              :key="chat.messages[virtualRow.index].id"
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

        <div
            v-if="chat.isGenerating && chat.messages.length > 0 && chat.messages[chat.messages.length - 1].role === 'model'"
            class="active-generation-item"
            :class="{ 'is-empty-generation': isActiveGenerationEmpty }"
        >
          <ChatMessage
              :message="chat.messages[chat.messages.length - 1]"
              :data-message-id="chat.messages[chat.messages.length - 1].id"
          />
        </div>
      </div>

      <div v-if="ui.isPrinting" class="print-only-list">
        <ChatMessage v-for="msg in chat.messages" :key="msg.id" :message="msg" :data-message-id="msg.id" />
      </div>

      <div class="bottom-spacer" :style="{ height: `${dynamicSpacerHeight}px`, minHeight: `${dynamicSpacerHeight}px` }"></div>
    </div>

    <Transition name="fade-loading">
      <ChatLoadingBar
          v-if="chat.isGenerating && isAutoScrolling"
          :start-time="chat.generationStartTime"
          class="floating-loading-bar"
          :style="{ bottom: `${dynamicSpacerHeight}px` }"
      />
    </Transition>

    <ChatScrollButton
        :show="showScrollDownBtn"
        :unread-count="chat.currentSession?.unreadCount || 0"
        :is-hidden-by-panels="ui.isLeftSidebarOpen || ui.isRightSidebarOpen"
        @click="scrollToBottom"
    />

    <button
        v-if="!ui.isRightSidebarOpen"
        class="read-mode-toggle-btn"
        :class="{ 'active': ui.isReadMode }"
        @click="ui.isReadMode = !ui.isReadMode"
        :title="ui.isReadMode ? 'Exit Read Mode (Esc)' : 'Enter Read Mode'"
        :style="{ bottom: ui.isReadMode ? '1.5rem' : `${dynamicSpacerHeight - 16}px` }"
    >
      <BookOpen :size="18" />
    </button>

    <ChatLocalSearch @jump-to="handleSearchJump" />

    <!-- ПЛАВАЮЩАЯ КНОПКА ЦИТИРОВАНИЯ -->
    <Teleport to="body">
      <button
          v-if="quoteBtnStyle.display !== 'none'"
          class="floating-quote-btn"
          :style="quoteBtnStyle"
          @mousedown.prevent="handleAddQuote"
          @touchstart.prevent="handleAddQuote"
      >
        <Quote :size="14" /> Quote
      </button>
    </Teleport>
  </div>
</template>

<style scoped lang="scss">
.chat-container-wrapper {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  right: 0;
  display: flex;
  overflow: hidden;
  background: var(--color-background);
  transition: left 0.3s cubic-bezier(0.25, 0.8, 0.25, 1), right 0.3s cubic-bezier(0.25, 0.8, 0.25, 1);

  &.no-transition {
    transition: none !important;
  }

  @media (max-width: 48rem) {
    left: 0 !important;
    right: 0 !important;
  }
}
.custom-chat-background {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background-position: center;
  background-repeat: no-repeat;
  pointer-events: none;
  z-index: 0;
}
.chat-window {
  flex: 1; overflow-y: auto; display: flex; flex-direction: column; position: relative; padding-top: calc(var(--header-height) + 1.25rem); overflow-anchor: none; z-index: 1;
  transition: padding-top 0.3s cubic-bezier(0.25, 0.8, 0.25, 1);
  scrollbar-width: thin;
  scrollbar-color: var(--color-border) transparent;
  &::-webkit-scrollbar { width: 0.375rem; }
  &::-webkit-scrollbar-track { background: transparent; }
  &::-webkit-scrollbar-thumb { background-color: var(--color-border); border-radius: var(--radius-lg); }

  &.is-read-mode {
    padding-top: 1.25rem;
  }

  &.has-custom-bg {
    :deep(.message-wrapper.user) {
      background: transparent !important;
    }
  }
}
.chat-window *, .virtual-list-inner *, .virtual-row-item * { overflow-anchor: none !important; }
.virtual-list-inner { width: 100%; position: relative; flex-shrink: 0; overflow-anchor: none; }
.virtual-row-item { box-sizing: border-box; overflow-anchor: none; }
.chat-lists-container { width: 100%; position: relative; display: flex; flex-direction: column; }
.active-generation-item {
  width: 100%;
  flex-shrink: 0;
  transition: padding-bottom 0.2s ease-out;

  &.is-empty-generation {
    padding-bottom: 3.5rem;
  }
}
.bottom-spacer { flex-shrink: 0; transition: height 0.1s ease-out, min-height 0.1s ease-out; }

/* Убираем горизонтальную линию над bottom-spacer (нижнюю границу последнего сообщения) */
.virtual-row-item:last-child :deep(.message-wrapper) {
  border-bottom: none !important;
}
.active-generation-item :deep(.message-wrapper) {
  border-bottom: none !important;
}
@media print { .chat-container-wrapper, .chat-window { display: block !important; height: auto !important; overflow: visible !important; position: static !important; padding: 0 !important; } .bottom-spacer { display: none !important; } .print-only-list { display: block !important; width: 100% !important; } }

/* --- ПРЕВЬЮ ТАЙМЛАЙНА --- */
.fade-preview-enter-active, .fade-preview-leave-active { transition: opacity var(--transition-normal) ease, transform 0.2s ease; }
.fade-preview-enter-from, .fade-preview-leave-to { opacity: 0; transform: translateY(0.3125rem); }

.timeline-preview-overlay {
  position: absolute; top: var(--header-height); left: 1.5rem; right: 1.5rem; bottom: 0;
  background: var(--color-card); backdrop-filter: blur(0.5rem);
  z-index: var(--z-sidebar); overflow-y: auto; display: flex; flex-direction: column;
  box-shadow: 0 0.5rem 1.875rem rgba(0, 0, 0, 0.25);
  scrollbar-width: thin;
  scrollbar-color: var(--color-text-muted) transparent;
  &::-webkit-scrollbar { width: 0.375rem; }
  &::-webkit-scrollbar-thumb { background-color: var(--color-text-muted); border-radius: var(--radius-lg); }
}

.preview-banner {
  text-align: center; padding: 0.5rem; background: rgba(var(--accent-rgb), 0.15);
  color: var(--accent-color); font-size: 0.75rem; text-transform: uppercase;
  letter-spacing: 0.125rem; font-weight: 700; border-bottom: 0.0625rem solid rgba(var(--accent-rgb), 0.3);
  position: sticky; top: 0; z-index: var(--z-header);
}

.preview-content {
  display: flex;
  flex-direction: column;
  padding-bottom: 2.5rem;
}

:global(.search-highlight) {
  animation: search-flash 2s ease-out;
}

@keyframes search-flash {
  0% { background: rgba(var(--accent-rgb), 0.3); }
  100% { background: transparent; }
}

/* --- СТИЛИ ДЛЯ ПЛАВАЮЩЕЙ ПАНЕЛИ ЗАГРУЗКИ (ТИПИНГ-ИНДИКАТОР) --- */
.floating-loading-bar {
  position: absolute !important;
  left: 0;
  right: 0;
  margin-top: 0 !important;
  z-index: var(--z-scroll-btn); /* Поверх списка сообщений, на уровне кнопки скролла */
  background: transparent !important; /* Полностью прозрачный фон, так как он скрывается при скролле вверх */
  pointer-events: none;
}

/* Анимация плавного появления и затухания индикатора печати */
.fade-loading-enter-active, .fade-loading-leave-active {
  transition: opacity var(--transition-normal) ease, transform 0.2s ease;
}
.fade-loading-enter-from, .fade-loading-leave-to {
  opacity: 0;
  transform: translateY(0.5rem);
}

/* --- КНОПКА РЕЖИМА ЧТЕНИЯ --- */
.read-mode-toggle-btn {
  display: none; /* Скрыта по умолчанию на мобилках */

  @media (min-width: 48rem) {
    display: flex;
    align-items: center;
    justify-content: center;
    position: absolute;
    right: 5rem; /* Слева от кнопки скролла (80px) */
    width: 2.5rem;
    height: 2.5rem;
    border-radius: 50%;
    border: 0.0625rem solid var(--color-border);
    background: var(--color-card);
    backdrop-filter: blur(0.375rem);
    color: var(--color-text-secondary);
    box-shadow: 0 0.25rem 0.75rem rgba(0, 0, 0, 0.15);
    cursor: pointer;
    transition: all 0.3s cubic-bezier(0.25, 0.8, 0.25, 1);
    z-index: var(--z-scroll-btn, 30);

    &:hover {
      color: var(--color-text-primary);
      border-color: var(--color-text-muted);
      transform: scale(1.05);
    }

    &:active {
      transform: scale(0.95);
    }

    &.active {
      background: var(--accent-color) !important;
      border-color: var(--accent-color) !important;
      color: var(--color-on-accent, #ffffff) !important;
      box-shadow: 0 0.25rem 1rem rgba(var(--accent-rgb), 0.4);

      &:hover {
        opacity: 0.9;
        transform: scale(1.05);
      }
    }
  }
}

/* --- СТИЛИ ДЛЯ ПЛАВАЮЩЕЙ КНОПКИ ЦИТИРОВАНИЯ --- */
.floating-quote-btn {
  position: fixed;
  transform: translateX(-50%);
  z-index: var(--z-typing-indicator);
  background: var(--color-border);
  border: 0.0625rem solid var(--color-border);
  color: var(--color-text-primary);
  padding: 0.375rem 0.75rem;
  border-radius: 0.5rem;
  font-size: 0.8125rem;
  font-weight: 500;
  display: flex;
  align-items: center;
  gap: 0.375rem;
  cursor: pointer;
  box-shadow: 0 0.25rem 1rem rgba(0,0,0,0.4);
  transition: background var(--transition-fast) ease, color 0.1s ease;
  pointer-events: auto;

  &:hover {
    background: var(--color-border);
    color: var(--accent-color);
  }
}
</style>