<!-- src/components/chat/message/ChatMessage.vue -->
<script setup lang="ts">
import { ref, computed } from 'vue';
import { useChatStore } from '../../../stores/chat';
import type { Attachment, Message } from '../../../types/chat';

// --- КОМПОНЕНТЫ ---
import MessageAvatar from './MessageAvatar.vue';
import MessageActions from './MessageActions.vue';
import MarkdownContent from './MarkdownContent.vue';
import MessageEditForm from './MessageEditForm.vue';

// --- НОВЫЕ ПОДКОМПОНЕНТЫ ---
import MessageHeader from './parts/MessageHeader.vue';
import MessageSources from './parts/MessageSources.vue';
import MessageBranches from './parts/MessageBranches.vue';
import MessageAttachments from './parts/MessageAttachments.vue';

// --- МОДАЛКИ ---
import FileEditorModal from '../../modals/FileEditorModal.vue';
import MessageMediaViewer from '../../modals/MessageMediaViewer.vue';
import ImageEditorModal from '../../modals/ImageEditorModal.vue';

const props = defineProps<{ message: Message; dataMessageId: string }>();
const chat = useChatStore();

// Локальный стейт
const isEditing = ref(false);
const isTallEnough = ref(false);
const viewingFile = ref<Attachment | null>(null);
const fullScreenImage = ref<Attachment | null>(null);
const editingFileId = ref<string | null>(null);
const editingImageFile = ref<Attachment | null>(null);

const currentEditText = ref('');
const currentEditAttachments = ref<Attachment[]>([]);
const currentEditingFile = computed(() => props.message.attachments?.find(a => a.id === editingFileId.value));

// --- МЕТОДЫ ---
const handleResize = () => {
  const el = document.querySelector(`[data-message-id="${props.message.id}"]`);
  if (el) isTallEnough.value = (el as HTMLElement).offsetHeight > 200;
};

const handleStartEdit = () => {
  currentEditText.value = props.message.text || '';
  currentEditAttachments.value = props.message.attachments ? JSON.parse(JSON.stringify(props.message.attachments)) : [];
  isEditing.value = true;
};

const handleSaveMessage = (newText: string, newAttachments: Attachment[]) => {
  chat.editMessage(props.message.id, newText, newAttachments);
  isEditing.value = false;
};

const handleSaveAndRegenerate = (newText: string, newAttachments: Attachment[]) => {
  chat.editMessage(props.message.id, newText, newAttachments);
  chat.retry(props.message.id);
  isEditing.value = false;
};

const handleSaveAndRegenerateFile = () => {
  if (!currentEditingFile.value) return;
  chat.updateAttachment(props.message.id, currentEditingFile.value.id, currentEditingFile.value.content);
  editingFileId.value = null;
  chat.retry(props.message.id);
};
</script>

<template>
  <div class="message-wrapper" v-resize="handleResize" :class="[message.role, { 'is-editing': isEditing }]" :data-message-id="dataMessageId">
    <div class="message-content">

      <!-- ДЕСКТОПНЫЙ АВАТАР -->
      <MessageAvatar :role="message.role" class="desktop-avatar" />

      <div class="text-block">
        <!-- ШАПКА -->
        <div class="mobile-top-row">
          <!-- ШАПКА -->
          <MessageHeader :role="message.role" :generation-time="message.generationTime" />

          <!-- КНОПКИ ДЕЙСТВИЙ (STICKY) -->
          <div class="sticky-actions-container">
            <MessageActions
                :message-id="message.id"
                :text="message.text || ''"
                :html="message.html || ''"
                :is-editing="isEditing"
                :is-generating="chat.isGenerating"
                :is-vertical="isTallEnough"
                :is-notes="chat.isNotesSession"
                @edit="handleStartEdit"
                @branch="chat.branchChat(message.id)"
                @to-notes="chat.copyToNotes(message)"
            />
          </div>
        </div>

        <!-- РЕДАКТОР СООБЩЕНИЯ -->
        <MessageEditForm
            v-if="isEditing"
            :initial-text="currentEditText"
            :initial-attachments="currentEditAttachments"
            @save="handleSaveMessage"
            @save-regenerate="handleSaveAndRegenerate"
            @cancel="isEditing = false"
            @view="f => f.type === 'image' ? fullScreenImage = f : viewingFile = f"
        />

        <!-- ПРОСМОТР СООБЩЕНИЯ (ОБЛАЧКО) -->
        <div v-else class="bubble-content">
          <MarkdownContent
              :role="message.role"
              :text="message.text || ''"
              :html="message.html"
              :thought-html="message.thoughtHtml"
          />

          <MessageSources v-if="message.sources" :sources="message.sources" />

          <MessageAttachments
              v-if="message.attachments"
              :message-id="message.id"
              :attachments="message.attachments"
              @view="f => f.type === 'image' ? fullScreenImage = f : viewingFile = f"
              @edit="f => f.type === 'image' ? editingImageFile = f : editingFileId = f.id"
              @remove="id => chat.deleteAttachment(message.id, id)"
          />

          <MessageBranches :message-id="message.id" :branched-to="message.branchedTo" />
        </div>
      </div>
    </div>
  </div>

  <!-- МОДАЛКИ ПРОСМОТРА И РЕДАКТИРОВАНИЯ ФАЙЛОВ -->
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
      @save="chat.updateAttachment(message.id, currentEditingFile!.id, currentEditingFile!.content)"
      @save-regenerate="handleSaveAndRegenerateFile"
  />

  <ImageEditorModal
      :is-open="!!editingImageFile"
      :file="editingImageFile"
      @close="editingImageFile = null"
      @save="(updatedFile) => {
        chat.updateAttachment(message.id, updatedFile.id, updatedFile.content);
        editingImageFile = null;
      }"
  />
</template>

<style lang="scss" scoped>
@keyframes blink {
  0%, 100% { opacity: 1; }
  50% { opacity: 0; }
}

.desktop-avatar {
  display: flex;
}

@media (max-width: 768px) {
  .desktop-avatar { display: none; }
}

.message-wrapper {
  width: 100%;
  display: flex;
  justify-content: center;
  padding: 24px 0;
  border-bottom: 1px solid rgba(255, 255, 255, 0.03);
  scroll-margin-top: 60px;
  transition: background 0.3s;

  &.user { background: rgba(255, 255, 255, 0.02); }

  /* Показываем кнопки при наведении на весь блок сообщения */
  &:hover :deep(.action-buttons) { opacity: 1; }

  /* Мигающий курсор (Typewriter effect) для генерируемого сообщения */
  &:last-child:not(:has(.generation-time)) :deep(.markdown-body > *:last-child::after) {
    content: '▋';
    display: inline-block;
    margin-left: 4px;
    color: var(--accent-color);
    animation: blink 1s step-end infinite;
    vertical-align: baseline;
  }

  .message-content {
    width: 100%;
    max-width: 840px;
    display: flex;
    gap: 20px;
    padding: 0 4px 0 20px;
    position: relative;
  }

  .text-block {
    flex: 1;
    min-width: 0;
    position: relative;
    padding-right: 44px; /* Место под фиксированные кнопки (на десктопе) */
  }

  .sticky-actions-container {
    position: absolute;
    top: 0;
    right: 0;
    height: 100%;
    pointer-events: none;
    z-index: 5;
  }

  /* --- АДАПТИВ (МОБИЛКА) --- */
  @media (max-width: 768px) {
    padding: 8px 0;
    background: transparent !important;
    border-bottom: none;

    .message-content {
      padding: 0 12px;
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
      margin-bottom: 6px;
      gap: 8px;
    }

    .sticky-actions-container {
      position: relative;
      height: auto;
      pointer-events: auto;
      flex: 1;
      min-width: 0;
      display: flex;
    }

    /* Базовый стиль пузыря (используется только для юзера) */
    .bubble-content {
      padding: 12px 16px;
      border-radius: 18px;
      width: fit-content;
      max-width: 100%;
      overflow-x: auto;
    }

    /* --- СООБЩЕНИЕ ПОЛЬЗОВАТЕЛЯ --- */
    &.user {
      .message-content, .text-block { align-items: flex-end; }

      /* Оставляем розовый пузырь */
      .bubble-content {
        background: rgba(var(--accent-rgb), 0.15);
        border: 1px solid rgba(var(--accent-rgb), 0.3);
        border-top-right-radius: 4px;
      }

      .mobile-top-row { flex-direction: row-reverse; }
      .sticky-actions-container { justify-content: flex-end; }
    }

    /* --- СООБЩЕНИЕ МОДЕЛИ (GEMINI) --- */
    &.model {
      .message-content, .text-block { align-items: flex-start; }

      /* Убираем пузырь, делаем на всю ширину */
      .bubble-content {
        padding: 12px 16px;
        border-radius: 18px;
        width: fit-content;
        max-width: 100%;
        min-width: 0; /* ДОБАВИТЬ: Критически важно, чтобы контейнер мог сжиматься */
        overflow-wrap: break-word; /* ДОБАВИТЬ: чтобы длинные ссылки переносились */
        overflow-x: clip; /* ИЗМЕНИТЬ: скроллиться должна только таблица или код, а не весь пузырь */
      }

      .mobile-top-row { flex-direction: row; }
      .sticky-actions-container { justify-content: flex-end; }
    }
  }

  /* --- СТИЛИ ДЛЯ ПЕЧАТИ (ПДФ) --- */
  @media print {
    page-break-inside: auto !important;
    break-inside: auto !important;
    padding: 16px 0 !important;
    border-bottom: 1px solid #333 !important;

    .message-content { padding: 0 20px !important; max-width: 100% !important; }
    .text-block { padding-right: 0 !important; }
    .sticky-actions-container { display: none !important; }
  }
}
</style>