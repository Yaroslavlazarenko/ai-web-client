<script setup lang="ts">
import { ref, nextTick, onMounted, onUnmounted } from 'vue';
import { useChatStore } from '../../stores/chat';
import { useUIStore } from '../../stores/ui';
import { useSessionStore } from '../../stores/sessions';
import ChatWindow from '../chat/ChatWindow.vue';
import ChatInput from '../chat/input/ChatInput.vue';
import { useAuthStore } from '../../stores/auth';
import { shareDriveFile } from '../../utils/drive';
import { printChat } from '../../utils/printService';

const chat = useChatStore();
const ui = useUIStore();
const sessionStore = useSessionStore();
const auth = useAuthStore();
const isSharing = ref(false);
const isShareSuccess = ref(false);
const sharedFileIdCache = ref<string | null>(null);

const sharingRole = ref<'reader' | 'writer' | null>(null); // Какая кнопка сейчас грузится
const successRole = ref<'reader' | 'writer' | null>(null); // Какая кнопка успешно скопирована

const shareCache = ref<{ fileId: string, role: string } | null>(null);

const showSuccessState = (role: 'reader' | 'writer') => {
  successRole.value = role;
  // Ждем 2 секунды, чтобы пользователь увидел галочку, и возвращаем иконку обратно.
  // Меню при этом НЕ закрываем.
  setTimeout(() => {
    successRole.value = null;
  }, 2000);
};

// Форматирование токенов
const formatTokens = (num: number) => num.toLocaleString('en-US');

// --- ЛОГИКА РЕДАКТИРОВАНИЯ НАЗВАНИЯ ---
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

// --- ЛОГИКА ЭКСПОРТА (MD, TXT, PDF) ---
const showExportMenu = ref(false);
const exportMenuRef = ref<HTMLElement | null>(null);

// Закрытие меню при клике вне его
const handleClickOutside = (event: MouseEvent) => {
  if (exportMenuRef.value && !exportMenuRef.value.contains(event.target as Node)) {
    showExportMenu.value = false;
  }
};

const handleGetShareLink = async (role: 'reader' | 'writer') => {
  if (!auth.googleToken) { alert('Connect Google Drive first!'); return; }
  if (!chat.currentSession || chat.messages.length === 0) {
    alert('Cannot share an empty chat.'); return;
  }

  isSharing.value = true;
  sharingRole.value = role;

  const attemptShare = async (forceNewFile = false) => {
    // Если файла нет или нас принудительно попросили создать новый (из-за 404 при шаринге)
    if (!chat.currentSession?.driveFileId || forceNewFile) {

      // Жестко зачищаем старый ID
      if (chat.currentSession?.id) {
        chat.clearDriveFileId(chat.currentSession.id);
      }

      // Вызываем синхронизацию (она увидит пустой ID и создаст новый файл)
      await sessionStore.forceSyncToDrive(chat.currentSession!.id);

      // Если файл всё равно не создался - сдаемся
      if (!chat.currentSession?.driveFileId) {
        throw new Error("Could not generate file on Google Drive.");
      }
    }

    const fileId = chat.currentSession!.driveFileId;
    const link = `${window.location.origin}/?chat=${fileId}`;

    try {
      await navigator.clipboard.writeText(link);
    } catch (clipErr) {
      console.warn("Clipboard write failed:", clipErr);
      prompt("Copy this link manually:", link);
    }

    if (shareCache.value?.fileId === fileId && shareCache.value?.role === role) {
      showSuccessState(role);
      return;
    }

    await shareDriveFile(auth.googleToken, fileId, role);
    shareCache.value = { fileId, role };
    showSuccessState(role);
  };

  try {
    await attemptShare(false);
  } catch (e: any) {
    if (e.message === 'FILE_INACCESSIBLE') {
      console.warn('File missing or no permission. Recreating on current account...');
      try {
        await attemptShare(true);
      } catch (retryError) {
        console.error('Retry failed:', retryError);
        alert('Failed to recreate and share file. Check console.');
      }
    } else if (e.message === '401_UNAUTHORIZED') {
      auth.logoutGoogle();
      alert('Your Google session has expired. Please reconnect Google Drive in settings.');
    } else {
      console.error('Share failed:', e);
      alert('Failed to generate link. Check console.');
    }
  } finally {
    isSharing.value = false;
    sharingRole.value = null;
  }
};


onMounted(() => document.addEventListener('click', handleClickOutside));
onUnmounted(() => document.removeEventListener('click', handleClickOutside));

// Утилита очистки Markdown для TXT формата
const stripMarkdown = (text: string): string => {
  return text
      .replace(/^#+\s+/gm, '')           // Заголовки
      .replace(/(\*\*|__)(.*?)\1/g, '$2') // Жирный
      .replace(/(\*|_)(.*?)\1/g, '$2')    // Курсив
      .replace(/`([^`]+)`/g, '$1')        // Инлайн код
      .replace(/```[\s\S]*?```/g, '<code block>') // Блоки кода (заменяем на плейсхолдер или оставляем текст внутри)
      .replace(/\[([^\]]+)\]\([^\)]+\)/g, '$1') // Ссылки
      .replace(/^>\s+/gm, '')             // Цитаты
      .replace(/^\s*[-*+]\s+/gm, '• ')    // Списки
      .trim();
};

const triggerDownload = (content: string, filename: string, mime: string) => {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
};

const handleExport = (format: 'md' | 'txt' | 'pdf') => {
  showExportMenu.value = false; // Закрываем меню

  if (!chat.currentSession || chat.messages.length === 0) return;

  const rawTitle = chat.currentSession.title || 'Chat Export';
  const safeTitle = rawTitle.replace(/[/\\?%*:|"<>]/g, '-').trim(); // Безопасное имя файла

  // 1. PDF (Используем логику печати)
  if (format === 'pdf') {
    printChat(chat.messages, chat.currentSession?.title);
    return;
  }

  // Сборка текста
  let content = '';

  // Заголовок
  if (format === 'md') content += `# ${rawTitle}\n\n`;
  if (format === 'txt') content += `${rawTitle.toUpperCase()}\n${'='.repeat(rawTitle.length)}\n\n`;

  chat.messages.forEach(m => {
    if (m.role === 'error') return;

    const roleName = m.role === 'user' ? 'You' : 'Gemini';
    const time = new Date(m.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    // Обработка текста
    let msgText = m.text;
    if (format === 'txt') msgText = stripMarkdown(msgText);

    // Формирование блока сообщения
    if (format === 'md') {
      content += `### ${roleName} (${time}):\n${msgText}\n`;
    } else {
      content += `[${time}] ${roleName.toUpperCase()}:\n${msgText}\n`;
    }

    // Вложения
    if (m.attachments?.length) {
      m.attachments.forEach(att => {
        if (format === 'md') content += `> 📎 Attached: *${att.name}*\n`;
        else content += `[Attachment: ${att.name}]\n`;
      });
      content += '\n';
    }

    // Разделитель
    content += format === 'md' ? `\n---\n\n` : `\n${'-'.repeat(40)}\n\n`;
  });

  // Скачивание
  if (format === 'md') triggerDownload(content, `${safeTitle}.md`, 'text/markdown');
  if (format === 'txt') triggerDownload(content, `${safeTitle}.txt`, 'text/plain');
};
</script>

<template>
  <section class="chat-interface">
    <header class="chat-header">

      <!-- ЛЕВАЯ ЧАСТЬ (без изменений) -->
      <div class="header-left">
        <button class="toggle-sidebar-btn" @click="ui.toggleLeft" title="Toggle Sidebar">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path v-if="ui.isLeftSidebarOpen" d="M19 12H5M12 19l-7-7 7-7"/>
            <path v-else d="M3 12h18M3 6h18M3 18h18"/>
          </svg>
        </button>

        <div v-if="!isEditingTitle" class="chat-title-container" @click="startEditTitle" title="Click to rename">
          <span class="chat-title">{{ chat.currentSession?.title || 'New Chat' }}</span>
          <svg class="edit-icon" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
          </svg>
        </div>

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

        <div class="token-counter mobile-hide" @click="chat.updateSessionTokens(true)">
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

      <!-- ПРАВАЯ ЧАСТЬ (ИЗМЕНЕНО) -->
      <div class="header-right">
        <div v-if="chat.isGenerating" class="typing-indicator mobile-hide">
          Thinking...
        </div>

        <div
            v-if="auth.googleToken && chat.currentSession"
            class="header-sync-toggle"
            :title="chat.currentSession.cloudSync ? 'Auto-syncing to Drive' : 'Sync paused'"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" :class="{ 'synced-icon': chat.currentSession.cloudSync }">
            <path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"></path>
          </svg>
          <label class="switch-mini">
            <input
                type="checkbox"
                :checked="chat.currentSession.cloudSync"
                @change="e => chat.setCloudSync(chat.currentSessionId!, (e.target as HTMLInputElement).checked)"
            >
            <span class="slider-mini"></span>
          </label>
        </div>

        <!-- КНОПКА ЭКСПОРТА С МЕНЮ -->
        <div class="export-dropdown-wrapper" ref="exportMenuRef">
          <button
              class="toggle-sidebar-btn"
              :class="{ 'active': showExportMenu }"
              @click="showExportMenu = !showExportMenu"
              title="Share / Export"
              :disabled="chat.messages.length === 0"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/>
              <polyline points="16 6 12 2 8 6"/>
              <line x1="12" y1="2" x2="12" y2="15"/>
            </svg>
          </button>

          <!-- Выпадающее меню -->
          <Transition name="fade-scale">
            <div v-if="showExportMenu" class="export-menu">
              <div class="menu-header">Export Chat</div>

              <button class="menu-item" @click="handleExport('md')">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/></svg>
                <div class="item-text">
                  <span>Markdown</span>
                  <small>.md file</small>
                </div>
              </button>

              <button class="menu-item" @click="handleExport('txt')">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="12" y1="18" x2="12" y2="12"/><line x1="9" y1="15" x2="15" y2="15"/></svg>
                <div class="item-text">
                  <span>Plain Text</span>
                  <small>.txt file</small>
                </div>
              </button>

              <button class="menu-item" @click.stop="() => handleGetShareLink('reader')" :disabled="isSharing">
                <!-- Иконки -->
                <svg v-if="sharingRole === 'reader'" class="spinner-mini" style="flex-shrink: 0; color: var(--accent-color);" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>
                <svg v-else-if="successRole === 'reader'" style="color: #4caf50; flex-shrink: 0;" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"></polyline></svg>
                <svg v-else style="flex-shrink: 0;" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>

                <!-- Динамический текст -->
                <div class="item-text" :style="successRole === 'reader' ? 'color: #4caf50;' : ''">
                  <span v-if="successRole === 'reader'" style="font-weight: bold;">Copied to clipboard!</span>
                  <span v-else-if="sharingRole === 'reader'">Generating link...</span>
                  <span v-else>Share (View Only)</span>

                  <small v-if="!sharingRole && !successRole">They get a copy</small>
                </div>
              </button>

              <div class="menu-divider"></div>

              <button class="menu-item" @click="handleExport('pdf')">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 9V2h12v7"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>
                <div class="item-text">
                  <span>Print / PDF</span>
                  <small>Save as PDF</small>
                </div>
              </button>
            </div>
          </Transition>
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

.share-btn:disabled {
  opacity: 0.3;
  cursor: not-allowed;
}

.share-btn:hover:not(:disabled) {
  color: var(--accent-color);
  background: rgba(var(--accent-rgb), 0.1);
}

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

.sync-btn-active {
  color: #4caf50 !important; /* Зеленый цвет для включенной синхронизации */
  background: rgba(76, 175, 80, 0.1) !important;
}

.sync-btn-active:hover {
  background: rgba(76, 175, 80, 0.2) !important;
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

.export-dropdown-wrapper {
  position: relative;
}

.toggle-sidebar-btn.active {
  background: rgba(255, 255, 255, 0.1);
  color: #fff;
}

.export-menu {
  position: absolute;
  top: calc(100% + 8px);
  right: 0;
  width: 180px;
  background: #1e1e1e;
  border: 1px solid #333;
  border-radius: 12px;
  box-shadow: 0 10px 25px rgba(0,0,0,0.5);
  display: flex;
  flex-direction: column;
  padding: 6px;
  z-index: 100;
}

.menu-header {
  font-size: 0.7rem;
  text-transform: uppercase;
  color: #666;
  font-weight: 700;
  padding: 6px 10px;
  letter-spacing: 0.5px;
}

.menu-item {
  display: flex;
  align-items: center;
  gap: 10px;
  background: transparent;
  border: none;
  width: 100%;
  padding: 8px 10px;
  border-radius: 8px;
  cursor: pointer;
  color: #ccc;
  text-align: left;
  transition: all 0.2s;
}

.menu-item:hover {
  background: #2a2a2a;
  color: #fff;
}

.item-text {
  display: flex;
  flex-direction: column;
}

.item-text span { font-size: 0.85rem; font-weight: 500; }
.item-text small { font-size: 0.7rem; color: #666; }

.menu-divider {
  height: 1px;
  background: #333;
  margin: 4px 0;
}

/* --- ТУМБЛЕР CLOUD SYNC В ШАПКЕ --- */
.header-sync-toggle {
  display: flex;
  align-items: center;
  gap: 8px;
  background: rgba(255, 255, 255, 0.03);
  padding: 4px 8px;
  border-radius: 8px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  transition: all 0.2s;
}

.header-sync-toggle:hover {
  background: rgba(255, 255, 255, 0.08);
}

.header-sync-toggle svg {
  color: #888;
  transition: color 0.3s;
}

.header-sync-toggle .synced-icon {
  color: #4caf50;
}

/* Мини-тумблер */
.switch-mini {
  position: relative;
  display: inline-block;
  width: 28px;
  height: 16px;
  flex-shrink: 0;
}

.switch-mini input {
  opacity: 0;
  width: 0;
  height: 0;
}

.slider-mini {
  position: absolute;
  cursor: pointer;
  top: 0; left: 0; right: 0; bottom: 0;
  background-color: #555;
  transition: .3s;
  border-radius: 16px;
}

.slider-mini:before {
  position: absolute;
  content: "";
  height: 12px;
  width: 12px;
  left: 2px;
  bottom: 2px;
  background-color: white;
  transition: .3s;
  border-radius: 50%;
}

.switch-mini input:checked + .slider-mini {
  background-color: #4caf50;
}

.switch-mini input:checked + .slider-mini:before {
  transform: translateX(12px);
}

/* Анимация появления меню */
.fade-scale-enter-active, .fade-scale-leave-active { transition: all 0.2s ease; }
.fade-scale-enter-from, .fade-scale-leave-to { opacity: 0; transform: scale(0.95) translateY(-5px); }

/* --- ПЕЧАТЬ (Обязательно сохраните этот блок в конце) --- */
@media print {
  .chat-interface, .messages-viewport {
    display: block !important;
    height: auto !important;
    overflow: visible !important;
    position: static !important;
    background-color: transparent !important;
  }
  .chat-header, .input-area {
    display: none !important;
  }
}
</style>