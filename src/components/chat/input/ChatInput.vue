<!-- src/components/chat/input/ChatInput.vue -->
<script setup lang="ts">
import { ref, computed, nextTick, onMounted, onUnmounted } from 'vue';
import { useChatStore } from '../../../stores/chat';
import type { Attachment } from '../../../types/chat';
import { useAudioRecorder } from '../../../composables/input/useAudioRecorder'; // <--- НОВОЕ

// --- ИКОНКИ ---
import { FileUp } from 'lucide-vue-next';

// --- COMPOSABLES ---
import { useFileHandlers } from '../../../composables/useFileHandlers';
import { useAttachmentManager } from '../../../composables/input/useAttachmentManager';
import { useDraftSystem } from '../../../composables/input/useDraftSystem';

// --- КОМПОНЕНТЫ ---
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

// --- 5. AUDIO RECORDER ---
const { isRecording, isTranscribing, startRecording, stopRecording } = useAudioRecorder();

const handleToggleMic = async () => {
  if (isRecording.value) {
    const transcribedText = await stopRecording();
    if (transcribedText) {
      // Добавляем текст в поле ввода
      text.value = text.value
          ? `${text.value} ${transcribedText.trim()}`
          : transcribedText.trim();
      nextTick(adjustHeight);
      textareaRef.value?.focus();
    }
  } else {
    await startRecording();
  }
};

// --- COMPUTED ---
const canSend = computed(() => text.value.trim().length > 0 || attachments.value.length > 0);

const currentEditingDraft = computed(() =>
    attachments.value.find(a => a.id === editingAttachmentId.value)
);

// --- ACTIONS ---
const triggerFileInput = () => fileInputRef.value?.click();

const handleFileUpload = async (e: Event) => {
  const files = (e.target as HTMLInputElement).files;
  if (files) await addFiles(files);
  if (fileInputRef.value) fileInputRef.value.value = '';
};

const expandAttachment = async (id: string) => {
  const idx = attachments.value.findIndex(a => a.id === id);
  if (idx !== -1) {
    text.value += (text.value ? '\n\n' : '') + attachments.value[idx].content;
    removeAttachment(id);
    await nextTick();
    adjustHeight();
    textareaRef.value?.focus();
  }
};

const handleSend = () => {
  if (!canSend.value || chat.isGenerating) return;

  // Отправляем копию массива вложений
  chat.sendMessage(text.value.trim(), [...attachments.value]);
  clearDraft();

  // Убираем фокус, чтобы браузер не прокручивал страницу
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
            <FileUp :size="64" stroke-width="2" />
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
        @expand="expandAttachment"
    />

    <!-- Input Area Wrapper -->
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
            @input="adjustHeight"
        ></textarea>
      </div>

      <!-- Панель кнопок скрепки, выбора модели и отправки -->
      <ChatInputActions
          :is-generating="chat.isGenerating"
          :attachment-count="attachments.length"
          :can-send="canSend"
          :is-recording="isRecording"
          :is-transcribing="isTranscribing"
          @send="handleSend"
          @stop="chat.stopGeneration"
          @attach="triggerFileInput"
          @toggle-mic="handleToggleMic"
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
/* --- АНИМАЦИИ --- */
@keyframes bounce {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-10px); }
}

.fade-overlay-enter-active,
.fade-overlay-leave-active {
  transition: opacity 0.2s ease;
}

.fade-overlay-enter-from,
.fade-overlay-leave-to {
  opacity: 0;
}

/* --- КОНТЕЙНЕРЫ --- */
.input-container {
  width: 100%;
  max-width: 800px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 8px;
  position: relative;
}

/* --- DRAG & DROP OVERLAY --- */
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

/* --- ПОЛЕ ВВОДА (Обертка) --- */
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

  /* Эффект фокуса всей области ввода */
  &:focus-within {
    border-color: #555;
    background: #353535;
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.2);
  }

  .input-box {
    display: flex;
    padding-bottom: 12px;
  }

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

    &::placeholder { color: #777; }

    /* Кастомный скроллбар для длинных текстов */
    &::-webkit-scrollbar { width: 5px; }
    &::-webkit-scrollbar-track { background: transparent; }
    &::-webkit-scrollbar-thumb { background: #555; border-radius: 10px; }
  }
}
</style>