<script setup lang="ts">
import { ref, onMounted, nextTick, provide } from 'vue';
import { useChatStore } from '../../../stores/chat';
import { useUIStore } from '../../../stores/ui';
import type { Attachment } from '../../../types/chat';

import { useAttachmentManager } from '../../../composables/input/useAttachmentManager';
import { useEscapeKey } from '../../../composables/useEscapeKey';

import ChatAttachmentGrid from '../input/ChatAttachmentGrid.vue';
import MessageEditToolbar from './parts/MessageEditToolbar.vue';

const props = defineProps<{
  initialText: string,
  initialAttachments?: Attachment[]
}>();

const emit = defineEmits(['save', 'saveRegenerate', 'cancel']);

const chat = useChatStore();
const ui = useUIStore(); // Глобальные модалки
const text = ref(props.initialText);
const textareaRef = ref<HTMLTextAreaElement | null>(null);
const fileInputRef = ref<HTMLInputElement | null>(null);
const isDraggingLocal = ref(false);

const { attachments, addFiles, addTextAsFile, removeAttachment, updateAttachmentContent } = useAttachmentManager();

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

useEscapeKey(() => emit('cancel'));

const adjustHeight = () => {
  if (!textareaRef.value) return;
  textareaRef.value.style.height = 'auto';
  textareaRef.value.style.height = Math.min(textareaRef.value.scrollHeight, window.innerHeight * 0.5) + 'px';
};

onMounted(async () => {
  if (props.initialAttachments) attachments.value = JSON.parse(JSON.stringify(props.initialAttachments));
  await nextTick();
  adjustHeight();
  textareaRef.value?.focus();
});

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
    <input type="file" ref="fileInputRef" style="display: none" multiple accept="image/*,text/plain,.ts,.js,.vue,.py,.md,.pdf,application/pdf,.doc,.docx,.csv,.xlsx,.xlsm,.xlsb,.xls,.ods,.epub,.pptx" @change="handleFileUpload" />

    <!-- Сетка стала чистой -->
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
  display: flex; flex-direction: column; gap: 8px; margin-top: 8px; background: #1a1a1a;
  border: 1px solid #444; border-radius: 12px; transition: border-color 0.2s, box-shadow 0.2s; overflow: hidden;
  &:focus-within { border-color: var(--accent-color); box-shadow: 0 0 0 3px rgba(var(--accent-rgb), 0.1); }
  &.is-drag-over { border-color: var(--accent-color); background: rgba(var(--accent-rgb), 0.05); }
}

.edit-attachments { padding: 10px 14px 0; }

.edit-textarea {
  width: 100%; min-height: 60px; background: transparent; border: none; color: #fff; padding: 14px;
  font-family: 'Fira Code', monospace; font-size: 0.95rem; line-height: 1.6; outline: none; resize: none; overflow-y: auto;
}
</style>