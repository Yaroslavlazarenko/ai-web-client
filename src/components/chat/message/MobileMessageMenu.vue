<!-- src/components/chat/message/MobileMessageMenu.vue -->
<script setup lang="ts">
/**
 * MobileMessageMenu — the bottom-sheet action menu opened by tapping a message on touch
 * phones. Offers the same actions as the desktop MessageActions toolbar (notes, copy
 * text/markdown, save PDF, edit, branch, retry/retry-alt, delete) plus swipe-to-close.
 * Teleported to <body>; reads its target message from the injected `messageContext`.
 */
import { inject, computed, ref, watch, onBeforeUnmount } from 'vue';
import { useChatStore } from '../../../stores/chat';
import { useTts } from '../../../composables/useTts';
import { stripMarkdown } from '../../../utils/textUtils';
import { printSingleMessageAsPdf } from '../../../utils/printService';

import { NotebookPen, Copy, Edit2, GitBranch, RefreshCw, Trash2, Check, FileText, FileCode2, X, Sparkles, Volume2, VolumeX, Loader2 } from 'lucide-vue-next';

const props = defineProps<{
  isOpen: boolean; // Controls bottom-sheet visibility (the transition mounts/unmounts it)
}>();

const emit = defineEmits(['close']); // Fired when the sheet should close (backdrop tap, swipe-down, or action completion)

const handleClose = () => {
  emit('close');
};

const chat = useChatStore();
const tts = useTts();

const { messageId, isEditing, isTallEnough, startEdit } = inject<any>('messageContext');

const message = computed(() => chat.messages.find(m => m.id === messageId));
const isThisMessageGenerating = computed(() => chat.isGenerating && chat.messages.length > 0 && chat.messages[chat.messages.length - 1].id === messageId);
const isThisMessagePlaying = computed(() => tts.currentMessageId.value === messageId && tts.isPlaying.value);
const isThisMessageLoadingAudio = computed(() => tts.currentMessageId.value === messageId && tts.isLoading.value);

const handleTts = () => {
  if (!message.value) return;
  tts.playMessage(messageId, message.value.text || '');
  handleClose();
};

const copyState = ref<0 | 1 | 2 | 3>(0); // 0 = default, 1 = TXT, 2 = MD, 3 = PDF
const notesState = ref(false);
let copyResetTimer: ReturnType<typeof setTimeout> | null = null;

// Swipe-to-close touch gesture state
const dragY = ref(0);
const isDragging = ref(false);
let startY = 0;
let currentY = 0;

// Swipe-to-close: track downward drag of the sheet and dismiss it past a 100px threshold
const handleTouchStart = (e: TouchEvent) => {
  startY = e.touches[0].clientY;
  isDragging.value = true;
  dragY.value = 0;
};

const handleTouchMove = (e: TouchEvent) => {
  if (!isDragging.value) return;
  currentY = e.touches[0].clientY;
  const deltaY = currentY - startY;
  
  if (deltaY > 0) {
    dragY.value = deltaY;
    if (e.cancelable) {
      e.preventDefault();
    }
  } else {
    dragY.value = 0;
  }
};

const handleTouchEnd = () => {
  if (!isDragging.value) return;
  isDragging.value = false;
  
  // If swiped down more than 100px, trigger close
  if (dragY.value > 100) {
    handleClose();
  }
  dragY.value = 0;
};

// MobileMessageMenu close is handled via backdrop clicks, close buttons, and swipe-to-close gestures.
// No dummy history pushState is used to avoid native back-swipe page-dragging on mobile.

const handleCopyText = async () => {
  if (!message.value) return;
  if (copyResetTimer) clearTimeout(copyResetTimer);
  try {
    const textToCopy = stripMarkdown(message.value.text || '');
    await navigator.clipboard.writeText(textToCopy);
    copyState.value = 1; // TXT Copied
    copyResetTimer = setTimeout(() => { 
      copyState.value = 0; 
      handleClose();
    }, 1000);
  } catch (err) {
    copyState.value = 0;
  }
};

const handleCopyMarkdown = async () => {
  if (!message.value) return;
  if (copyResetTimer) clearTimeout(copyResetTimer);
  try {
    await navigator.clipboard.writeText(message.value.text || '');
    copyState.value = 2; // MD Copied
    copyResetTimer = setTimeout(() => { 
      copyState.value = 0; 
      handleClose();
    }, 1000);
  } catch (err) {
    copyState.value = 0;
  }
};

const handleExportPdf = () => {
  if (!message.value) return;
  if (copyResetTimer) clearTimeout(copyResetTimer);
  try {
    printSingleMessageAsPdf(message.value.html || `<p>${message.value.text}</p>`, message.value.attachments);
    copyState.value = 3; // PDF Exported
    copyResetTimer = setTimeout(() => { 
      copyState.value = 0; 
      handleClose();
    }, 1000);
  } catch (err) {
    copyState.value = 0;
  }
};

const handleToNotes = () => {
  if (message.value) chat.copyToNotes(message.value);
  notesState.value = true;
  setTimeout(() => { 
    notesState.value = false; 
    handleClose();
  }, 1000);
};

// Each action runs the corresponding chat-store operation and then closes the sheet
const handleEdit = () => {
  if (isThisMessageGenerating.value) return;
  startEdit();
  handleClose();
};

const handleBranch = () => {
  if (isThisMessageGenerating.value) return;
  chat.branchChat(messageId);
  handleClose();
};

const handleRetry = (useAltModel: boolean = false) => {
  if (chat.isGenerating) return;
  chat.retry(messageId, useAltModel);
  handleClose();
};

const handleDelete = () => {
  if (isThisMessageGenerating.value) return;
  chat.deleteMessage(messageId);
  handleClose();
};
</script>

<template>
  <Teleport to="body">
    <Transition name="bottom-sheet">
      <div v-if="isOpen" class="mobile-menu-overlay" @click.self="handleClose">
        <div 
          class="mobile-menu-content"
          :class="{ 'dragging': isDragging }"
          :style="isDragging ? { transform: `translateY(${dragY}px)` } : {}"
          @touchstart="handleTouchStart"
          @touchmove="handleTouchMove"
          @touchend="handleTouchEnd"
        >
          <div class="menu-handle"></div>
          
          <div class="menu-list">
            <button v-if="!chat.isNotesSession" class="menu-item" @click="handleToNotes">
              <Check v-if="notesState" :size="20" style="color: var(--color-success);" />
              <NotebookPen v-else :size="20" />
              <span>Save to Notes</span>
            </button>

            <button class="menu-item" @click="handleTts" :disabled="isThisMessageGenerating || !message?.text?.trim()">
              <Loader2 v-if="isThisMessageLoadingAudio" :size="20" class="spin-icon" />
              <VolumeX v-else-if="isThisMessagePlaying" :size="20" style="color: var(--accent-color);" />
              <Volume2 v-else :size="20" />
              <span>{{ isThisMessagePlaying ? 'Stop Speaking' : 'Read Aloud (TTS)' }}</span>
            </button>

            <button class="menu-item" @click="handleCopyText">
              <Check v-if="copyState === 1" :size="20" style="color: var(--color-success);" />
              <Copy v-else :size="20" />
              <span>Copy Text</span>
            </button>
            
            <button class="menu-item" @click="handleCopyMarkdown">
              <Check v-if="copyState === 2" :size="20" style="color: var(--color-success);" />
              <FileCode2 v-else :size="20" />
              <span>Copy Markdown</span>
            </button>
            
            <button class="menu-item" @click="handleExportPdf">
              <Check v-if="copyState === 3" :size="20" style="color: var(--color-success);" />
              <FileText v-else :size="20" />
              <span>Save as PDF</span>
            </button>
            
            <button class="menu-item" @click="handleEdit" :disabled="isThisMessageGenerating">
              <Edit2 :size="20" />
              <span>Edit Message</span>
            </button>
            
            <button v-if="!chat.isNotesSession" class="menu-item" @click="handleBranch" :disabled="isThisMessageGenerating">
              <GitBranch :size="20" />
              <span>Branch from here</span>
            </button>
            
            <button v-if="!chat.isNotesSession" class="menu-item" @click="handleRetry(false)" :disabled="chat.isGenerating">
              <RefreshCw :size="20" />
              <span>Retry</span>
            </button>
            
            <button v-if="!chat.isNotesSession" class="menu-item" @click="handleRetry(true)" :disabled="chat.isGenerating">
              <Sparkles :size="20" />
              <span>Retry (Alt Model)</span>
            </button>
            
            <button class="menu-item delete" @click="handleDelete" :disabled="isThisMessageGenerating">
              <Trash2 :size="20" />
              <span>Delete Message</span>
            </button>
            
            <button class="menu-item cancel" @click="handleClose">
              <X :size="20" />
              <span>Cancel</span>
            </button>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped lang="scss">
.spin-icon {
  animation: spin 1s linear infinite;
}

@keyframes spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}

.bottom-sheet-enter-active,
.bottom-sheet-leave-active {
  transition: opacity 0.25s ease;
}
.bottom-sheet-enter-active .mobile-menu-content,
.bottom-sheet-leave-active .mobile-menu-content {
  transition: transform 0.3s cubic-bezier(0.34, 1.56, 0.64, 1);
}
.bottom-sheet-enter-from,
.bottom-sheet-leave-to {
  opacity: 0;
}
.bottom-sheet-enter-from .mobile-menu-content,
.bottom-sheet-leave-to .mobile-menu-content {
  transform: translateY(100%);
}

.mobile-menu-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.5);
  backdrop-filter: blur(2px);
  z-index: 10000;
  display: flex;
  align-items: flex-end;
  cursor: pointer; /* Makes the element clickable for iOS/Safari */
}

.mobile-menu-content {
  width: 100%;
  background: var(--color-card);
  border-top-left-radius: 1.25rem;
  border-top-right-radius: 1.25rem;
  padding: 0.75rem 1rem 2rem;
  box-shadow: 0 -4px 20px rgba(0, 0, 0, 0.2);
  cursor: default;
  transition: transform 0.2s ease-out; /* Smooth return when the swipe is released */
  
  &.dragging {
    transition: none !important; /* Drop the transition while dragging for responsiveness */
  }
}

.menu-handle {
  width: 2.5rem;
  height: 0.3rem;
  background: var(--color-border);
  border-radius: 1rem;
  margin: 0 auto 1rem;
}

.menu-list {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.menu-item {
  display: flex;
  align-items: center;
  gap: 1rem;
  width: 100%;
  padding: 0.875rem 1rem;
  background: transparent;
  border: none;
  border-radius: 0.75rem;
  color: var(--color-text-primary);
  font-size: 1rem;
  font-weight: 500;
  cursor: pointer;
  transition: background 0.2s ease;
  outline: none;
  user-select: none;
  -webkit-user-select: none;
  
  &:active {
    background: var(--color-background-soft);
  }
  
  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
  
  svg {
    color: var(--color-text-secondary);
  }
  
  &.delete {
    color: var(--color-error);
    svg {
      color: var(--color-error);
    }
  }
  
  &.cancel {
    margin-top: 0.5rem;
    justify-content: center;
    color: var(--color-error);
    background: transparent;
    
    svg {
      color: var(--color-error);
    }
    
    &:active {
      background: rgba(var(--accent-rgb), 0.1);
    }
  }
}
</style>
