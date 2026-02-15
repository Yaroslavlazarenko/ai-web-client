<script setup lang="ts">
import { ref, watch, nextTick, computed } from 'vue';
import { useChatStore } from '../stores/chat';
import type { Attachment } from '../types/chat';
import FileEditorModal from './FileEditorModal.vue';

const chat = useChatStore();
const text = ref('');
const textareaRef = ref<HTMLTextAreaElement | null>(null);

const THRESHOLD = 1000;
const attachments = ref<Attachment[]>([]); // ТЕПЕРЬ МАССИВ
const forceTextMode = ref(false);

// Состояние для редактирования конкретного черновика
const editingAttachmentId = ref<string | null>(null);
const currentEditingDraft = computed(() =>
    attachments.value.find(a => a.id === editingAttachmentId.value)
);

const adjustHeight = () => {
  if (!textareaRef.value) return;
  textareaRef.value.style.height = 'auto';
  const newHeight = Math.min(textareaRef.value.scrollHeight, 200);
  textareaRef.value.style.height = newHeight + 'px';
};

const convertToAttachment = () => {
  if (text.value.length <= THRESHOLD) return;

  const newFile: Attachment = {
    id: crypto.randomUUID(),
    name: `file_${attachments.value.length + 1}_${new Date().getMilliseconds()}.txt`,
    content: text.value,
    type: 'text-file'
  };

  attachments.value.push(newFile); // Добавляем в список
  text.value = '';
  forceTextMode.value = false;
  nextTick(adjustHeight);
};

const expandToText = async (id: string) => {
  const index = attachments.value.findIndex(a => a.id === id);
  if (index === -1) return;

  // Извлекаем контент файла в поле ввода
  text.value = attachments.value[index].content;
  attachments.value.splice(index, 1); // Удаляем из вложений

  forceTextMode.value = true;
  await nextTick();
  adjustHeight();
  textareaRef.value?.focus();
};

const removeAttachment = (id: string) => {
  attachments.value = attachments.value.filter(a => a.id !== id);
};

watch(text, (newVal) => {
  if (newVal.length === 0) forceTextMode.value = false;
  if (newVal.length > THRESHOLD && !forceTextMode.value) {
    convertToAttachment();
  }
  nextTick(adjustHeight);
});

const handleSend = () => {
  const trimmedText = text.value.trim();
  if ((!trimmedText && attachments.value.length === 0) || chat.isGenerating) return;

  // Отправляем все накопленные файлы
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

    <!-- Сетка вложений (несколько файлов) -->
    <div v-if="attachments.length > 0" class="attachments-preview-grid">
      <div v-for="file in attachments" :key="file.id" class="file-chip">
        <div class="file-icon-box">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>
          </svg>
        </div>

        <div class="file-info">
          <span class="file-name">{{ file.name }}</span>
          <!-- ВОЗВРАЩАЕМ РАЗМЕР -->
          <span class="file-size">{{ (file.content.length / 1024).toFixed(1) }} KB</span>
        </div>

        <div class="file-actions">
          <button @click="editingAttachmentId = file.id" class="chip-btn" title="Edit content">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
              <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
            </svg>
          </button>
          <button @click="expandToText(file.id)" class="chip-btn" title="Expand to text">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
              <polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/>
            </svg>
          </button>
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
      <textarea ref="textareaRef" v-model="text" @keydown="onKeydown" placeholder="Message Gemini..." :disabled="chat.isGenerating" rows="1"></textarea>
    </div>

    <div class="controls-row">
      <p class="info-text">{{ attachments.length }} files attached.</p>
      <button @click="handleSend" :disabled="(!text.trim() && attachments.length === 0) || chat.isGenerating" class="send-btn" :class="{ 'generating': chat.isGenerating }">
        <div v-if="chat.isGenerating" class="loader-wrapper">
          <svg class="spinner" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="M12 2v4m0 12v4M4.93 4.93l2.83 2.83m8.48 8.48l2.83 2.83M2 12h4m12 0h4M4.93 19.07l2.83-2.83m8.48-8.48l2.83-2.83"/></svg>
        </div>
        <div v-else class="btn-content">
          <span class="run-text">Run</span>
          <div class="shortcut-keys"><span class="key">Ctrl</span><span class="key icon">↵</span></div>
        </div>
      </button>
    </div>

    <!-- Редактор черновика -->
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
.attachments-preview-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 8px;
}

.input-container {
  width: 100%;
  max-width: 800px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

/* Стили вложения (File Chip) */
.attachment-preview {
  display: flex;
  animation: slideIn 0.2s ease-out;
}
@keyframes slideIn {
  from { opacity: 0; transform: translateY(5px); }
  to { opacity: 1; transform: translateY(0); }
}
.file-chip {
  display: flex;
  align-items: center;
  background: #2a2a2a;
  border: 1px solid #444;
  padding: 4px 10px;
  border-radius: 8px;
  gap: 8px;
  animation: slideIn 0.2s ease-out;
}

.file-chip:hover {
  border-color: #555;
  background: #2f2f2f;
}

.file-icon-box {
  background: #4facfe;
  color: white;
  padding: 4px;
  border-radius: 4px;
  display: flex;
}
.file-info {
  display: flex;
  flex-direction: column;
}

.file-name {
  font-size: 0.75rem;
  color: #eee;
  max-width: 120px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.file-size {
  font-size: 0.65rem;
  color: #777;
}
.file-actions {
  display: flex;
  gap: 2px;
  border-left: 1px solid #333;
  padding-left: 6px;
  opacity: 0;
  transition: opacity 0.2s;
}

.file-chip:hover .file-actions {
  opacity: 1;
}

.chip-btn {
  background: transparent;
  border: none;
  color: #666;
  cursor: pointer;
  padding: 3px;
  border-radius: 4px;
  display: flex;
}

.chip-btn:hover { color: #fff; background: #3d3d3d; }
.chip-btn.delete:hover { color: #ff6b6b; }

/* Текстовый блок */
.input-box {
  display: flex;
  background: #2f2f2f;
  border: 1px solid #424242;
  border-radius: 12px;
  padding: 12px;
  transition: all 0.2s ease;
}
.input-box:focus-within {
  border-color: #555;
  background: #353535;
}
textarea {
  width: 100%;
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
  overflow-y: auto;
}

/* Нижняя панель */
.controls-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 0 4px;
}
.info-text {
  font-size: 0.75rem;
  color: #666;
  margin: 0;
}

/* ОРИГИНАЛЬНЫЕ СТИЛИ КНОПКИ RUN */
.send-btn {
  height: 32px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 6px;
  background: #2a2a2a;
  border: 1px solid #444;
  color: #ccc;
  cursor: pointer;
  transition: all 0.2s ease;
  padding: 0 10px;
  font-size: 0.8rem;
}
.send-btn:hover:not(:disabled) {
  background: #333;
  border-color: #666;
  color: #fff;
  transform: translateY(-1px);
}
.send-btn:disabled {
  background: #222;
  border-color: #333;
  color: #555;
  cursor: not-allowed;
}
.btn-content {
  display: flex;
  align-items: center;
  gap: 8px;
}
.run-text {
  font-weight: 600;
  letter-spacing: 0.5px;
}
.shortcut-keys {
  display: flex;
  align-items: center;
  gap: 3px;
  opacity: 0.5;
}
.key {
  font-size: 0.7rem;
  font-family: monospace;
}
.key.icon {
  font-size: 0.8rem;
  line-height: 1;
}

/* Лоадер внутри кнопки */
.send-btn.generating {
  min-width: 60px;
  color: #4facfe;
  border-color: #4facfe;
}
.spinner {
  animation: rotate 2s linear infinite;
}
@keyframes rotate {
  100% { transform: rotate(360deg); }
}

/* Кастомный скроллбара в textarea */
textarea::-webkit-scrollbar { width: 5px; }
textarea::-webkit-scrollbar-track { background: transparent; }
textarea::-webkit-scrollbar-thumb { background: #444; border-radius: 10px; }
</style>