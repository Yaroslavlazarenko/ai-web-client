<script setup lang="ts">
import { ref, computed, nextTick } from 'vue';
import { Marked } from 'marked';
import { markedHighlight } from "marked-highlight";
import hljs from 'highlight.js';
import 'highlight.js/styles/github-dark.css';
import type { Message } from '../types/chat';

const props = defineProps<{ message: Message }>();
const emit = defineEmits<{
  (e: 'edit', id: string, text: string): void;
  (e: 'retry', id: string): void;
}>();

const isEditing = ref(false);
const editText = ref('');
const textareaRef = ref<HTMLTextAreaElement | null>(null);

// Настройка Markdown
const marked = new Marked(
    markedHighlight({
      langPrefix: 'hljs language-',
      highlight(code, lang) {
        const language = hljs.getLanguage(lang) ? lang : 'plaintext';
        return hljs.highlight(code, { language }).value;
      }
    })
);

const renderedText = computed(() => {
  if (props.message.role === 'user') return props.message.text;
  return marked.parse(props.message.text);
});

const adjustHeight = () => {
  if (textareaRef.value) {
    textareaRef.value.style.height = 'auto';
    textareaRef.value.style.height = textareaRef.value.scrollHeight + 'px';
  }
};

const startEdit = async () => {
  editText.value = props.message.text;
  isEditing.value = true;
  await nextTick();
  adjustHeight();
  textareaRef.value?.focus();
};

const saveEdit = () => {
  if (editText.value.trim() && editText.value !== props.message.text) {
    emit('edit', props.message.id, editText.value);
  }
  isEditing.value = false;
};

const cancelEdit = () => {
  isEditing.value = false;
};
</script>

<template>
  <div class="message-wrapper" :class="message.role">
    <div class="message-content">
      <div class="avatar">
        {{ message.role === 'user' ? '👤' : '✨' }}
      </div>

      <div class="text-block">
        <div class="header-row">
          <span class="role-name">{{ message.role === 'user' ? 'You' : 'Gemini' }}</span>

          <div class="actions">
            <!-- Кнопка перегенерации (только для модели/ошибок) -->
            <button v-if="!isEditing" class="action-btn" @click="emit('retry', message.id)" title="Retry from here">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M23 4v6h-6M1 20v-6h6M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>
            </button>

            <!-- Кнопка карандаш / галочка -->
            <button class="action-btn" @click="isEditing ? saveEdit() : startEdit()">
              <svg v-if="isEditing" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3">
                <polyline points="20 6 9 17 4 12"></polyline>
              </svg>
              <svg v-else width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7M18.5 2.5a2.121 2.121 0 1 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
              </svg>
            </button>
          </div>
        </div>

        <!-- Поле редактирования -->
        <div v-if="isEditing" class="edit-mode">
          <textarea
              ref="textareaRef"
              v-model="editText"
              @input="adjustHeight"
              @keydown.enter.exact.prevent="saveEdit"
              @keydown.esc="cancelEdit"
          ></textarea>
          <div class="edit-help">Enter to save, Esc to cancel</div>
        </div>

        <!-- Отображение текста -->
        <div v-else>
          <div v-if="message.role === 'model'" class="markdown-body" v-html="renderedText"></div>
          <div v-else class="text-display">{{ message.text }}</div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.message-wrapper { width: 100%; display: flex; justify-content: center; padding: 20px 0; border-bottom: 1px solid rgba(255,255,255,0.02); }
.message-wrapper:hover { background: rgba(255,255,255,0.01); }
.message-wrapper.user { background: rgba(255,255,255,0.02); }

.message-content { width: 100%; max-width: 800px; display: flex; gap: 20px; padding: 0 20px; }
.avatar { width: 32px; height: 32px; background: #333; border-radius: 6px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
.user .avatar { background: #365880; }

.text-block { flex: 1; min-width: 0; }
.header-row { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; }
.role-name { font-weight: bold; font-size: 0.85rem; opacity: 0.8; }

.actions { display: flex; gap: 8px; opacity: 0; transition: opacity 0.2s; }
.message-wrapper:hover .actions { opacity: 1; }

.action-btn { background: none; border: none; color: #666; cursor: pointer; padding: 4px; border-radius: 4px; display: flex; align-items: center; }
.action-btn:hover { color: #fff; background: #444; }

.text-display, .markdown-body { font-size: 1rem; line-height: 1.6; color: #ececec; white-space: pre-wrap; }

/* Стили для textarea в режиме редактирования */
textarea {
  width: 100%;
  background: #2a2a2a;
  border: 1px solid #444;
  color: #fff;
  border-radius: 8px;
  padding: 10px;
  font-family: inherit;
  font-size: 1rem;
  line-height: 1.6;
  resize: none;
  outline: none;
  display: block;
}

.edit-help { font-size: 0.7rem; color: #555; margin-top: 4px; }

/* Markdown Styles */
:deep(.markdown-body) p { margin-bottom: 1rem; }
:deep(.markdown-body) pre { background: #1a1a1a; padding: 16px; border-radius: 8px; overflow-x: auto; border: 1px solid #333; margin: 1rem 0; }
:deep(.markdown-body) code { font-family: 'Fira Code', monospace; background: #333; padding: 2px 4px; border-radius: 4px; font-size: 0.9em; }
</style>