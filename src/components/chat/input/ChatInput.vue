<script setup lang="ts">
/**
 * Основной компонент ввода чата.
 * Управляет состоянием текста, вложениями, высотой поля и интеграцией со стором.
 * Поддерживает Drag & Drop файлов на всю страницу.
 */
import { ref, watch, nextTick, computed, onMounted, onUnmounted } from 'vue';
import { useChatStore } from '../../../stores/chat';
import type { Attachment } from '../../../types/chat';

// Дочерние компоненты
import FileEditorModal from '../../modals/FileEditorModal.vue';
import ChatAttachmentGrid from './ChatAttachmentGrid.vue';
import ChatInputActions from './ChatInputActions.vue';
import ImageEditorModal from '../../modals/ImageEditorModal.vue';
import MessageMediaViewer from '../../modals/MessageMediaViewer.vue';

const chat = useChatStore();

// --- Состояние ---
const text = ref('');
const attachments = ref<Attachment[]>([]);
const editingAttachmentId = ref<string | null>(null);
const fullScreenImage = ref<Attachment | null>(null);
const editingImageFile = ref<Attachment | null>(null);

// Drag & Drop состояние
const isDragging = ref(false);
let dragCounter = 0;

// Ссылки на DOM-элементы
const fileInputRef = ref<HTMLInputElement | null>(null);
const textareaRef = ref<HTMLTextAreaElement | null>(null);

// Настройки
const THRESHOLD = 1000;
const debounceTimer = ref<ReturnType<typeof setTimeout> | null>(null);

// --- Вычисляемые свойства ---
const currentEditingDraft = computed(() =>
    attachments.value.find(a => a.id === editingAttachmentId.value)
);

const canSend = computed(() =>
    text.value.trim().length > 0 || attachments.value.length > 0
);

// --- Логика вложений ---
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

const addFilesToAttachments = async (files: FileList | File[]) => {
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
};

const handleFileUpload = async (e: Event) => {
  const files = (e.target as HTMLInputElement).files;
  if (files) await addFilesToAttachments(files);
  if (fileInputRef.value) fileInputRef.value.value = '';
};

// --- Drag & Drop логика ---
const onDragEnter = (e: DragEvent) => {
  e.preventDefault();
  if (e.dataTransfer?.types.includes('Files')) {
    dragCounter++;
    isDragging.value = true;
  }
};

const onDragLeave = (e: DragEvent) => {
  e.preventDefault();
  dragCounter--;
  if (dragCounter === 0) {
    isDragging.value = false;
  }
};

const onDragOver = (e: DragEvent) => { e.preventDefault(); };

const onDrop = async (e: DragEvent) => {
  e.preventDefault();
  dragCounter = 0;
  isDragging.value = false;

  const files = e.dataTransfer?.files;
  if (files && files.length > 0) {
    await addFilesToAttachments(files);
  }
};

// --- Обработка ввода ---
const adjustHeight = () => {
  if (!textareaRef.value) return;
  requestAnimationFrame(() => {
    if (!textareaRef.value) return;
    textareaRef.value.style.height = 'auto';
    textareaRef.value.style.height = Math.min(textareaRef.value.scrollHeight, 200) + 'px';
  });
};

const handlePaste = (e: ClipboardEvent) => {
  const pastedText = e.clipboardData?.getData('text');
  const items = e.clipboardData?.items;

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

  text.value = '';
  attachments.value = [];
  nextTick(adjustHeight);
};

// --- ИСПРАВЛЕННЫЙ ЖИЗНЕННЫЙ ЦИКЛ (Синхронизация с IndexedDB) ---

const lastLoadedDraftId = ref<string | null>(null);

// 1. Надежная загрузка черновика (Ждет, пока БД ответит)
watch(() => chat.currentSession, (session) => {
  // Если сессия еще не загрузилась или чатов нет
  if (!session) {
    text.value = '';
    attachments.value = [];
    lastLoadedDraftId.value = null;
    return;
  }

  // Если мы действительно переключили чат (или загрузили его впервые)
  if (lastLoadedDraftId.value !== session.id) {

    // Сохраняем старый черновик перед переключением
    if (lastLoadedDraftId.value) {
      chat.saveDraft(lastLoadedDraftId.value, text.value, attachments.value);
    }

    // Восстанавливаем черновик из базы
    text.value = session.draftText || '';
    attachments.value = session.draftAttachments ? JSON.parse(JSON.stringify(session.draftAttachments)) : [];
    lastLoadedDraftId.value = session.id;

    nextTick(adjustHeight);
    chat.updatePromptTokens(text.value, attachments.value);
  }
}, { immediate: true });

// 2. Автосохранение черновика при наборе текста
watch([text, attachments], () => {
  nextTick(adjustHeight);

  if (debounceTimer.value) clearTimeout(debounceTimer.value);

  debounceTimer.value = setTimeout(() => {
    // Сохраняем только если мы не в процессе загрузки/смены чата
    if (chat.currentSessionId && lastLoadedDraftId.value === chat.currentSessionId) {
      chat.saveDraft(chat.currentSessionId, text.value, attachments.value);
      chat.updatePromptTokens(text.value, attachments.value);
    }
  }, 500); // Сохраняем спустя полсекунды после остановки ввода
}, { deep: true });

const onKeydown = (e: KeyboardEvent) => {
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
    e.preventDefault();
    handleSend();
  }
};

const handleGlobalKeyDown = (e: KeyboardEvent) => {
  const ignoreTags = ['INPUT', 'TEXTAREA', 'SELECT'];
  if (ignoreTags.includes(document.activeElement?.tagName || '')) return;
  if (e.ctrlKey || e.metaKey || e.altKey || e.key.length > 1) return;

  textareaRef.value?.focus();
};

onMounted(() => {
  window.addEventListener('keydown', handleGlobalKeyDown);
  window.addEventListener('dragenter', onDragEnter);
  window.addEventListener('dragleave', onDragLeave);
  window.addEventListener('dragover', onDragOver);
  window.addEventListener('drop', onDrop);
});

onUnmounted(() => {
  window.removeEventListener('keydown', handleGlobalKeyDown);
  window.removeEventListener('dragenter', onDragEnter);
  window.removeEventListener('dragleave', onDragLeave);
  window.removeEventListener('dragover', onDragOver);
  window.removeEventListener('drop', onDrop);
});
</script>

<template>
  <div class="input-container">

    <!-- Глобальный оверлей для перетягивания файлов -->
    <Teleport to="body">
      <Transition name="fade-overlay">
        <div v-if="isDragging" class="global-drag-overlay">
          <div class="drag-content">
            <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/>
            </svg>
            <h2>Drop files here to attach to chat</h2>
          </div>
        </div>
      </Transition>
    </Teleport>

    <!-- 1. Сетка вложений (черновики) -->
    <ChatAttachmentGrid
        :attachments="attachments"
        @remove="id => attachments = attachments.filter(a => a.id !== id)"
        @edit="f => {
          if (f.type === 'image') {
            editingImageFile = f; // Открываем редактор картинок
          } else {
            editingAttachmentId = f.id; // Открываем текстовый редактор
          }
        }"
        @view="f => fullScreenImage = f"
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
        @save-regenerate="handleSend"
    />

    <MessageMediaViewer
        :viewing-file="null"
        :full-screen-image="fullScreenImage"
        @close-file="() => {}"
        @close-image="fullScreenImage = null"
    />

    <!-- 5. Модальное окно редактирования ИЗОБРАЖЕНИЙ -->
    <ImageEditorModal
        :is-open="!!editingImageFile"
        :file="editingImageFile"
        @close="editingImageFile = null"
        @save="(updatedFile) => {
          // Ищем картинку в черновиках и заменяем content на новый base64
          const idx = attachments.findIndex(a => a.id === updatedFile.id);
          if (idx !== -1) {
            attachments[idx].content = updatedFile.content;
          }
          editingImageFile = null;
        }"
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

/* --- ОВЕРЛЕЙ DRAG & DROP --- */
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
  pointer-events: none; /* Чтобы события мыши не ломались на внутренних элементах */
}

.drag-content {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 16px;
  color: var(--accent-color);
  animation: bounce 2s infinite ease-in-out;
}

.drag-content h2 {
  font-size: 1.5rem;
  font-weight: 600;
  margin: 0;
  color: #fff;
  text-shadow: 0 2px 10px rgba(0,0,0,0.5);
}

@keyframes bounce {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-10px); }
}

.fade-overlay-enter-active, .fade-overlay-leave-active {
  transition: opacity 0.2s ease;
}
.fade-overlay-enter-from, .fade-overlay-leave-to {
  opacity: 0;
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
  color: var(--accent-color);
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