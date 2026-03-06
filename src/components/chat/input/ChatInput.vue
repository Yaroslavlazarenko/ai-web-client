<script setup lang="ts">
import { ref, computed, nextTick, onMounted, onUnmounted } from 'vue';
import { useChatStore } from '../../../stores/chat';
import type { Attachment } from '../../../types/chat';

// Composables
import { useFileHandlers } from '../../../composables/useFileHandlers';
import { useAttachmentManager } from '../../../composables/input/useAttachmentManager';
import { useDraftSystem } from '../../../composables/input/useDraftSystem';

// Components
import FileEditorModal from '../../modals/FileEditorModal.vue';
import ChatAttachmentGrid from './ChatAttachmentGrid.vue';
import ChatInputActions from './ChatInputActions.vue';
import ImageEditorModal from '../../modals/ImageEditorModal.vue';
import MessageMediaViewer from '../../modals/MessageMediaViewer.vue';

const chat = useChatStore();

// --- UI REFS ---
const fileInputRef = ref<HTMLInputElement | null>(null);
const textareaRef = ref<HTMLTextAreaElement | null>(null);

// --- MODAL STATES ---
const editingAttachmentId = ref<string | null>(null);
const fullScreenImage = ref<Attachment | null>(null);
const editingImageFile = ref<Attachment | null>(null);
const viewingFile = ref<Attachment | null>(null);

// --- 1. ATTACHMENT LOGIC ---
const {
  attachments,
  addFiles,
  addTextAsFile,
  removeAttachment,
  updateAttachmentContent,
  clearAttachments
} = useAttachmentManager();

// --- 2. TEXT & TEXTAREA UI LOGIC ---
const adjustHeight = () => {
  if (!textareaRef.value) return;
  textareaRef.value.style.height = 'auto';
  textareaRef.value.style.height = Math.min(textareaRef.value.scrollHeight, 200) + 'px';
};

// --- 3. DRAFT SYSTEM (Syncs text & attachments with Store) ---
const { text, clearDraft } = useDraftSystem(attachments, adjustHeight);

// --- 4. GLOBAL EVENT HANDLERS (Paste & Drop) ---
const { isDragging, handlePaste } = useFileHandlers({
  onFilesReceived: addFiles,
  onTextPasted: addTextAsFile,
  pasteThreshold: 1000
});

// --- COMPUTED ---
const canSend = computed(() => text.value.trim().length > 0 || attachments.value.length > 0);

const currentEditingDraft = computed({
  get: () => attachments.value.find(a => a.id === editingAttachmentId.value),
  set: (val) => { /* Read-only computed logic handled by updateAttachmentContent */ }
});

// --- ACTIONS ---
const triggerFileInput = () => fileInputRef.value?.click();

const handleFileUpload = async (e: Event) => {
  const files = (e.target as HTMLInputElement).files;
  if (files) await addFiles(files);
  if (fileInputRef.value) fileInputRef.value.value = '';
};

const handleSend = () => {
  if (!canSend.value || chat.isGenerating) return;

  // Отправляем копию массива вложений
  chat.sendMessage(text.value.trim(), [...attachments.value]);

  clearDraft();

  // Убираем фокус с textarea, чтобы браузер не пытался прокрутить к нему страницу
  if (textareaRef.value) {
    textareaRef.value.blur();
  }

  nextTick(adjustHeight);
};

const isFocusInOtherInput = () => {
  const active = document.activeElement;
  return active && 
    ['INPUT', 'TEXTAREA'].includes(active.tagName) && 
    active !== textareaRef.value;
};

const handleGlobalKeydown = (e: KeyboardEvent) => {
  if (isFocusInOtherInput()) return;
  
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
    e.preventDefault();
    handleSend();
    return;
  }

  if ((e.key.length === 1 || e.key === 'Backspace') && !e.ctrlKey && !e.metaKey && !e.altKey) {
    if (document.activeElement !== textareaRef.value) {
      textareaRef.value?.focus();
    }
  }
};

const handleGlobalPaste = (e: ClipboardEvent) => {
  if (isFocusInOtherInput()) return;
  
  handlePaste(e);
  
  nextTick(() => textareaRef.value?.focus()); 
};

onMounted(() => {
  window.addEventListener('keydown', handleGlobalKeydown);
  window.addEventListener('paste', handleGlobalPaste);
});

onUnmounted(() => {
  window.removeEventListener('keydown', handleGlobalKeydown);
  window.removeEventListener('paste', handleGlobalPaste);
});

</script>

<template>
  <div class="input-container">

    <!-- Global Drag Overlay -->
    <Teleport to="body">
      <Transition name="fade-overlay">
        <div v-if="isDragging" class="global-drag-overlay">
          <div class="drag-content">
            <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/>
            </svg>
            <h2>Drop files here to attach to chat</h2>
          </div>
        </div>
      </Transition>
    </Teleport>

    <!-- Attachment Grid -->
    <ChatAttachmentGrid
        :attachments="attachments"
        @remove="removeAttachment"
        @edit="f => f.type === 'image' ? editingImageFile = f : editingAttachmentId = f.id"
        @view="f => f.type === 'image' ? fullScreenImage = f : viewingFile = f"
        @expand="id => {
            const idx = attachments.findIndex(a => a.id === id);
            if (idx !== -1) {
              text += (text ? '\n\n' : '') + attachments[idx].content;
              removeAttachment(id);
              textareaRef?.focus();
            }
          }"
    />

    <!-- Input Area -->
    <div class="chat-input-wrapper">
      <div class="input-box">
        <input
            type="file"
            ref="fileInputRef"
            style="display: none"
            multiple
            accept="image/*,text/plain,.ts,.js,.vue,.py,.md,.pdf,application/pdf,.doc,.docx,.csv,.xlsx,.epub,.pptx"
            @change="handleFileUpload"
        />

        <textarea
            ref="textareaRef"
            v-model="text"
            placeholder="Message Gemini..."
            rows="1"
        ></textarea>
      </div>

      <ChatInputActions
          :is-generating="chat.isGenerating"
          :attachment-count="attachments.length"
          :can-send="canSend"
          @send="handleSend"
          @stop="chat.stopGeneration"
          @attach="triggerFileInput"
      />
    </div>

    <!-- Modals -->
    <FileEditorModal
        v-if="currentEditingDraft"
        :model-value="currentEditingDraft.content"
        @update:model-value="(val) => updateAttachmentContent(currentEditingDraft!.id, val)"
        :title="currentEditingDraft.name"
        :is-open="!!editingAttachmentId"
        @close="editingAttachmentId = null"
        @save-regenerate="handleSend"
    />

    <MessageMediaViewer
        :viewing-file="viewingFile"
        :full-screen-image="fullScreenImage"
        @close-file="viewingFile = null"
        @close-image="fullScreenImage = null"
    />

    <ImageEditorModal
        :is-open="!!editingImageFile"
        :file="editingImageFile"
        @close="editingImageFile = null"
        @save="(updatedFile) => {
           updateAttachmentContent(updatedFile.id, updatedFile.content);
           editingImageFile = null;
        }"
    />
  </div>
</template>

<style lang="scss" scoped>
// --- АНИМАЦИИ ---
@keyframes bounce {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-10px); }
}

// --- VUE TRANSITIONS (Overlay) ---
.fade-overlay {
  &-enter-active,
  &-leave-active {
    transition: opacity 0.2s ease;
  }

  &-enter-from,
  &-leave-to {
    opacity: 0;
  }
}

// --- ГЛАВНЫЙ КОНТЕЙНЕР ---
.input-container {
  width: 100%;
  max-width: 800px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 8px;
  position: relative;
}

// --- DRAG & DROP OVERLAY ---
.global-drag-overlay {
  position: fixed;
  inset: 12px;
  background: rgba(18, 18, 18, 0.85);
  backdrop-filter: blur(5px);
  z-index: 99999;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 3px dashed var(--accent-color);
  border-radius: 20px;
  pointer-events: none;

  .drag-content {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 16px;
    color: var(--accent-color);
    animation: bounce 2s infinite ease-in-out;

    h2 {
      font-size: 1.5rem;
      font-weight: 600;
      margin: 0;
      color: #fff;
      text-shadow: 0 2px 10px rgba(0, 0, 0, 0.5);
    }
  }
}

// --- ОБЕРТКА ПОЛЯ ВВОДА ---
.chat-input-wrapper {
  display: flex;
  flex-direction: column;
  background: #2f2f2f;
  border: 1px solid #424242;
  border-radius: 16px;
  padding: 12px 14px 8px 14px;
  margin-bottom: 10px;
  transition: all 0.2s ease;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1);

  // Состояние фокуса
  &:focus-within {
    border-color: #555;
    background: #353535;
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.2);
  }

  // Контейнер для textarea
  .input-box {
    display: flex;
    padding-bottom: 12px;
  }

  // Текстовое поле
  textarea {
    flex: 1;
    background: transparent;
    border: none;
    color: #ececec;
    font-family: inherit;
    font-size: 1rem;
    line-height: 1.5;
    padding: 0;
    resize: none;
    outline: none;
    max-height: 200px;
    min-height: 24px;
    overflow-y: auto;

    &::placeholder {
      color: #777;
    }

    // Кастомный скроллбар поля ввода
    &::-webkit-scrollbar {
      width: 5px;
    }

    &::-webkit-scrollbar-track {
      background: transparent;
    }

    &::-webkit-scrollbar-thumb {
      background: #555;
      border-radius: 10px;
    }
  }
}
</style>