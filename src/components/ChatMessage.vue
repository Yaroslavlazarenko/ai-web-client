<script setup lang="ts">
import { ref, computed, nextTick, onMounted } from 'vue'; // Добавили onMounted
import { Marked } from 'marked';
import { markedHighlight } from "marked-highlight";
import hljs from 'highlight.js';
import 'highlight.js/styles/github-dark.css';
import type { Message } from '../types/chat';

const props = defineProps<{
  message: Message;
  disabled?: boolean;
}>();

const emit = defineEmits<{
  (e: 'retry', id: string): void;
  (e: 'edit', id: string, text: string): void;
  (e: 'delete', id: string): void;
}>();

const isEditing = ref(false);
const editedText = ref(props.message.text);
const textareaRef = ref<HTMLTextAreaElement | null>(null);
const messageRef = ref<HTMLElement | null>(null); // Реф для самого сообщения

// Логика прокрутки к началу сообщения
onMounted(() => {
  if (props.message.role === 'model') {
    // Используем nextTick, чтобы дождаться отрисовки markdown
    nextTick(() => {
      messageRef.value?.scrollIntoView({
        behavior: 'smooth',
        block: 'start'
      });
    });
  }
});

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

const renderedText = computed(() => {
  if (props.message.role === 'user') return props.message.text;
  return marked.parse(props.message.text);
});

const startEditing = async () => {
  if (props.disabled) return;
  isEditing.value = true;
  editedText.value = props.message.text;
  await nextTick();
  textareaRef.value?.focus();
};

const cancelEdit = () => {
  isEditing.value = false;
};

const submitEdit = () => {
  const trimmed = editedText.value.trim();
  if (trimmed && trimmed !== props.message.text) {
    emit('edit', props.message.id, trimmed);
    isEditing.value = false;
  } else {
    cancelEdit();
  }
};
</script>

<template>
  <!-- Добавили ref="messageRef" -->
  <div
      ref="messageRef"
      class="message-wrapper"
      :class="[message.role, { 'is-editing': isEditing }]"
  >
    <div class="message-content">
      <div class="avatar">
        <span v-if="message.role === 'user'">👤</span>
        <span v-else-if="message.role === 'model'">✨</span>
        <span v-else>⚠️</span>
      </div>

      <div class="text-block">
        <div class="header-row">
          <span class="role-name">
            {{ message.role === 'user' ? 'You' : (message.role === 'model' ? 'Gemini' : 'System') }}
          </span>
        </div>

        <div v-if="!isEditing" class="sticky-actions-wrapper">
          <div class="action-buttons">
            <button
                v-if="message.role === 'user' || message.role === 'model'"
                class="action-btn"
                @click="startEditing"
                :disabled="disabled"
                title="Редактировать"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
            </button>

            <button
                v-if="message.role !== 'error'"
                class="action-btn"
                @click="emit('retry', message.id)"
                :disabled="disabled"
                :title="message.role === 'user' ? 'Переотправить' : 'Перегенерировать'"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"></path><path d="M21 3v5h-5"></path><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"></path><path d="M8 16H3v5"></path></svg>
            </button>

            <button
                class="action-btn delete-btn"
                @click="emit('delete', message.id)"
                :disabled="disabled"
                title="Удалить сообщение"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M3 6h18"></path>
                <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"></path>
                <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"></path>
              </svg>
            </button>
          </div>
        </div>

        <div v-if="isEditing" class="edit-container">
          <textarea
              v-model="editedText"
              ref="textareaRef"
              @keydown.ctrl.enter="submitEdit"
              @keydown.esc="cancelEdit"
              class="edit-textarea"
          ></textarea>
          <div class="edit-actions">
            <button class="save-btn" @click="submitEdit">Сохранить</button>
            <button class="cancel-btn" @click="cancelEdit">Отмена</button>
          </div>
        </div>

        <template v-else>
          <div v-if="message.role === 'model'" class="markdown-body" v-html="renderedText"></div>
          <div v-else :class="['text', { 'error-text': message.role === 'error' }]">
            {{ message.text }}
          </div>
        </template>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* Стили остаются без изменений, они уже хорошо настроены под липкие кнопки */
  .message-wrapper {
    width: 100%;
    display: flex;
    justify-content: center;
    padding: 24px 0;
    transition: background 0.2s;
    scroll-margin-top: 20px; /* Чтобы при скролле был небольшой отступ сверху */
  }
  .message-wrapper {
    width: 100%;
    display: flex;
    justify-content: center;
    padding: 24px 0;
    transition: background 0.2s;
  }
  .message-wrapper.user { background: rgba(255, 255, 255, 0.02); }
  .message-wrapper.error { background: rgba(255, 0, 0, 0.05); }

  .message-content {
    width: 100%;
    max-width: 800px;
    display: flex;
    gap: 20px;
    padding: 0 20px;
    position: relative;
  }

  .avatar {
    width: 32px;
    height: 32px;
    border-radius: 6px;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    background: #333;
    /* Аватар тоже делаем прилипающим, чтобы он не уезжал при длинных ответах */
    position: sticky;
    top: 10px;
    align-self: flex-start;
  }

  .text-block {
    flex: 1;
    min-width: 0;
    position: relative; /* Контекст для позиционирования кнопок */
  }

  /* Контейнер для кнопок:
     1. position: absolute выводит его из потока (не сдвигает текст)
     2. top/right 0 прижимает к углу
     3. height: 100% позволяет sticky работать на всей высоте сообщения
  */
  .sticky-actions-wrapper {
    position: absolute;
    top: 0;
    right: 0;
    height: 100%;
    z-index: 10;
    pointer-events: none; /* Чтобы контейнер не мешал выделять текст под ним */
  }

  /* Сами кнопки:
     1. position: sticky заставляет их "залипать" при прокрутке
     2. pointer-events: auto возвращает кликабельность кнопкам
  */
  .action-buttons {
    position: sticky;
    top: 10px; /* Отступ от верхнего края экрана при прокрутке */
    display: flex;
    gap: 4px;
    opacity: 0;
    transition: opacity 0.2s ease-in-out;
    pointer-events: auto;
    background: linear-gradient(to left, #1a1a1a 70%, transparent); /* Небольшой фон для читаемости поверх кода */
    padding-left: 20px;
    border-radius: 6px;
  }

  .message-wrapper:hover .action-buttons {
    opacity: 1;
  }

  .header-row { margin-bottom: 8px; }
  .role-name { font-weight: bold; font-size: 0.85rem; color: #fff; }
  .text { line-height: 1.6; color: #ddd; white-space: pre-wrap; font-size: 1rem; }
  .error-text { color: #ff6b6b; }
  .markdown-body { line-height: 1.6; color: #ddd; font-size: 1rem; }

  .action-btn {
    background: #2a2a2a;
    border: 1px solid #444;
    color: #888;
    padding: 6px;
    border-radius: 6px;
    cursor: pointer;
    display: flex;
    align-items: center;
    box-shadow: 0 2px 8px rgba(0,0,0,0.2);
  }
  .message-wrapper { width: 100%; display: flex; justify-content: center; padding: 24px 0; transition: background 0.2s; }
  .message-wrapper.user { background: rgba(255, 255, 255, 0.02); }
  .message-wrapper.error { background: rgba(255, 0, 0, 0.05); }
  .message-content {
    width: 100%;
    max-width: 800px;
    display: flex;
    gap: 20px;
    padding: 0 20px;
    position: relative; /* Оставляем для позиционирования кнопок */
  }
  .avatar { width: 32px; height: 32px; border-radius: 6px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; background: #333; }
  .text-block {
    flex: 1;
    min-width: 0;
    /* Добавляем отступ справа, чтобы текст не заходил под кнопки */
    padding-right: 40px;
  }

  .header-row { margin-bottom: 8px; }
  .role-name { font-weight: bold; font-size: 0.85rem; color: #fff; }
  .text { line-height: 1.6; color: #ddd; white-space: pre-wrap; font-size: 1rem; }
  .error-text { color: #ff6b6b; }
  .markdown-body { line-height: 1.6; color: #ddd; font-size: 1rem; }
  .delete-btn:hover {
    color: #ff6b6b;
    border-color: #ff6b6b;
    background: rgba(255, 107, 107, 0.1);
  }
  .edit-textarea {
    width: 100%; min-height: 100px; background: #2a2a2a; border: 1px solid #444;
    color: #fff; padding: 12px; border-radius: 8px; font-family: inherit; resize: vertical; outline: none;
  }
  .edit-actions { display: flex; gap: 8px; margin-top: 8px; }
  .save-btn { background: #10a37f; color: white; border: none; padding: 6px 12px; border-radius: 4px; cursor: pointer; }
  .cancel-btn { background: transparent; color: #aaa; border: 1px solid #444; padding: 6px 12px; border-radius: 4px; cursor: pointer; }

  .sticky-actions {
    position: absolute; /* Кнопки теперь не занимают место в потоке */
    top: 0;
    right: 20px; /* Выравниваем по правому краю контента */
    display: flex;
    gap: 4px;
    opacity: 0;
    transition: opacity 0.2s ease-in-out;
    z-index: 10; /* Чтобы были поверх текста */
    padding-left: 0;
  }
  .message-wrapper:hover .sticky-actions {
    opacity: 1;
  }
  .message-wrapper.is-editing .sticky-actions {
    display: none;
  }
  .action-btn { background: #2a2a2a; border: 1px solid #444; color: #888; padding: 6px; border-radius: 6px; cursor: pointer; display: flex; align-items: center; }
  .action-btn:hover { color: #fff; border-color: #666; background: #444; }
  .action-btn.delete-btn:hover { color: #ff6b6b; border-color: #ff6b6b; }
  .action-btn:disabled { opacity: 0.3; cursor: not-allowed; }

  :deep(.markdown-body) pre { background: #1e1e1e; padding: 16px; border-radius: 8px; border: 1px solid #333; overflow-x: auto; }
  :deep(.markdown-body) code { background: #333; padding: 2px 4px; border-radius: 4px; }
</style>