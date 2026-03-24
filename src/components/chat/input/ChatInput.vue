<!-- src/components/chat/input/ChatInput.vue -->
<script setup lang="ts">
import { ref, computed, nextTick, onMounted, onUnmounted } from 'vue';
import { useChatStore } from '../../../stores/chat';
import type { Attachment } from '../../../types/chat';
import { useAudioRecorder } from '../../../composables/input/useAudioRecorder';

// --- ИКОНКИ ---
import { FileUp } from 'lucide-vue-next';

// --- COMPOSABLES ---
import { useFileHandlers } from '../../../composables/useFileHandlers';
import { useAttachmentManager } from '../../../composables/input/useAttachmentManager';
import { useDraftSystem } from '../../../composables/input/useDraftSystem';

// --- КОМПОНЕНТЫ ---
import FileEditorModal from '../../modals/FileEditorModal.vue';
import ChatAttachmentGrid from './ChatAttachmentGrid.vue';
import ChatInputActions from './ChatInputActions.vue';
import ImageEditorModal from '../../modals/ImageEditorModal.vue';
import MessageMediaViewer from '../../modals/MessageMediaViewer.vue';
import YoutubeSubtitlesModal from '../../modals/YoutubeSubtitlesModal.vue';
import AttachLinkModal from '../../modals/AttachLinkModal.vue'; // <--- ДОБАВЛЕНО: Модалка ссылок

const chat = useChatStore();

// --- UI REFS ---
const fileInputRef = ref<HTMLInputElement | null>(null);
const textareaRef = ref<HTMLTextAreaElement | null>(null);
const measurerRef = ref<HTMLTextAreaElement | null>(null); // Невидимый измеритель

// --- MODAL STATES ---
const isYoutubeModalOpen = ref(false);
const isLinkModalOpen = ref(false); // <--- ДОБАВЛЕНО: Стейт модалки ссылок
const editingAttachmentId = ref<string | null>(null);
const fullScreenImage = ref<Attachment | null>(null);
const editingImageFile = ref<Attachment | null>(null);
const viewingFile = ref<Attachment | null>(null);

// --- 1. ATTACHMENT LOGIC ---
const {
  attachments,
  addFiles,
  addTextAsFile,
  addLinkAsAttachment, // <--- ДОБАВЛЕНО: Функция добавления ссылки
  removeAttachment,
  updateAttachmentContent,
  clearAttachments
} = useAttachmentManager();

// --- 2. TEXT & TEXTAREA UI LOGIC (МОНОЛИТНАЯ АНИМАЦИЯ) ---
let scrollLockId: number | null = null;
let scrollUnlockTimer: ReturnType<typeof setTimeout> | null = null;

const adjustHeight = () => {
  const el = textareaRef.value;
  const measurer = measurerRef.value;
  if (!el || !measurer) return;

  // 1. Синхронно копируем текст в измеритель и узнаем точную высоту
  measurer.value = el.value;
  const contentHeight = measurer.scrollHeight;
  // 36px - это базовая высота (24px line-height + 12px padding)
  const targetHeight = Math.min(Math.max(contentHeight, 36), 200);
  const currentHeight = el.offsetHeight || 36;

  // Если высота не изменилась, просто поправляем скролл
  if (Math.abs(currentHeight - targetHeight) <= 1) {
    if (targetHeight < 200) el.scrollTop = 0;
    el.style.overflowY = contentHeight > 200 ? 'auto' : 'hidden';
    return;
  }

  // --- ФИКС АНИМАЦИИ ПЕРВОГО ENTER ---
  // Если inline-стиль высоты еще не задан, задаем его как стартовую точку
  if (!el.style.height) {
    el.style.height = `${currentHeight}px`;
  }

  // 2. Задаем параметры анимации
  el.style.transition = 'height 0.5s cubic-bezier(0.4, 1.8, 0.2, 1)';

  // Принудительный reflow (flush). Это заставляет браузер применить
  // стартовую высоту и transition ДО того, как мы назначим targetHeight
  void el.offsetHeight;

  // 3. Запускаем плавную пружинистую анимацию самого поля к целевой высоте
  el.style.height = `${targetHeight}px`;
  el.style.overflowY = 'hidden';

  // 4. Блокируем нативный прыжок скролла браузера 60 раз в секунду
  if (scrollLockId) cancelAnimationFrame(scrollLockId);
  if (scrollUnlockTimer) clearTimeout(scrollUnlockTimer);

  const lockScroll = () => {
    if (el && targetHeight < 200) {
      el.scrollTop = 0;
      scrollLockId = requestAnimationFrame(lockScroll);
    }
  };
  lockScroll();

  // 5. Снимаем блокировку после завершения анимации
  scrollUnlockTimer = setTimeout(() => {
    if (scrollLockId) cancelAnimationFrame(scrollLockId);
    if (el) {
      el.scrollTop = 0;
      el.style.overflowY = contentHeight > 200 ? 'auto' : 'hidden';
    }
  }, 360);
};

// --- 3. DRAFT SYSTEM (Syncs text & attachments with Store) ---
const { text, clearDraft } = useDraftSystem(attachments, () => nextTick(adjustHeight));

// --- 4. GLOBAL EVENT HANDLERS (Paste & Drop) ---
const { isDragging, handlePaste } = useFileHandlers({
  onFilesReceived: addFiles,
  onTextPasted: addTextAsFile,
  pasteThreshold: 1000
});

// --- 5. AUDIO RECORDER (REALTIME С УМНЫМ КУРСОРОМ) ---

// Вспомогательная функция для вставки текста по курсору
const insertTextAtCursor = (textToInsert: string) => {
  const el = textareaRef.value;
  if (!el) {
    // Резервный вариант, если DOM-элемента нет
    text.value += textToInsert;
    return;
  }

  // Берем текущую позицию курсора
  const start = el.selectionStart;
  const end = el.selectionEnd;

  // Разрезаем строку на ДО курсора и ПОСЛЕ курсора, вставляем текст между ними
  text.value = text.value.substring(0, start) + textToInsert + text.value.substring(end);

  // Вычисляем новую позицию курсора (сдвигаем его вправо на длину вставленного текста)
  const newPos = start + textToInsert.length;

  // Ждем обновления DOM и принудительно ставим курсор на новое место
  nextTick(() => {
    el.selectionStart = newPos;
    el.selectionEnd = newPos;
    adjustHeight();
  });
};

const { isRecording, isTranscribing, startRecording, stopRecording } = useAudioRecorder((deltaText) => {
  insertTextAtCursor(deltaText);
});

const handleToggleMic = async () => {
  if (isRecording.value) {
    stopRecording();
  } else {
    // Проверяем, нужен ли пробел перед началом записи
    const el = textareaRef.value;
    if (el && text.value.length > 0) {
      const start = el.selectionStart;
      if (start > 0) {
        // Смотрим на символ прямо перед курсором
        const prevChar = text.value[start - 1];
        if (prevChar !== ' ' && prevChar !== '\n') {
          insertTextAtCursor(' ');
        }
      }
    } else if (text.value && !text.value.endsWith(' ') && !text.value.endsWith('\n')) {
      text.value += ' ';
    }

    await startRecording();
  }

  // Возвращаем фокус в поле ввода, чтобы было видно мигающий курсор
  nextTick(() => textareaRef.value?.focus());
};

const handleYoutubeAttach = (data: { text: string, filename: string }) => {
  addTextAsFile(data.text, data.filename);
  isYoutubeModalOpen.value = false;
  nextTick(() => textareaRef.value?.focus());
};

// --- ДОБАВЛЕНО: Обработчик прикрепления облачной ссылки ---
const handleLinkAttach = (data: { url: string, mimeType: string }) => {
  addLinkAsAttachment(data.url, data.mimeType);
  isLinkModalOpen.value = false;
  nextTick(() => textareaRef.value?.focus());
};

// --- COMPUTED ---
const canSend = computed(() => text.value.trim().length > 0 || attachments.value.length > 0);

const currentEditingDraft = computed(() =>
    attachments.value.find(a => a.id === editingAttachmentId.value)
);

// --- ACTIONS ---
const triggerFileInput = () => fileInputRef.value?.click();

const handleFileUpload = async (e: Event) => {
  const files = (e.target as HTMLInputElement).files;
  if (files) await addFiles(files);
  if (fileInputRef.value) fileInputRef.value.value = '';
};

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

const handleSend = () => {
  if (!canSend.value || chat.isGenerating) return;

  chat.sendMessage(text.value.trim(), [...attachments.value]);
  clearDraft();

  if (textareaRef.value) {
    textareaRef.value.blur();
  }
  nextTick(adjustHeight);
};

const isFocusInOtherInput = () => {
  const active = document.activeElement as HTMLElement;
  if (!active) return false;

  if (['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(active.tagName)) {
    return active !== textareaRef.value;
  }

  if (active.isContentEditable) {
    return true;
  }

  return false;
};

const handleGlobalKeydown = (e: KeyboardEvent) => {
  if (isFocusInOtherInput()) return;

  if (e.key === 'Enter') {
    const isMac = /Mac|iPod|iPhone|iPad/.test(navigator.platform) || /Mac OS X/.test(navigator.userAgent);

    const isValidModifier = isMac
        ? e.metaKey && !e.ctrlKey
        : e.ctrlKey && !e.metaKey;

    if (isValidModifier) {
      e.preventDefault();
      handleSend();
      return;
    }
  }

  if ((e.key.length === 1 || e.key === 'Backspace') && !e.ctrlKey && !e.metaKey && !e.altKey) {
    if (document.activeElement !== textareaRef.value) {
      textareaRef.value?.focus();
    }
  }
};

const handleGlobalPaste = (e: ClipboardEvent) => {
  if (isFocusInOtherInput()) return;
  handlePaste(e);
  nextTick(() => textareaRef.value?.focus());
};

onMounted(() => {
  window.addEventListener('keydown', handleGlobalKeydown);
  window.addEventListener('paste', handleGlobalPaste);
});

onUnmounted(() => {
  window.removeEventListener('keydown', handleGlobalKeydown);
  window.removeEventListener('paste', handleGlobalPaste);
});
</script>

<template>
  <div class="input-container">

    <!-- Global Drag Overlay -->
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

    <!-- Attachment Grid -->
    <ChatAttachmentGrid
        :attachments="attachments"
        @remove="removeAttachment"
        @edit="f => f.type === 'image' ? editingImageFile = f : editingAttachmentId = f.id"
        @view="f => f.type === 'image' ? fullScreenImage = f : viewingFile = f"
        @expand="expandAttachment"
    />

    <!-- Input Area Wrapper -->
    <div class="chat-input-wrapper">
      <div class="input-box">
        <input
            type="file"
            ref="fileInputRef"
            style="display: none"
            multiple
            accept="image/*,text/plain,.ts,.js,.vue,.py,.md,.pdf,application/pdf,.doc,.docx,.csv,.xlsx,.xlsm,.xlsb,.xls,.ods,.epub,.pptx"
            @change="handleFileUpload"
        />

        <!-- НЕВИДИМЫЙ ИЗМЕРИТЕЛЬ -->
        <textarea
            class="measurer"
            ref="measurerRef"
            rows="1"
            tabindex="-1"
            aria-hidden="true"
        ></textarea>

        <!-- РЕАЛЬНОЕ ПОЛЕ -->
        <textarea
            class="real-input"
            ref="textareaRef"
            v-model="text"
            placeholder="Message Gemini..."
            rows="1"
            @input="adjustHeight"
        ></textarea>
      </div>

      <!-- Панель кнопок -->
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
          @youtube="isYoutubeModalOpen = true"
          @link="isLinkModalOpen = true"
          @toggle-mic="handleToggleMic"
      />
    </div>

    <!-- Modals -->
    <FileEditorModal
        v-if="currentEditingDraft"
        :model-value="currentEditingDraft.content"
        @update:model-value="(val) => updateAttachmentContent(currentEditingDraft!.id, val)"
        :title="currentEditingDraft.name"
        :is-open="!!editingAttachmentId"
        @close="editingAttachmentId = null"
        @save-regenerate="handleSend"
    />

    <MessageMediaViewer
        :viewing-file="viewingFile"
        :full-screen-image="fullScreenImage"
        @close-file="viewingFile = null"
        @close-image="fullScreenImage = null"
    />

    <ImageEditorModal
        :is-open="!!editingImageFile"
        :file="editingImageFile"
        @close="editingImageFile = null"
        @save="(updatedFile) => {
         updateAttachmentContent(updatedFile.id, updatedFile.content);
         editingImageFile = null;
      }"
    />

    <!-- ДОБАВЛЕНО: Модалка для ссылок -->
    <AttachLinkModal
        :is-open="isLinkModalOpen"
        @close="isLinkModalOpen = false"
        @attach-link="(data) => { addLinkAsAttachment(data.url, data.mimeType); isLinkModalOpen = false; }"
        @attach-text="(data) => { addTextAsFile(data.text, data.filename); isLinkModalOpen = false; }"
    />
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