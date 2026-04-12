<script setup lang="ts">
import { ref, computed, nextTick, onMounted, onUnmounted, provide } from 'vue';
import { useChatStore } from '../../../stores/chat';
import { useUIStore } from '../../../stores/ui';
import { FileUp } from 'lucide-vue-next';

import { useFileHandlers } from '../../../composables/useFileHandlers';
import { useAttachmentManager } from '../../../composables/input/useAttachmentManager';
import { useDraftSystem } from '../../../composables/input/useDraftSystem';
import { useAudioRecorder } from '../../../composables/input/useAudioRecorder';

import ChatAttachmentGrid from './ChatAttachmentGrid.vue';
import ChatInputActions from './ChatInputActions.vue';
import {Attachment} from "../../../types/chat";

const chat = useChatStore();
const ui = useUIStore(); // <-- Добавили глобальный Стор Модалок

const fileInputRef = ref<HTMLInputElement | null>(null);
const textareaRef = ref<HTMLTextAreaElement | null>(null);
const measurerRef = ref<HTMLTextAreaElement | null>(null);

const { attachments, addFiles, addTextAsFile, addLinkAsAttachment, removeAttachment, updateAttachmentContent, clearAttachments } = useAttachmentManager();

// --- ВНИМАНИЕ: СОЗДАЕМ КОНТЕКСТ ДЛЯ КАРТОЧЕК ФАЙЛОВ ---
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

provide('attachmentContext', {
  remove: removeAttachment,
  expand: expandAttachment,
  view: (file: Attachment) => ui.viewMedia(file),
  edit: (file: Attachment) => {
    if (file.type === 'image') {
      ui.openImageEditor(file, (newContent) => updateAttachmentContent(file.id, newContent));
    } else {
      ui.openFileEditor(file, (newContent) => updateAttachmentContent(file.id, newContent));
    }
  }
});

// Открытие модалки ссылок
const handleOpenLinkModal = () => {
  ui.openLinkModal((data) => {
    if (data.isText) addTextAsFile(data.text, data.filename);
    else addLinkAsAttachment(data.url, data.mimeType);
    nextTick(() => textareaRef.value?.focus());
  });
};

// --- ОСТАЛЬНАЯ ЛОГИКА ИНПУТА (Анимации, Драг-н-Дроп, Голос - Без изменений) ---
let scrollLockId: number | null = null;
let scrollUnlockTimer: ReturnType<typeof setTimeout> | null = null;

const adjustHeight = () => {
  const el = textareaRef.value;
  const measurer = measurerRef.value;
  if (!el || !measurer) return;
  measurer.value = el.value;
  const contentHeight = measurer.scrollHeight;
  const targetHeight = Math.min(Math.max(contentHeight, 36), 200);
  const currentHeight = el.offsetHeight || 36;
  if (Math.abs(currentHeight - targetHeight) <= 1) {
    if (targetHeight < 200) el.scrollTop = 0;
    el.style.overflowY = contentHeight > 200 ? 'auto' : 'hidden';
    return;
  }
  if (!el.style.height) el.style.height = `${currentHeight}px`;
  el.style.transition = 'height 0.5s cubic-bezier(0.4, 1.8, 0.2, 1)';
  void el.offsetHeight;
  el.style.height = `${targetHeight}px`;
  el.style.overflowY = 'hidden';
  if (scrollLockId) cancelAnimationFrame(scrollLockId);
  if (scrollUnlockTimer) clearTimeout(scrollUnlockTimer);
  const lockScroll = () => { if (el && targetHeight < 200) { el.scrollTop = 0; scrollLockId = requestAnimationFrame(lockScroll); } };
  lockScroll();
  scrollUnlockTimer = setTimeout(() => {
    if (scrollLockId) cancelAnimationFrame(scrollLockId);
    if (el) { el.scrollTop = 0; el.style.overflowY = contentHeight > 200 ? 'auto' : 'hidden'; }
  }, 360);
};

const { text, clearDraft } = useDraftSystem(attachments, () => nextTick(adjustHeight));

const { isDragging, handlePaste } = useFileHandlers({
  onFilesReceived: addFiles,
  onTextPasted: addTextAsFile,
  pasteThreshold: 1000
});

const insertTextAtCursor = (textToInsert: string) => {
  const el = textareaRef.value;
  if (!el) { text.value += textToInsert; return; }
  const start = el.selectionStart;
  const end = el.selectionEnd;
  text.value = text.value.substring(0, start) + textToInsert + text.value.substring(end);
  const newPos = start + textToInsert.length;
  nextTick(() => { el.selectionStart = newPos; el.selectionEnd = newPos; adjustHeight(); });
};

const { isRecording, isTranscribing, startRecording, stopRecording } = useAudioRecorder((deltaText) => insertTextAtCursor(deltaText));

const handleToggleMic = async () => {
  if (isRecording.value) stopRecording();
  else {
    const el = textareaRef.value;
    if (el && text.value.length > 0) {
      const start = el.selectionStart;
      if (start > 0) {
        const prevChar = text.value[start - 1];
        if (prevChar !== ' ' && prevChar !== '\n') insertTextAtCursor(' ');
      }
    } else if (text.value && !text.value.endsWith(' ') && !text.value.endsWith('\n')) text.value += ' ';
    await startRecording();
  }
  nextTick(() => textareaRef.value?.focus());
};

const canSend = computed(() => text.value.trim().length > 0 || attachments.value.length > 0);
const triggerFileInput = () => fileInputRef.value?.click();
const handleFileUpload = async (e: Event) => {
  const files = (e.target as HTMLInputElement).files;
  if (files) await addFiles(files);
  if (fileInputRef.value) fileInputRef.value.value = '';
};

const handleSend = () => {
  if (!canSend.value || chat.isGenerating) return;
  chat.sendMessage(text.value.trim(), [...attachments.value]);
  clearDraft();
  if (textareaRef.value) textareaRef.value.blur();
  nextTick(adjustHeight);
};

const isFocusInOtherInput = () => {
  const active = document.activeElement as HTMLElement;
  if (!active) return false;
  if (['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(active.tagName)) return active !== textareaRef.value;
  if (active.isContentEditable) return true;
  return false;
};

const handleGlobalKeydown = (e: KeyboardEvent) => {
  if (isFocusInOtherInput()) return;
  if (e.key === 'Enter') {
    const isMac = /Mac|iPod|iPhone|iPad/.test(navigator.platform) || /Mac OS X/.test(navigator.userAgent);
    const isValidModifier = isMac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey;
    if (isValidModifier) { e.preventDefault(); handleSend(); return; }
  }
  if ((e.key.length === 1 || e.key === 'Backspace') && !e.ctrlKey && !e.metaKey && !e.altKey) {
    if (document.activeElement !== textareaRef.value) textareaRef.value?.focus();
  }
};

const handleGlobalPaste = (e: ClipboardEvent) => {
  if (isFocusInOtherInput()) return;
  handlePaste(e);
  nextTick(() => textareaRef.value?.focus());
};

onMounted(() => { window.addEventListener('keydown', handleGlobalKeydown); window.addEventListener('paste', handleGlobalPaste); });
onUnmounted(() => { window.removeEventListener('keydown', handleGlobalKeydown); window.removeEventListener('paste', handleGlobalPaste); });
</script>

<template>
  <div class="input-container">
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

    <!-- Сетка стала чистой -->
    <ChatAttachmentGrid :attachments="attachments" />

    <div class="chat-input-wrapper">
      <div class="input-box">
        <input type="file" ref="fileInputRef" style="display: none" multiple accept="image/*,text/plain,.ts,.js,.vue,.py,.md,.pdf,application/pdf,.doc,.docx,.csv,.xlsx,.xlsm,.xlsb,.xls,.ods,.epub,.pptx" @change="handleFileUpload" />
        <textarea class="measurer" ref="measurerRef" rows="1" tabindex="-1" aria-hidden="true"></textarea>
        <textarea class="real-input" ref="textareaRef" v-model="text" placeholder="Message Gemini..." rows="1" @input="adjustHeight"></textarea>
      </div>

      <ChatInputActions
          :is-generating="chat.isGenerating"
          :attachment-count="attachments.length"
          :can-send="canSend"
          :is-recording="isRecording"
          :is-transcribing="isTranscribing"
          :is-notes="chat.isNotesSession"
          @send="handleSend"
          @stop="chat.stopGeneration"
          @attach="triggerFileInput"
          @link="handleOpenLinkModal"
          @toggle-mic="handleToggleMic"
      />
    </div>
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
  padding: 7px 14px 8px 14px;
  margin-bottom: 0;
  transition: border-color 0.2s ease, background 0.2s ease, box-shadow 0.2s ease;

  /* СТАЛО: Легкая, мягкая тень для придания объема (непрозрачность всего 0.3) */
  box-shadow: 0 8px 24px -6px rgba(0, 0, 0, 0.3);

  &:focus-within {
    border-color: #555;
    background: #353535;

    /* При фокусе тень становится чуть шире и на каплю глубже (0.4) */
    box-shadow: 0 12px 32px -8px rgba(0, 0, 0, 0.4);
  }

  .input-box {
    display: flex;
    padding-bottom: 12px;
    position: relative; /* Для позиционирования измерителя */
  }

  /* ОБЩИЕ СТИЛИ ДЛЯ ИЗМЕРИТЕЛЯ И РЕАЛЬНОГО ПОЛЯ */
  .measurer,
  .real-input {
    flex: 1; /* Поле растягивается на всю доступную ширину */
    width: 100%;
    box-sizing: border-box;
    background: transparent;
    border: none;
    color: #ececec;
    font-family: inherit;
    font-size: 1rem;
    line-height: 24px;
    padding: 6px 0; /* Отступы сверху и снизу */
    resize: none;
    outline: none;
    min-height: 36px; /* line-height(24) + padding(12) */
    overflow-x: hidden;
    word-break: break-word;
    white-space: pre-wrap;
  }

  /* НЕВИДИМЫЙ ИЗМЕРИТЕЛЬ */
  .measurer {
    position: absolute;
    top: 0;
    left: 0;
    visibility: hidden;
    pointer-events: none;
    z-index: -1;
    height: 1px !important;
    overflow-y: hidden !important;
  }

  /* РЕАЛЬНОЕ ПОЛЕ */
  .real-input {
    overflow-y: hidden;

    &::placeholder { color: #777; }
    &::-webkit-scrollbar { width: 5px; }
    &::-webkit-scrollbar-track { background: transparent; }
    &::-webkit-scrollbar-thumb { background: #555; border-radius: 10px; }
  }
}
</style>