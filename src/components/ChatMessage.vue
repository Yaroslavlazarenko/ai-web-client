<script setup lang="ts">
import { ref, computed, nextTick } from 'vue';
import { Marked } from 'marked';
import { markedHighlight } from "marked-highlight";
import hljs from 'highlight.js';
import 'highlight.js/styles/github-dark.css'; // Тема для кода

import { useChatStore } from '../stores/chat';
import type { Message } from '../types/chat';

const props = defineProps<{ message: Message }>();
const chat = useChatStore();

// Состояние редактирования
const isEditing = ref(false);
const editedText = ref(props.message.text);
const textareaRef = ref<HTMLTextAreaElement | null>(null);

/**
 * Настройка парсера Markdown
 * Интегрируем highlight.js для подсветки блоков кода
 */
const marked = new Marked(
    markedHighlight({
      langPrefix: 'hljs language-',
      highlight(code, lang) {
        const language = hljs.getLanguage(lang) ? lang : 'plaintext';
        return hljs.highlight(code, { language }).value;
      }
    })
);
marked.setOptions({ gfm: true, breaks: true });

// Рендерим Markdown только для ответов модели, сообщения пользователя оставляем текстом
const renderedText = computed(() => {
  if (props.message.role === 'user') return props.message.text;
  return marked.parse(props.message.text);
});

/**
 * Переход в режим редактирования
 */
const startEditing = async () => {
  if (chat.isGenerating) return;
  isEditing.value = true;
  editedText.value = props.message.text;
  await nextTick();
  textareaRef.value?.focus();
};

/**
 * Сохранение изменений
 */
const submitEdit = () => {
  const trimmed = editedText.value.trim();
  if (trimmed && trimmed !== props.message.text) {
    chat.editMessage(props.message.id, trimmed);
  }
  isEditing.value = false;
};

/**
 * Удаление сообщения
 */
const handleDelete = () => {
  if (confirm('Delete this message?')) {
    chat.deleteMessage(props.message.id);
  }
};
</script>

<template>
  <div class="message-wrapper" :class="[message.role, { 'is-editing': isEditing }]">
    <div class="message-content">

      <!-- Аватар (Липкий) -->
      <div class="avatar-container">
        <div class="avatar" :class="message.role">
          <svg v-if="message.role === 'user'" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
            <circle cx="12" cy="7" r="4"></circle>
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

        <!-- Липкие кнопки действий (появляются при наведении) -->
        <div v-if="!isEditing" class="sticky-actions-container">
          <div class="action-buttons">
            <button class="action-btn" @click="startEditing" :disabled="chat.isGenerating" title="Edit">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
            </button>
            <button class="action-btn" @click="chat.retry(message.id)" :disabled="chat.isGenerating" title="Regenerate/Retry">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M23 4v6h-6"></path><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path></svg>
            </button>
            <button class="action-btn delete-btn" @click="handleDelete" :disabled="chat.isGenerating" title="Delete">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
            </button>
          </div>
        </div>

        <!-- Область контента -->
        <div v-if="isEditing" class="edit-container">
          <textarea
              v-model="editedText"
              ref="textareaRef"
              @keydown.ctrl.enter="submitEdit"
              @keydown.esc="isEditing = false"
              class="edit-textarea"
          ></textarea>
          <div class="edit-actions">
            <button class="save-btn" @click="submitEdit">Save</button>
            <button class="cancel-btn" @click="isEditing = false">Cancel</button>
          </div>
        </div>

        <div v-else>
          <div v-if="message.role === 'model'" class="markdown-body" v-html="renderedText"></div>
          <div v-else class="user-text">{{ message.text }}</div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.message-wrapper {
  width: 100%;
  display: flex;
  justify-content: center;
  padding: 24px 0;
  border-bottom: 1px solid rgba(255, 255, 255, 0.03);
}

.message-wrapper.user {
  background: rgba(255, 255, 255, 0.02);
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

/* Стили аватара */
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

/* Текстовый блок */
.text-block {
  flex: 1;
  min-width: 0;
  position: relative;
}

.header-row {
  margin-bottom: 6px;
}

.role-name {
  font-weight: 700;
  font-size: 0.85rem;
  color: #fff;
  letter-spacing: 0.5px;
}

.user-text {
  line-height: 1.6;
  color: #e0e0e0;
  white-space: pre-wrap;
  font-size: 1rem;
}

/* Липкие кнопки действий */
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
  top: 0;
  display: flex;
  gap: 6px;
  padding-left: 20px;
  background: linear-gradient(to left, #212121 60%, transparent);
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
  color: #888;
  padding: 6px;
  border-radius: 6px;
  cursor: pointer;
  display: flex;
  transition: all 0.2s;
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

/* Редактирование */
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

/* Markdown стили */
.markdown-body {
  font-size: 1rem;
  line-height: 1.7;
  color: #d1d1d1;
}

:deep(.markdown-body) h1, :deep(.markdown-body) h2 {
  margin-top: 24px;
  margin-bottom: 16px;
  color: #fff;
}

:deep(.markdown-body) code {
  background: rgba(255, 255, 255, 0.1);
  padding: 2px 5px;
  border-radius: 4px;
  font-family: 'Fira Code', monospace;
  font-size: 0.9em;
}

:deep(.markdown-body) pre {
  background: #0d1117;
  padding: 16px;
  border-radius: 12px;
  overflow-x: auto;
  margin: 16px 0;
  border: 1px solid #30363d;
}

:deep(.markdown-body) pre code {
  background: none;
  padding: 0;
  font-size: 0.85em;
}

:deep(.markdown-body) ul, :deep(.markdown-body) ol {
  padding-left: 20px;
  margin: 12px 0;
}

:deep(.markdown-body) blockquote {
  border-left: 4px solid #4facfe;
  padding-left: 16px;
  color: #888;
  margin: 16px 0;
}
</style>