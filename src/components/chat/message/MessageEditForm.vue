<!-- src/components/chat/message/MessageEditForm.vue -->
<script setup lang="ts">
import { ref, onMounted, onUnmounted, nextTick } from 'vue';
import type { Attachment } from '../../../types/chat';
import { useAttachmentManager } from '../../../composables/input/useAttachmentManager';
import ChatAttachmentGrid from '../input/ChatAttachmentGrid.vue';

// --- БАЗОВЫЕ КОМПОНЕНТЫ И ИКОНКИ ---
import BaseButton from '../../ui/BaseButton.vue';
import { Paperclip } from 'lucide-vue-next';

const props = defineProps<{
  initialText: string,
  initialAttachments?: Attachment[]
}>();

const emit = defineEmits(['save', 'saveRegenerate', 'cancel', 'view']);

const text = ref(props.initialText);
const textareaRef = ref<HTMLTextAreaElement | null>(null);
const fileInputRef = ref<HTMLInputElement | null>(null);

// Подключаем менеджер вложений
const { attachments, addFiles, addTextAsFile, removeAttachment } = useAttachmentManager();

// Локальное состояние для Drag & Drop
const isDraggingLocal = ref(false);

const adjustHeight = () => {
  if (!textareaRef.value) return;
  textareaRef.value.style.height = 'auto';
  textareaRef.value.style.height = Math.min(textareaRef.value.scrollHeight, window.innerHeight * 0.5) + 'px';
};

// --- ИНИЦИАЛИЗАЦИЯ ---
onMounted(async () => {
  // Загружаем уже существующие вложения сообщения в редактор
  if (props.initialAttachments) {
    attachments.value = JSON.parse(JSON.stringify(props.initialAttachments));
  }

  window.addEventListener('keydown', handleGlobalEscape, { capture: true });
  await nextTick();
  adjustHeight();
  textareaRef.value?.focus();
});

onUnmounted(() => {
  window.removeEventListener('keydown', handleGlobalEscape, { capture: true });
});

// --- ГЛОБАЛЬНЫЙ ПЕРЕХВАТ ESCAPE ---
const handleGlobalEscape = (e: KeyboardEvent) => {
  if (e.key === 'Escape') {
    e.preventDefault();
    e.stopPropagation();
    emit('cancel');
  }
};

// --- СОХРАНЕНИЕ ---
const handleSave = () => {
  emit('save', text.value, attachments.value);
};

const handleSaveRegenerate = () => {
  emit('saveRegenerate', text.value, attachments.value);
};

const onKeydown = (e: KeyboardEvent) => {
  if (e.key === 'Enter') {
    if (e.altKey) {
      e.preventDefault();
      e.stopPropagation();
      handleSave();
    } else if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      e.stopPropagation();
      handleSaveRegenerate();
    }
  }
};

// --- РАБОТА С ФАЙЛАМИ (Локальная для формы) ---
const triggerFileInput = () => fileInputRef.value?.click();

const handleFileUpload = async (e: Event) => {
  const files = (e.target as HTMLInputElement).files;
  if (files) await addFiles(files);
  if (fileInputRef.value) fileInputRef.value.value = '';
};

const onDrop = async (e: DragEvent) => {
  e.preventDefault();
  isDraggingLocal.value = false;
  if (e.dataTransfer?.files?.length) {
    await addFiles(e.dataTransfer.files);
  }
};

const handleLocalPaste = (e: ClipboardEvent) => {
  const items = e.clipboardData?.items;
  const pastedText = e.clipboardData?.getData('text');

  // Ищем файлы (картинки) в буфере
  const files: File[] = [];
  for (const item of Array.from(items ||[])) {
    if (item.kind === 'file') {
      const file = item.getAsFile();
      if (file) files.push(file);
    }
  }

  if (files.length > 0) {
    e.preventDefault();
    addFiles(files);
    return;
  }

  // Если вставили огромный текст - конвертируем в файл
  if (pastedText && pastedText.length > 1000) {
    e.preventDefault();
    addTextAsFile(pastedText);
  }
};
</script>

<template>
  <div
      class="edit-container"
      :class="{ 'is-drag-over': isDraggingLocal }"
      @dragover.prevent="isDraggingLocal = true"
      @dragleave.prevent="isDraggingLocal = false"
      @drop="onDrop"
  >
    <!-- Скрытый инпут файлов -->
    <input
        type="file"
        ref="fileInputRef"
        style="display: none"
        multiple
        accept="image/*,text/plain,.ts,.js,.vue,.py,.md,.pdf,application/pdf,.doc,.docx,.csv,.xlsx,.epub,.pptx"
        @change="handleFileUpload"
    />

    <!-- Сетка вложений (если есть) -->
    <div class="edit-attachments" v-if="attachments.length > 0">
      <ChatAttachmentGrid
          :attachments="attachments"
          @remove="removeAttachment"
          @view="file => emit('view', file)"
          @expand="id => {
            const idx = attachments.findIndex(a => a.id === id);
            if (idx !== -1) {
              text += (text ? '\n\n' : '') + attachments[idx].content;
              removeAttachment(id);
              adjustHeight();
              textareaRef?.focus();
            }
          }"
      />
    </div>

    <textarea
        ref="textareaRef"
        v-model="text"
        class="edit-textarea"
        placeholder="Edit message or paste images/files..."
        @input="adjustHeight"
        @keydown="onKeydown"
        @paste="handleLocalPaste"
    ></textarea>

    <!-- Нижняя панель инструментов -->
    <div class="edit-toolbar">
      <BaseButton variant="ghost" size="icon" @click="triggerFileInput" title="Attach file or image">
        <Paperclip :size="18" />
      </BaseButton>

      <!-- КНОПКИ ДЕЙСТВИЙ (Используем BaseButton) -->
      <div class="edit-actions">
        <BaseButton variant="ghost" size="sm" @click="emit('cancel')">Cancel</BaseButton>
        <BaseButton variant="secondary" size="sm" @click="handleSave" title="Alt + Enter">Save</BaseButton>
        <BaseButton variant="primary" size="sm" @click="handleSaveRegenerate" title="Ctrl + Enter">Save & Run</BaseButton>
      </div>
    </div>
  </div>
</template>

<style lang="scss" scoped>
// --- Основной контейнер ---
.edit-container {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 8px;
  background: #1a1a1a;
  border: 1px solid #444;
  border-radius: 12px;
  transition: border-color 0.2s, box-shadow 0.2s;
  overflow: hidden;

  &:focus-within {
    border-color: var(--accent-color);
    box-shadow: 0 0 0 3px rgba(var(--accent-rgb), 0.1);
  }

  &.is-drag-over {
    border-color: var(--accent-color);
    background: rgba(var(--accent-rgb), 0.05);
  }
}

// --- Сетка вложений ---
.edit-attachments {
  padding: 10px 14px 0;
}

// --- Текстовое поле (оставляем прозрачным без рамок) ---
.edit-textarea {
  width: 100%;
  min-height: 60px;
  background: transparent;
  border: none;
  color: #fff;
  padding: 14px;
  font-family: 'Fira Code', monospace;
  font-size: 0.95rem;
  line-height: 1.6;
  outline: none;
  resize: none;
  overflow-y: auto;
}

// --- Нижняя панель инструментов ---
.edit-toolbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 8px 14px;
  background: #222;
  border-top: 1px solid #333;
}

// --- Блок кнопок действий ---
.edit-actions {
  display: flex;
  gap: 8px;
}

</style>