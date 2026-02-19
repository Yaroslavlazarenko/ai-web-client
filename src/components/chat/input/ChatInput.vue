<script setup lang="ts">
/**
 * Основной компонент ввода чата.
 * Управляет состоянием текста, вложениями, высотой поля и интеграцией со стором.
 */
import { ref, watch, nextTick, computed, onMounted, onUnmounted } from 'vue';
import { useChatStore } from '../../../stores/chat';
import type { Attachment } from '../../../types/chat';

// Дочерние компоненты
import FileEditorModal from '../../modals/FileEditorModal.vue';
import ChatAttachmentGrid from './ChatAttachmentGrid.vue';
import ChatInputActions from './ChatInputActions.vue';

const chat = useChatStore();

// --- Состояние ---
const text = ref('');
const attachments = ref<Attachment[]>([]);
const editingAttachmentId = ref<string | null>(null);

// Ссылки на DOM-элементы
const fileInputRef = ref<HTMLInputElement | null>(null);
const textareaRef = ref<HTMLTextAreaElement | null>(null);

// Настройки
const THRESHOLD = 1000; // Порог символов, после которого текст превращается в файл
const debounceTimer = ref<ReturnType<typeof setTimeout> | null>(null);

// --- Вычисляемые свойства ---
const currentEditingDraft = computed(() =>
    attachments.value.find(a => a.id === editingAttachmentId.value)
);

const canSend = computed(() =>
    text.value.trim().length > 0 || attachments.value.length > 0
);

// --- Логика вложений (Файлы и Изображения) ---
const triggerFileInput = () => fileInputRef.value?.click();

const processImageFile = (file: File) => {
  const reader = new FileReader();
  reader.onload = (event) => {
    const base64String = (event.target?.result as string).split(',')[1];
    attachments.value.push({
      id: crypto.randomUUID(),
      name: file.name.includes('image') ? `pasted_img_${Date.now()}.png` : file.name,
      content: base64String,
      type: 'image',
      mimeType: file.type,
      url: URL.createObjectURL(file)
    });
  };
  reader.readAsDataURL(file);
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

// --- Обработка ввода и системные события ---
const adjustHeight = () => {
  if (!textareaRef.value) return;
  textareaRef.value.style.height = 'auto';
  textareaRef.value.style.height = Math.min(textareaRef.value.scrollHeight, 200) + 'px';
};

const handlePaste = (e: ClipboardEvent) => {
  const pastedText = e.clipboardData?.getData('text');
  const items = e.clipboardData?.items;

  // Если текст слишком большой — создаем .txt вложение
  if (pastedText && pastedText.length > THRESHOLD) {
    e.preventDefault();
    attachments.value.push({
      id: crypto.randomUUID(),
      name: `pasted_note_${new Date().getMilliseconds()}.txt`,
      content: pastedText,
      type: 'text-file'
    });
    return;
  }

  // Обработка изображений из буфера
  for (const item of Array.from(items || [])) {
    if (item.type.startsWith('image/')) {
      const file = item.getAsFile();
      if (file) {
        e.preventDefault();
        processImageFile(file);
      }
    }
  }
};

const handleSend = () => {
  if (!canSend.value || chat.isGenerating) return;

  chat.sendMessage(text.value.trim(), [...attachments.value]);

  // Сброс состояния
  text.value = '';
  attachments.value = [];
  nextTick(adjustHeight);
};

// --- Жизненный цикл и Watchers ---
watch([text, attachments], () => {
  nextTick(adjustHeight);

  // Сохраняем черновик в текущую сессию
  if (chat.currentSessionId) {
    chat.saveDraft(chat.currentSessionId, text.value, attachments.value);
  }

  // Дебаунс обновления токенов в хедере
  if (debounceTimer.value) clearTimeout(debounceTimer.value);
  debounceTimer.value = setTimeout(() => {
    chat.updatePromptTokens(text.value, attachments.value);
  }, 1000);
}, { deep: true });

watch(() => chat.currentSessionId, (newId) => {
  if (newId) {
    const session = chat.sessions.find(s => s.id === newId);
    if (session) {
      text.value = session.draftText || '';
      attachments.value = session.draftAttachments ? JSON.parse(JSON.stringify(session.draftAttachments)) : [];
    }
  } else {
    text.value = '';
    attachments.value = [];
  }
  nextTick(adjustHeight);
}, { immediate: true });

const onKeydown = (e: KeyboardEvent) => {
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
    e.preventDefault();
    handleSend();
  }
};

/**
 * Глобальный фокус: если пользователь начинает печатать, не находясь в инпуте,
 * фокус автоматически переносится в поле ввода чата.
 */
const handleGlobalKeyDown = (e: KeyboardEvent) => {
  const ignoreTags = ['INPUT', 'TEXTAREA', 'SELECT'];
  if (ignoreTags.includes(document.activeElement?.tagName || '')) return;
  if (e.ctrlKey || e.metaKey || e.altKey || e.key.length > 1) return;

  textareaRef.value?.focus();
};

onMounted(() => window.addEventListener('keydown', handleGlobalKeyDown));
onUnmounted(() => window.removeEventListener('keydown', handleGlobalKeyDown));
</script>

<template>
  <div class="input-container">

    <!-- 1. Сетка вложений (черновики) -->
    <ChatAttachmentGrid
        :attachments="attachments"
        @remove="id => attachments = attachments.filter(a => a.id !== id)"
        @edit="f => editingAttachmentId = f.id"
        @expand="id => {
        const idx = attachments.findIndex(a => a.id === id);
        text = attachments[idx].content;
        attachments.splice(idx, 1);
        textareaRef?.focus();
      }"
    />

    <!-- 2. Основная область ввода -->
    <div class="input-box">
      <button class="attach-btn" @click="triggerFileInput" title="Attach file or image">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/>
        </svg>
      </button>

      <input
          type="file"
          ref="fileInputRef"
          style="display: none"
          multiple
          accept="image/*,text/plain,.ts,.js,.vue,.py,.md"
          @change="handleFileUpload"
      />

      <textarea
          ref="textareaRef"
          v-model="text"
          placeholder="Message Gemini..."
          rows="1"
          @keydown="onKeydown"
          @paste="handlePaste"
      ></textarea>
    </div>

    <!-- 3. Нижняя панель действий -->
    <ChatInputActions
        :is-generating="chat.isGenerating"
        :attachment-count="attachments.length"
        :can-send="canSend"
        @send="handleSend"
        @stop="chat.stopGeneration"
    />

    <!-- 4. Модальное окно редактирования вложенного файла -->
    <FileEditorModal
        v-if="currentEditingDraft"
        v-model="currentEditingDraft.content"
        :title="currentEditingDraft.name"
        :is-open="!!editingAttachmentId"
        @close="editingAttachmentId = null"
    />
  </div>
</template>

<style scoped>
.input-container {
  width: 100%;
  max-width: 800px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 8px;
  position: relative;
}

/* --- КОНТЕЙНЕР TEXTAREA --- */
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
  color: #b3204d;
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

/* Стилизация скроллбара textarea */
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
</style>