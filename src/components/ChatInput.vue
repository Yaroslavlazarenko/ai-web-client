<script setup lang="ts">
import {ref, watch, nextTick, computed, onMounted, onUnmounted} from 'vue';
import { useChatStore } from '../stores/chat';
import type { Attachment } from '../types/chat';
import FileEditorModal from './FileEditorModal.vue';
import FilePreview from './FilePreview.vue'; // <--- ИМПОРТ НОВОГО КОМПОНЕНТА

const chat = useChatStore();
const text = ref('');
const fileInputRef = ref<HTMLInputElement | null>(null);
const textareaRef = ref<HTMLTextAreaElement | null>(null);

const THRESHOLD = 1000;
const attachments = ref<Attachment[]>([]);
const forceTextMode = ref(false);

const debounceTimer = ref<ReturnType<typeof setTimeout> | null>(null);

// Состояние для редактирования конкретного черновика
const editingAttachmentId = ref<string | null>(null);
const currentEditingDraft = computed(() =>
    attachments.value.find(a => a.id === editingAttachmentId.value)
);

const triggerFileInput = () => fileInputRef.value?.click();

const adjustHeight = () => {
  if (!textareaRef.value) return;
  textareaRef.value.style.height = 'auto';
  const newHeight = Math.min(textareaRef.value.scrollHeight, 200);
  textareaRef.value.style.height = newHeight + 'px';
};

const processImageFile = (file: File) => {
  const reader = new FileReader();
  reader.onload = (event) => {
    const base64String = (event.target?.result as string).split(',')[1];
    attachments.value.push({
      id: crypto.randomUUID(),
      name: file.name.includes('image') ? `pasted_img_${new Date().getTime()}.png` : file.name,
      content: base64String,
      type: 'image',
      mimeType: file.type,
      url: URL.createObjectURL(file) // Для превью
    });
  };
  reader.readAsDataURL(file);
};

const handleGlobalKeyDown = (e: KeyboardEvent) => {
  const ignoreTags = ['INPUT', 'TEXTAREA', 'SELECT'];
  if (ignoreTags.includes(document.activeElement?.tagName || '')) return;

  // ИГНОРИРОВАТЬ, если зажат Alt, Ctrl или Cmd
  // Это предотвратит попадание символов "q", "w", "s" в поле ввода при нажатии шорткатов
  if (e.ctrlKey || e.metaKey || e.altKey || e.key.length > 1) {
    return;
  }

  if (textareaRef.value) {
    textareaRef.value.focus();
  }
};

onMounted(() => {
  window.addEventListener('keydown', handleGlobalKeyDown);
});

onUnmounted(() => {
  window.removeEventListener('keydown', handleGlobalKeyDown);
});

const handlePaste = async (e: ClipboardEvent) => {
  const items = e.clipboardData?.items;
  const pastedText = e.clipboardData?.getData('text'); // Получаем текст из буфера

  if (!items) return;

  // 1. Обработка больших текстов (> THRESHOLD)
  if (pastedText && pastedText.length > THRESHOLD) {
    // Если вставляемый текст большой, отменяем стандартную вставку в поле
    e.preventDefault();

    // Создаем файл только из вставленного куска
    attachments.value.push({
      id: crypto.randomUUID(),
      name: `pasted_note_${new Date().getMilliseconds()}.txt`,
      content: pastedText,
      type: 'text-file'
    });

    // Поле ввода (text.value) остается нетронутым, там сохраняется то, что юзер уже написал
    return;
  }

  // 2. Обработка изображений (ваш существующий код)
  for (const item of Array.from(items)) {
    if (item.type.startsWith('image/')) {
      const file = item.getAsFile();
      if (file) {
        e.preventDefault();
        processImageFile(file);
      }
    }
  }
};

const convertToAttachment = () => {
  if (text.value.length <= THRESHOLD) return;

  const newFile: Attachment = {
    id: crypto.randomUUID(),
    name: `note_${new Date().getMilliseconds()}.txt`,
    content: text.value,
    type: 'text-file'
  };

  attachments.value.push(newFile);
  text.value = '';
  forceTextMode.value = false;
  nextTick(adjustHeight);
};

const handleFileUpload = async (e: Event) => {
  const files = (e.target as HTMLInputElement).files;
  if (!files) return;

  for (const file of Array.from(files)) {
    if (file.type.startsWith('image/')) {
      processImageFile(file);
    } else {
      const content = await file.text();
      attachments.value.push({
        id: crypto.randomUUID(),
        name: file.name,
        content: content,
        type: 'text-file'
      });
    }
  }
  if (fileInputRef.value) fileInputRef.value.value = '';
};

const expandToText = async (id: string) => {
  const index = attachments.value.findIndex(a => a.id === id);
  if (index === -1) return;

  text.value = attachments.value[index].content;
  attachments.value.splice(index, 1);

  forceTextMode.value = true;
  await nextTick();
  adjustHeight();
  textareaRef.value?.focus();
};

const removeAttachment = (id: string) => {
  const index = attachments.value.findIndex(a => a.id === id);
  if (index !== -1) {
    if (attachments.value[index].url) URL.revokeObjectURL(attachments.value[index].url!);
    attachments.value.splice(index, 1);
  }
};

watch([text, attachments], () => {
  nextTick(adjustHeight);

  if (debounceTimer.value) clearTimeout(debounceTimer.value);
  debounceTimer.value = setTimeout(() => {
    chat.updatePromptTokens(text.value, attachments.value);
  }, 500);
}, { deep: true });

const handleSend = () => {
  const trimmedText = text.value.trim();
  if ((!trimmedText && attachments.value.length === 0) || chat.isGenerating) return;

  chat.sendMessage(trimmedText, [...attachments.value]);

  text.value = '';
  attachments.value = [];
  forceTextMode.value = false;
  nextTick(adjustHeight);
};


const onKeydown = (e: KeyboardEvent) => {
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
    e.preventDefault();
    handleSend();
  }
};
</script>

<template>
  <div class="input-container">

    <!-- Сетка вложений: ИСПОЛЬЗУЕМ НОВЫЙ КОМПОНЕНТ -->
    <div v-if="attachments.length > 0" class="attachments-preview-grid">
      <FilePreview
          v-for="file in attachments"
          :key="file.id"
          :file="file"
          mode="draft"
          @remove="removeAttachment"
          @expand="expandToText"
          @edit="(f) => editingAttachmentId = f.id"
      />
    </div>

    <!-- Область ввода -->
    <div class="input-box">
      <button class="attach-btn" @click="triggerFileInput" title="Attach image or file">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/>
        </svg>
      </button>

      <input
          type="file"
          ref="fileInputRef"
          style="display: none"
          multiple
          accept="image/*,text/plain,.ts,.js,.vue,.py"
          @change="handleFileUpload"
      />

      <textarea
          ref="textareaRef"
          v-model="text"
          @keydown="onKeydown"
          @paste="handlePaste"
          placeholder="Message Gemini..."
          rows="1"
      ></textarea>
    </div>

    <div class="controls-row">
      <p class="info-text">
        {{ attachments.length > 0 ? `${attachments.length} files attached` : '' }}
      </p>

      <!-- Добавляем этот блок -->
      <p class="disclaimer-text">
        Gemini provides information "as is". Critical data should be verified.
      </p>

      <button
          @click="chat.isGenerating ? chat.stopGeneration() : handleSend()"
          :disabled="(!text.trim() && attachments.length === 0) && !chat.isGenerating"
          class="send-btn"
          :class="{ 'generating': chat.isGenerating }"
      >
        <div v-if="chat.isGenerating" class="btn-content">
          <span class="run-text">Stop</span>
          <div class="loader-wrapper" style="margin-left: 8px;">
            <!-- Иконка квадрата для Stop -->
            <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>
          </div>
        </div>

        <div v-else class="btn-content">
          <span class="run-text">Run</span>
          <div class="shortcut-keys"><span class="key">Ctrl</span><span class="key icon">↵</span></div>
        </div>
      </button>
    </div>

    <!-- Модалка редактирования -->
    <FileEditorModal
        v-if="currentEditingDraft"
        v-model="currentEditingDraft.content"
        :title="currentEditingDraft.name"
        :is-open="!!editingAttachmentId"
        @close="editingAttachmentId = null"
        @save="() => {}"
        @save-regenerate="() => {}"
    />
  </div>
</template>

<style scoped>
/* УБРАНЫ СТИЛИ .file-chip и вложенные в него */

.input-container {
  width: 100%;
  max-width: 800px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 8px;
  position: relative;
}

.send-btn.generating {
  background: rgba(255, 107, 107, 0.1) !important; /* Нежно-красный фон */
  border-color: #ff6b6b !important;
  color: #ff6b6b !important;
  cursor: pointer !important; /* Важно, чтобы можно было кликнуть */
}

.send-btn.generating:hover {
  background: rgba(255, 107, 107, 0.2) !important;
}

/* Убираем анимацию вращения для иконки Stop */
.send-btn.generating .loader-wrapper svg {
  animation: none;
}

.attachments-preview-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding: 4px 0;
}

/* --- ОБЛАСТЬ ВВОДА (TEXTAREA + PAPERCLIP) --- */
.input-box {
  display: flex;
  align-items: flex-end;
  background: #2f2f2f;
  border: 1px solid #424242;
  border-radius: 16px;
  padding: 12px 14px;
  transition: all 0.2s ease;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1);
}

.input-box:focus-within {
  border-color: #555;
  background: #353535;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.2);
}

.attach-btn {
  background: transparent;
  border: none;
  color: #888;
  cursor: pointer;
  padding: 0 12px 4px 0;
  display: flex;
  transition: color 0.2s;
}

.attach-btn:hover {
  color: #4facfe;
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
}

textarea::placeholder {
  color: #777;
}

.controls-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 4px 2px;
  position: relative; /* Важно для центрирования дисклеймера */
  min-height: 40px;   /* Чтобы высота была стабильной */
}

.info-text {
  font-size: 0.75rem;
  color: #555;
  font-weight: 500;
  margin: 0;
  flex: 1; /* Занимает доступное пространство слева */
}

/* Стили для нового текста */
.disclaimer-text {
  position: absolute;
  left: 50%;
  transform: translateX(-50%);
  font-size: 0.75rem;
  color: #666;
  white-space: nowrap;
  pointer-events: none; /* Чтобы текст не мешал кликам */
  margin: 0;
}

.send-btn {
  /* Оставляем без изменений, но убедимся, что она справа */
  margin-left: auto;
  z-index: 1; /* Чтобы кнопка была поверх, если экран станет слишком узким */
}

/* Медиа-запрос для мобильных устройств, чтобы текст не накладывался на кнопку */
@media (max-width: 600px) {
  .disclaimer-text {
    display: none; /* Скрываем на очень узких экранах или меняем логику */
  }
}
/* --- КНОПКА ОТПРАВКИ (RUN) --- */
.send-btn {
  height: 38px;
  padding: 0 14px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 10px;
  cursor: pointer;
  transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
  border: 1px solid #444;
  background: #2a2a2a;
  color: #888;
}

.send-btn:not(:disabled) {
  background: #ececec;
  border-color: #fff;
  color: #000;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.2);
}

.send-btn:hover:not(:disabled) {
  background: #fff;
  transform: translateY(-1px);
}

.send-btn:active:not(:disabled) {
  transform: translateY(0);
}

.send-btn.generating {
  background: transparent !important;
  border-color: #4facfe !important;
  color: #4facfe !important;
  cursor: wait;
}

.send-btn:disabled:not(.generating) {
  background: #1e1e1e;
  border-color: #333;
  color: #444;
  cursor: not-allowed;
}

.btn-content {
  display: flex;
  align-items: center;
  gap: 10px;
}

.run-text {
  font-weight: 700;
  font-size: 0.85rem;
  letter-spacing: 0.2px;
}

.shortcut-keys {
  display: flex;
  align-items: center;
  gap: 4px;
  opacity: 0.5;
}

.key {
  font-size: 0.65rem;
  font-family: system-ui, sans-serif;
  font-weight: 800;
  padding: 1px 4px;
  border-radius: 4px;
  background: rgba(0, 0, 0, 0.1);
  border: 1px solid rgba(0, 0, 0, 0.1);
}

.send-btn:disabled .key {
  background: rgba(255, 255, 255, 0.05);
  border-color: rgba(255, 255, 255, 0.1);
}

.key.icon {
  font-size: 0.85rem;
}

.spinner {
  animation: rotate 1.5s linear infinite;
}

@keyframes rotate {
  100% { transform: rotate(360deg); }
}

textarea::-webkit-scrollbar {
  width: 5px;
}
textarea::-webkit-scrollbar-track {
  background: transparent;
}
textarea::-webkit-scrollbar-thumb {
  background: #444;
  border-radius: 10px;
}
textarea::-webkit-scrollbar-thumb:hover {
  background: #555;
}
</style>