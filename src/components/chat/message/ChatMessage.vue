<!-- src/components/chat/message/ChatMessage.vue -->
<script setup lang="ts">
/**
 * ChatMessage — renders a single chat message (user/model/error): avatar, header,
 * markdown/thought content, sources, attachments, and branch links. Switches into an
 * inline edit form, drives hover-reveal of the action buttons (desktop focus mode),
 * and opens the mobile long-press menu. Provides `messageContext` + `attachmentContext`
 * to its descendant parts. Edits/retries/deletes go through the chat store.
 */
import { ref, provide, onMounted, onUnmounted, computed } from 'vue';
import { useChatStore } from '../../../stores/chat';
import { useUIStore } from '../../../stores/ui';
import type { Attachment, Message } from '../../../types/chat';

import { useAttachmentActions } from '../../../composables/input/useAttachmentActions';
import { useTopEdge } from '../../../composables/chat/useTopEdge';

import MessageAvatar from './MessageAvatar.vue';
import MessageActions from './MessageActions.vue';
import MarkdownContent from './MarkdownContent.vue';
import MessageEditForm from './MessageEditForm.vue';
import MessageHeader from './parts/MessageHeader.vue';
import MessageSources from './parts/MessageSources.vue';
import MessageBranches from './parts/MessageBranches.vue';
import MessageAttachments from './parts/MessageAttachments.vue';
import MobileMessageMenu from './MobileMessageMenu.vue';
import { plainCopy } from '../../../utils/plainCopy';

const props = defineProps<{
  message: Message;       // The message to render (role, text/html, thought, attachments, sources, branches…)
  dataMessageId: string;  // Value for the `data-message-id` attribute used by scroll/search targeting
}>();
const chat = useChatStore();
const ui = useUIStore();

const isEditing = ref(false);
const isTallEnough = ref(false);
const wrapperRef = ref<HTMLElement | null>(null);
useTopEdge(wrapperRef);
const isMobileMenuOpen = ref(false);
const wasMobileMenuOpened = ref(false); // the menu is mounted on first use, not with every message
const currentEditText = ref('');
const currentEditAttachments = ref<Attachment[]>([]);

// Cursor should ONLY blink on the model message that is actively generating right now
const isActivelyGenerating = computed(() => {
  return (
    chat.isGenerating &&
    props.message.role !== 'error' &&
    props.message.role !== 'user' &&
    chat.messages[chat.messages.length - 1]?.id === props.message.id
  );
});

// USE OUR NEW COMPOSABLE FOR EDITING AND VIEWING
const { handleEdit, handleView } = useAttachmentActions();

provide('attachmentContext', {
  remove: (id: string) => chat.deleteAttachment(props.message.id, id),
  expand: undefined,
  view: (file: Attachment) => handleView(file, props.message.attachments),
  edit: (file: Attachment) => handleEdit(file, (newContent, regenerate) => {
    chat.updateAttachment(props.message.id, file.id, newContent);
    if (regenerate) chat.retry(props.message.id);
  })
});

// Enter inline edit mode: snapshot the current text + a deep copy of attachments
const handleStartEdit = () => {
  if (ui.isReadMode) {
    ui.isReadMode = false;
  }
  currentEditText.value = props.message.text || '';
  currentEditAttachments.value = props.message.attachments ? plainCopy(props.message.attachments) : [];
  isEditing.value = true;
};

// --- DELAYED ACTION BUTTON VISIBILITY CONTROL (FOCUS MODE) ON DESKTOP ---
const showActions = ref(false);
const lastClientX = ref(-1);
const lastClientY = ref(-1);
let stillnessTimer: ReturnType<typeof setTimeout> | null = null;

const isTouchOrTablet = computed(() => {
  // On touch devices (tablets, phones) or screens under 1024px hover doesn't work, so always show the buttons
  return window.innerWidth < 1024 || window.matchMedia('(hover: none)').matches;
});

const handleMouseMove = (e: MouseEvent) => {
  if (isTouchOrTablet.value) {
    showActions.value = true;
    return;
  }

  if (e.clientX === lastClientX.value && e.clientY === lastClientY.value) {
    return; // Ignore automatic mouse movement caused by scrolling (page scroll)
  }

  lastClientX.value = e.clientX;
  lastClientY.value = e.clientY;
  showActions.value = true;

  if (stillnessTimer) clearTimeout(stillnessTimer);
  stillnessTimer = setTimeout(() => {
    showActions.value = false; // Smooth fade-out after the mouse is still for 2 seconds
  }, 2000);
};

const handleMouseLeave = () => {
  if (isTouchOrTablet.value) return;

  showActions.value = false;
  if (stillnessTimer) {
    clearTimeout(stillnessTimer);
    stillnessTimer = null;
  }
  lastClientX.value = -1;
  lastClientY.value = -1;
};

provide('messageContext', {
  messageId: props.message.id,
  isEditing,
  isTallEnough,
  startEdit: handleStartEdit,
  showActions
});

// Tall messages switch the action buttons to a vertical layout (tracked via isTallEnough)
const handleResize = () => {
  if (wrapperRef.value) isTallEnough.value = wrapperRef.value.offsetHeight > 200;
};

// Save edits without regenerating the model's reply
const handleSaveMessage = (newText: string, newAttachments: Attachment[]) => {
  chat.editMessage(props.message.id, newText, newAttachments);
  isEditing.value = false;
};

// Save edits and re-run generation from this message
const handleSaveAndRegenerate = (newText: string, newAttachments: Attachment[]) => {
  chat.editMessage(props.message.id, newText, newAttachments);
  // An edit that empties the message deletes it (see editMessage) — nothing to regenerate
  const isEmptied = !newText.trim() && newAttachments.length === 0;
  if (!isEmptied) chat.retry(props.message.id);
  isEditing.value = false;
};

const handleEditEvent = (e: Event) => {
  const detail = (e as CustomEvent).detail;
  if (detail === props.message.id) {
    handleStartEdit();
  }
};

// On touch phones, tapping the message bubble (not a link/control) opens the mobile action menu
const handleMessageClick = (e: Event) => {
  if (ui.isReadMode) {
    // Let ChatWindow's handleReadModeClick handle Read Mode exit (preserves text selection & interactive targets)
    return;
  }

  // Ignore clicks that dismissed an overlay (model selector, sidebar backdrop, etc.)
  if (ui.isClickSuppressed()) return;

  if (window.innerWidth <= 768 && window.matchMedia('(hover: none)').matches && !isEditing.value) {
    // Only open if the click is not on a link, button, input, or inside an attachment
    const target = e.target as HTMLElement;
    if (
      target.closest('a') || 
      target.closest('button') || 
      target.closest('input') || 
      target.closest('textarea') ||
      target.closest('.file-card') ||
      target.closest('.thought-block')
    ) {
      return;
    }
    wasMobileMenuOpened.value = true;
    isMobileMenuOpen.value = true;
  }
};

onMounted(() => {
  window.addEventListener('edit-message', handleEditEvent);
  if (isTouchOrTablet.value) {
    showActions.value = true;
  }
});

onUnmounted(() => {
  window.removeEventListener('edit-message', handleEditEvent);
  if (stillnessTimer) {
    clearTimeout(stillnessTimer);
  }
});
</script>

<template>
  <div ref="wrapperRef" class="message-wrapper" v-resize="handleResize" :class="[message.role, { 'is-editing': isEditing, 'is-generating': isActivelyGenerating }]" :data-message-id="dataMessageId" @mousemove="handleMouseMove" @mouseleave="handleMouseLeave">
    <div class="message-content" @click="handleMessageClick">
      <MessageAvatar :role="message.role" class="desktop-avatar" />

      <div class="text-block">
        <div class="mobile-top-row">
          <MessageHeader :role="message.role" :generation-time="message.generationTime" :model="message.model" />
          <div class="sticky-actions-container desktop-only-actions" @click.stop>
            <MessageActions />
          </div>
        </div>

        <MessageEditForm
            v-if="isEditing"
            :initial-text="currentEditText"
            :initial-attachments="currentEditAttachments"
            @save="handleSaveMessage"
            @save-regenerate="handleSaveAndRegenerate"
            @cancel="isEditing = false"
        />

        <div v-else class="bubble-content">
          <MarkdownContent
              :message-id="message.id"
              :role="message.role"
              :text="message.text || ''"
              :html="message.html"
              :thought="message.thought"
              :thought-html="message.thoughtHtml"
          />

          <MessageSources v-if="message.sources" :sources="message.sources" />

          <MessageAttachments
              v-if="message.attachments"
              :message-id="message.id"
              :attachments="message.attachments"
          />

          <MessageBranches :message-id="message.id" :branched-to="message.branchedTo" />
        </div>
      </div>
    </div>
    
    <MobileMessageMenu v-if="wasMobileMenuOpened" :is-open="isMobileMenuOpen" @close="isMobileMenuOpen = false" />
  </div>
</template>



<style lang="scss" scoped>
@keyframes blink {
  0%, 100% { opacity: 1; }
  50% { opacity: 0; }
}

.desktop-avatar {
  display: flex;
}

@media (max-width: 48rem) {
  .desktop-avatar { display: none; }
}

.message-wrapper {
  width: 100%;
  display: flex;
  justify-content: center;
  padding: 1.5rem 0;
  border-bottom: 0.0625rem solid var(--color-border);
  scroll-margin-top: 3.75rem;

  &.user { background: var(--color-background-soft); }

  /* Buttons are now shown dynamically via the .visible class in MessageActions */
  :deep(.action-buttons.visible) {
    opacity: 1 !important;
    pointer-events: auto !important;
    left: 0 !important;
    top: -0.375rem !important;
  }

  /* Blinking cursor (typewriter effect) ONLY for the message currently being generated */
  &.is-generating:not(.error):not(.user) :deep(.markdown-body > *:last-child::after) {
    content: '▋';
    display: inline-block;
    margin-left: 0.25rem;
    color: var(--accent-color);
    animation: blink 1s step-end infinite;
    vertical-align: baseline;
  }

  .message-content {
    width: 100%;
    --slide-max: 52.5rem;
    max-width: min(52.5rem, var(--slide-room, 100%));
    display: flex;
    gap: 1.25rem;
    padding: 0 0.25rem 0 1.25rem;
    position: relative;
  }

  .text-block {
    flex: 1;
    min-width: 0;
    position: relative;
    padding-right: 2.75rem; /* Space for the fixed buttons (on desktop) */
  }

  .sticky-actions-container {
    position: absolute;
    top: 0;
    right: 0;
    height: 100%;
    pointer-events: none;
    z-index: 20;
  }

  /* --- RESPONSIVE (MOBILE) --- */
  @media (max-width: 48rem) {
    padding: 0.5rem 0;
    background: transparent !important;
    border-bottom: none;

    .message-content {
      padding: 0 0.75rem;
      gap: 0;
      flex-direction: column;
    }

    .text-block {
      padding-right: 0;
      display: flex;
      flex-direction: column;
      max-width: 100%;
      width: 100%;
    }

    .mobile-top-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      width: 100%;
      margin-bottom: 0.375rem;
      gap: 0.5rem;
    }

    @media (hover: none) {
      .desktop-only-actions {
        display: none !important;
      }
    }

    .sticky-actions-container {
      position: relative;
      height: auto;
      pointer-events: auto;
      flex: 1;
      min-width: 0;
      display: flex;
    }

    /* Base bubble style (used only for the user) */
    .bubble-content {
      padding: 0.75rem 1rem;
      border-radius: 1.125rem;
      width: fit-content;
      max-width: 100%;
      overflow-x: auto;
    }

    /* --- USER MESSAGE --- */
    &.user {
      .message-content, .text-block { align-items: flex-end; }

      /* Keep the pink bubble */
      .bubble-content {
        background: rgba(var(--accent-rgb), 0.15);
        border: 0.0625rem solid rgba(var(--accent-rgb), 0.3);
        border-top-right-radius: 0.25rem;
      }

      .mobile-top-row { flex-direction: row-reverse; }
      .sticky-actions-container { justify-content: flex-end; }
    }

    /* --- MODEL MESSAGE (GEMINI) --- */
    &.model {
      .message-content, .text-block { align-items: flex-start; }

      /* Remove the bubble, make it full width */
      .bubble-content {
        padding: 0.75rem 1rem;
        border-radius: 1.125rem;
        width: fit-content;
        max-width: 100%;
        min-width: 0; /* ADD: critical so the container can shrink */
        overflow-wrap: break-word; /* ADD: so long links wrap */
        overflow-x: clip; /* CHANGE: only the table or code should scroll, not the whole bubble */
      }

      .mobile-top-row { flex-direction: row; }
      .sticky-actions-container { justify-content: flex-end; }
    }
  }

  /* --- PRINT STYLES (PDF) --- */
  @media print {
    page-break-inside: auto !important;
    break-inside: auto !important;
    padding: 1rem 0 !important;
    border-bottom: 0.0625rem solid var(--color-border) !important;

    .message-content { padding: 0 1.25rem !important; max-width: 100% !important; }
    .text-block { padding-right: 0 !important; }
    .sticky-actions-container { display: none !important; }
  }
}
</style>