<script setup lang="ts">
import { ref, computed, nextTick } from 'vue';
import { useChatStore } from '../../../stores/chat';
import type { Attachment, Message } from '../../../types/chat';

import FileEditorModal from '../../modals/FileEditorModal.vue';
import FilePreview from '../../shared/FilePreview.vue';
import MessageActions from './MessageActions.vue';
import MarkdownContent from './MarkdownContent.vue';
import MessageMediaViewer from '../../modals/MessageMediaViewer.vue';
import MessageAvatar from './MessageAvatar.vue';
import MessageEditForm from './MessageEditForm.vue';

const props = defineProps<{ message: Message; dataMessageId: string }>();
const chat = useChatStore();

const isEditing = ref(false);
const viewingFile = ref<Attachment | null>(null);
const fullScreenImage = ref<Attachment | null>(null);
const editingFileId = ref<string | null>(null);

const currentEditingFile = computed(() => props.message.attachments?.find(a => a.id === editingFileId.value));

// Логика начала редактирования со скроллом
const handleStartEdit = async () => {
  if (chat.isGenerating) return;
  isEditing.value = true;
  await nextTick();
  // Находим элемент сообщения и плавно скроллим к нему
  const el = document.querySelector(`[data-message-id="${props.message.id}"]`);
  el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
};

const handleSaveMessage = (newText: string) => {
  chat.editMessage(props.message.id, newText);
  isEditing.value = false;
};

const handleSaveAndRegenerate = (newText: string) => {
  chat.editMessage(props.message.id, newText);
  chat.retry(props.message.id);
  isEditing.value = false;
};
</script>

<template>
  <div class="message-wrapper" :class="[message.role, { 'is-editing': isEditing }]" :data-message-id="dataMessageId">
    <div class="message-content">
      <MessageAvatar :role="message.role" />

      <div class="text-block">
        <div class="header-row"><span class="role-name">{{ message.role === 'user' ? 'You' : 'Gemini' }}</span></div>

        <div class="sticky-actions-container">
          <MessageActions
              :message-id="message.id" :text="message.text"
              :is-editing="isEditing" :is-generating="chat.isGenerating"
              @edit="handleStartEdit"
              @simple-save="isEditing = false"
          />
        </div>

        <MessageEditForm
            v-if="isEditing"
            :initial-text="message.text"
            @save="handleSaveMessage"
            @save-regenerate="handleSaveAndRegenerate"
            @cancel="isEditing = false"
        />

        <div v-else>
          <MarkdownContent
              :role="message.role"
              :text="message.text"
              :html="message.html"
              :thought-html="message.thoughtHtml"
          />

          <div v-if="message.attachments?.length" class="attachments-list">
            <FilePreview
                v-for="file in message.attachments" :key="file.id" :file="file" mode="message"
                @view="f => f.type === 'image' ? fullScreenImage = f : viewingFile = f"
                @edit="f => editingFileId = f.id"
                @remove="id => chat.deleteAttachment(message.id, id)"
            />
          </div>
        </div>
      </div>
    </div>
  </div>

  <!-- Модалки вынесены в специализированный компонент -->
  <MessageMediaViewer
      :viewing-file="viewingFile"
      :full-screen-image="fullScreenImage"
      @close-file="viewingFile = null"
      @close-image="fullScreenImage = null"
  />

  <FileEditorModal
      v-if="currentEditingFile"
      v-model="currentEditingFile.content"
      :title="currentEditingFile.name"
      :is-open="!!editingFileId"
      @close="editingFileId = null"
      @save="chat.updateAttachment(message.id, currentEditingFile.id, currentEditingFile.content)"
  />
</template>

<style scoped>
.message-wrapper { width: 100%; display: flex; justify-content: center; padding: 24px 0; border-bottom: 1px solid rgba(255, 255, 255, 0.03); scroll-margin-top: 60px; transition: background 0.3s; }
.message-wrapper.user { background: rgba(255, 255, 255, 0.02); }
.message-content { width: 100%; max-width: 800px; display: flex; gap: 20px; padding: 0 20px; position: relative; }
.text-block { flex: 1; min-width: 0; position: relative; }
.header-row { margin-bottom: 8px; }
.role-name { font-weight: 700; font-size: 0.85rem; color: #fff; text-transform: capitalize; letter-spacing: 0.5px; }
.sticky-actions-container { position: absolute; top: 0; right: 0; height: 100%; pointer-events: none; z-index: 5; }

/* Прокидываем ховер-эффект на кнопки в MessageActions */
.message-wrapper:hover :deep(.action-buttons) { opacity: 1; }

.attachments-list { display: flex; flex-direction: column; gap: 8px; margin-top: 14px; }
</style>