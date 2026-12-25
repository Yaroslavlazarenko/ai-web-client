<!-- src/components/chat/ChatWindow.vue -->
<script setup lang="ts">
/**
 * ChatWindow — the main scrollable conversation surface and central orchestrator.
 * Virtualizes the message list (@tanstack/vue-virtual), hosts the ChatTimeline,
 * search bar, scroll-down button, loading bar, and the text-selection "Quote" button.
 * Wires the useTimeline/useChatScroll composables, manages Read Mode, and handles
 * the global Ctrl/Cmd+F search shortcut. Reads from chat/ui/search stores.
 */
import { ref, computed, nextTick, watch, onMounted, onUnmounted } from 'vue';
import { useChatStore } from '../../stores/chat';
import { useUIStore } from '../../stores/ui';
import { useVirtualizer, type Range } from '@tanstack/vue-virtual';
import { Quote, BookOpen, MessageCircleQuestion } from 'lucide-vue-next';
import { captureQuoteSource } from '../../utils/quoteAnchor';
import type { QuoteSource } from '../../types/chat';
import { getMessageHeight, rememberHeight } from '../../utils/messageHeights';

import SearchPreviewOverlay from './window/SearchPreviewOverlay.vue';
import { useTimeline } from '../../composables/chat/useTimeline';
import { useChatScroll } from '../../composables/chat/useChatScroll';
import { useEscapeKey } from '../../composables/useEscapeKey';
import { onPanelLayout, shiftMessages } from '../../composables/usePanelMotion';

import ChatMessage from './message/ChatMessage.vue';
import ChatTimeline from './ChatTimeline.vue';
import ChatEmptyState from './window/ChatEmptyState.vue';
import ChatLoadingBar from './window/ChatLoadingBar.vue';
import ChatScrollButton from './window/ChatScrollButton.vue';
import ChatLocalSearch from './window/ChatLocalSearch.vue';
import { useSearchStore } from '../../stores/search';
import { useQuoteJump } from '../../composables/chat/useQuoteJump';

const chat = useChatStore();
const ui = useUIStore();
const searchStore = useSearchStore();
const containerRef = ref<HTMLDivElement | null>(null);

const isTeleporting = ref(false);

// While generating, the in-progress model message is rendered separately (outside the
// virtualizer) so its growing height doesn't thrash measurements — so exclude it from the count.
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

// Changes only when the set of messages changes, so streaming updates of a message
// object don't make the virtualizer rebuild its measurements.
const messageKeys = computed(() => chat.messages.map(m => m.id).join('|'));

/** Extra pixels rendered above and below the viewport (in screens). Rows differ a lot in
 *  height, so a fixed row count either mounts far too much or too little. */
const OVERSCAN_SCREENS = 0.75;

const virtualizerOptions = computed(() => {
  void messageKeys.value; // new keys → new getItemKey identity → measurements are rebuilt
  return {
    count: virtualItemCount.value,
    getScrollElement: () => containerRef.value,
    getItemKey: (index: number) => chat.messages[index]?.id ?? index,
    estimateSize: (index: number) => getMessageHeight(chat.messages[index], containerRef.value?.clientWidth || 0),
    overscan: 1,
    rangeExtractor: (range: Range) => {
      const v = virtualizer.value;
      const viewport = v.scrollRect?.height || 800;
      const items = v.measurementsCache;
      const from = (items[range.startIndex]?.start ?? 0) - viewport * OVERSCAN_SCREENS;
      const to = (items[range.endIndex]?.end ?? 0) + viewport * OVERSCAN_SCREENS;
      let start = Math.max(0, range.startIndex - range.overscan);
      let end = Math.min(range.count - 1, range.endIndex + range.overscan);
      while (start > 0 && items[start - 1] && items[start - 1].end > from) start--;
      while (end < range.count - 1 && items[end + 1] && items[end + 1].start < to) end++;
      const indexes: number[] = [];
      for (let i = start; i <= end; i++) indexes.push(i);
      return indexes;
    },
    // Sizes come from the ResizeObserver entry. When a row is first registered there is no
    // entry yet: keep the known/estimated size instead of forcing a synchronous layout per
    // row — the observer reports the real one in the same frame, before paint.
    measureElement: (el: Element, entry: ResizeObserverEntry | undefined) => {
      const msg = chat.messages[Number((el as HTMLElement).dataset.index)];
      const width = containerRef.value?.clientWidth || 0;
      const box = entry?.borderBoxSize?.[0];
      if (!box) {
        const known = msg && virtualizer.value.itemSizeCache.get(msg.id);
        return known ?? getMessageHeight(msg, width);
      }
      const height = Math.round(box.blockSize);
      if (msg && height > 0) rememberHeight(msg.id, height, width);
      return height;
    },
  };
});

const virtualizer = useVirtualizer(virtualizerOptions);
const virtualItems = computed(() => virtualizer.value.getVirtualItems());
const totalSize = computed(() => virtualizer.value.getTotalSize());

// Vue calls a function ref again on every re-render; register each row element only once.
const registeredRows = new WeakMap<Element, string>();
const measureElement = (el: Element | unknown | null) => {
  if (el instanceof HTMLElement) {
    const index = el.dataset.index || '';
    if (registeredRows.get(el) === index) return;
    registeredRows.set(el, index);
  }
  virtualizer.value.measureElement(el as Element | null);
};

// When another part of the app requests a scroll to a specific message (e.g. from search),
// jump to it and flash a temporary highlight.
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
} = useTimeline(containerRef, virtualizer, chat, (index) => teleportToIndex(index, 'start'));

const {
  isAutoScrolling,
  isPinningAvatar,
  showScrollDownBtn,
  handleScroll,
  handleUserInteraction,
  scrollToBottom,
  teleportToIndex
} = useChatScroll(containerRef, virtualizer, chat, updateActiveMessageIndex, isTeleporting, totalSize);

// The finished answer moves from its own block into the virtual list: carry its height over
// so the list does not jump while the row is measured again.
watch(() => chat.isGenerating, (now) => {
  const el = now ? null : containerRef.value?.querySelector<HTMLElement>('.active-generation-item');
  const id = el?.querySelector<HTMLElement>('[data-message-id]')?.dataset.messageId;
  if (el && id) rememberHeight(id, el.offsetHeight, containerRef.value!.clientWidth);
}, { flush: 'pre' });

// Clicking a quote attachment jumps back to the quoted place (listens for `jump-to-quote`)
useQuoteJump(containerRef, teleportToIndex);

// Jump to a message selected in the local in-chat search bar
const handleSearchJump = (messageId: string) => {
  const index = chat.messages.findIndex(m => m.id === messageId);
  if (index !== -1) {
    teleportToIndex(index, 'start');
  }
};

// Open the local search bar on Ctrl/Cmd+F (handles the Cyrillic "а" layout too)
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

// --- SELECTION AND QUOTING LOGIC ---
const quoteBtnStyle = ref({ display: 'none', top: '0rem', left: '0rem' });
const quoteData = ref({ text: '', role: '' });
let quoteRange: Range | null = null; // the selection behind quoteData, anchored on click

// Show the floating "Quote" button when the user selects non-empty text inside the chat
// (and not inside an input/textarea). Positions it just above the selection rectangle.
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
  quoteRange = range.cloneRange();

  // Button dimensions (approximate)
  const btnH = 36;
  const btnW = 160;
  const gap = 8;
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  // Place below the selection bottom edge; if that overflows the viewport,
  // clamp so the button stays fully visible.
  let top = rect.bottom + gap;
  if (top + btnH > vh) top = Math.max(gap, rect.top - btnH - gap);
  if (top + btnH > vh) top = vh - btnH - gap;
  if (top < gap) top = gap;

  // Horizontally center on the selection, but clamp within viewport
  let left = rect.left + rect.width / 2;
  left = Math.max(btnW / 2 + gap, Math.min(left, vw - btnW / 2 - gap));

  quoteBtnStyle.value = {
    display: 'flex',
    top: `${top}px`,
    left: `${left}px`
  };
};

// Broadcast the selected text as a quote (picked up by ChatInput) and clear the selection
const handleAddQuote = () => {
  // Remember exactly where the quote comes from, so clicking it can jump back here
  // (computed only on click — walking the message's text on every selectionchange is wasteful)
  const source: QuoteSource | null = quoteRange ? captureQuoteSource(quoteRange) : null;
  window.dispatchEvent(new CustomEvent('add-quote', { detail: { ...quoteData.value, source } }));
  window.getSelection()?.removeAllRanges();
  quoteBtnStyle.value.display = 'none';
};

// Open the floating Btw window with this selection as the quote (handled by BtwChatWindow)
const handleAskBtw = () => {
  const source: QuoteSource | null = quoteRange ? captureQuoteSource(quoteRange) : null;
  window.dispatchEvent(new CustomEvent('open-btw', { detail: { text: quoteData.value.text, source } }));
  window.getSelection()?.removeAllRanges();
  quoteBtnStyle.value.display = 'none';
};

const hideQuoteBtn = () => {
  quoteBtnStyle.value.display = 'none';
};

// --- DYNAMIC SPACER BELOW THE CHAT ---
const dynamicSpacerHeight = ref(150); // Default value
let resizeObserver: ResizeObserver | null = null;
const isMobile = ref(false);

const checkMobile = () => {
  isMobile.value = window.innerWidth < 768;
};

const isTabletTouch = computed(() => {
  return isMobile.value || window.matchMedia('(hover: none)').matches;
});

// --- CONTROL FOR SHOWING THE READ-MODE EXIT BUTTON ON MOUSE MOVEMENT ---
const showExitButton = ref(false);
const lastExitX = ref(-1);
const lastExitY = ref(-1);
let exitStillnessTimer: ReturnType<typeof setTimeout> | null = null;

// Reveal the Read Mode exit button on genuine mouse movement, then auto-hide after 2s of stillness
const handleExitMouseMove = (e: MouseEvent) => {
  if (e.clientX === lastExitX.value && e.clientY === lastExitY.value) {
    return; // Ignore automatic mouse movement caused by scrolling
  }
  lastExitX.value = e.clientX;
  lastExitY.value = e.clientY;
  showExitButton.value = true;

  if (exitStillnessTimer) clearTimeout(exitStillnessTimer);
  exitStillnessTimer = setTimeout(() => {
    showExitButton.value = false; // Hide the exit button after the mouse is still for over 2 seconds
  }, 2000);
};

const handleExitMouseLeave = () => {
  showExitButton.value = false;
  if (exitStillnessTimer) {
    clearTimeout(exitStillnessTimer);
    exitStillnessTimer = null;
  }
  lastExitX.value = -1;
  lastExitY.value = -1;
};

let hadSelectionOnPointerDown = false;

const handleReadModePointerDown = () => {
  if (!ui.isReadMode) {
    hadSelectionOnPointerDown = false;
    return;
  }
  const selection = window.getSelection();
  hadSelectionOnPointerDown = Boolean(selection && !selection.isCollapsed && selection.toString().length > 0);
};

// In Read Mode, a click anywhere that isn't an interactive element or text selection exits Read Mode
const handleReadModeClick = (e: MouseEvent) => {
  const wasSelectingBeforeClick = hadSelectionOnPointerDown;
  hadSelectionOnPointerDown = false;

  if (!ui.isReadMode) return;

  const selection = window.getSelection();
  if (wasSelectingBeforeClick || (selection && !selection.isCollapsed && selection.toString().length > 0)) {
    return;
  }

  const target = e.target as HTMLElement;
  if (
    target.closest('button') ||
    target.closest('a') ||
    target.closest('.action-btn') ||
    target.closest('.sub-btn') ||
    target.closest('.message-edit-form') ||
    target.closest('input') ||
    target.closest('textarea') ||
    target.closest('.file-card') ||
    target.closest('.thought-block') ||
    target.closest('.table-resize-handle')
  ) {
    return; // Ignore clicks on buttons, links, and input fields
  }

  ui.isReadMode = false;
};

const handleReadModePopState = () => {
  if (ui.isReadMode) {
    ui.isReadMode = false;
  }
};

// The end of the chat stays in sight when a panel makes the messages narrower
onPanelLayout(() => {
  if (isAutoScrolling.value && !chat.isGenerating && chat.messages.length) teleportToIndex(chat.messages.length - 1, 'end');
});

// Without the header the messages start higher. That is laid out once; `shiftMessages` then
// lets them glide from where they were instead of moving the padding on every frame.
const listsRef = ref<HTMLElement | null>(null);
watch(() => ui.isReadMode, async () => {
  const before = listsRef.value?.getBoundingClientRect().top;
  await nextTick();
  const after = listsRef.value?.getBoundingClientRect().top;
  if (before !== undefined && after !== undefined) shiftMessages(after - before);
}, { flush: 'pre' });

// Sync Read Mode with browser history so the hardware/back gesture exits Read Mode
// instead of leaving the app.
watch(() => ui.isReadMode, (newVal) => {
  if (newVal) {
    window.history.pushState({ readModeActive: true }, '');
    window.addEventListener('popstate', handleReadModePopState);
  } else {
    window.removeEventListener('popstate', handleReadModePopState);
    if (window.history.state && window.history.state.readModeActive) {
      window.history.back();
    }
  }
});

onMounted(() => {
  document.addEventListener('selectionchange', handleSelectionChange);
  window.addEventListener('scroll', hideQuoteBtn, true);
  checkMobile();
  window.addEventListener('resize', checkMobile);

  // Watch the input height to dynamically resize the .bottom-spacer
  nextTick(() => {
    const inputArea = document.querySelector('.input-area');
    if (inputArea) {
      resizeObserver = new ResizeObserver((entries) => {
        for (let entry of entries) {
          // Add a small margin (32px) so the bottom message comfortably clears the input
          dynamicSpacerHeight.value = entry.contentRect.height + 32;
        }
      });
      resizeObserver.observe(inputArea);
    }
  });
});

onUnmounted(() => {
  window.removeEventListener('resize', checkMobile);
  document.removeEventListener('selectionchange', handleSelectionChange);
  window.removeEventListener('scroll', hideQuoteBtn, true);
  window.removeEventListener('popstate', handleReadModePopState);
  if (ui.isReadMode) {
    if (window.history.state && window.history.state.readModeActive) {
      window.history.back();
    }
  }
  if (resizeObserver) resizeObserver.disconnect();
  if (exitStillnessTimer) clearTimeout(exitStillnessTimer);
});

useEscapeKey(() => {
  if (ui.isReadMode) {
    ui.isReadMode = false;
  }
}, () => ui.isReadMode);
</script>

<template>
  <div 
      class="chat-container-wrapper"
      @mousemove="handleExitMouseMove"
      @mouseleave="handleExitMouseLeave"
      @pointerdown.capture="handleReadModePointerDown"
      @click="handleReadModeClick"
  >
    <SearchPreviewOverlay />

    <ChatTimeline
        v-if="chat.messages.length > 0 && !ui.isPrinting"
        data-slide="start"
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
      <ChatEmptyState v-if="chat.messages.length === 0 && !chat.isLoadingMessages" data-slide="center" />

      <div v-else v-show="!ui.isPrinting" ref="listsRef" class="chat-lists-container" data-slide="center" data-slide-messages data-slide-fit=".message-content">
        <div class="virtual-list-inner" :style="{ height: `${totalSize}px` }">
          <!-- Rows sit in normal flow inside one shifted block: they can never overlap, and a
               height change moves only this block instead of every row below. -->
          <div class="virtual-rows" :style="{ top: `${virtualItems[0]?.start ?? 0}px` }">
            <template v-for="virtualRow in virtualItems" :key="virtualRow.key">
              <div
                  v-if="chat.messages[virtualRow.index]"
                  :data-index="virtualRow.index"
                  :ref="measureElement"
                  class="virtual-row-item"
              >
                <ChatMessage
                    :message="chat.messages[virtualRow.index]"
                    :data-message-id="chat.messages[virtualRow.index].id"
                />
              </div>
            </template>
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
          v-if="chat.isGenerating"
          :start-time="chat.generationStartTime"
          class="floating-loading-bar"
          data-slide="center"
          data-slide-fit=".loading-content"
          :style="{ bottom: `${dynamicSpacerHeight}px` }"
      />
    </Transition>

    <div class="scroll-btn-column" data-slide="center" data-slide-fit data-slide-keep="right">
    <ChatScrollButton
        :show="isTabletTouch ? showScrollDownBtn : (showScrollDownBtn && showExitButton)"
        :unread-count="chat.currentSession?.unreadCount || 0"
        :is-hidden-by-panels="ui.isLeftSidebarOpen || ui.isRightSidebarOpen"
        @click="scrollToBottom"
    />
    </div>

    <ChatLocalSearch @jump-to="handleSearchJump" />

    <!-- FLOATING SELECTION ACTIONS: Quote + Btw (by-the-way side question) -->
    <Teleport to="body">
      <div
          v-if="quoteBtnStyle.display !== 'none'"
          class="floating-selection-actions"
          :style="quoteBtnStyle"
      >
        <button
            class="floating-quote-btn"
            @mousedown.prevent="handleAddQuote"
            @touchstart.prevent="handleAddQuote"
        >
          <Quote :size="14" /> Quote
        </button>
        <button
            class="floating-quote-btn"
            title="Ask a side question about this in a temporary chat"
            @mousedown.prevent="handleAskBtw"
            @touchstart.prevent="handleAskBtw"
        >
          <MessageCircleQuestion :size="14" /> Btw
        </button>
      </div>
    </Teleport>
  </div>
</template>

<style>
/* Quote jump-back highlight (CSS Custom Highlight API — see useQuoteJump) */
::highlight(quote-jump) {
  background-color: rgba(var(--accent-rgb), 0.3);
}
.quote-jump-formula {
  outline: 0.125rem solid var(--accent-color);
  outline-offset: 0.125rem;
  border-radius: 0.25rem;
}
</style>

<style scoped lang="scss">
.chat-container-wrapper {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  right: 0;
  display: flex;
  overflow: hidden;
  background: transparent !important; /* Transparent background so the ChatInterface background image shows through */
}
.chat-window {
  flex: 1; overflow-y: auto; overflow-x: auto; display: flex; flex-direction: column; position: relative; padding-top: calc(var(--header-height) + 1.25rem); overflow-anchor: none; z-index: 1;
  -webkit-overflow-scrolling: touch;
  overscroll-behavior-y: contain;
  scrollbar-width: thin;
  scrollbar-color: var(--color-border) transparent;
  &::-webkit-scrollbar { width: 0.375rem; height: 0.375rem; }
  &::-webkit-scrollbar-track { background: transparent; }
  &::-webkit-scrollbar-thumb { background-color: var(--color-border); border-radius: var(--radius-lg); }

  &.is-read-mode {
    padding-top: 1.25rem;
  }

  &.has-custom-bg {
    :deep(.message-wrapper.user) {
      background: transparent !important;
    }
    /* Blur is costly to composite and only visible with an image behind the messages */
    :deep(.thought-block) {
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
    }
  }
}
.virtual-list-inner { width: 100%; position: relative; flex-shrink: 0; overflow-anchor: none; }
.virtual-rows { position: absolute; left: 0; width: 100%; overflow-anchor: none; }
.virtual-row-item { box-sizing: border-box; overflow-anchor: none; display: flow-root; }
.chat-lists-container { width: 100%; position: relative; display: flex; flex-direction: column; }
.active-generation-item {
  width: 100%;
  flex-shrink: 0;

  &.is-empty-generation {
    padding-bottom: 3.5rem;
  }
}
.bottom-spacer { flex-shrink: 0; }

/* As wide as the messages, for the button at their right edge */
.scroll-btn-column {
  --slide-max: 52.5rem;
  position: absolute;
  inset: 0;
  margin-inline: auto;
  max-width: min(52.5rem, var(--slide-room, 100%));
  pointer-events: none;
  z-index: var(--z-scroll-btn);

  > * { pointer-events: auto; }
}

/* Remove the horizontal line above bottom-spacer (the bottom border of the last message) */
.virtual-row-item:last-child :deep(.message-wrapper) {
  border-bottom: none !important;
}
.active-generation-item :deep(.message-wrapper) {
  border-bottom: none !important;
}
@media print { .chat-container-wrapper, .chat-window { display: block !important; height: auto !important; overflow: visible !important; position: static !important; padding: 0 !important; } .bottom-spacer { display: none !important; } .print-only-list { display: block !important; width: 100% !important; } }

/* --- TIMELINE PREVIEW --- */
.fade-preview-enter-active { animation: motion-rise-in var(--motion-in) var(--ease-out) var(--motion-lead) both; }
.fade-preview-leave-active { animation: motion-rise-out var(--motion-out) ease-out var(--motion-lead) both; }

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

/* --- STYLES FOR THE FLOATING LOADING BAR (TYPING INDICATOR) --- */
.floating-loading-bar {
  position: absolute !important;
  left: 0;
  right: 0;
  margin-top: 0 !important;
  z-index: var(--z-scroll-btn); /* Above the message list, at the scroll button's level */
  background: transparent !important; /* Fully transparent background, since it hides when scrolling up */
  pointer-events: none;
}

/* Smooth fade-in and fade-out animation for the typing indicator */
.fade-loading-enter-active { animation: motion-rise-in var(--motion-in) var(--ease-out) var(--motion-lead) both; }
.fade-loading-leave-active { animation: motion-rise-out var(--motion-out) ease-out var(--motion-lead) both; }

/* --- READ MODE BUTTON AND CONTROLS --- */
.read-mode-exit-controls {
  position: absolute;
  z-index: 1000;
  pointer-events: none;
  opacity: 0;
  transition: opacity 0.18s ease-out;

  &.visible {
    opacity: 1 !important;
    pointer-events: auto !important;

    .read-mode-exit-btn-mobile {
      transform: translateX(-50%) translateY(0) !important;
      opacity: 1 !important;
    }

    .read-mode-exit-btn-pc {
      transform: translateY(0) !important;
      opacity: 1 !important;
    }
  }
}

/* Exit button on phones (floats centered at the bottom) */
.read-mode-exit-btn-mobile {
  position: fixed;
  bottom: 2rem;
  left: 50%;
  transform: translateX(-50%) translateY(0.625rem); /* Shifted down so it slides up from the bottom */
  opacity: 0;
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.625rem 1.25rem;
  border-radius: var(--radius-xl);
  border: 0.0625rem solid var(--color-border);
  background: var(--color-card);
  color: var(--color-text-primary);
  font-weight: 700;
  font-size: 0.875rem;
  box-shadow: 0 0.5rem 1.5rem rgba(0, 0, 0, 0.3);
  cursor: pointer;
  transition: var(--transition-ui);

  &:active {
    transform: translateX(-50%) scale(0.95);
    background: var(--color-background-soft);
  }
}

/* Exit button on desktop (pinned top-right with a label) */
.read-mode-exit-btn-pc {
  position: fixed;
  top: 1.5rem;
  right: 1.5rem;
  transform: translateY(-0.625rem); /* Shifted up so it slides down from the top */
  opacity: 0;
  display: flex;
  align-items: center;
  gap: 0.625rem;
  padding: 0.5rem 1rem;
  border-radius: var(--radius-lg);
  border: 0.0625rem solid var(--color-border);
  background: var(--color-card);
  color: var(--color-text-secondary);
  font-size: 0.85rem;
  font-weight: 700;
  box-shadow: 0 0.375rem 1.125rem rgba(0, 0, 0, 0.25);
  cursor: pointer;
  transition: var(--transition-ui);

  .esc-kbd {
    display: inline-flex;
    align-items: center;
    padding: 0.125rem 0.375rem;
    font-size: 0.65rem;
    font-weight: 800;
    color: var(--color-text-muted);
    background: var(--color-background-soft);
    border: 0.0625rem solid var(--color-border);
    border-radius: var(--radius-sm);
    box-shadow: inset 0 -0.0625rem 0 rgba(0,0,0,0.1);
  }

  svg {
    opacity: 0.7;
    transition: transform var(--transition-fast);
  }

  &:hover {
    color: var(--color-text-primary);
    border-color: var(--color-text-muted);
    background: var(--color-border-hover);
    transform: translateY(-0.0625rem) !important;

    svg {
      opacity: 1;
      transform: rotate(90deg);
    }
  }

  &:active {
    transform: translateY(0) !important;
  }
}

/* --- STYLES FOR THE FLOATING SELECTION ACTIONS (Quote / Btw) --- */
.floating-selection-actions {
  position: fixed;
  transform: translateX(-50%);
  z-index: var(--z-typing-indicator);
  display: flex;
  gap: 0.375rem;
}

.floating-quote-btn {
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