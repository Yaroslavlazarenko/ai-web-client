<script setup lang="ts">
import {ref, nextTick, computed} from 'vue';
import 'highlight.js/styles/github-dark.css'; // Убедитесь, что стили для подсветки кода импортированы

import { useChatStore } from '../stores/chat';
import type {Attachment, Message} from '../types/chat';

import FileEditorModal from './FileEditorModal.vue';

const props = defineProps<{
  message: Message;
  dataMessageId: string;
}>();
const chat = useChatStore();

// --- Состояние для редактирования сообщения ---
const isEditing = ref(false);
const editedText = ref(props.message.text);
const textareaRef = ref<HTMLTextAreaElement | null>(null);


const showDeleteConfirm = ref(false);
let deleteTimeout: ReturnType<typeof setTimeout> | null = null;

const viewingFile = ref<Attachment | null>(null);
const viewFile = (file: Attachment) => {
  viewingFile.value = file;
};

const fullScreenImage = ref<Attachment | null>(null);

const viewImage = (file: Attachment) => {
  fullScreenImage.value = file;
};

const closeImage = () => {
  fullScreenImage.value = null;
};

const viewingFileId = ref<string | null>(null);
const currentFile = computed(() =>
    props.message.attachments?.find(a => a.id === viewingFileId.value)
);

const openEditor = (fileId: string) => {
  viewingFileId.value = fileId;
};

const saveFileChanges = () => {
  if (!currentFile.value) return;

  // Вызываем editMessage, но в данном случае мы просто обновляем контент внутри
  // существующего сообщения. Для этого добавим микро-логику в стор или
  // сделаем это прямо здесь через ссылку на объект (так как это Vue, это сработает)
  // Но правильнее через экшен:
  chat.updateAttachment(props.message.id, currentFile.value.id, currentFile.value.content);
};

/**
 * Логика копирования кода.
 * Используем делегирование событий на контейнере, так как кнопки
 * созданы динамически через v-html.
 */
const handleContentClick = (event: MouseEvent) => {
  const target = event.target as HTMLElement;

  // Проверяем, что клик был именно по кнопке копирования
  if (target && target.classList.contains('copy-btn')) {
    const codeToCopy = decodeURIComponent(target.getAttribute('data-clipboard-code') || '');

    if (codeToCopy) {
      navigator.clipboard.writeText(codeToCopy);

      // Визуальный фидбек для пользователя
      const originalText = target.innerText;
      target.innerText = 'Copied!';
      target.classList.add('copied');
      setTimeout(() => {
        target.innerText = originalText;
        target.classList.remove('copied');
      }, 2000);
    }
  }
};

/**
 * Вход в режим редактирования.
 */
const startEditing = async () => {
  if (chat.isGenerating) return;
  isEditing.value = true;
  editedText.value = props.message.text;
  // Ждем, пока Vue отрендерит textarea, и затем фокусируемся на ней
  await nextTick();
  textareaRef.value?.focus();
};

/**
 * Сохранение отредактированного сообщения.
 */
const submitEdit = () => {
  const trimmed = editedText.value.trim();
  if (trimmed && trimmed !== props.message.text) {
    chat.editMessage(props.message.id, trimmed);
  }
  isEditing.value = false;
};

/**
 * Удаление сообщения.
 */
const handleDelete = () => {
  if (!showDeleteConfirm.value) {
    // Первый клик: активируем режим подтверждения
    showDeleteConfirm.value = true;

    // Сбрасываем через 3 секунды, если не подтвердили
    if (deleteTimeout) clearTimeout(deleteTimeout);
    deleteTimeout = setTimeout(() => {
      showDeleteConfirm.value = false;
    }, 3000);
  } else {
    // Второй клик: удаляем
    if (deleteTimeout) clearTimeout(deleteTimeout);
    chat.deleteMessage(props.message.id);
    showDeleteConfirm.value = false; // Сбрасываем (хотя компонент удалится)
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

        <!-- Кнопки действий -->
        <div v-if="!isEditing" class="sticky-actions-container">
          <div class="action-buttons">
            <button class="action-btn" @click="startEditing" :disabled="chat.isGenerating" title="Edit">
              <svg width="14" height="14" viewBox="0 0 24 24"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
            </button>
            <button class="action-btn" @click="chat.retry(message.id)" :disabled="chat.isGenerating" title="Regenerate">
              <svg width="14" height="14" viewBox="0 0 24 24"><path d="M23 4v6h-6"></path><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path></svg>
            </button>
            <button class="action-btn delete-btn" :class="{ 'confirm-state': showDeleteConfirm }" @click="handleDelete" :disabled="chat.isGenerating">
              <svg v-if="!showDeleteConfirm" width="14" height="14" viewBox="0 0 24 24"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
              <svg v-else width="14" height="14" viewBox="0 0 24 24"><path d="M20 6L9 17l-5-5" stroke="currentColor" stroke-width="2" fill="none"/></svg>
            </button>
          </div>
        </div>

        <!-- Контент сообщения -->
        <div v-if="isEditing" class="edit-container">
          <textarea v-model="editedText" ref="textareaRef" @keydown.ctrl.enter="submitEdit" @keydown.esc="isEditing = false" class="edit-textarea"></textarea>
          <div class="edit-actions">
            <button class="save-btn" @click="submitEdit">Save</button>
            <button class="cancel-btn" @click="isEditing = false">Cancel</button>
          </div>
        </div>

        <div v-else>
          <div v-if="message.role === 'model'" class="markdown-body" v-html="message.html"></div>
          <div v-else class="user-text">{{ message.text }}</div>

          <!-- ВЛОЖЕНИЯ (Теперь внутри текстового блока) -->
          <div v-if="message.attachments && message.attachments.length > 0" class="attachments-list">
            <div v-for="file in message.attachments" :key="file.id" class="message-file-card">
              <div class="file-main">
                <!-- Иконка или Миниатюра -->
                <div class="f-icon-box" :class="{ 'is-image': file.type === 'image' }" @click="file.type === 'image' && viewImage(file)">
                  <img
                      v-if="file.type === 'image'"
                      :src="`data:${file.mimeType};base64,${file.content}`"
                      class="mini-preview"
                  />
                  <svg v-else width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                    <polyline points="14 2 14 8 20 8"></polyline>
                  </svg>
                </div>

                <!-- Информация о файле -->
                <div class="f-details">
                  <span class="f-name">{{ file.name }}</span>
                  <span class="f-sub">
          {{ file.type === 'image' ? 'Image' : 'File' }} • {{ (file.content.length * 0.75 / 1024).toFixed(1) }} KB
        </span>
                </div>
              </div>

              <!-- Кнопки управления -->
              <div class="f-btns">
                <!-- Кнопка просмотра/редактирования: для картинок — Expand, для текста — View & Edit -->
                <button
                    class="f-view-btn"
                    @click="file.type === 'image' ? viewImage(file) : openEditor(file.id)"
                >
                  {{ file.type === 'image' ? 'Expand' : 'View & Edit' }}
                </button>

                <!-- Кнопка развертывания в текст: показываем ТОЛЬКО если это НЕ изображение -->
                <button
                    v-if="message.role === 'user' && file.type !== 'image'"
                    class="f-action-icon"
                    title="Convert back to text"
                    @click="chat.editMessage(message.id, file.content, true)"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
                    <polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/>
                  </svg>
                </button>
              </div>
            </div>
          </div>

          <!-- Модалка для полноэкранного просмотра фото -->
          <Teleport to="body">
            <Transition name="fade">
              <div v-if="fullScreenImage" class="image-lightbox" @click="closeImage">
                <button class="lightbox-close" @click="closeImage">✕</button>
                <img :src="`data:${fullScreenImage.mimeType};base64,${fullScreenImage.content}`" @click.stop />
                <div class="lightbox-caption">{{ fullScreenImage.name }}</div>
              </div>
            </Transition>
          </Teleport>
        </div>
      </div>
    </div>
  </div>

  <!-- Модалка просмотра -->
  <Teleport to="body">
    <Transition name="fade">
      <div v-if="viewingFile" class="file-modal-overlay" @click="viewingFile = null">
        <div class="file-modal-content" @click.stop>
          <header class="modal-header">
            <div class="modal-title-box">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
              <h3>{{ viewingFile.name }}</h3>
            </div>
            <button class="close-modal-btn" @click="viewingFile = null">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </header>
          <div class="modal-body">
            <pre><code>{{ viewingFile.content }}</code></pre>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.message-file-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  background: #252525;
  border: 1px solid #333;
  padding: 8px 12px; /* Чуть компактнее отступы */
  border-radius: 10px;
  max-width: 400px; /* Ограничиваем ширину карточки */
  transition: all 0.2s ease;
}

.f-icon-box {
  width: 40px; /* Фиксированный размер квадрата */
  height: 40px;
  background: #333;
  color: #4facfe;
  border-radius: 6px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  overflow: hidden; /* Чтобы картинка не вылезала */
  border: 1px solid transparent;
}

.f-icon-box.is-image {
  cursor: zoom-in;
  border-color: #444;
}

.f-icon-box.is-image:hover {
  border-color: #4facfe;
}

.mini-preview {
  width: 100%;
  height: 100%;
  object-fit: cover; /* Заполняет квадрат без искажений */
}

.f-details {
  display: flex;
  flex-direction: column;
  margin-left: 12px;
  min-width: 0;
}

.f-name {
  font-size: 0.85rem;
  color: #eee;
  font-weight: 500;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.f-sub {
  font-size: 0.7rem;
  color: #777;
}

/* Кнопки появляются плавно при наведении на карточку */
.f-btns {
  display: flex;
  align-items: center;
  gap: 6px;
  opacity: 0;
  transition: opacity 0.2s;
}

.message-file-card:hover .f-btns {
  opacity: 1;
}

.f-view-btn {
  background: #333;
  border: 1px solid #444;
  color: #ddd;
  padding: 4px 8px;
  border-radius: 4px;
  font-size: 0.7rem;
  cursor: pointer;
}

.f-view-btn:hover {
  background: #4facfe;
  border-color: #4facfe;
  color: white;
}

.image-attachment-item:hover .image-overlay {
  opacity: 1;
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
.message-image-container {
  margin-top: 10px;
  max-width: 100%;
}
.message-img {
  max-width: 400px;
  max-height: 300px;
  border-radius: 12px;
  border: 1px solid #333;
  cursor: zoom-in;
  transition: transform 0.2s;
}
.message-img:hover {
  transform: scale(1.02);
}
.img-caption {
  display: block;
  font-size: 0.7rem;
  color: #666;
  margin-top: 4px;
}
/* --- ОБЩАЯ СТРУКТУРА СООБЩЕНИЯ --- */
.message-wrapper {
  width: 100%;
  display: flex;
  justify-content: center;
  padding: 24px 0;
  border-bottom: 1px solid rgba(255, 255, 255, 0.03);
  transition: background-color 0.3s;
}

.message-wrapper.user {
  background: rgba(255, 255, 255, 0.02); /* Легкий фон для сообщений пользователя */
}

.message-wrapper.error {
  background: rgba(255, 82, 82, 0.05);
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
  top: 10px; /* Аватар остается сверху при прокрутке длинного сообщения */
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
  min-width: 0; /* Важно для корректного переноса длинных слов */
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
  overflow-wrap: anywhere; /* Разрывает аномально длинные строки/ссылки */
}

/* --- КНОПКИ ДЕЙСТВИЙ (ПРИ НАВЕДЕНИИ) --- */
.sticky-actions-container {
  position: absolute;
  top: 0;
  right: 0;
  height: 100%;
  pointer-events: none; /* Чтобы контейнер не мешал выделять текст */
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
  pointer-events: auto; /* Возвращаем кликабельность кнопкам */
}

.message-wrapper:hover .action-buttons {
  opacity: 1;
}

.action-btn {
  background: #2a2a2a;
  border: 1px solid #444;
  color: #aaa; /* Светло-серый цвет для иконок по умолчанию */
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
  color: #fff; /* Белый при наведении */
  border-color: #666;
  background: #333;
}


.action-btn.delete-btn:hover {
  color: #ff6b6b; /* Красный для корзины */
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
  min-height: 120px;
  background: #1a1a1a;
  border: 1px solid #444;
  color: #fff;
  padding: 12px;
  border-radius: 10px;
  font-family: inherit;
  font-size: 1rem;
  line-height: 1.5;
  resize: vertical;
  outline: none;
}

.edit-actions {
  display: flex;
  gap: 8px;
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

/* --- MARKDOWN И КНИГА СТИЛЕЙ ТЕКСТА --- */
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

/* Блоки кода (Fence) */
:deep(.code-wrapper) {
  position: relative;
  background: #0d1117;
  border: 1px solid #30363d;
  border-radius: 12px;
  margin: 16px 0;
  overflow: hidden;
}

:deep(.code-header) {
  display: flex;
  justify-content: space-between;
  align-items: center;
  background: #161b22;
  padding: 8px 16px;
  border-bottom: 1px solid #30363d;
}

:deep(.code-lang) {
  font-size: 0.75rem;
  color: #8b949e;
  font-family: monospace;
}

:deep(.copy-btn) {
  background: transparent;
  border: 1px solid #30363d;
  color: #c9d1d9;
  padding: 4px 10px;
  border-radius: 6px;
  font-size: 0.75rem;
  cursor: pointer;
}

:deep(.copy-btn.copied) {
  border-color: #3fb950;
  color: #3fb950;
}

/* --- ВЛОЖЕНИЯ (КАРТОЧКИ ФАЙЛОВ) --- */
.attachments-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 14px;
}

.message-file-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  background: #252525;
  border: 1px solid #333;
  padding: 10px 14px;
  border-radius: 12px;
  max-width: 450px;
  transition: all 0.2s ease;
}

.message-file-card:hover {
  border-color: #444;
  background: #2a2a2a;
}

.file-main {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}

.f-icon-box {
  background: #333;
  color: #4facfe;
  padding: 8px;
  border-radius: 8px;
  display: flex;
}

.f-details {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.f-name {
  font-size: 0.85rem;
  color: #eee;
  font-weight: 500;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.f-sub {
  font-size: 0.7rem;
  color: #666;
}

.f-btns {
  display: flex;
  align-items: center;
  gap: 8px;

  /* Скрываем кнопки управления в чате */
  opacity: 0;
  transform: translateX(10px);
  transition: all 0.2s ease;
  pointer-events: none;
}

.message-file-card:hover .f-btns {
  opacity: 1;
  transform: translateX(0);
  pointer-events: auto;
}

.f-view-btn {
  background: #333;
  border: 1px solid #444;
  color: #ddd;
  padding: 5px 10px;
  border-radius: 6px;
  font-size: 0.75rem;
  cursor: pointer;
  font-weight: 500;
  transition: all 0.2s;
}

.f-view-btn:hover {
  background: #4facfe;
  border-color: #4facfe;
  color: #fff;
}
.f-action-icon {
  background: transparent;
  border: none;
  color: #666;
  cursor: pointer;
  padding: 4px;
  display: flex;
  transition: color 0.2s;
}

.f-action-icon:hover {
  color: #4facfe;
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

/* Анимации появления модалки */
.fade-enter-active, .fade-leave-active { transition: opacity 0.25s ease; }
.fade-enter-from, .fade-leave-to { opacity: 0; }

/* Скроллбары */
.modal-body::-webkit-scrollbar { width: 8px; }
.modal-body::-webkit-scrollbar-track { background: transparent; }
.modal-body::-webkit-scrollbar-thumb { background: #333; border-radius: 10px; }
</style>