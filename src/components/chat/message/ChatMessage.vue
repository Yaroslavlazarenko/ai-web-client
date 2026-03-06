<!-- src/components/chat/message/ChatMessage.vue -->
<!--
  БЛОК 1: ГЛОБАЛЬНЫЙ СКРИПТ (SINGLETON)
  Выполняется ровно 1 раз при загрузке страницы.
-->
<script lang="ts">
const resizeCallbacks = new WeakMap<Element, () => void>();
let sharedResObserver: ResizeObserver | null = null;

function observeResize(el: Element, callback: () => void) {
  if (!sharedResObserver) {
    sharedResObserver = new ResizeObserver((entries) => {
      entries.forEach(entry => {
        const cb = resizeCallbacks.get(entry.target);
        if (cb) cb();
      });
    });
  }
  resizeCallbacks.set(el, callback);
  sharedResObserver.observe(el);
}

function unobserveAll(wrapperEl: Element | null) {
  if (wrapperEl && sharedResObserver) {
    sharedResObserver.unobserve(wrapperEl);
    resizeCallbacks.delete(wrapperEl);
  }
}
</script>

<!-- БЛОК 2: СКРИПТ КОМПОНЕНТА -->
<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue';
import { useChatStore } from '../../../stores/chat';
import type { Attachment, Message } from '../../../types/chat';

// --- БАЗОВЫЕ КОМПОНЕНТЫ И ИКОНКИ ---
import BaseButton from '../../ui/BaseButton.vue';
import { Globe, ExternalLink, CornerUpLeft, GitBranch } from 'lucide-vue-next';

// --- СПЕЦИФИЧНЫЕ КОМПОНЕНТЫ ---
import FileEditorModal from '../../modals/FileEditorModal.vue';
import FilePreview from '../../shared/FilePreview.vue';
import MessageActions from './MessageActions.vue';
import MarkdownContent from './MarkdownContent.vue';
import MessageMediaViewer from '../../modals/MessageMediaViewer.vue';
import MessageAvatar from './MessageAvatar.vue';
import MessageEditForm from './MessageEditForm.vue';
import ImageEditorModal from '../../modals/ImageEditorModal.vue';

const props = defineProps<{ message: Message; dataMessageId: string }>();
const chat = useChatStore();

const isEditing = ref(false);
const viewingFile = ref<Attachment | null>(null);
const fullScreenImage = ref<Attachment | null>(null);
const editingFileId = ref<string | null>(null);
const currentEditText = ref('');
const currentEditAttachments = ref<Attachment[]>([]);
const editingImageFile = ref<Attachment | null>(null);

const wrapperRef = ref<HTMLElement | null>(null);
const currentEditingFile = computed(() => props.message.attachments?.find(a => a.id === editingFileId.value));

// --- ЛОГИКА СТИКЕРОВ (КНОПОК) ---
const isTallEnough = ref(false);
const isActionsStuck = computed(() => isTallEnough.value);
let checkTimeout: ReturnType<typeof setTimeout> | null = null;

const isBranchedFromHere = computed(() => chat.currentSession?.branchedFrom?.messageId === props.message.id);

const validBranchBack = computed(() => {
  if (!isBranchedFromHere.value) return null;
  const parentId = chat.currentSession?.branchedFrom?.sessionId;
  if (!parentId) return null;
  return chat.sessions.some(s => s.id === parentId) ? parentId : null;
});

const validBranchesForward = computed(() => {
  if (!props.message.branchedTo) return[];
  return props.message.branchedTo.filter(id => chat.sessions.some(s => s.id === id));
});

onMounted(() => {
  const checkHeight = () => {
    if (!wrapperRef.value) return;
    isTallEnough.value = wrapperRef.value.offsetHeight > 200;
  };

  if (wrapperRef.value) observeResize(wrapperRef.value, checkHeight);
  checkHeight();
  checkTimeout = setTimeout(checkHeight, 300);
});

onUnmounted(() => {
  unobserveAll(wrapperRef.value);
  if (checkTimeout) clearTimeout(checkTimeout);
});

// --- ЛОГИКА РЕДАКТИРОВАНИЯ ---
const handleStartEdit = async () => {
  if (chat.isGenerating) return;

  currentEditText.value = props.message.text || '';
  currentEditAttachments.value = props.message.attachments
      ? JSON.parse(JSON.stringify(props.message.attachments)) :[];
  isEditing.value = true;

  setTimeout(() => {
    const editContainer = document.querySelector(`[data-message-id="${props.message.id}"] .edit-container`);
    if (editContainer) {
      editContainer.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } else {
      const msgEl = document.querySelector(`[data-message-id="${props.message.id}"]`);
      msgEl?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, 50);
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

const getSessionTitle = (id: string) => chat.sessions.find(s => s.id === id)?.title || 'Unknown Chat';
const goToSession = (sessionId: string) => chat.switchSession(sessionId);
</script>

<template>
  <div class="message-wrapper" ref="wrapperRef" :class="[message.role, { 'is-editing': isEditing }]" :data-message-id="dataMessageId">
    <div class="message-content">

      <!-- ДЕСКТОПНЫЙ АВАТАР -->
      <MessageAvatar :role="message.role" class="desktop-avatar" />

      <div class="text-block">
        <div class="header-row">
          <!-- МОБИЛЬНЫЙ АВАТАР -->
          <MessageAvatar :role="message.role" class="mobile-avatar" />
          <span class="role-name">{{ message.role === 'user' ? 'You' : 'Gemini' }}</span>

          <span v-if="message.role === 'model' && message.generationTime" class="generation-time">
            {{ (message.generationTime / 1000).toFixed(1) }}s
          </span>
        </div>

        <div class="sticky-actions-container">
          <MessageActions
              :message-id="message.id"
              :text="message.text || ''"
              :html="message.html || ''"
              :is-editing="isEditing"
              :is-generating="chat.isGenerating"
              :is-vertical="isActionsStuck"
              @edit="handleStartEdit"
              @branch="chat.branchChat(message.id)"
          />
        </div>

        <MessageEditForm
            v-if="isEditing"
            :initial-text="currentEditText"
            :initial-attachments="currentEditAttachments"
            @save="handleSaveMessage"
            @save-regenerate="handleSaveAndRegenerate"
            @cancel="isEditing = false"
            @view="f => f.type === 'image' ? fullScreenImage = f : viewingFile = f"
        />

        <!-- ОБЕРТКА ДЛЯ ТЕКСТА (ОБЛАЧКО) -->
        <div v-else class="bubble-content">
          <MarkdownContent
              :role="message.role"
              :text="message.text || ''"
              :html="message.html"
              :thought-html="message.thoughtHtml"
          />

          <!-- ИСТОЧНИКИ (SOURCES) -->
          <div v-if="message.sources && message.sources.length > 0" class="sources-container">
            <a
                v-for="(source, sIdx) in message.sources"
                :key="sIdx"
                :href="source.uri"
                target="_blank"
                rel="noopener noreferrer"
                class="source-pill"
            >
              <Globe :size="12" />
              <span class="source-title">{{ source.title }}</span>
              <ExternalLink :size="12" />
            </a>
          </div>

          <!-- ВЛОЖЕНИЯ -->
          <div v-if="message.attachments?.length" class="attachments-list">
            <FilePreview
                v-for="file in message.attachments"
                :key="file.id"
                :file="file"
                mode="message"
                @view="f => f.type === 'image' ? fullScreenImage = f : viewingFile = f"
                @edit="f => { f.type === 'image' ? editingImageFile = f : editingFileId = f.id; }"
                @remove="id => chat.deleteAttachment(message.id, id)"
            />
          </div>

          <!-- ССЫЛКИ НА ВЕТКИ (БРАНЧИ) -->
          <div v-if="validBranchBack || validBranchesForward.length > 0" class="branch-links-container">
            <BaseButton
                v-if="validBranchBack"
                variant="ghost"
                size="sm"
                class="branch-link link-back"
                @click="goToSession(validBranchBack)"
            >
              <CornerUpLeft :size="14" />
              Branched from: {{ getSessionTitle(validBranchBack) }}
            </BaseButton>

            <template v-if="validBranchesForward.length > 0">
              <BaseButton
                  v-for="branchId in validBranchesForward"
                  :key="branchId"
                  variant="ghost"
                  size="sm"
                  class="branch-link link-forward"
                  @click="goToSession(branchId)"
              >
                <GitBranch :size="14" />
                View branch: {{ getSessionTitle(branchId) }}
              </BaseButton>
            </template>
          </div>
        </div>
      </div>
    </div>
  </div>

  <!-- Модалки (Медиа, Файлы, Картинки) -->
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

.desktop-avatar { display: flex; }
.mobile-avatar { display: none; }

.header-row {
  margin-bottom: 8px;
  display: flex;
  align-items: center;
}

.role-name {
  font-weight: 700;
  font-size: 0.85rem;
  color: #fff;
  text-transform: capitalize;
  letter-spacing: 0.5px;
}

.generation-time {
  font-size: 0.7rem;
  color: #666;
  margin-left: 8px;
  font-weight: 500;
  font-family: 'Fira Code', monospace;

  &::before {
    content: '·';
    margin-right: 8px;
    color: #555;
  }
}

/* --- ИСТОЧНИКИ --- */
.sources-container {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px dashed rgba(255, 255, 255, 0.05);

  @media print { display: none !important; }
}

.source-pill {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  background: rgba(255, 255, 255, 0.03);
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 20px;
  text-decoration: none;
  color: #aaa;
  font-size: 0.75rem;
  font-weight: 500;
  transition: all 0.2s ease;

  &:hover {
    background: rgba(var(--accent-rgb), 0.1);
    border-color: var(--accent-color);
    color: var(--accent-color);
    transform: translateY(-1px);
  }

  .source-title {
    max-width: 180px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
}

/* --- ССЫЛКИ НА ВЕТКИ --- */
.branch-links-container {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
  margin-top: 16px;
  padding-top: 12px;
  border-top: 1px dashed rgba(255, 255, 255, 0.1);

  @media print { display: none !important; }
}

.branch-link {
  background: rgba(255, 255, 255, 0.03) !important;
  border: 1px solid rgba(255, 255, 255, 0.08) !important;
  color: #aaa !important;

  &:hover {
    background: rgba(255, 255, 255, 0.08) !important;
    color: #fff !important;
  }

  &.link-back {
    border-color: rgba(var(--accent-rgb), 0.2) !important;
    color: var(--accent-color) !important;
    &:hover { background: rgba(var(--accent-rgb), 0.1) !important; }
  }

  &.link-forward {
    border-color: rgba(156, 39, 176, 0.3) !important;
    color: #ce93d8 !important;
    &:hover { background: rgba(156, 39, 176, 0.15) !important; }
  }
}

/* --- ОСНОВНОЙ КОНТЕЙНЕР СООБЩЕНИЯ --- */
.message-wrapper {
  width: 100%;
  display: flex;
  justify-content: center;
  padding: 24px 0;
  border-bottom: 1px solid rgba(255, 255, 255, 0.03);
  scroll-margin-top: 60px;
  transition: background 0.3s;

  &.user { background: rgba(255, 255, 255, 0.02); }

  &:hover :deep(.action-buttons) { opacity: 1; }

  /* Мигающий курсор для последнего сообщения в процессе генерации */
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
    padding-right: 44px; /* Резерв под кнопки */
  }

  .sticky-actions-container {
    position: absolute;
    top: 0;
    right: 0;
    height: 100%;
    pointer-events: none;
    z-index: 5;
  }

  .attachments-list {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin-top: 14px;
  }

  /* --- АДАПТИВ (МОБИЛКА) --- */
  @media (max-width: 768px) {
    padding: 8px 0;
    background: transparent !important;
    border-bottom: none;

    .message-content { padding: 0 12px; gap: 0; flex-direction: column; }
    .text-block { padding-right: 0; display: flex; flex-direction: column; max-width: 95%; width: 100%; }

    .desktop-avatar { display: none; }
    .mobile-avatar { display: flex; width: 22px; height: 22px; position: static; }

    .header-row { gap: 8px; margin-bottom: 4px; }
    .sticky-actions-container { position: relative; height: auto; pointer-events: auto; margin-bottom: 6px; }

    .bubble-content {
      padding: 12px 16px;
      border-radius: 18px;
      width: fit-content;
      max-width: 100%;
      overflow-x: auto;
    }

    &.user {
      .message-content, .text-block { align-items: flex-end; }
      .header-row { flex-direction: row-reverse; }
      .bubble-content {
        background: rgba(var(--accent-rgb), 0.15);
        border: 1px solid rgba(var(--accent-rgb), 0.3);
        border-top-right-radius: 4px;
      }
    }

    &.model {
      .message-content, .text-block { align-items: flex-start; }
      .bubble-content {
        background: #1e1e1e;
        border: 1px solid #2a2a2a;
        border-top-left-radius: 4px;
        box-shadow: 0 4px 12px rgba(0,0,0,0.1);
      }
    }
  }

  /* --- PRINT --- */
  @media print {
    page-break-inside: auto !important; break-inside: auto !important;
    padding: 16px 0 !important; border-bottom: 1px solid #333 !important;
    .message-content { padding: 0 20px !important; max-width: 100% !important; }
    .text-block { padding-right: 0 !important; }
    .sticky-actions-container { display: none !important; }
  }
}
</style>