<script setup lang="ts">
import { ref, nextTick } from 'vue';
import { useChatStore } from '../../../stores/chat';
import { useSessionStore } from '../../../stores/sessions';
import { Edit2 } from 'lucide-vue-next';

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
  }
  isEditingTitle.value = false;
};
</script>

<template>
  <div v-if="!isEditingTitle" class="chat-title-container" @click="startEditTitle" title="Click to rename">
    <span class="chat-title">{{ chat.currentSession?.title || 'New Chat' }}</span>
    <Edit2 :size="12" class="edit-icon" />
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
.chat-title-container {
  display: flex; align-items: center; gap: 6px; padding: 4px 8px; border-radius: 6px; cursor: pointer; transition: background 0.2s; min-width: 0; max-width: 350px;
  &:hover { background: rgba(255, 255, 255, 0.05); .edit-icon { opacity: 1; } }
  .chat-title { font-size: 0.95rem; color: #ddd; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .edit-icon { color: #888; opacity: 0; transition: opacity 0.2s; flex-shrink: 0; }
  @media (max-width: 768px) { max-width: 200px; }
  @media (max-width: 600px) { max-width: 150px; .chat-title { font-size: 0.9rem; } }
}

.chat-title-edit {
  flex-shrink: 0; width: 250px;
  input { width: 100%; background: #252525; border: 1px solid var(--accent-color); color: #fff; padding: 4px 10px; border-radius: 6px; font-size: 0.95rem; outline: none; box-shadow: 0 0 0 2px rgba(var(--accent-rgb), 0.15); }
}
</style>