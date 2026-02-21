<script setup lang="ts">
import { ref, nextTick } from 'vue';
import { useChatStore } from '../../stores/chat';
import { useUIStore } from '../../stores/ui';
import { useSessionStore } from '../../stores/sessions';
import ChatWindow from '../chat/ChatWindow.vue';
import ChatInput from '../chat/input/ChatInput.vue';

const chat = useChatStore();
const ui = useUIStore();
const sessionStore = useSessionStore();

// Форматирование токенов (разделение тысяч пробелами)
const formatTokens = (num: number) => num.toLocaleString('en-US');

// --- ЛОГИКА РЕДАКТИРОВАНИЯ НАЗВАНИЯ ЧАТА ---
const isEditingTitle = ref(false);
const editTitleText = ref('');
const titleInputRef = ref<HTMLInputElement | null>(null);

const startEditTitle = async () => {
  if (!chat.currentSession) return;
  editTitleText.value = chat.currentSession.title;
  isEditingTitle.value = true;

  await nextTick();
  titleInputRef.value?.focus();
  titleInputRef.value?.select();
};

const saveTitle = () => {
  if (!isEditingTitle.value || !chat.currentSession) return;

  const newTitle = editTitleText.value.trim();
  if (newTitle) {
    chat.currentSession.title = newTitle.substring(0, 50);
    sessionStore.triggerSave(chat.currentSession.id);
  }

  isEditingTitle.value = false;
};

const cancelEditTitle = () => {
  isEditingTitle.value = false;
};
</script>

<template>
  <section class="chat-interface">
    <header class="chat-header">

      <!-- ЛЕВАЯ ЧАСТЬ (Кнопка меню, Название, Токены) -->
      <div class="header-left">
        <!-- Кнопка левого сайдбара -->
        <button class="toggle-sidebar-btn" @click="ui.toggleLeft" title="Toggle Sidebar">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path v-if="ui.isLeftSidebarOpen" d="M19 12H5M12 19l-7-7 7-7"/>
            <path v-else d="M3 12h18M3 6h18M3 18h18"/>
          </svg>
        </button>

        <!-- Название чата -->
        <div v-if="!isEditingTitle" class="chat-title-container" @click="startEditTitle" title="Click to rename">
          <span class="chat-title">{{ chat.currentSession?.title || 'New Chat' }}</span>
          <svg class="edit-icon" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
          </svg>
        </div>

        <!-- Редактирование названия -->
        <div v-else class="chat-title-edit">
          <input
              ref="titleInputRef"
              v-model="editTitleText"
              type="text"
              maxlength="50"
              placeholder="Enter chat name..."
              @blur="saveTitle"
              @keydown.enter="saveTitle"
              @keydown.esc="cancelEditTitle"
          />
        </div>

        <!-- ТОКЕНЫ: Перенесены обратно в шапку -->
        <div
            class="token-counter mobile-hide"
            title="Click to recalculate tokens"
            @click="chat.updateSessionTokens(true)"
        >
          <svg v-if="chat.isCountingTokens" class="spinner-mini token-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M21 12a9 9 0 1 1-6.219-8.56"/>
          </svg>
          <svg v-else class="token-icon static-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/>
            <path d="M21 3v5h-5"/>
          </svg>

          <span class="token-label">Tokens:</span>
          <span class="token-value">{{ formatTokens(chat.totalSessionTokens) }}</span>
          <span v-if="chat.promptTokens > 0" class="token-plus">+{{ formatTokens(chat.promptTokens) }}</span>
        </div>
      </div>

      <!-- ПРАВАЯ ЧАСТЬ -->
      <div class="header-right">
        <div v-if="chat.isGenerating" class="typing-indicator mobile-hide">
          Thinking...
        </div>

        <button class="toggle-sidebar-btn" @click="ui.toggleRight" title="Toggle Settings">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path v-if="ui.isRightSidebarOpen" d="M5 12h14M12 5l7 7-7 7"/>
            <path v-else d="M19 12H5M12 19l-7-7 7-7"/>
          </svg>
        </button>
      </div>

    </header>

    <div class="messages-viewport">
      <ChatWindow />
    </div>

    <footer class="input-area">
      <div class="input-wrapper">
        <ChatInput />
      </div>
    </footer>
  </section>
</template>

<style scoped>
.chat-interface {
  display: flex;
  flex-direction: column;
  height: 100%;
  width: 100%;
  background-color: #212121;
  overflow: hidden;
}

/* --- ВЕРХНЯЯ ПАНЕЛЬ --- */
.chat-header {
  height: 60px;
  min-height: 60px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 16px;
  background-color: rgba(33, 33, 33, 0.8);
  backdrop-filter: blur(10px);
  border-bottom: 1px solid #333;
  z-index: 10;
}

.header-left {
  display: flex;
  align-items: center;
  gap: 12px;
  flex: 1;
  min-width: 0;
  padding-right: 16px;
}

.header-right {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-shrink: 0;
}

/* --- НАЗВАНИЕ ЧАТА --- */
.chat-title-container {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 8px;
  border-radius: 6px;
  cursor: pointer;
  transition: background 0.2s;

  flex-shrink: 1;
  min-width: 0;
  max-width: 350px;
}

.chat-title-container:hover { background: rgba(255, 255, 255, 0.05); }
.chat-title-container:hover .edit-icon { opacity: 1; }

.chat-title {
  font-size: 0.95rem;
  font-weight: 400;
  color: #ddd;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  display: block;
}

.edit-icon {
  color: #888;
  opacity: 0;
  transition: opacity 0.2s;
  flex-shrink: 0;
}

/* Поле редактирования названия */
.chat-title-edit {
  flex-shrink: 0;
  width: 250px;
}

.chat-title-edit input {
  width: 100%;
  background: #252525;
  border: 1px solid var(--accent-color);
  color: #fff;
  padding: 4px 10px;
  border-radius: 6px;
  font-size: 0.95rem;
  font-weight: 400;
  outline: none;
  box-shadow: 0 0 0 2px rgba(var(--accent-rgb), 0.15);
}

/* --- ТОКЕНЫ --- */
.token-counter {
  display: flex;
  align-items: center;
  padding: 4px 10px;
  background: rgba(255, 255, 255, 0.03);
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 8px;
  font-size: 0.75rem;
  color: #888;
  transition: all 0.2s cubic-bezier(0.25, 0.8, 0.25, 1);
  cursor: pointer;
  user-select: none;
  flex-shrink: 0; /* Чтобы блок токенов не сжимался */
}

.token-counter:hover {
  background: rgba(255, 255, 255, 0.08);
  border-color: rgba(255, 255, 255, 0.3);
  color: #ddd;
}

.token-counter:active { transform: scale(0.96); }

.token-value {
  color: var(--accent-color);
  font-weight: 700;
  margin-left: 4px;
  font-family: 'Fira Code', 'Cascadia Code', monospace;
}

.token-plus {
  display: inline-flex;
  align-items: center;
  margin-left: 6px;
  padding: 1px 5px;
  background: rgba(16, 185, 129, 0.1);
  color: #10b981;
  border-radius: 4px;
  font-weight: 600;
  font-family: 'Fira Code', monospace;
  font-size: 0.7rem;
  animation: tokenPop 0.3s cubic-bezier(0.175, 0.885, 0.32, 1.275);
}

@keyframes tokenPop {
  0% { opacity: 0; transform: scale(0.8) translateX(-5px); }
  100% { opacity: 1; transform: scale(1) translateX(0); }
}

.token-icon { margin-right: 6px; color: var(--accent-color); }
.static-icon { opacity: 0.6; transition: opacity 0.2s; }
.token-counter:hover .static-icon { opacity: 1; }
.spinner-mini { animation: spin 1s linear infinite; transform-origin: center; }
@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
.token-label { font-weight: 500; transition: color 0.2s; }

/* --- КНОПКИ САЙДБАРОВ --- */
.toggle-sidebar-btn {
  background: transparent;
  border: none;
  color: #888;
  cursor: pointer;
  padding: 8px;
  border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.2s;
  flex-shrink: 0;
}

.toggle-sidebar-btn:hover { background: rgba(255, 255, 255, 0.05); color: #fff; }
.typing-indicator { font-size: 0.8rem; color: #888; font-style: italic; white-space: nowrap; }

/* --- ОБЛАСТЬ СООБЩЕНИЙ И ВВОДА --- */
.messages-viewport { flex-grow: 1; position: relative; overflow: hidden; }
.input-area {
  padding: 0 24px 6px 24px;
  display: flex;
  justify-content: center;
  background: linear-gradient(to top, #212121 80%, transparent);
}
.input-wrapper { width: 100%; max-width: 800px; display: flex; flex-direction: column; gap: 12px; }

/* --- АДАПТИВНОСТЬ --- */
@media (max-width: 768px) {
  .chat-header { padding: 0 16px; }
  .input-area { padding: 12px; }
  .chat-title-container { max-width: 200px; }
}

@media (max-width: 600px) {
  .mobile-hide { display: none !important; }
  .chat-header { padding: 0 10px; }
  .chat-title { font-size: 0.9rem; }
  .header-left { padding-right: 8px; }
  .input-area { padding: 0 10px 10px; }
  .chat-title-container { max-width: 150px; }
}
</style>