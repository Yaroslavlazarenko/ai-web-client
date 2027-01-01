<!-- src/components/chat/input/ChatInput.vue -->
<script setup lang="ts">
/**
 * ChatInput — the composer at the bottom of the chat. Owns the textarea (with
 * auto-grow), draft persistence, file/image/camera/link attachments, drag-and-drop,
 * paste handling, voice dictation, and quote insertion. Composes the
 * useAttachmentManager / useDraftSystem / useFileHandlers / useAudioRecorder
 * composables and provides a `chatInputContext` to its child ChatInputActions.
 */
import { ref, computed, nextTick, onMounted, onUnmounted, provide, watch } from 'vue';
import { useChatStore } from '../../../stores/chat';
import { useUIStore } from '../../../stores/ui';
import { FileUp } from 'lucide-vue-next';

import { ALLOWED_FILE_TYPES, DOCUMENT_FILE_TYPES } from '../../../utils/constants';

import { useFileHandlers } from '../../../composables/useFileHandlers';
import { useAttachmentManager } from '../../../composables/input/useAttachmentManager';
import { useDraftSystem } from '../../../composables/input/useDraftSystem';
import { useAudioRecorder } from '../../../composables/input/useAudioRecorder';
import { useYoutubeApi } from '../../../composables/useYoutubeApi';

import ChatAttachmentGrid from './ChatAttachmentGrid.vue';
import ChatInputActions from './ChatInputActions.vue';
import { useConfigStore } from '../../../stores/config';

const chat = useChatStore();
const ui = useUIStore();
const config = useConfigStore();
const { getSubtitlesText } = useYoutubeApi();

const fileInputRef = ref<HTMLInputElement | null>(null);
const imageInputRef = ref<HTMLInputElement | null>(null);
const cameraInputRef = ref<HTMLInputElement | null>(null);
const textareaRef = ref<HTMLTextAreaElement | null>(null);
const measurerRef = ref<HTMLTextAreaElement | null>(null);

// Platform detection for mobile composer bottom spacing
const isIOSPlatform = typeof navigator !== 'undefined' && (
  /iPad|iPhone|iPod/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
);
const isAndroidPlatform = !isIOSPlatform && typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent);

const inputPlaceholder = computed(() => {
  if (isRecording.value) return 'Listening...';

  const id = config.selectedModelId;

  // Custom provider model: "providerId::modelName"
  if (id && id.includes('::')) {
    const modelName = id.split('::')[1];
    return `Message ${modelName}...`;
  }

  let currentModel = config.sortedModels.find(m => m.name === id);
  if (!currentModel && config.sortedModels.length > 0) {
    currentModel = config.sortedModels[0];
  }
  const cleanName = currentModel?.name ? currentModel.name.replace(/^models\//, '') : '';
  if (cleanName.includes('tts') || currentModel?.supportedActions?.some(a => a.includes('speech'))) {
    return `Enter text to generate speech (${currentModel?.displayName || 'TTS'})...`;
  }
  return `Message ${currentModel?.displayName || 'Gemini'}...`;
});

// 1. Initialize the attachment manager
const { attachments, addFiles, addTextAsFile, addPendingTextFile, addLinkAsAttachment, clearAttachments, registerContext } = useAttachmentManager();

// 2. Initialize the draft system
const { text, clearDraft } = useDraftSystem(attachments, () => nextTick(adjustHeight));

// 3. Register the attachment context (replaces provide)
registerContext(text, textareaRef);

const handleOpenLinkModal = () => {
  ui.openLinkModal((data) => {
    if (data.isText && data.isAsync) {
      // Async subtitles: create a loading placeholder, fetch in background
      const { resolve, reject } = addPendingTextFile('Loading subtitles...');
      getSubtitlesText(data.url, data.lang).then(result => {
        if (result && result.text) {
          resolve(result.text, result.filename);
        } else {
          reject(new Error('Failed to load subtitles'));
        }
      }).catch(reject);
    } else if (data.isText) {
      addTextAsFile(data.text, data.filename);
    } else {
      addLinkAsAttachment(data.url, data.mimeType);
    }
    nextTick(() => textareaRef.value?.focus());
  });
};

const handleOpenCameraModal = () => {
  ui.openCameraModal(async (files: File[]) => {
    const dt = new DataTransfer();
    for (const file of files) dt.items.add(file);
    await addFiles(dt.files);
    nextTick(() => textareaRef.value?.focus());
  });
};

let scrollLockId: number | null = null;
let scrollUnlockTimer: ReturnType<typeof setTimeout> | null = null;

// Auto-resize the textarea to fit its content (clamped 36–200px), measuring via a hidden
// mirror textarea and animating the height while locking scrollTop to avoid jitter.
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

const { isDragging, handlePaste } = useFileHandlers({
  onFilesReceived: addFiles,
  onTextPasted: addTextAsFile,
  pasteThreshold: 1000
});

// Tracks the last interim transcription chunk so it can be removed/replaced as new
// recognition results stream in (interim text is provisional until finalized).
let lastPartialText = '';

const { isRecording, isTranscribing, partialText, volume, startRecording, stopRecording } = useAudioRecorder((deltaText) => {
  if (lastPartialText && text.value.endsWith(lastPartialText)) {
    text.value = text.value.substring(0, text.value.length - lastPartialText.length);
  }
  lastPartialText = '';
  text.value += deltaText;
  nextTick(() => {
    adjustHeight();
    const el = textareaRef.value;
    if (el) {
      el.selectionStart = text.value.length;
      el.selectionEnd = text.value.length;
      el.scrollTop = el.scrollHeight;
    }
  });
});

watch(partialText, (newVal) => {
  if (newVal === '') {
    if (lastPartialText && text.value.endsWith(lastPartialText)) {
      text.value = text.value.substring(0, text.value.length - lastPartialText.length);
    }
    lastPartialText = '';
  } else {
    if (lastPartialText && text.value.endsWith(lastPartialText)) {
      text.value = text.value.substring(0, text.value.length - lastPartialText.length) + newVal;
    } else {
      text.value += newVal;
    }
    lastPartialText = newVal;
  }
  nextTick(() => {
    adjustHeight();
    const el = textareaRef.value;
    if (el) {
      el.selectionStart = text.value.length;
      el.selectionEnd = text.value.length;
      el.scrollTop = el.scrollHeight;
    }
  });
});

// Start/stop voice dictation, inserting a leading space if needed so dictation doesn't glue onto existing text
const handleToggleMic = async () => {
  if (isRecording.value || isTranscribing.value) stopRecording();
  else {
    if (text.value.length > 0 && !text.value.endsWith(' ') && !text.value.endsWith('\n')) {
      text.value += ' ';
    }
    await startRecording();
  }
  nextTick(() => {
    const el = textareaRef.value;
    if (el) {
      const isMobile = window.innerWidth <= 768;
      if (!isMobile) {
        el.focus();
      }
      el.selectionStart = text.value.length;
      el.selectionEnd = text.value.length;
    }
  });
};

// Allow sending while recording even if the input is empty — the drain will
// deliver the final transcript before the message is actually dispatched.
const canSend = computed(() => {
  return text.value.trim().length > 0 || attachments.value.length > 0 || isRecording.value;
});

// True while handleSend is awaiting stopRecording() drain (flushing buffered
// audio and waiting for the final committed transcript from the server).
const isDraining = ref(false);
const triggerFileInput = () => {
  const el = document.getElementById('chat-file-input');
  if (el) el.click();
};
const triggerImageInput = () => {
  const el = document.getElementById('chat-image-input');
  if (el) el.click();
};
const triggerCameraInput = () => {
  const el = document.getElementById('chat-camera-input');
  if (el) el.click();
};
const handleFileUpload = async (e: Event) => {
  const files = (e.target as HTMLInputElement).files;
  if (files) await addFiles(files);
  if (fileInputRef.value) fileInputRef.value.value = '';
  if (imageInputRef.value) imageInputRef.value.value = '';
  if (cameraInputRef.value) cameraInputRef.value.value = '';
};

// Sync the textarea into `text` on every input event, including those fired during IME
// composition. `v-model` skips composition updates, and Android keyboards (Gboard, voice
// typing) keep the word being typed as an uncommitted composition — so with `v-model`
// `text` lagged behind what's on screen: a tap on Send saw an empty input (button disabled,
// nothing sent) or dropped the last word.
const handleInput = (e: Event) => {
  text.value = (e.target as HTMLTextAreaElement).value; // the draft watcher adjusts the height
};

// Send the trimmed text + a copy of the current attachments through the chat store, then clear the draft.
// When voice recording is active, we must await stopRecording() so the server has
// time to flush any remaining audio and deliver the final committed transcript
// before we read text.value — otherwise the recognised text arrives after the
// message has already been dispatched and ends up orphaned in the input field.
// While draining, isDraining is set so the send button shows a spinner.
const handleSend = async (useAltModel: boolean = false, mode: 'steer' | 'queue' = 'steer') => {
  if (isRecording.value) {
    isDraining.value = true;
    try {
      await stopRecording();
    } finally {
      isDraining.value = false;
    }
  }
  // After drain, re-check: if there's still nothing to send, bail out
  if (!text.value.trim() && attachments.value.length === 0) return;
  if (chat.isGenerating && mode === 'steer') {
    chat.steerMessage(text.value.trim(), [...attachments.value], useAltModel);
  } else {
    chat.sendMessage(text.value.trim(), [...attachments.value], useAltModel);
  }
  clearDraft();

  // On mobile devices, blur the input field so the virtual keyboard hides automatically after sending
  if (window.innerWidth <= 768) {
    textareaRef.value?.blur();
  }

  nextTick(adjustHeight);
};

// True when focus is in some other input/editable element (so global key/paste handlers should stay out of the way)
const isFocusInOtherInput = () => {
  const active = document.activeElement as HTMLElement;
  if (!active) return false;
  if (['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(active.tagName)) return active !== textareaRef.value;
  if (active.isContentEditable) return true;
  return false;
};

// Global keyboard shortcuts: Ctrl/Cmd+Enter to send, ArrowUp on an empty input to edit the
// last message, and auto-focusing the textarea when the user starts typing anywhere.
const handleGlobalKeydown = (e: KeyboardEvent) => {
  if (isFocusInOtherInput()) return;
  if (e.key === 'Enter') {
    const isMac = /Mac|iPod|iPhone|iPad/.test(navigator.platform) || /Mac OS X/.test(navigator.userAgent);
    const isValidModifier = isMac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey;
    if (isValidModifier) {
      e.preventDefault();
      handleSend(e.shiftKey);
      return;
    }
  }
  if (e.key === 'ArrowUp' && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
    if (text.value === '' && attachments.value.length === 0 && !chat.isGenerating) {
      if (chat.messages.length > 0) {
        e.preventDefault();
        const lastMsg = chat.messages[chat.messages.length - 1];
        window.dispatchEvent(new CustomEvent('edit-message', { detail: lastMsg.id }));
        return;
      }
    }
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

// --- NEW: Handler for adding a quote ---
// Receives the `add-quote` event (from ChatWindow's selection button) and appends the
// selected text as a special "quote" attachment with a truncated name for the preview.
const handleAddQuote = (e: Event) => {
  const detail = (e as CustomEvent).detail;
  if (detail && detail.text) {
    // Build a nice file name for the preview
    let previewText = detail.text.replace(/\n/g, ' ').trim();
    previewText = previewText.length > 30 ? previewText.substring(0, 30) + '...' : previewText;

    attachments.value.push({
      id: crypto.randomUUID(),
      name: `"${previewText}"`,
      content: detail.text,
      type: 'quote', // New attachment type
      quoteSource: detail.source || undefined
    });

    nextTick(() => textareaRef.value?.focus());
  }
};

onMounted(() => {
  window.addEventListener('keydown', handleGlobalKeydown);
  window.addEventListener('paste', handleGlobalPaste);
  window.addEventListener('add-quote', handleAddQuote);
});

onUnmounted(() => {
  window.removeEventListener('keydown', handleGlobalKeydown);
  window.removeEventListener('paste', handleGlobalPaste);
  window.removeEventListener('add-quote', handleAddQuote);
});

provide('chatInputContext', {
  attachments,
  canSend,
  isDraining,
  isRecording,
  isTranscribing,
  volume,
  triggerFileInput,
  triggerImageInput,
  triggerCameraInput,
  handleOpenLinkModal,
  handleOpenCameraModal,
  handleToggleMic,
  handleSend,
  stopGeneration: () => chat.stopGeneration()
});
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

    <ChatAttachmentGrid :attachments="attachments" />

    <div
        class="chat-input-wrapper"
        :class="{
            'contrast-light': ui.isGlassmorphismEnabled && ui.isBackgroundLight === true,
            'contrast-dark': ui.isGlassmorphismEnabled && ui.isBackgroundLight === false,
            'platform-android': isAndroidPlatform,
            'platform-ios': isIOSPlatform
        }"
    >
      <div class="input-box">
        <input
            id="chat-file-input"
            type="file"
            ref="fileInputRef"
            class="hidden-input"
            multiple
            :accept="DOCUMENT_FILE_TYPES"
            @change="handleFileUpload"
        />
        <input
            id="chat-image-input"
            type="file"
            ref="imageInputRef"
            class="hidden-input"
            multiple
            accept="image/*"
            @change="handleFileUpload"
        />
        <input
            id="chat-camera-input"
            type="file"
            ref="cameraInputRef"
            class="hidden-input"
            accept="image/jpeg,image/png,image/jpg"
            capture="environment"
            @change="handleFileUpload"
        />
        <textarea class="measurer" ref="measurerRef" rows="1" tabindex="-1" aria-hidden="true"></textarea>
        <textarea class="real-input" ref="textareaRef" :value="text" :placeholder="inputPlaceholder" rows="1" @input="handleInput"></textarea>
      </div>

      <ChatInputActions />
    </div>
  </div>
</template>

<style lang="scss" scoped>
/* --- ANIMATIONS --- */
.hidden-input {
  position: absolute;
  width: 0;
  height: 0;
  opacity: 0;
  overflow: hidden;
  z-index: -1;
}

@keyframes bounce {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-0.625rem); }
}

.fade-overlay-enter-active { animation: motion-fade-in var(--motion-in) var(--ease-out) var(--motion-lead) both; }
.fade-overlay-leave-active { animation: motion-fade-out var(--motion-out) ease-out var(--motion-lead) both; }

/* --- CONTAINERS --- */
.input-container {
  width: 100%;
  max-width: 50rem;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  position: relative;
}

/* --- DRAG & DROP OVERLAY --- */
.global-drag-overlay {
  position: fixed;
  inset: 0.75rem;
  background: rgba(var(--color-background-rgb), 0.85);
  backdrop-filter: blur(0.3125rem);
  z-index: var(--z-typing-indicator);
  display: flex;
  align-items: center;
  justify-content: center;
  border: 0.1875rem dashed var(--accent-color);
  border-radius: 1.25rem;
  pointer-events: none;

  .drag-content {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 1rem;
    color: var(--accent-color);
    animation: bounce 2s infinite ease-in-out;

    h2 {
      font-size: 1.5rem;
      font-weight: 600;
      margin: 0;
      color: var(--color-text-primary);
      text-shadow: 0 0.125rem 0.625rem rgba(var(--color-background-rgb), 0.5);
    }
  }
}

/* --- INPUT FIELD (Wrapper) --- */
.chat-input-wrapper {
  display: flex;
  flex-direction: column;
  background: rgba(var(--color-background-rgb), 0.65);
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
  border: 0.0625rem solid var(--color-border);
  border-radius: 1rem;
  padding: 0.4375rem 0.875rem 0.5rem 0.875rem;
  margin-bottom: 6px;
  transition: border-color var(--transition-normal) ease, background 0.2s ease, box-shadow 0.2s ease;

  &.platform-android {
    margin-bottom: 4px;
  }

  &.platform-ios {
    margin-bottom: 12px;
  }

  box-shadow: 0 0.5rem 1.5rem -0.375rem rgba(0, 0, 0, 0.3);
  transform: translateZ(0);
  -webkit-transform: translateZ(0);

  &:focus-within {
    border-color: var(--color-text-muted);
    background: rgba(var(--color-background-rgb), 0.8);
    box-shadow: 0 0.75rem 2rem -0.5rem rgba(0, 0, 0, 0.4);
    transform: translateZ(0);
    -webkit-transform: translateZ(0);
  }

  .input-box {
    display: flex;
    padding-bottom: 0.75rem;
    position: relative;
  }

  .measurer,
  .real-input {
    flex: 1;
    width: 100%;
    box-sizing: border-box;
    background: transparent;
    border: none;
    color: var(--color-text-primary);
    font-family: inherit;
    font-size: 1rem;
    line-height: 1.5rem;
    padding: 0.375rem 0;
    resize: none;
    outline: none;
    min-height: 2.25rem;
    overflow-x: hidden;
    word-break: break-word;
    white-space: pre-wrap;
  }

  .measurer {
    position: absolute;
    top: 0;
    left: 0;
    visibility: hidden;
    pointer-events: none;
    z-index: -1;
    height: 0.0625rem !important;
    overflow-y: hidden !important;
  }

  .real-input {
    overflow-y: hidden;

    &::placeholder { color: var(--color-text-muted); }
    &::-webkit-scrollbar { width: 0.3125rem; }
    &::-webkit-scrollbar-track { background: transparent; }
    &::-webkit-scrollbar-thumb { background: var(--color-border-hover); border-radius: var(--radius-lg); }
  }
}

@media (max-width: 48rem) {
  .chat-input-wrapper {
    background: rgba(var(--color-background-rgb), 0.85) !important; /* Density bumped to 85% for better readability on mobile while keeping the blur */
    backdrop-filter: blur(24px) !important;
    -webkit-backdrop-filter: blur(24px) !important;
  }
}
</style>