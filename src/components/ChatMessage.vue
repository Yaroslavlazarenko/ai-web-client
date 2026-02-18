<script setup lang="ts">
import { ref, nextTick, computed } from 'vue';
import 'highlight.js/styles/github-dark.css';

import { useChatStore } from '../stores/chat';
import type { Attachment, Message } from '../types/chat';

import FileEditorModal from './FileEditorModal.vue';
import FilePreview from './FilePreview.vue';
import {stripMarkdown} from "@/utils/textUtils"; // <--- ИМПОРТ НОВОГО КОМПОНЕНТА

const props = defineProps<{
  message: Message;
  dataMessageId: string;
}>();
const chat = useChatStore();

// --- Состояние сообщения ---
const isEditing = ref(false);
const editedText = ref(props.message.text);
const textareaRef = ref<HTMLTextAreaElement | null>(null);

// --- Состояние файлов ---
const viewingFile = ref<Attachment | null>(null); // Для просмотра (read-only) текстовых файлов
const fullScreenImage = ref<Attachment | null>(null); // Для полноэкранного просмотра изображений

const closeImage = () => {
  fullScreenImage.value = null;
};

const copyState = ref<0 | 1 | 2>(0);
let copyResetTimer: ReturnType<typeof setTimeout> | null = null;

// Состояние для редактирования конкретного файла
const editingFileId = ref<string | null>(null);
const currentEditingFile = computed(() =>
    props.message.attachments?.find(a => a.id === editingFileId.value)
);

// --- Функции управления файлами ---

const handleViewFile = (file: Attachment) => {
  if (file.type === 'image') {
    fullScreenImage.value = file;
  } else {
    viewingFile.value = file;
  }
}
const handleSmartCopy = async () => {
  // Сбрасываем таймер сброса, если кликнули быстро
  if (copyResetTimer) clearTimeout(copyResetTimer);

  try {
    if (copyState.value === 0 || copyState.value === 2) {
      // --- ПЕРВЫЙ КЛИК: КОПИРУЕМ ЧИСТЫЙ ТЕКСТ ---
      const cleanText = stripMarkdown(props.message.text);
      await navigator.clipboard.writeText(cleanText);

      // Переходим в состояние 1
      copyState.value = 1;
    } else {
      // --- ВТОРОЙ КЛИК: КОПИРУЕМ ОРИГИНАЛ (RAW) ---
      await navigator.clipboard.writeText(props.message.text);

      // Переходим в состояние 2
      copyState.value = 2;
    }

    // Запускаем таймер возврата в исходное состояние (3 секунды)
    copyResetTimer = setTimeout(() => {
      copyState.value = 0;
    }, 3000);

  } catch (err) {
    console.error('Copy failed:', err);
    copyState.value = 0;
  }
};

const handleSimpleSaveOnly = () => {
  const trimmed = editedText.value.trim();
  if (trimmed) {
    chat.editMessage(props.message.id, trimmed);
  }
  isEditing.value = false;
};

const handleSaveAndRegenerate = () => {
  const trimmed = editedText.value.trim();
  if (trimmed) {
    chat.editMessage(props.message.id, trimmed); // Сохраняем
    chat.retry(props.message.id);                // Запускаем генерацию (удалит старые ответы ниже)
    isEditing.value = false;
  }
};

const onEditKeydown = (e: KeyboardEvent) => {
  if (e.key === 'Enter') {
    if (e.altKey) {
      // Alt + Enter -> ПРОСТО СОХРАНИТЬ
      e.preventDefault();
      handleSimpleSaveOnly();
    } else if (e.ctrlKey || e.metaKey) {
      // Ctrl + Enter -> СОХРАНИТЬ И ПЕРЕГЕНЕРИРОВАТЬ
      e.preventDefault();
      handleSaveAndRegenerate();
    }
  } else if (e.key === 'Escape') {
    isEditing.value = false;
  }
};

// Открыть редактор (для текстовых файлов)
const openFileEditor = (file: Attachment) => {
  editingFileId.value = file.id;
};

// Сохранить изменения файла
const saveFileChanges = async () => {
  if (currentEditingFile.value) {
    await chat.updateAttachment(
        props.message.id,
        currentEditingFile.value.id,
        currentEditingFile.value.content
    );
  }
  editingFileId.value = null;
};

const saveFileAndRegenerate = async () => {
  // 1. Сначала сохраняем изменения в сторе
  if (currentEditingFile.value) {
    await chat.updateAttachment(
        props.message.id,
        currentEditingFile.value.id,
        currentEditingFile.value.content
    );

    // 2. Сразу запускаем перегенерацию для этого сообщения
    chat.retry(props.message.id);
  }
  editingFileId.value = null;
};

const removeFile = async (fileId: string) => {
  await chat.deleteAttachment(props.message.id, fileId);
};

const isCopied = ref(false);

const copyMessageText = async () => {
  try {
    await navigator.clipboard.writeText(props.message.text);
    isCopied.value = true;

    // Возвращаем иконку через 2 секунды
    setTimeout(() => {
      isCopied.value = false;
    }, 2000);
  } catch (err) {
    console.error('Failed to copy text: ', err);
  }
};

// --- Остальная логика сообщения ---
const showDeleteConfirm = ref(false);
let deleteTimeout: ReturnType<typeof setTimeout> | null = null;

const handleContentClick = (event: MouseEvent) => {
  const target = event.target as HTMLElement;

  // 1. Поиск кнопки копирования (для блоков кода и блоков LaTeX)
  const btn = target.closest('.copy-btn') as HTMLElement;
  if (btn) {
    const code = btn.getAttribute('data-clipboard-code');
    if (code) copyToClipboard(decodeURIComponent(code), btn);
    return;
  }

  // 2. Поиск строчной формулы
  const math = target.closest('.copyable-math') as HTMLElement;
  if (math) {
    const code = math.getAttribute('data-clipboard-code');
    if (code) copyToClipboard(decodeURIComponent(code), math, true);
  }
};

/**
 * Универсальная функция копирования
 * @param text - что копируем
 * @param el - элемент, на который нажали (для анимации)
 * @param isInline - флаг для выбора типа анимации
 */
const copyToClipboard = async (text: string, el: HTMLElement, isInline = false) => {
  try {
    await navigator.clipboard.writeText(text);

    if (isInline) {
      // Анимация для строчной формулы (подсветка зеленым)
      el.classList.add('math-copied-success');
      setTimeout(() => el.classList.remove('math-copied-success'), 1000);
    } else {
      // Логика для кнопки (как была)
      const originalText = el.innerText;
      el.innerText = 'Copied!';
      el.classList.add('copied');
      setTimeout(() => {
        el.innerText = originalText;
        el.classList.remove('copied');
      }, 2000);
    }
  } catch (err) {
    console.error('Failed to copy:', err);
  }
};

const fileCopied = ref(false);

const copyFileContent = async () => {
  if (!viewingFile.value) return;

  try {
    await navigator.clipboard.writeText(viewingFile.value.content);
    fileCopied.value = true;
    setTimeout(() => { fileCopied.value = false; }, 2000);
  } catch (err) {
    console.error('Failed to copy file content:', err);
  }
};

const adjustHeight = () => {
  if (!textareaRef.value) return;

  // Сбрасываем высоту, чтобы правильно вычислить scrollHeight
  textareaRef.value.style.height = 'auto';

  // Вычисляем нужную высоту
  const scrollHeight = textareaRef.value.scrollHeight;
  const maxHeight = window.innerHeight * 0.75; // 75% от высоты экрана

  // Устанавливаем высоту: либо по контенту, либо по максимуму
  textareaRef.value.style.height = Math.min(scrollHeight, maxHeight) + 'px';
};

const startEditing = async () => {
  if (chat.isGenerating) return;
  isEditing.value = true;
  editedText.value = props.message.text;

  // 1. Ждем, пока Vue отобразит textarea
  await nextTick();

  if (textareaRef.value) {
    // 2. Сначала подстраиваем высоту (textarea раздувается до нужного размера)
    adjustHeight();
    textareaRef.value.focus();

    // 3. Ждем микро-паузу, чтобы браузер зафиксировал новую высоту элемента в лейауте
    await nextTick();

    // 4. Находим элемент сообщения
    const messageEl = document.querySelector(`[data-message-id="${props.message.id}"]`) as HTMLElement;

    if (messageEl) {
      // Используем нативный метод с учетом того, что у нас есть scroll-margin-top в CSS
      messageEl.scrollIntoView({
        behavior: 'smooth',
        block: 'start'
      });
    }
  }
};

const submitEdit = () => {
  const trimmed = editedText.value.trim();
  if (trimmed && trimmed !== props.message.text) {
    chat.editMessage(props.message.id, trimmed);
  }
  isEditing.value = false;
};

const handleDelete = () => {
  if (!showDeleteConfirm.value) {
    showDeleteConfirm.value = true;
    if (deleteTimeout) clearTimeout(deleteTimeout);
    deleteTimeout = setTimeout(() => { showDeleteConfirm.value = false; }, 3000);
  } else {
    if (deleteTimeout) clearTimeout(deleteTimeout);
    chat.deleteMessage(props.message.id);
    showDeleteConfirm.value = false;
  }
};
</script>

<template>
  <div
      class="message-wrapper"
      :class="[message.role, { 'is-editing': isEditing }]"
      :data-message-id="dataMessageId"
  >
    <div class="message-content" @click="handleContentClick">

      <!-- Аватар -->
      <div class="avatar-container">
        <div class="avatar" :class="message.role">
          <svg v-if="message.role === 'user'" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle>
          </svg>
          <svg v-else-if="message.role === 'model'" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"></path>
          </svg>
          <span v-else>⚠️</span>
        </div>
      </div>

      <div class="text-block">
        <div class="header-row">
          <span class="role-name">
            {{ message.role === 'user' ? 'You' : 'Gemini' }}
          </span>
        </div>

        <!-- Кнопки действий сообщения -->
        <div class="sticky-actions-container">
          <div class="action-buttons">
            <button
                v-if="isEditing"
                class="action-btn save-check-btn"
                @click="handleSimpleSaveOnly"
                title="Save only (Alt + Enter)"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#4caf50" stroke-width="3">
                <polyline points="20 6 9 17 4 12"></polyline>
              </svg>
            </button>
            <template v-if="!isEditing">
              <button
                  class="action-btn copy-smart-btn"
                  :class="{
      'copied-clean': copyState === 1,
      'copied-raw': copyState === 2
    }"
                  @click="handleSmartCopy"
                  :title="copyState === 1 ? 'Text copied! Click again for Markdown' : (copyState === 2 ? 'Markdown copied!' : 'Copy text')"
              >
                <!-- Иконка 0: Обычная (Копировать) -->
                <svg v-if="copyState === 0" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
                  <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
                </svg>

                <!-- Иконка 1: Текст (Буква T или галочка) -->
                <div v-else-if="copyState === 1" class="state-icon">
                  <span class="txt-label">TXT</span>
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3">
                    <polyline points="20 6 9 17 4 12"></polyline>
                  </svg>
                </div>

                <!-- Иконка 2: Markdown (Код или двойная галочка) -->
                <div v-else class="state-icon">
                  <span class="txt-label">MD</span>
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3">
                    <path d="M18 6L7 17l-5-5"></path>
                    <path d="M22 10l-7.5 7.5L13 16"></path> <!-- Двойная галочка -->
                  </svg>
                </div>
              </button>
              <button class="action-btn" @click="startEditing" :disabled="chat.isGenerating" title="Edit Message Text">
                <svg width="14" height="14" viewBox="0 0 24 24"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
              </button>
              <button
                  class="action-btn"
                  @click="chat.retry(message.id)"
                  :disabled="chat.isGenerating"
                  :class="{ 'is-busy': chat.isGenerating }"
                  title="Regenerate"
              >
                <svg width="14" height="14" viewBox="0 0 24 24"><path d="M23 4v6h-6"></path><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path></svg>
              </button>
              <button class="action-btn delete-btn" :class="{ 'confirm-state': showDeleteConfirm }" @click="handleDelete" :disabled="chat.isGenerating">
                <svg v-if="!showDeleteConfirm" width="14" height="14" viewBox="0 0 24 24"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
                <svg v-else width="14" height="14" viewBox="0 0 24 24"><path d="M20 6L9 17l-5-5" stroke="currentColor" stroke-width="2" fill="none"/></svg>
              </button>
            </template>
          </div>
        </div>

        <!-- Контент сообщения (Текст) -->
        <div v-if="isEditing" class="edit-container">
          <textarea
              v-model="editedText"
              ref="textareaRef"
              class="edit-textarea"
              @input="adjustHeight"
              @keydown="onEditKeydown"
          ></textarea>
        </div>

        <div v-else>
          <div v-if="message.thoughtHtml" class="thought-block">
            <details>
              <summary>Reasoning Process</summary>
              <!-- Добавляем класс markdown-body и v-html -->
              <div class="thought-content markdown-body" v-html="message.thoughtHtml"></div>
            </details>
          </div>
          <div v-if="message.role === 'model'" class="markdown-body" v-html="message.html"></div>
          <div v-else class="user-text">{{ message.text }}</div>

          <!-- СПИСОК ВЛОЖЕНИЙ: ИСПОЛЬЗУЕМ НОВЫЙ КОМПОНЕНТ -->
          <div v-if="message.attachments && message.attachments.length > 0" class="attachments-list">
            <FilePreview
                v-for="file in message.attachments"
                :key="file.id"
                :file="file"
                mode="message"
                @view="handleViewFile"
                @edit="openFileEditor"
                @remove="removeFile"
            />
          </div>
        </div>
      </div>
    </div>
  </div>

  <!-- МОДАЛКА РЕДАКТИРОВАНИЯ ФАЙЛА -->
  <FileEditorModal
      v-if="currentEditingFile"
      v-model="currentEditingFile.content"
      :title="currentEditingFile.name"
      :is-open="!!editingFileId"
      @close="editingFileId = null"
      @save="saveFileChanges"
      @save-regenerate="saveFileAndRegenerate"
  />

  <!-- Модалка просмотра текстовых файлов (Read-only) -->
  <Teleport to="body">
    <Transition name="fade">
      <div v-if="viewingFile" class="file-modal-overlay" @click="viewingFile = null">
        <div class="file-modal-content" @click.stop>

          <header class="modal-header">
            <div class="modal-title-box">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>
              </svg>
              <h3>{{ viewingFile.name }} (Read-only)</h3>
            </div>

            <div class="modal-actions">
              <!-- НОВАЯ КНОПКА КОПИРОВАНИЯ -->
              <button
                  class="copy-file-btn"
                  :class="{ 'copied': fileCopied }"
                  @click="copyFileContent"
              >
                <svg v-if="!fileCopied" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
                  <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
                </svg>
                <span v-else>Copied!</span>
              </button>

              <!-- Кнопка закрытия -->
              <button class="close-modal-btn" @click="viewingFile = null">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
                </svg>
              </button>
            </div>
          </header>

          <div class="modal-body">
            <pre><code>{{ viewingFile.content }}</code></pre>
          </div>

        </div>
      </div>
    </Transition>
  </Teleport>

  <!-- Лайтбокс для картинок -->
  <Teleport to="body">
    <Transition name="fade">
      <div v-if="fullScreenImage" class="image-lightbox" @click="closeImage">
        <button class="lightbox-close" @click="closeImage">✕</button>
        <img :src="`data:${fullScreenImage.mimeType};base64,${fullScreenImage.content}`" @click.stop />
        <div class="lightbox-caption">{{ fullScreenImage.name }}</div>
      </div>
    </Transition>
  </Teleport>
</template>


<style scoped>
/* УБРАНЫ ДУБЛИРУЮЩИЕСЯ СТИЛИ ВЛОЖЕНИЙ (.message-file-card, .f-btns и т.д.) */

.attachments-list {
  display: flex;
  flex-direction: column; /* В сообщениях файлы идут списком, в инпуте - сеткой (контролируется родителем) */
  gap: 8px;
  margin-top: 14px;
}

.action-btn.copied-success {
  border-color: rgba(76, 175, 80, 0.4);
  background: rgba(76, 175, 80, 0.1);
}

.copy-smart-btn {
  min-width: 32px; /* Фиксируем ширину, чтобы не прыгало при смене иконки */
}

/* Состояние 1: Скопирован ТЕКСТ (Зеленоватый) */
.copy-smart-btn.copied-clean {
  background: rgba(76, 175, 80, 0.15);
  border-color: rgba(76, 175, 80, 0.5);
  color: #81c784; /* Светло-зеленый */
}

/* Состояние 2: Скопирован MARKDOWN (Синеватый или Фиолетовый) */
.copy-smart-btn.copied-raw {
  background: rgba(123, 31, 162, 0.15);
  border-color: rgba(123, 31, 162, 0.5);
  color: #ce93d8; /* Светло-фиолетовый */
}

/* Контейнер для иконки с текстом (TXT / MD) */
.state-icon {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 0.7rem;
  font-weight: 700;
}

.txt-label {
  font-family: monospace;
  font-size: 0.65rem;
  opacity: 0.8;
}

/* Анимация появления иконок */
.copy-smart-btn svg, .state-icon {
  animation: popIn 0.2s cubic-bezier(0.175, 0.885, 0.32, 1.275);
}

@keyframes popIn {
  from { transform: scale(0.5); opacity: 0; }
  to { transform: scale(1); opacity: 1; }
}

/* Анимация появления иконки галочки */
.action-btn svg {
  transition: transform 0.2s cubic-bezier(0.175, 0.885, 0.32, 1.275);
}

:deep(.copyable-math) {
  cursor: pointer;
  display: inline-block;
  padding: 0 4px;
  border-radius: 4px;
  transition: all 0.2s ease;
  border: 1px solid transparent;
}

/* Эффект при наведении */
:deep(.copyable-math:hover) {
  background: rgba(79, 172, 254, 0.1);
  border-color: rgba(79, 172, 254, 0.3);
}

/* Эффект при успешном копировании */
:deep(.math-copied-success) {
  background: rgba(76, 175, 80, 0.2) !important;
  border-color: rgba(76, 175, 80, 0.5) !important;
}

/* Чтобы KaTeX внутри не перехватывал события мыши слишком агрессивно */
:deep(.copyable-math *) {
  pointer-events: none;
}

.action-btn:active svg {
  transform: scale(0.8);
}

.message-wrapper.is-editing .action-buttons {
  opacity: 1;
}

.modal-actions {
  display: flex;
  align-items: center;
  gap: 12px;
}

/* Кнопка копирования */
.copy-file-btn {
  background: transparent;
  border: 1px solid #444;
  color: #ccc;
  border-radius: 6px;
  padding: 6px 12px;
  font-size: 0.8rem;
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 6px;
  transition: all 0.2s;
}

.copy-file-btn:hover {
  background: #2a2a2a;
  border-color: #666;
  color: #fff;
}

.copy-file-btn.copied {
  border-color: #4caf50;
  color: #4caf50;
  background: rgba(76, 175, 80, 0.1);
}

/* Стиль кнопки-галочки */
.save-check-btn {
  border-color: rgba(76, 175, 80, 0.4) !important;
  background: rgba(76, 175, 80, 0.1) !important;
}

.save-check-btn:hover {
  background: rgba(76, 175, 80, 0.2) !important;
  border-color: #4caf50 !important;
  color: #4caf50 !important;
}

.action-btn.is-busy {
  /* Это КЛЮЧЕВОЙ момент: браузер перестает реагировать на клики по этой кнопке
     мгновенно, как только класс применится, не дожидаясь обработки логики */
  pointer-events: none;
  opacity: 0.5;
  cursor: not-allowed;
}

.thought-block {
  margin-bottom: 16px;
  background: rgba(255, 255, 255, 0.02);
  border-left: 3px solid #333;
  border-radius: 8px;
  overflow: hidden;
}

.thought-block summary {
  padding: 10px 16px;
  color: #666;
  cursor: pointer;
  font-size: 0.85rem;
  font-weight: 600;
  user-select: none;
  transition: color 0.2s;
}

.thought-block summary:hover {
  color: #888;
}

.thought-content {
  padding: 4px 16px 16px;
  /* Уменьшаем яркость Markdown внутри мыслей */
  opacity: 0.8;
}

/* Уменьшаем шрифты в Markdown внутри мыслей, чтобы визуально отделить от ответа */
:deep(.thought-content.markdown-body) {
  font-size: 0.9rem;
  line-height: 1.5;
}

:deep(.thought-content.markdown-body pre) {
  background: #0a0a0a;
}

/* Лайтбокс (Full Screen) */
.image-lightbox {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.95);
  z-index: 100000;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 40px;
}

.image-lightbox img {
  max-width: 95vw;
  max-height: 85vh;
  object-fit: contain;
  border-radius: 4px;
  box-shadow: 0 0 40px rgba(0,0,0,0.5);
}

.lightbox-close {
  position: absolute;
  top: 20px;
  right: 20px;
  background: none;
  border: none;
  color: white;
  font-size: 30px;
  cursor: pointer;
  opacity: 0.7;
  transition: opacity 0.2s;
}

.lightbox-close:hover { opacity: 1; }

.lightbox-caption {
  margin-top: 20px;
  color: #ccc;
  font-size: 0.9rem;
}

/* Анимация */
.fade-enter-active, .fade-leave-active {
  transition: opacity 0.3s ease;
}
.fade-enter-from, .fade-leave-to {
  opacity: 0;
}

/* --- ОБЩАЯ СТРУКТУРА СООБЩЕНИЯ --- */
.message-wrapper {
  width: 100%;
  display: flex;
  justify-content: center;
  padding: 24px 0;
  border-bottom: 1px solid rgba(255, 255, 255, 0.03);
  transition: background-color 0.3s;
  scroll-margin-top: 60px;
}

.message-wrapper.user {
  background: rgba(255, 255, 255, 0.02);
}

.message-wrapper.error {
  background: rgba(255, 82, 82, 0.05);
}

:deep(.message-wrapper) {
  /* 60px (высота шапки) + 0-10px для небольшого эстетического зазора */
  scroll-margin-top: 60px;
}

.message-content {
  width: 100%;
  max-width: 800px;
  display: flex;
  gap: 20px;
  padding: 0 20px;
  position: relative;
}

/* --- АВАТАРЫ --- */
.avatar-container {
  flex-shrink: 0;
}

.avatar {
  width: 32px;
  height: 32px;
  border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  position: sticky;
  top: 10px;
  background: #333;
  color: #aaa;
}

.avatar.user {
  background: #4facfe;
  color: white;
}

.avatar.model {
  background: #2f2f2f;
  color: #4facfe;
  border: 1px solid #444;
}

/* --- ТЕКСТОВЫЙ БЛОК --- */
.text-block {
  flex: 1;
  min-width: 0;
  position: relative;
}

.header-row {
  margin-bottom: 8px;
}

.role-name {
  font-weight: 700;
  font-size: 0.85rem;
  color: #fff;
  letter-spacing: 0.5px;
  text-transform: capitalize;
}

.user-text {
  line-height: 1.6;
  color: #e0e0e0;
  white-space: pre-wrap;
  font-size: 1rem;
  word-break: break-word;
  overflow-wrap: anywhere;
}

/* --- КНОПКИ ДЕЙСТВИЙ (ПРИ НАВЕДЕНИИ) --- */
.sticky-actions-container {
  position: absolute;
  top: 0;
  right: 0;
  height: 100%;
  pointer-events: none;
  z-index: 5;
}

.action-buttons {
  position: sticky;
  top: -4px;
  display: flex;
  gap: 6px;
  padding: 0 0 8px 20px;
  opacity: 0;
  transition: opacity 0.2s ease;
  pointer-events: auto;
}

.message-wrapper:hover .action-buttons {
  opacity: 1;
}

.action-btn {
  background: #2a2a2a;
  border: 1px solid #444;
  color: #aaa;
  padding: 6px;
  border-radius: 6px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.2s;
}

.action-btn svg {
  stroke: currentColor;
  fill: none;
  display: block;
}

.action-btn:hover:not(:disabled) {
  color: #fff;
  border-color: #666;
  background: #333;
}

.action-btn.delete-btn:hover {
  color: #ff6b6b;
  border-color: #ff6b6b;
}

.action-btn.confirm-state {
  background: #442222;
  color: #ff6b6b;
  border-color: #ff6b6b;
}

/* --- РЕЖИМ РЕДАКТИРОВАНИЯ --- */
.edit-container {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: 8px;
}

.edit-textarea {
  width: 100%;
  min-height: 80px;      /* Минимальная высота для коротких сообщений */
  max-height: 50vh;      /* Ограничение в 75% высоты экрана */

  background: #1a1a1a;
  border: 1px solid #444;
  color: #fff;
  padding: 14px;
  border-radius: 12px;
  font-family: 'Fira Code', monospace;
  font-size: 1rem;
  line-height: 1.6;
  outline: none;
  resize: none;          /* Отключаем ручной ресайз, так как он теперь авто */
  overflow-y: auto;      /* Появляется скролл, если текст > 75vh */
  transition: border-color 0.2s;
  display: block;
}

.edit-textarea:focus {
  border-color: #4facfe;
  box-shadow: 0 0 0 3px rgba(79, 172, 254, 0.1);
}

/* Улучшаем контейнер кнопок, чтобы они всегда были под рукой */
.edit-actions {
  display: flex;
  gap: 12px;
  margin-top: 12px;
  padding-bottom: 20px; /* Отступ снизу для удобства */
}

.save-btn {
  background: #4facfe;
  color: white;
  border: none;
  padding: 6px 16px;
  border-radius: 6px;
  font-weight: 600;
  cursor: pointer;
}

.cancel-btn {
  background: transparent;
  color: #888;
  border: 1px solid #444;
  padding: 6px 16px;
  border-radius: 6px;
  cursor: pointer;
}

/* --- MARKDOWN --- */
.markdown-body {
  font-size: 1rem;
  line-height: 1.7;
  color: #d1d1d1;
}

:deep(.markdown-body > *:first-child) { margin-top: 0; }
:deep(.markdown-body p) { margin-bottom: 1em; }
:deep(.markdown-body h1), :deep(.markdown-body h2) {
  margin: 1.5em 0 0.8em;
  color: #fff;
}

:deep(.markdown-body code:not(pre code)) {
  background: rgba(255, 255, 255, 0.1);
  padding: 2px 5px;
  border-radius: 4px;
  font-family: 'Fira Code', monospace;
  font-size: 0.9em;
}

/* Блоки кода */
:deep(.code-wrapper) {
  position: relative;
  background: #0d1117;
  border: 1px solid #30363d;
  border-radius: 12px;
  margin: 16px 0;
  display: flex;
  flex-direction: column;
  /* Важно: overflow: hidden может ломать sticky в некоторых ситуациях,
     но здесь это нужно для скругления углов. Sticky будет работать внутри ChatWindow. */
  overflow: clip;
}

:deep(.code-wrapper pre) {
  margin: 0;
  padding: 16px;
  overflow-x: auto;
  white-space: pre;
  word-wrap: normal;
  font-family: 'Fira Code', 'Cascadia Code', monospace;
  font-size: 0.9rem;
  line-height: 1.5;
}

:deep(.code-wrapper pre::-webkit-scrollbar) {
  height: 8px; /* Высота горизонтального скролла */
}

:deep(.code-wrapper pre::-webkit-scrollbar-track) {
  background: #0d1117;
}

:deep(.code-wrapper pre::-webkit-scrollbar-thumb) {
  background: #30363d;
  border-radius: 10px;
  border: 2px solid #0d1117; /* Эффект отступа */
}

:deep(.code-wrapper pre::-webkit-scrollbar-thumb:hover) {
  background: #444;
}

/* Фикс для Firefox */
:deep(.code-wrapper pre) {
  scrollbar-width: thin;
  scrollbar-color: #30363d #0d1117;
}

:deep(.code-header) {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  gap: 12px;

  background: #161b22;
  padding: 8px 16px;
  border-bottom: 1px solid #30363d;

  /* --- STICKY MAGIC --- */
  position: sticky;

  top: -20px;

  z-index: 4;
}

:deep(.code-lang) {
  font-size: 0.75rem;
  color: #8b949e;
  font-family: monospace;
  font-weight: 600;
  text-transform: uppercase;
}

:deep(.copy-btn) {
  background: transparent;
  border: 1px solid #30363d;
  color: #c9d1d9;
  padding: 2px 8px; /* Чуть компактнее */
  border-radius: 6px;
  font-size: 0.7rem;
  cursor: pointer;
  transition: all 0.2s;

  /* Гарантируем, что кнопка не сплющится */
  flex-shrink: 0;
}

:deep(.copy-btn:hover) {
  background: #21262d;
  border-color: #8b949e;
  color: #fff;
}

:deep(.copy-btn.copied) {
  border-color: #3fb950;
  color: #3fb950;
}

/* --- МОДАЛЬНОЕ ОКНО ПРОСМОТРА --- */
.file-modal-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.85);
  backdrop-filter: blur(8px);
  z-index: 99999;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 40px;
}

.file-modal-content {
  background: #1e1e1e;
  width: 100%;
  max-width: 1000px;
  max-height: 85vh;
  border-radius: 20px;
  border: 1px solid #333;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  box-shadow: 0 30px 60px rgba(0, 0, 0, 0.6);
}

.modal-header {
  padding: 16px 24px;
  background: #252525;
  border-bottom: 1px solid #333;
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.modal-title-box {
  display: flex;
  align-items: center;
  gap: 12px;
}

.modal-title-box h3 {
  margin: 0;
  font-size: 1rem;
  color: #fff;
  font-weight: 600;
}

.close-modal-btn {
  background: transparent;
  border: none;
  color: #666;
  cursor: pointer;
  padding: 8px;
  border-radius: 50%;
  display: flex;
  margin-left: 0;
}

.close-modal-btn:hover {
  background: rgba(255, 255, 255, 0.05);
  color: #fff;
}

.modal-body {
  padding: 32px;
  overflow-y: auto;
  background: #171717;
}

.modal-body pre {
  margin: 0;
  color: #d1d1d1;
  font-family: 'Fira Code', 'Consolas', monospace;
  font-size: 0.95rem;
  line-height: 1.7;
  white-space: pre-wrap;
}

:deep(.math-content) {
  padding: 20px;
  background: #1e1e1e; /* Чуть светлее, чем фон code-block, или такой же */
  overflow-x: auto;
  text-align: center; /* Центрируем формулу */
  color: #eee;
}

/* Настройки скролла для длинных формул */
:deep(.math-content::-webkit-scrollbar) {
  height: 6px;
}
:deep(.math-content::-webkit-scrollbar-thumb) {
  background: #444;
  border-radius: 4px;
}

/* Строчные формулы (внутри текста) */
:deep(.katex) {
  font-size: 1.1em; /* Чуть крупнее для читаемости */
}

/* Блочные формулы, сгенерированные katex, убираем лишние отступы, так как у нас есть паддинг обертки */
:deep(.katex-display) {
  margin: 0;
}

/* Анимации появления модалки */
.fade-enter-active, .fade-leave-active { transition: opacity 0.25s ease; }
.fade-enter-from, .fade-leave-to { opacity: 0; }

/* Скроллбары */
.modal-body::-webkit-scrollbar { width: 8px; }
.modal-body::-webkit-scrollbar-track { background: transparent; }
.modal-body::-webkit-scrollbar-thumb { background: #333; border-radius: 10px; }
</style>