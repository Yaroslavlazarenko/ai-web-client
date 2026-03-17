<script setup lang="ts">
import { ref, computed } from 'vue';
import { useChatStore } from '../../stores/chat';
import { useUIStore } from '../../stores/ui';
import { useVirtualizer } from '@tanstack/vue-virtual';

import { watch } from 'vue'; // <-- Добавьте watch
import SearchPreviewOverlay from './window/SearchPreviewOverlay.vue';

import { useTimeline } from '../../composables/chat/useTimeline';
import { useChatScroll } from '../../composables/chat/useChatScroll';

import ChatMessage from './message/ChatMessage.vue';
import ChatTimeline from './ChatTimeline.vue';
import ChatEmptyState from './window/ChatEmptyState.vue';
import ChatLoadingBar from './window/ChatLoadingBar.vue';
import ChatScrollButton from './window/ChatScrollButton.vue';

const chat = useChatStore();
const ui = useUIStore();
const containerRef = ref<HTMLDivElement | null>(null);

const isTeleporting = ref(false);

const virtualItemCount = computed(() => {
  if (chat.isGenerating && chat.messages.length > 0) {
    const lastMsg = chat.messages[chat.messages.length - 1];
    if (lastMsg.role === 'model') return Math.max(0, chat.messages.length - 1);
  }
  return chat.messages.length;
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

      // Добавляем класс для мигания найденного сообщения
      setTimeout(() => {
        const el = document.querySelector(`[data-message-id="${targetId}"]`);
        if (el) {
          el.classList.add('search-highlight');
          setTimeout(() => el.classList.remove('search-highlight'), 2000);
        }
      }, 300);
    }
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
  scrollToBottom
} = useChatScroll(containerRef, virtualizer, chat, updateActiveMessageIndex, isTeleporting);
</script>

<template>
  <div class="chat-container-wrapper">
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

    <!-- ПРЕВЬЮ ОВЕРЛЕЙ -->
    <transition name="fade-preview">
      <div v-if="previewIndex !== null && chat.messages[previewIndex]" class="timeline-preview-overlay">
        <div class="preview-banner">Preview Mode</div>
        <div class="preview-content">
          <!-- 1. Целевое сообщение (над которым курсор) -->
          <ChatMessage
              :message="chat.messages[previewIndex]"
              :data-message-id="'preview-' + chat.messages[previewIndex].id"
          />

          <!-- 2. Следующее сообщение (обычно это ответ модели), если оно существует -->
          <ChatMessage
              v-if="chat.messages[previewIndex + 1]"
              :message="chat.messages[previewIndex + 1]"
              :data-message-id="'preview-' + chat.messages[previewIndex + 1].id"
          />
        </div>
      </div>
    </transition>

    <div
        class="chat-window"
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

      <ChatLoadingBar v-if="chat.isGenerating" :start-time="chat.generationStartTime" />
      <div class="bottom-spacer"></div>
    </div>

    <ChatScrollButton
        :show="showScrollDownBtn"
        :unread-count="chat.currentSession?.unreadCount || 0"
        :is-hidden-by-panels="ui.isLeftSidebarOpen || ui.isRightSidebarOpen"
        @click="scrollToBottom"
    />
  </div>
</template>

<style scoped lang="scss">
.chat-container-wrapper { flex: 1; display: flex; position: relative; overflow: hidden; height: 100%; background: #212121; }
.chat-window { flex: 1; overflow-y: auto; display: flex; flex-direction: column; position: relative; padding-top: 20px; overflow-anchor: none; &::-webkit-scrollbar { width: 6px; } &::-webkit-scrollbar-track { background: transparent; } &::-webkit-scrollbar-thumb { background-color: #333; border-radius: 10px; } }
.chat-window *, .virtual-list-inner *, .virtual-row-item * { overflow-anchor: none !important; }
.virtual-list-inner { width: 100%; position: relative; flex-shrink: 0; overflow-anchor: none; }
.virtual-row-item { box-sizing: border-box; overflow-anchor: none; }
.chat-lists-container { width: 100%; position: relative; display: flex; flex-direction: column; }
.active-generation-item { width: 100%; flex-shrink: 0; }
.bottom-spacer { height: 160px; min-height: 160px; flex-shrink: 0; }
@media print { .chat-container-wrapper, .chat-window { display: block !important; height: auto !important; overflow: visible !important; position: static !important; padding: 0 !important; } .bottom-spacer { display: none !important; } .print-only-list { display: block !important; width: 100% !important; } }

/* --- ПРЕВЬЮ ТАЙМЛАЙНА --- */
.fade-preview-enter-active, .fade-preview-leave-active { transition: opacity 0.2s ease, transform 0.2s ease; }
.fade-preview-enter-from, .fade-preview-leave-to { opacity: 0; transform: translateY(5px); }

.timeline-preview-overlay {
  position: absolute; top: 0; left: 24px; right: 0; bottom: 0;
  background: rgba(30, 30, 30, 0.95); backdrop-filter: blur(8px);
  z-index: 50; overflow-y: auto; display: flex; flex-direction: column;
  box-shadow: -5px 0 20px rgba(0,0,0,0.3);
  &::-webkit-scrollbar { width: 6px; }
  &::-webkit-scrollbar-thumb { background-color: #555; border-radius: 10px; }
}

.preview-banner {
  text-align: center; padding: 8px; background: rgba(var(--accent-rgb), 0.15);
  color: var(--accent-color); font-size: 0.75rem; text-transform: uppercase;
  letter-spacing: 2px; font-weight: 700; border-bottom: 1px solid rgba(var(--accent-rgb), 0.3);
  position: sticky; top: 0; z-index: 10;
}

.preview-content {
  display: flex;
  flex-direction: column;
  padding-bottom: 40px; /* Немного места снизу, если оба сообщения длинные */
}

:global(.search-highlight) {
  animation: search-flash 2s ease-out;
}

@keyframes search-flash {
  0% { background: rgba(var(--accent-rgb), 0.3); }
  100% { background: transparent; }
}
</style>