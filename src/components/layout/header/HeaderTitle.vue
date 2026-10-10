<script setup lang="ts">
/**
 * HeaderTitle — the editable chat title in the header. Click to rename inline (capped
 * at 50 chars) or trigger AI auto-generation of the title. Reads the current session
 * from the chat store and persists edits via the sessions store (local + cloud sync).
 */
import { ref, nextTick } from 'vue';
import { useChatStore } from '../../../stores/chat';
import { useSessionStore } from '../../../stores/sessions';
import { Edit2, Sparkles, HatGlasses } from 'lucide-vue-next';
import BaseSpinner from '../../ui/BaseSpinner.vue'; // <--- Added the loader

const chat = useChatStore();
const sessionStore = useSessionStore();

const isEditingTitle = ref(false);
const editTitleText = ref('');
const titleInputRef = ref<HTMLInputElement | null>(null);

// Enter inline edit mode, seed the input with the current title, then focus/select it.
const startEditTitle = async () => {
  if (!chat.currentSession) return;
  editTitleText.value = chat.currentSession.title;
  isEditingTitle.value = true;
  await nextTick();
  titleInputRef.value?.focus();
  titleInputRef.value?.select();
};

// Commit the (trimmed, length-capped) title and trigger immediate local + cloud save.
const saveTitle = () => {
  if (!isEditingTitle.value || !chat.currentSession) return;
  const newTitle = editTitleText.value.trim();
  if (newTitle) {
    chat.currentSession.title = newTitle.substring(0, 50);
    sessionStore.touchSession(chat.currentSession.id);
  }
  isEditingTitle.value = false;
};
</script>

<template>
  <!-- Wrapped in a new container -->
  <div v-if="!isEditingTitle" class="title-display-wrapper">
    <HatGlasses
        v-if="chat.currentSession?.isTemporary"
        :size="16"
        class="temporary-icon"
        title="Temporary chat — not saved, disappears after reload"
    />
    <div class="chat-title-container" @click="startEditTitle" title="Click to rename">
      <span class="chat-title">{{ chat.currentSession?.title || 'New Chat' }}</span>
      <Edit2 :size="12" class="edit-icon" />
    </div>

    <!-- NEW GENERATION BUTTON -->
    <button
        class="auto-gen-btn"
        @click="chat.generateChatTitle(chat.currentSessionId!)"
        :disabled="chat.isGeneratingTitle || chat.messages.length === 0"
        title="Auto-generate title based on context"
    >
      <BaseSpinner v-if="chat.isGeneratingTitle" size="sm" />
      <Sparkles v-else :size="14" />
    </button>
  </div>

  <div v-else class="chat-title-edit">
    <input
        ref="titleInputRef"
        v-model="editTitleText"
        type="text"
        maxlength="50"
        placeholder="Enter chat name..."
        @blur="saveTitle"
        @keydown.enter="saveTitle"
        @keydown.esc="isEditingTitle = false"
    />
  </div>
</template>

<style scoped lang="scss">
.title-display-wrapper {
  display: flex;
  align-items: center;
  gap: 0.25rem;
  min-width: 0;
}

.chat-title-container {
  display: flex; align-items: center; gap: 0.375rem; padding: 0.25rem 0.5rem; border-radius: var(--radius-md); cursor: pointer; transition: background var(--transition-normal); min-width: 0; max-width: 21.875rem;
  &:hover { background: var(--color-background-soft); .edit-icon { opacity: 1; } }
  .chat-title { font-size: 0.95rem; color: var(--color-text-primary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .edit-icon { color: var(--color-text-muted); opacity: 0; transition: opacity var(--transition-normal); flex-shrink: 0; }
  @media (max-width: 48rem) { max-width: 12.5rem; }
  @media (max-width: 37.5rem) { max-width: 9.375rem; .chat-title { font-size: 0.9rem; } }
}

.auto-gen-btn {
  background: transparent;
  border: none;
  color: var(--color-text-muted);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0.375rem;
  border-radius: var(--radius-md);
  cursor: pointer;
  transition: all var(--transition-normal) ease;
  flex-shrink: 0;

  &:hover:not(:disabled) {
    background: rgba(var(--accent-rgb), 0.15);
    color: var(--accent-color);
  }

  &:disabled {
    opacity: 0.3;
    cursor: not-allowed;
  }
}

.chat-title-edit {
  flex-shrink: 0; width: 15.625rem;
  input { width: 100%; background: var(--color-input); border: 0.0625rem solid var(--accent-color); color: var(--color-text-primary); padding: 0.25rem 0.625rem; border-radius: var(--radius-md); font-size: 0.95rem; outline: none; box-shadow: 0 0 0 0.125rem rgba(var(--accent-rgb), 0.15); }
}

@media (max-width: 48rem) {
  .title-display-wrapper,
  .chat-title-edit {
    display: none !important;
  }
}
.temporary-icon {
  flex-shrink: 0;
  color: var(--accent-color);
  margin-right: 0.25rem;
}
</style>