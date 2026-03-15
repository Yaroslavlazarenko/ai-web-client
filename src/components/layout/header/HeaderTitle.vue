<script setup lang="ts">
import { ref, nextTick } from 'vue';
import { useChatStore } from '../../../stores/chat';
import { useSessionStore } from '../../../stores/sessions';
import { Edit2, Sparkles } from 'lucide-vue-next'; // <--- Добавили Sparkles
import BaseSpinner from '../../ui/BaseSpinner.vue'; // <--- Добавили лоадер

const chat = useChatStore();
const sessionStore = useSessionStore();

const isEditingTitle = ref(false);
const editTitleText = ref('');
const titleInputRef = ref<HTMLInputElement | null>(null);

const startEditTitle = async () => {
  if (!chat.currentSession) return;
  editTitleText.value = chat.currentSession.title;
  isEditingTitle.value = true;
  await nextTick();
  titleInputRef.value?.focus();
  titleInputRef.value?.select();
};

const saveTitle = () => {
  if (!isEditingTitle.value || !chat.currentSession) return;
  const newTitle = editTitleText.value.trim();
  if (newTitle) {
    chat.currentSession.title = newTitle.substring(0, 50);
    sessionStore.triggerSave(chat.currentSession.id);
    sessionStore.triggerCloudSync(chat.currentSession.id); // <--- Добавлено, чтобы сразу синхронизировать переименование
  }
  isEditingTitle.value = false;
};
</script>

<template>
  <!-- Обернули в новый контейнер -->
  <div v-if="!isEditingTitle" class="title-display-wrapper">
    <div class="chat-title-container" @click="startEditTitle" title="Click to rename">
      <span class="chat-title">{{ chat.currentSession?.title || 'New Chat' }}</span>
      <Edit2 :size="12" class="edit-icon" />
    </div>

    <!-- НОВАЯ КНОПКА ГЕНЕРАЦИИ -->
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
  gap: 4px;
  min-width: 0;
}

.chat-title-container {
  display: flex; align-items: center; gap: 6px; padding: 4px 8px; border-radius: 6px; cursor: pointer; transition: background 0.2s; min-width: 0; max-width: 350px;
  &:hover { background: rgba(255, 255, 255, 0.05); .edit-icon { opacity: 1; } }
  .chat-title { font-size: 0.95rem; color: #ddd; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .edit-icon { color: #888; opacity: 0; transition: opacity 0.2s; flex-shrink: 0; }
  @media (max-width: 768px) { max-width: 200px; }
  @media (max-width: 600px) { max-width: 150px; .chat-title { font-size: 0.9rem; } }
}

.auto-gen-btn {
  background: transparent;
  border: none;
  color: #888;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 6px;
  border-radius: 6px;
  cursor: pointer;
  transition: all 0.2s ease;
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
  flex-shrink: 0; width: 250px;
  input { width: 100%; background: #252525; border: 1px solid var(--accent-color); color: #fff; padding: 4px 10px; border-radius: 6px; font-size: 0.95rem; outline: none; box-shadow: 0 0 0 2px rgba(var(--accent-rgb), 0.15); }
}

@media (max-width: 768px) {
  .title-display-wrapper,
  .chat-title-edit {
    display: none !important;
  }
}
</style>