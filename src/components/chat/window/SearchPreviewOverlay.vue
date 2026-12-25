<!-- src/components/chat/window/SearchPreviewOverlay.vue -->
<script setup lang="ts">
/**
 * SearchPreviewOverlay — modal preview shown when hovering/selecting a global-search hit
 * that lives in another session. Loads that session's messages from IndexedDB and renders
 * the matched message with one message of context on each side, highlighting the target.
 * Driven by `searchPreviewSessionId` / `searchPreviewMessageId` on the chat store.
 */
import { ref, watch } from 'vue';
import { useChatStore } from '../../../stores/chat';
import { getMessagesBySession } from '../../../utils/db';
import type { Message } from '../../../types/chat';
import ChatMessage from '../message/ChatMessage.vue';

const chat = useChatStore();
const contextMessages = ref<Message[]>([]);
const isLoading = ref(false);

// When a preview target is set, load its session and slice out the target ±1 messages for context
watch([() => chat.searchPreviewSessionId, () => chat.searchPreviewMessageId], async ([sId, mId]) => {
  if (!sId || !mId) {
    contextMessages.value =[];
    return;
  }

  isLoading.value = true;
  // Load the session from the DB
  const allMsgs = await getMessagesBySession(sId);
  const targetIdx = allMsgs.findIndex(m => m.id === mId);

  if (targetIdx !== -1) {
    // Take one message before, the message itself, and one after for context
    const start = Math.max(0, targetIdx - 1);
    const end = Math.min(allMsgs.length, targetIdx + 2);
    contextMessages.value = allMsgs.slice(start, end);
  }
  isLoading.value = false;
});
</script>

<template>
  <transition name="preview-fade">
    <div v-if="chat.searchPreviewMessageId" class="global-preview-overlay">
      <div class="preview-backdrop"></div>
      <div class="preview-container">
        <div class="preview-header">Preview Mode</div>
        <div class="preview-messages">
          <ChatMessage
              v-for="msg in contextMessages"
              :key="'prev-'+msg.id"
              :message="msg"
              :data-message-id="'prev-'+msg.id"
              :class="{ 'is-target': msg.id === chat.searchPreviewMessageId }"
          />
        </div>
      </div>
    </div>
  </transition>
</template>

<style scoped lang="scss">
.preview-fade-enter-active { animation: motion-fade-in var(--motion-in) var(--ease-out) var(--motion-lead) both; }
.preview-fade-leave-active { animation: motion-fade-out var(--motion-out) ease-out var(--motion-lead) both; }

.global-preview-overlay {
  position: absolute;
  inset: 0;
  z-index: var(--z-dropdown);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 2.5rem;
}

.preview-backdrop {
  position: absolute;
  inset: 0;
  background: rgba(var(--color-background-rgb), 0.85);
  backdrop-filter: blur(0.25rem);
}

.preview-container {
  position: relative;
  width: 100%;
  max-width: 52.5rem;
  max-height: 80vh;
  background: var(--color-background);
  border: 0.0625rem solid var(--color-border);
  border-radius: 1rem;
  box-shadow: 0 1.25rem 3.125rem rgba(0, 0, 0, 0.5);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.preview-header {
  text-align: center;
  padding: 0.625rem;
  background: rgba(var(--accent-rgb), 0.15);
  color: var(--accent-color);
  font-size: 0.75rem;
  text-transform: uppercase;
  letter-spacing: 0.125rem;
  font-weight: 700;
  border-bottom: 0.0625rem solid rgba(var(--accent-rgb), 0.3);
  z-index: var(--z-header);
}

.preview-messages {
  overflow-y: auto;
  padding: 1.25rem 0;
  flex: 1;

  &::-webkit-scrollbar { width: 0.375rem; }
  &::-webkit-scrollbar-thumb { background-color: var(--color-text-muted); border-radius: var(--radius-lg); }

  // Highlight the matched message
  .is-target {
    position: relative;
    &::before {
      content: '';
      position: absolute;
      inset: 0;
      background: rgba(var(--accent-rgb), 0.05);
      border-left: 0.1875rem solid var(--accent-color);
      pointer-events: none;
    }
  }

  // Disable actions in the preview
  :deep(.action-buttons) { display: none !important; }
}
</style>