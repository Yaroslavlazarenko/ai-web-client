<script setup lang="ts">
import { ref, watch, nextTick, computed } from 'vue';
import { useChatStore } from '../stores/chat';
import type { Attachment } from '../types/chat';
import FileEditorModal from './FileEditorModal.vue';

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

const handlePaste = async (e: ClipboardEvent) => {
  const items = e.clipboardData?.items;
  if (!items) return;

  for (const item of Array.from(items)) {
    // Проверяем, является ли вставленный объект изображением
    if (item.type.startsWith('image/')) {
      const file = item.getAsFile();
      if (file) {
        e.preventDefault(); // Предотвращаем вставку текста, если это файл
        processImageFile(file);
      }
    }
    // Если это текст, браузер вставит его сам в textarea по умолчанию
  }
};

// Автоматическое превращение длинного текста в файл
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

// Загрузка файлов (картинки и текст)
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

// Разворачивание файла обратно в текстовое поле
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

watch(text, (newVal) => {
  if (newVal.length === 0) forceTextMode.value = false;
  if (newVal.length > THRESHOLD && !forceTextMode.value) {
    convertToAttachment();
  }
  nextTick(adjustHeight);
});

watch([text, attachments], () => {
  // Автоматическое превращение в файл
  if (text.value.length > THRESHOLD && !forceTextMode.value) {
    convertToAttachment();
  }
  nextTick(adjustHeight);

  // Логика подсчета токенов
  if (debounceTimer.value) clearTimeout(debounceTimer.value);

  debounceTimer.value = setTimeout(() => {
    // Вызываем экшен из стора для подсчета
    chat.updatePromptTokens(text.value, attachments.value);
  }, 500); // Задержка в 500ms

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
    <!-- Сетка вложений -->
    <div v-if="attachments.length > 0" class="attachments-preview-grid">
      <div
          v-for="file in attachments"
          :key="file.id"
          class="file-chip"
          :class="{ 'is-image': file.type === 'image' }"
      >
        <!-- Превью для изображений -->
        <div v-if="file.type === 'image'" class="image-preview">
          <img :src="file.url" alt="preview" />
        </div>

        <!-- Иконка для текстовых файлов -->
        <div v-else class="file-icon-box">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>
          </svg>
        </div>

        <div class="file-info">
          <span class="file-name">{{ file.name }}</span>
          <span class="file-size">{{ (file.content.length / 1024).toFixed(1) }} KB</span>
        </div>

        <div class="file-actions">
          <!-- Редактировать (только для текста) -->
          <button v-if="file.type === 'text-file'" @click="editingAttachmentId = file.id" class="chip-btn" title="Edit content">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
              <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
            </svg>
          </button>

          <!-- Развернуть в текст (только для текста) -->
          <button v-if="file.type === 'text-file'" @click="expandToText(file.id)" class="chip-btn" title="Expand to text">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
              <polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/>
            </svg>
          </button>

          <!-- Удалить (для всех) -->
          <button @click="removeAttachment(file.id)" class="chip-btn delete" title="Remove">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
              <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
            </svg>
          </button>
        </div>
      </div>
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
          :disabled="chat.isGenerating"
          rows="1"
      ></textarea>
    </div>

    <div class="controls-row">
      <p class="info-text">{{ attachments.length }} files attached.</p>
      <button
          @click="handleSend"
          :disabled="(!text.trim() && attachments.length === 0) || chat.isGenerating"
          class="send-btn"
          :class="{ 'generating': chat.isGenerating }"
      >
        <div v-if="chat.isGenerating" class="loader-wrapper">
          <svg class="spinner" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="M12 2v4m0 12v4M4.93 4.93l2.83 2.83m8.48 8.48l2.83 2.83M2 12h4m12 0h4M4.93 19.07l2.83-2.83m8.48-8.48l2.83-2.83"/></svg>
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
    />
  </div>
</template>

<style scoped>
/* --- ГЛАВНЫЙ КОНТЕЙНЕР --- */
.input-container {
  width: 100%;
  max-width: 800px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 8px;
  position: relative;
}

/* --- СЕТКА ВЛОЖЕНИЙ (ФАЙЛЫ И ФОТО) --- */
.attachments-preview-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding: 4px 0;
}

.file-chip {
  display: flex;
  align-items: center;
  background: #2a2a2a;
  border: 1px solid #3d3d3d;
  padding: 6px 10px;
  border-radius: 10px;
  gap: 10px;
  height: 48px;
  transition: all 0.2s ease;
  animation: slideIn 0.2s ease-out;
}

.file-chip:hover {
  border-color: #555;
  background: #323232;
}

@keyframes slideIn {
  from { opacity: 0; transform: translateY(8px); }
  to { opacity: 1; transform: translateY(0); }
}

/* Специфичные стили для картинок */
.file-chip.is-image {
  padding: 4px 10px 4px 4px;
}

.image-preview {
  width: 40px;
  height: 40px;
  border-radius: 6px;
  overflow: hidden;
  flex-shrink: 0;
  border: 1px solid rgba(255, 255, 255, 0.05);
}

.image-preview img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

/* Иконка текстового файла */
.file-icon-box {
  background: #4facfe;
  color: #fff;
  width: 32px;
  height: 32px;
  border-radius: 7px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.file-info {
  display: flex;
  flex-direction: column;
  min-width: 0;
  gap: 2px;
}

.file-name {
  font-size: 0.8rem;
  color: #efefef;
  font-weight: 500;
  max-width: 140px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.file-size {
  font-size: 0.65rem;
  color: #777;
}

/* Кнопки действий внутри чипа (появляются при наведении) */
.file-actions {
  display: flex;
  gap: 4px;
  border-left: 1px solid #444;
  padding-left: 8px;
  opacity: 0;
  transition: opacity 0.2s ease;
}

.file-chip:hover .file-actions {
  opacity: 1;
}

.chip-btn {
  background: transparent;
  border: none;
  color: #888;
  cursor: pointer;
  padding: 5px;
  border-radius: 6px;
  display: flex;
  transition: all 0.2s;
}

.chip-btn:hover {
  background: #444;
  color: #fff;
}

.chip-btn.delete:hover {
  background: rgba(255, 107, 107, 0.15);
  color: #ff6b6b;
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
  padding: 0 12px 4px 0; /* Выравнивание по нижней линии текста */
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

/* --- НИЖНЯЯ ПАНЕЛЬ УПРАВЛЕНИЯ --- */
.controls-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 4px 2px;
}

.info-text {
  font-size: 0.75rem;
  color: #555;
  font-weight: 500;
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

/* Состояние: когда можно отправлять */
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

/* Состояние: идет генерация */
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

/* Хоткеи (Ctrl + Enter) */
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

/* --- ЛОАДЕР --- */
.spinner {
  animation: rotate 1.5s linear infinite;
}

@keyframes rotate {
  100% { transform: rotate(360deg); }
}

/* Кастомизация скроллбара внутри textarea */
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