<!-- src/components/chat/message/MessageActions.vue -->
<script setup lang="ts">
/**
 * MessageActions — the hover/desktop action toolbar for a single message: save-to-notes,
 * copy (TXT / MD / PDF expandable group), edit, branch, regenerate (with an ALT-model
 * sub-button), and delete. Reads its target message id and shared edit state from the
 * injected `messageContext`; all mutations go through the chat store. Includes long-press
 * support so the copy/retry sub-menus work on touch devices.
 */
import { ref, computed, inject, watch, onMounted, onUnmounted } from 'vue';
import { useChatStore } from '../../../stores/chat';
import { stripMarkdown } from '../../../utils/textUtils';
import { exportSingleMessage } from '../../../composables/chat/useChatExport';

import BaseButton from '../../ui/BaseButton.vue';
import ConfirmButton from '../../ui/ConfirmButton.vue';
import { Download } from 'lucide-vue-next';

const chat = useChatStore();

const context = inject<any>('messageContext') || {};
const messageId = context.messageId;
const isEditing = context.isEditing ?? ref(false);
const isTallEnough = context.isTallEnough ?? ref(false);
const startEdit = context.startEdit;
const showActions = context.showActions ?? ref(true);

const message = computed(() => chat.messages.find(m => m.id === messageId));
const isThisMessageGenerating = computed(() => chat.isGenerating && chat.messages.length > 0 && chat.messages[chat.messages.length - 1].id === messageId);
const isVerticalLayout = computed(() => {
  if (isTallEnough === undefined) return false;
  return typeof isTallEnough === 'object' && 'value' in isTallEnough ? isTallEnough.value : isTallEnough;
});

const copyState = ref<0 | 1 | 2>(0); // 0 = default, 1 = TXT, 2 = MD
const saveSuccess = ref(false);
const showSaveMenu = ref(false);
const saveGroupRef = ref<HTMLElement | null>(null);
const isHovered = ref(false);
const isRetryHovered = ref(false);
let copyResetTimer: ReturnType<typeof setTimeout> | null = null;
let saveResetTimer: ReturnType<typeof setTimeout> | null = null;

watch(() => (typeof showActions === 'object' && 'value' in showActions ? showActions.value : showActions), (visible) => {
  if (!visible) showSaveMenu.value = false;
});

// Copy the message as clean plain text (markdown stripped); flashes the TXT success state
const handleCopyText = async () => {
  if (!message.value) return;
  if (copyResetTimer) clearTimeout(copyResetTimer);
  try {
    const textToCopy = stripMarkdown(message.value.text || '');
    await navigator.clipboard.writeText(textToCopy);
    copyState.value = 1; // TXT Copied
    copyResetTimer = setTimeout(() => { copyState.value = 0; }, 2000);
  } catch (err) {
    copyState.value = 0;
  }
};

// Copy the raw markdown source of the message
const handleCopyMarkdown = async () => {
  if (!message.value) return;
  if (copyResetTimer) clearTimeout(copyResetTimer);
  try {
    await navigator.clipboard.writeText(message.value.text || '');
    copyState.value = 2; // MD Copied
    copyResetTimer = setTimeout(() => { copyState.value = 0; }, 2000);
  } catch (err) {
    copyState.value = 0;
  }
};

// Export this single message as a downloadable TXT/MD file or PDF
const handleSaveFile = (format: 'txt' | 'md' | 'pdf') => {
  if (!message.value) return;
  if (saveResetTimer) clearTimeout(saveResetTimer);
  try {
    exportSingleMessage(message.value, format, chat.currentSession?.title);
    showSaveMenu.value = false;
    saveSuccess.value = true;
    saveResetTimer = setTimeout(() => { saveSuccess.value = false; }, 1500);
  } catch (err) {
    saveSuccess.value = false;
  }
};

// --- TOUCH AND LONG-PRESS SUPPORT FOR TABLETS ---
const isTouchDevice = ref(false);
let copyHoldTimer: ReturnType<typeof setTimeout> | null = null;
let retryHoldTimer: ReturnType<typeof setTimeout> | null = null;

// Long-press the copy button to expand the MD/PDF sub-buttons; a quick tap just copies text
const handleCopyTouchStart = (e: TouchEvent) => {
  isTouchDevice.value = true;
  if (copyHoldTimer) clearTimeout(copyHoldTimer);

  copyHoldTimer = setTimeout(() => {
    if (navigator.vibrate) navigator.vibrate(30);
    isHovered.value = true; // Expand the copy sub-buttons (MD, PDF)
    copyHoldTimer = null;
  }, 400);
};

const handleCopyTouchEnd = (e: TouchEvent) => {
  if (copyHoldTimer) {
    clearTimeout(copyHoldTimer);
    copyHoldTimer = null;
    
    // Normal quick tap
    if (!isHovered.value) {
      handleCopyText();
    }
  }
};

const handleCopyTouchCancel = () => {
  if (copyHoldTimer) {
    clearTimeout(copyHoldTimer);
    copyHoldTimer = null;
  }
};

// Long-press the retry button to reveal the ALT-model regenerate option; a quick tap retries normally
const handleRetryTouchStart = (e: TouchEvent) => {
  isTouchDevice.value = true;
  if (retryHoldTimer) clearTimeout(retryHoldTimer);

  retryHoldTimer = setTimeout(() => {
    if (navigator.vibrate) navigator.vibrate(30);
    isRetryHovered.value = true; // Expand the alternative regeneration option
    retryHoldTimer = null;
  }, 400);
};

const handleRetryTouchEnd = (e: TouchEvent) => {
  if (retryHoldTimer) {
    clearTimeout(retryHoldTimer);
    retryHoldTimer = null;
    
    // Normal quick tap
    if (!isRetryHovered.value) {
      chat.retry(messageId, false);
    }
  }
};

const handleRetryTouchCancel = () => {
  if (retryHoldTimer) {
    clearTimeout(retryHoldTimer);
    retryHoldTimer = null;
  }
};

const isMobileLayout = computed(() => window.innerWidth < 768);

// Collapse open menus when tapping/clicking anywhere else
const closeAllTouchMenus = (e: TouchEvent) => {
  const target = e.target as HTMLElement;
  if (!target.closest('.copy-button-group') && !target.closest('.retry-button-group')) {
    isHovered.value = false;
    isRetryHovered.value = false;
  }
  if (saveGroupRef.value && !saveGroupRef.value.contains(target)) {
    showSaveMenu.value = false;
  }
};

const closeSaveMenuOutside = (e: MouseEvent) => {
  if (showSaveMenu.value && saveGroupRef.value && !saveGroupRef.value.contains(e.target as Node)) {
    showSaveMenu.value = false;
  }
};

onMounted(() => {
  document.addEventListener('touchstart', closeAllTouchMenus);
  document.addEventListener('click', closeSaveMenuOutside);
});

onUnmounted(() => {
  document.removeEventListener('touchstart', closeAllTouchMenus);
  document.removeEventListener('click', closeSaveMenuOutside);
});
</script>

<template>
  <!-- Sticky positioning and the show/hide animation live on separate elements: Safari
       snaps a sticky element that is also transform-animated when the transition ends. -->
  <div v-if="!isEditing" class="action-buttons-sticky">
  <div class="action-buttons" :class="{ 'is-vertical': isTallEnough, 'visible': showActions }">

    <!-- ULTRA-LIGHT BUTTON GROUP FOR CONVENIENT COPYING AND EXPORT -->
    <div 
      class="copy-button-group" 
      @mouseenter="isHovered = true" 
      @mouseleave="isHovered = false"
      @touchstart="handleCopyTouchStart"
      @touchend="handleCopyTouchEnd"
      @touchcancel="handleCopyTouchCancel"
    >
      <Transition :name="isVerticalLayout ? 'slide-left' : 'slide-down'">
        <div v-if="isHovered" class="sub-actions-container">
          <!-- Copy as Markdown -->
          <BaseButton
            class="action-btn sub-btn copy-md-btn"
            @click="handleCopyMarkdown"
            title="Copy as Markdown"
          >
            <svg v-if="copyState === 2" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" style="color: var(--color-success) !important; animation: popIn 0.15s ease;">
              <polyline points="20 6 9 17 4 12"></polyline>
            </svg>
            <span v-else class="sub-label">MD</span>
          </BaseButton>
        </div>
      </Transition>

      <BaseButton 
        class="action-btn main-copy-btn" 
        :class="{ 'copied-clean': copyState === 1 }" 
        @click="isTouchDevice ? undefined : handleCopyText()"
        title="Copy Clean Text"
      >
        <!-- When showing the successful TXT copy status -->
        <div v-if="copyState === 1" class="state-icon">
          <span class="txt-label">TXT</span>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" style="color: var(--color-success) !important;">
            <polyline points="20 6 9 17 4 12"></polyline>
          </svg>
        </div>

        <!-- When idle but the mouse is HOVERING (show TXT) -->
        <span v-else-if="isHovered" class="txt-label default-txt-label" style="font-size: 0.65rem; font-weight: 800; font-family: 'Fira Code', monospace;">TXT</span>

        <!-- Default state without hover (show the icon) -->
        <svg v-else width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
          <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
        </svg>
      </BaseButton>
    </div>

    <!-- SAVE AS FILE (click to pick TXT / MD / PDF) -->
    <div class="save-file-group" ref="saveGroupRef">
      <Transition :name="isVerticalLayout ? 'slide-left' : 'slide-down'">
        <div v-if="showSaveMenu" class="sub-actions-container save-sub-container">
          <BaseButton
            class="action-btn sub-btn"
            @click.stop="handleSaveFile('txt')"
            title="Download as TXT"
          >
            <span class="sub-label">TXT</span>
          </BaseButton>
          <BaseButton
            class="action-btn sub-btn"
            @click.stop="handleSaveFile('md')"
            title="Download as Markdown"
          >
            <span class="sub-label">MD</span>
          </BaseButton>
          <BaseButton
            class="action-btn sub-btn"
            @click.stop="handleSaveFile('pdf')"
            title="Save as PDF / Print"
          >
            <span class="sub-label">PDF</span>
          </BaseButton>
        </div>
      </Transition>

      <BaseButton
        class="action-btn save-file-btn"
        :class="{ 'active-save-menu': showSaveMenu }"
        @click.stop="showSaveMenu = !showSaveMenu"
        title="Save as File"
      >
        <svg v-if="saveSuccess" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" style="color: var(--color-success) !important; animation: popIn 0.15s ease;">
          <polyline points="20 6 9 17 4 12"></polyline>
        </svg>
        <Download v-else :size="14" />
      </BaseButton>
    </div>

    <BaseButton class="action-btn" @click="startEdit" :disabled="isThisMessageGenerating">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
      </svg>
    </BaseButton>

    <BaseButton v-if="!chat.isNotesSession" class="action-btn" @click="chat.branchChat(messageId)" title="Branch from here" :disabled="isThisMessageGenerating">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M6 3v12"></path><circle cx="18" cy="6" r="3"></circle><circle cx="6" cy="18" r="3"></circle><path d="M18 9a9 9 0 0 1-9 9"></path>
      </svg>
    </BaseButton>

    <div 
      v-if="!chat.isNotesSession" 
      class="retry-button-group" 
      @mouseenter="isRetryHovered = true" 
      @mouseleave="isRetryHovered = false"
    >
      <Transition :name="isVerticalLayout ? 'slide-left' : 'slide-down'">
        <!-- Container for the alternative regeneration button -->
        <div v-if="isRetryHovered" class="retry-sub-container">
          <BaseButton
            class="action-btn sub-btn retry-alt-btn"
            @click="chat.retry(messageId, true)"
            title="Regenerate with Alternative Model"
            :disabled="chat.isGenerating"
          >
            <span class="sub-label">ALT</span>
          </BaseButton>
        </div>
      </Transition>

      <BaseButton 
        class="action-btn main-retry-btn" 
        @click="chat.isGenerating ? undefined : (isMobileLayout ? undefined : chat.retry(messageId, false))"
        @touchstart="handleRetryTouchStart"
        @touchend="handleRetryTouchEnd"
        @touchcancel="handleRetryTouchCancel"
        :disabled="chat.isGenerating"
        title="Regenerate Response"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M23 4v6h-6M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path>
        </svg>
      </BaseButton>
    </div>

    <ConfirmButton
        class="action-btn delete-btn"
        :id="messageId"
        :disabled="isThisMessageGenerating"
        @confirm="chat.deleteMessage(messageId)"
    />
  </div>
  </div>
</template>

<style lang="scss" scoped>
@keyframes popIn { from { transform: scale(0.6); opacity: 0; } to { transform: scale(1); opacity: 1; } }
@keyframes shake { 0%, 100% { transform: translateX(0); } 25% { transform: translateX(-0.125rem); } 75% { transform: translateX(0.125rem); } }
@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }

.spin-icon {
  animation: spin 1s linear infinite;
}

.action-buttons-sticky {
  position: relative; z-index: var(--z-header);

  @media (max-width: 48rem) {
    position: static;
    min-width: 0;
  }
}

/* See useTopEdge */
@media (min-width: 48.01rem) {
  [data-at-top] .action-buttons-sticky { position: sticky; top: 0; }
}

.action-buttons {
  display: flex; flex-direction: row; justify-content: flex-end; align-items: flex-start; gap: 0.375rem;
  padding: 0; opacity: 0; pointer-events: auto;
  /* The slide-in animates left/top, NOT transform: in Safari a transform transition here
     snapped visibly at its end once the copy/retry sub-menus had been opened. Offsets are
     painted per frame without a GPU layer, so there is nothing to snap. The visible
     position is set in ChatMessage (.action-buttons.visible). */
  position: relative;
  left: -2.75rem;
  top: -0.375rem;
  transition: opacity 0.14s ease-out,
              left 0.2s var(--ease-spring),
              top 0.2s var(--ease-spring);

  &.is-vertical {
    flex-direction: column; justify-content: flex-start; align-items: flex-end; left: 0; top: 0.25rem;
  }

  @media (max-width: 48rem) {
    &, &.is-vertical {
      position: static;
      left: 0;
      top: 0;
      opacity: 1 !important;
      flex-direction: row !important;
      justify-content: flex-start;
      align-items: center;
      gap: 0.25rem;
      padding: 0;

      flex-wrap: nowrap !important;
      overflow-x: auto;
      scrollbar-width: none;
      &::-webkit-scrollbar { display: none; }
    }
  }
}

/* COPY, SAVE, AND REGENERATION GROUP STYLES */
.copy-button-group, .save-file-group, .retry-button-group {
  display: flex;
  align-items: center;
  position: relative;
  width: 1.75rem;
  height: 1.75rem;
}

.save-file-btn.active-save-menu {
  border-color: var(--accent-color) !important;
  color: var(--accent-color) !important;
}

/* --- DEFAULT HORIZONTAL BUTTON LAYOUT (drops down) --- */
.sub-actions-container, .retry-sub-container {
  position: absolute;
  top: calc(100% + 0.375rem);
  left: 0;
  display: flex;
  align-items: center;
  gap: 0.375rem;
  z-index: 10;

  /* Invisible hover bridge to prevent mouseleave when crossing the gap */
  &::before {
    content: '';
    position: absolute;
    top: -0.625rem; /* Covers the gap above up to the main button */
    left: -0.25rem;
    right: -0.25rem;
    bottom: -0.25rem;
    background: transparent;
    z-index: -1;
  }
}

.retry-alt-btn {
  /* ALT in the horizontal menu keeps its standard size inside retry-sub-container */
}

/* --- VERTICAL LAYOUT (.is-vertical) --- */
.is-vertical {
  .sub-actions-container, .retry-sub-container {
    top: 0;
    left: auto;
    right: calc(100% + 0.375rem);

    /* Adjust the hover bridge overlap for the slide-left layout */
    &::before {
      top: -0.25rem;
      bottom: -0.25rem;
      left: -0.25rem;
      right: -0.625rem; /* Covers the gap on the right up to the main button */
    }
  }
}

/* Sub-menu reveal animations deliberately avoid transform/opacity: those run on the GPU
   compositor, and in Safari the sub-menu's composited layer left the toolbar's buttons on
   separate layers afterwards, which made the toolbar's own show animation jerk at its end.
   Offset (top/right) + clip-path are painted normally and leave no layers behind. */

/* Slide-down (horizontal toolbar): drops out from under the button */
.slide-down-enter-active, .slide-down-leave-active {
  transition: top 0.16s var(--ease-out),
              clip-path 0.16s var(--ease-out);
}
.slide-down-enter-from, .slide-down-leave-to {
  top: calc(100% - 0.5rem);
  clip-path: inset(0 0 100% 0);
}

/* Slide-left (vertical toolbar): slides out to the left of the button */
.is-vertical {
  .slide-left-enter-active, .slide-left-leave-active {
    transition: right 0.16s var(--ease-out),
                clip-path 0.16s var(--ease-out);
  }
  .slide-left-enter-from, .slide-left-leave-to {
    right: calc(100% - 0.5rem);
    clip-path: inset(0 0 0 100%);
  }
}

.base-button.action-btn {
  background: var(--color-card) !important; border: 0.0625rem solid var(--color-border) !important; color: var(--color-text-secondary) !important;
  min-width: 1.75rem !important; width: auto !important; height: 1.75rem !important; padding: 0 0.375rem !important;
  flex-shrink: 0; border-radius: var(--radius-md) !important;
  /* No backdrop-filter here: in Safari it flickers/re-renders inside the animated toolbar. */
  box-shadow: 0 0.25rem 0.75rem rgba(0, 0, 0, 0.15);

  svg { width: 0.875rem; height: 0.875rem; stroke: currentColor; fill: none; display: block; }

  &:hover:not(:disabled) { color: var(--color-text-primary) !important; border-color: var(--color-text-muted) !important; background: var(--color-border-hover) !important; }
  &:active:not(:disabled) { transform: scale(0.85); }

  /* Style for the disabled button */
  &:disabled { opacity: 0.3; cursor: not-allowed; }

  .state-icon { display: flex; align-items: center; gap: 0.25rem; font-size: 0.7rem; font-weight: 700; animation: popIn 0.18s var(--ease-spring) var(--motion-lead); }
  .txt-label { font-family: 'Fira Code', monospace; font-size: 0.625rem; font-weight: 800; white-space: nowrap; margin-right: 0.125rem; }

  &.sub-btn {
    padding: 0 0.375rem !important;
    font-size: 0.65rem;
    font-weight: 800;
    font-family: 'Fira Code', monospace;
    /* Opaque background: a semi-transparent one composited during the slide-in caused
       flicker and a grey-black smear in Safari. Animated only by the parent <Transition>. */
    background: var(--color-card) !important;
    /* Not BaseButton's `--transition-ui`: it would animate the text color on mount, which
       causes a black flash in Safari when the sub-menu expands. */
    transition: background-color var(--transition-normal) ease-out,
                border-color var(--transition-normal) ease-out,
                box-shadow var(--transition-normal) ease-out !important;

    .sub-label {
      font-size: 0.625rem;
      font-weight: 900;
    }
  }

  &.delete-btn {
    &:hover:not(:disabled) { color: var(--color-error) !important; border-color: var(--color-error) !important; }
    &.confirm-state:not(:disabled) { background: rgba(var(--accent-rgb), 0.2) !important; color: var(--color-error) !important; border-color: var(--color-error) !important; animation: shake 0.3s ease-in-out; }
  }

  @media (max-width: 48rem) {
    &, &.is-vertical {
      position: static;
      opacity: 1 !important;
      transform: none !important;
      flex-direction: row !important;
      align-items: center;
      gap: 0.25rem;
      padding: 0;

      flex-wrap: nowrap !important;
      overflow-x: auto;
      max-width: 100%;
      scrollbar-width: none;
      &::-webkit-scrollbar { display: none; }
    }
  }
}

</style>
