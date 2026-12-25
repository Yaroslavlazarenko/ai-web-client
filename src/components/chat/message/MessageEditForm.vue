<!-- src/components/chat/message/MessageEditForm.vue -->
<script setup lang="ts">
/**
 * MessageEditForm — the inline editor that replaces a message's bubble when editing.
 * Provides an auto-growing textarea plus attachment management (via useAttachmentManager:
 * file picker, drag-and-drop, paste of images/large text) and a toolbar. Emits the edited
 * text + attachments back to ChatMessage to save, or save-and-regenerate.
 */
import { ref, onMounted, nextTick } from 'vue';
import { useChatStore } from '../../../stores/chat';
import type { Attachment } from '../../../types/chat';

import { ALLOWED_FILE_TYPES } from '../../../utils/constants';

import { useAttachmentManager } from '../../../composables/input/useAttachmentManager';
import { useEscapeKey } from '../../../composables/useEscapeKey';

import ChatAttachmentGrid from '../input/ChatAttachmentGrid.vue';
import MessageEditToolbar from './parts/MessageEditToolbar.vue';
import { plainCopy } from '../../../utils/plainCopy';

const props = defineProps<{
  initialText: string,                // Existing message text to pre-fill the editor
  initialAttachments?: Attachment[]   // Existing attachments to pre-load (deep-copied)
}>();

const emit = defineEmits([
  'save',           // Save the edit without regenerating (also used for Notes sessions)
  'saveRegenerate', // Save the edit and re-run model generation from here
  'cancel'          // Discard edits and exit edit mode
]);

const chat = useChatStore();
const text = ref(props.initialText);
const textareaRef = ref<HTMLTextAreaElement | null>(null);
const fileInputRef = ref<HTMLInputElement | null>(null);
const isDraggingLocal = ref(false);

// 1. Initialize the attachment manager
const { attachments, addFiles, addTextAsFile, registerContext } = useAttachmentManager();

// 2. Register the attachment context (replaces provide)
registerContext(text, textareaRef);

useEscapeKey(() => emit('cancel'));

const adjustHeight = () => {
  if (!textareaRef.value) return;
  textareaRef.value.style.height = 'auto';
  textareaRef.value.style.height = textareaRef.value.scrollHeight + 'px';
};

onMounted(async () => {
  if (props.initialAttachments) attachments.value = plainCopy(props.initialAttachments);
  await nextTick();
  adjustHeight();
  textareaRef.value?.focus();
});

// Keyboard shortcuts: Alt+Enter saves; Ctrl/Cmd+Enter saves (Notes) or saves-and-regenerates
const onKeydown = (e: KeyboardEvent) => {
  if (e.key === 'Enter') {
    if (e.altKey) {
      e.preventDefault(); e.stopPropagation();
      emit('save', text.value, attachments.value);
    } else if (e.ctrlKey || e.metaKey) {
      e.preventDefault(); e.stopPropagation();
      if (chat.isNotesSession) emit('save', text.value, attachments.value);
      else if (!chat.isGenerating) emit('saveRegenerate', text.value, attachments.value);
    }
  }
};

const handleFileUpload = async (e: Event) => {
  const files = (e.target as HTMLInputElement).files;
  if (files) await addFiles(files);
  if (fileInputRef.value) fileInputRef.value.value = '';
};

const onDrop = async (e: DragEvent) => {
  e.preventDefault();
  isDraggingLocal.value = false;
  if (e.dataTransfer?.files?.length) await addFiles(e.dataTransfer.files);
};

// Paste handling: pasted files become attachments; very large pasted text (>1000 chars) is attached as a file
const handleLocalPaste = (e: ClipboardEvent) => {
  const items = e.clipboardData?.items;
  const pastedText = e.clipboardData?.getData('text');
  const files: File[] = [];
  for (const item of Array.from(items || [])) {
    if (item.kind === 'file') {
      const file = item.getAsFile();
      if (file) files.push(file);
    }
  }
  if (files.length > 0) { e.preventDefault(); addFiles(files); return; }
  if (pastedText && pastedText.length > 1000) { e.preventDefault(); addTextAsFile(pastedText); }
};
</script>

<template>
  <div class="edit-container" :class="{ 'is-drag-over': isDraggingLocal }" @dragover.prevent="isDraggingLocal = true" @dragleave.prevent="isDraggingLocal = false" @drop="onDrop">
    <input
        type="file"
        ref="fileInputRef"
        style="display: none"
        multiple
        :accept="ALLOWED_FILE_TYPES"
        @change="handleFileUpload"
    />

    <div class="edit-attachments" v-if="attachments.length > 0">
      <ChatAttachmentGrid :attachments="attachments" />
    </div>

    <textarea ref="textareaRef" v-model="text" class="edit-textarea" placeholder="Edit message or paste images/files..." @input="adjustHeight" @keydown="onKeydown" @paste="handleLocalPaste"></textarea>

    <MessageEditToolbar
        :is-generating="chat.isGenerating"
        :is-notes="chat.isNotesSession"
        @attach="fileInputRef?.click()"
        @cancel="emit('cancel')"
        @save="emit('save', text, attachments)"
        @save-regenerate="emit('saveRegenerate', text, attachments)"
    />
  </div>
</template>


<style lang="scss" scoped>
.edit-container {
  display: flex; flex-direction: column; gap: 0.5rem; margin-top: 0.5rem; background: var(--color-background-soft);
  border: 0.0625rem solid var(--color-border); border-radius: var(--radius-xl); transition: border-color var(--transition-normal), box-shadow 0.2s;
  position: relative;
  width: 100%; max-width: 100%;
  &:focus-within { border-color: var(--accent-color); box-shadow: 0 0 0 0.1875rem rgba(var(--accent-rgb), 0.1); }
  &.is-drag-over { border-color: var(--accent-color); background: rgba(var(--accent-rgb), 0.05); }
}

.edit-attachments { padding: 0.625rem 0.875rem 0; width: 100%; max-width: 100%; }

.edit-textarea {
  width: 100%; min-height: var(--header-height); background: transparent; border: none; color: var(--color-text-primary); padding: 0.875rem;
  font-family: 'Fira Code', monospace; font-size: 0.95rem; line-height: 1.6; outline: none; resize: none; overflow: hidden;
}
</style>