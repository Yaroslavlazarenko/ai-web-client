<!-- src/components/layout/ChatInterface.vue -->
<script setup lang="ts">
import { ref, nextTick, onMounted, onUnmounted } from 'vue';
import { useChatStore } from '../../stores/chat';
import { useUIStore } from '../../stores/ui';
import { useSessionStore } from '../../stores/sessions';
import { useAuthStore } from '../../stores/auth';
import { shareDriveFile } from '../../utils/drive';
import { printChat } from '../../utils/printService';

import ChatWindow from '../chat/ChatWindow.vue';
import ChatInput from '../chat/input/ChatInput.vue';

// --- БАЗОВЫЕ КОМПОНЕНТЫ И ИКОНКИ ---
import BaseButton from '../ui/BaseButton.vue';
import BaseSwitch from '../ui/BaseSwitch.vue';
import BaseSpinner from '../ui/BaseSpinner.vue';

import {
  PanelLeftClose, Menu, PanelRightClose, Edit2, Zap, Cloud,
  Share, FileText, Code, Printer, CheckCircle2
} from 'lucide-vue-next';

const chat = useChatStore();
const ui = useUIStore();
const sessionStore = useSessionStore();
const auth = useAuthStore();

const isSharing = ref(false);
const sharingRole = ref<'reader' | 'writer' | null>(null);
const successRole = ref<'reader' | 'writer' | null>(null);
const shareCache = ref<{ fileId: string, role: string } | null>(null);

const showExportMenu = ref(false);
const exportMenuRef = ref<HTMLElement | null>(null);

const showSuccessState = (role: 'reader' | 'writer') => {
  successRole.value = role;
  setTimeout(() => {
    successRole.value = null;
  }, 2000);
};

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

// --- ЗАКРЫТИЕ МЕНЮ ЭКСПОРТА ---
const handleClickOutside = (event: MouseEvent) => {
  if (exportMenuRef.value && !exportMenuRef.value.contains(event.target as Node)) {
    showExportMenu.value = false;
  }
};

onMounted(() => document.addEventListener('click', handleClickOutside));
onUnmounted(() => document.removeEventListener('click', handleClickOutside));

// --- ЛОГИКА GOOGLE DRIVE SHARE ---
const handleGetShareLink = async (role: 'reader' | 'writer') => {
  if (!auth.googleToken) { alert('Connect Google Drive first!'); return; }
  if (!chat.currentSession || chat.messages.length === 0) {
    alert('Cannot share an empty chat.'); return;
  }

  isSharing.value = true;
  sharingRole.value = role;

  const attemptShare = async (forceNewFile = false) => {
    if (!chat.currentSession?.driveFileId || forceNewFile) {
      if (chat.currentSession?.id) {
        chat.clearDriveFileId(chat.currentSession.id);
      }
      await sessionStore.forceSyncToDrive(chat.currentSession!.id);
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

// --- ЛОГИКА ЭКСПОРТА (MD, TXT, PDF) ---
const stripMarkdown = (text: string): string => {
  return text
      .replace(/^#+\s+/gm, '')
      .replace(/(\*\*|__)(.*?)\1/g, '$2')
      .replace(/(\*|_)(.*?)\1/g, '$2')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/```[\s\S]*?```/g, '<code block>')
      .replace(/\[([^\]]+)\]\([^\)]+\)/g, '$1')
      .replace(/^>\s+/gm, '')
      .replace(/^\s*[-*+]\s+/gm, '• ')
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
  showExportMenu.value = false;

  if (!chat.currentSession || chat.messages.length === 0) return;

  const rawTitle = chat.currentSession.title || 'Chat Export';
  const safeTitle = rawTitle.replace(/[/\\?%*:|"<>]/g, '-').trim();

  if (format === 'pdf') {
    printChat(chat.messages, chat.currentSession?.title);
    return;
  }

  let content = '';

  if (format === 'md') content += `# ${rawTitle}\n\n`;
  if (format === 'txt') content += `${rawTitle.toUpperCase()}\n${'='.repeat(rawTitle.length)}\n\n`;

  chat.messages.forEach(m => {
    if (m.role === 'error') return;

    const roleName = m.role === 'user' ? 'You' : 'Gemini';
    const time = new Date(m.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    let msgText = m.text;
    if (format === 'txt') msgText = stripMarkdown(msgText);

    if (format === 'md') {
      content += `### ${roleName} (${time}):\n${msgText}\n`;
    } else {
      content += `[${time}] ${roleName.toUpperCase()}:\n${msgText}\n`;
    }

    if (m.attachments?.length) {
      m.attachments.forEach(att => {
        if (format === 'md') content += `> 📎 Attached: *${att.name}*\n`;
        else content += `[Attachment: ${att.name}]\n`;
      });
      content += '\n';
    }

    content += format === 'md' ? `\n---\n\n` : `\n${'-'.repeat(40)}\n\n`;
  });

  if (format === 'md') triggerDownload(content, `${safeTitle}.md`, 'text/markdown');
  if (format === 'txt') triggerDownload(content, `${safeTitle}.txt`, 'text/plain');
};
</script>

<template>
  <section class="chat-interface">
    <header class="chat-header">

      <!-- ЛЕВАЯ ЧАСТЬ -->
      <div class="header-left">
        <!-- Кнопка сайдбара (Динамическая иконка) -->
        <BaseButton class="toggle-sidebar-btn" @click="ui.toggleLeft" title="Toggle Sidebar">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path v-if="ui.isLeftSidebarOpen" d="M19 12H5M12 19l-7-7 7-7"/>
            <path v-else d="M3 12h18M3 6h18M3 18h18"/>
          </svg>
        </BaseButton>

        <!-- Название чата -->
        <div v-if="!isEditingTitle" class="chat-title-container" @click="startEditTitle" title="Click to rename">
          <span class="chat-title">{{ chat.currentSession?.title || 'New Chat' }}</span>
          <Edit2 :size="12" class="edit-icon" />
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

        <!-- Счетчик токенов -->
        <div class="token-counter mobile-hide" @click="chat.updateSessionTokens(true)">
          <BaseSpinner v-if="chat.isCountingTokens" size="sm" class="token-icon" />
          <Zap v-else :size="14" class="token-icon static-icon" />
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

        <!-- ТУМБЛЕР CLOUD SYNC -->
        <div
            v-if="auth.googleToken && chat.currentSession"
            class="header-sync-toggle"
            :title="chat.currentSession.cloudSync ? 'Auto-syncing to Drive' : 'Sync paused'"
        >
          <Cloud :size="18" :class="{ 'synced-icon': chat.currentSession.cloudSync }" />
          <BaseSwitch
              :model-value="chat.currentSession.cloudSync || false"
              @update:model-value="val => chat.setCloudSync(chat.currentSessionId!, val)"
              size="sm"
          />
        </div>

        <!-- КНОПКА ЭКСПОРТА С МЕНЮ -->
        <div class="export-dropdown-wrapper" ref="exportMenuRef">
          <BaseButton class="toggle-sidebar-btn" :class="{ 'active': showExportMenu }" @click="showExportMenu = !showExportMenu" title="Share / Export" :disabled="chat.messages.length === 0">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><polyline points="16 6 12 2 8 6"/><line x1="12" y1="2" x2="12" y2="15"/>
            </svg>
          </BaseButton>

          <!-- Выпадающее меню -->
          <Transition name="fade-scale">
            <div v-if="showExportMenu" class="export-menu">
              <div class="menu-header">Export Chat</div>

              <BaseButton class="menu-item" @click="handleExport('md')">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/></svg>
                <div class="item-text"><span>Markdown</span><small>.md file</small></div>
              </BaseButton>

              <button class="menu-item" @click="handleExport('txt')">
                <FileText :size="16" />
                <div class="item-text">
                  <span>Plain Text</span>
                  <small>.txt file</small>
                </div>
              </button>

              <button class="menu-item" @click.stop="() => handleGetShareLink('reader')" :disabled="isSharing">
                <!-- Динамические иконки шаринга -->
                <BaseSpinner v-if="sharingRole === 'reader'" size="sm" style="color: var(--accent-color)" />
                <CheckCircle2 v-else-if="successRole === 'reader'" :size="16" style="color: #4caf50;" />
                <Cloud v-else :size="16" />

                <div class="item-text" :style="successRole === 'reader' ? 'color: #4caf50;' : ''">
                  <span v-if="successRole === 'reader'" style="font-weight: bold;">Copied to clipboard!</span>
                  <span v-else-if="sharingRole === 'reader'">Generating link...</span>
                  <span v-else>Share (View Only)</span>
                  <small v-if="!sharingRole && !successRole">They get a copy</small>
                </div>
              </button>

              <div class="menu-divider"></div>

              <button class="menu-item" @click="handleExport('pdf')">
                <Printer :size="16" />
                <div class="item-text">
                  <span>Print / PDF</span>
                  <small>Save as PDF</small>
                </div>
              </button>
            </div>
          </Transition>
        </div>

        <!-- Правый сайдбар -->
        <BaseButton class="toggle-sidebar-btn" @click="ui.toggleRight" title="Toggle Settings">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path v-if="ui.isRightSidebarOpen" d="M5 12h14M12 5l7 7-7 7"/>
            <path v-else d="M19 12H5M12 19l-7-7 7-7"/>
          </svg>
        </BaseButton>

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

<style scoped lang="scss">
/* --- АНИМАЦИИ --- */
@keyframes tokenPop {
  0% { opacity: 0; transform: scale(0.8) translateX(-5px); }
  100% { opacity: 1; transform: scale(1) translateX(0); }
}

.base-button.toggle-sidebar-btn {
  background: transparent !important;
  border: none !important;
  color: #888 !important;
  padding: 8px !important;
  border-radius: 8px !important;
  width: auto; height: auto;

  &:hover { background: rgba(255, 255, 255, 0.05) !important; color: #fff !important; }
  &.active { background: rgba(255, 255, 255, 0.1) !important; color: #fff !important; }
}

.base-button.menu-item {
  background: transparent !important;
  border: none !important;
  width: 100% !important;
  padding: 8px 10px !important;
  border-radius: 8px !important;
  justify-content: flex-start !important;
  color: #ccc !important;

  &:hover { background: #2a2a2a !important; color: #fff !important; }
  &:disabled { opacity: 0.5; cursor: not-allowed; }
}

.fade-scale-enter-active,
.fade-scale-leave-active {
  transition: all 0.2s ease;
}

.fade-scale-enter-from,
.fade-scale-leave-to {
  opacity: 0;
  transform: scale(0.95) translateY(-5px);
}

.typing-indicator {
  font-size: 0.8rem;
  color: #888;
  font-style: italic;
  white-space: nowrap;
}

@media (max-width: 600px) {
  .mobile-hide {
    display: none !important;
  }
}

/* --- ГЛАВНЫЙ КОНТЕЙНЕР --- */
.chat-interface {
  display: flex;
  flex-direction: column;
  height: 100%;
  width: 100%;
  background-color: #212121;
  overflow: hidden;

  @media print {
    display: block !important;
    height: auto !important;
    overflow: visible !important;
    position: static !important;
    background-color: transparent !important;
  }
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

  @media (max-width: 768px) { padding: 0 16px; }
  @media (max-width: 600px) { padding: 0 10px; }
  @media print { display: none !important; }

  .header-left {
    display: flex;
    align-items: center;
    gap: 12px;
    flex: 1;
    min-width: 0;
    padding-right: 16px;

    @media (max-width: 600px) { padding-right: 8px; }
  }

  .header-right {
    display: flex;
    align-items: center;
    gap: 12px;
    flex-shrink: 0;
  }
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

  &:hover {
    background: rgba(255, 255, 255, 0.05);
    .edit-icon { opacity: 1; }
  }

  @media (max-width: 768px) { max-width: 200px; }
  @media (max-width: 600px) { max-width: 150px; }

  .chat-title {
    font-size: 0.95rem;
    font-weight: 400;
    color: #ddd;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    display: block;

    @media (max-width: 600px) { font-size: 0.9rem; }
  }

  .edit-icon {
    color: #888;
    opacity: 0;
    transition: opacity 0.2s;
    flex-shrink: 0;
  }
}

.chat-title-edit {
  flex-shrink: 0;
  width: 250px;

  input {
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
}

/* --- СЧЕТЧИК ТОКЕНОВ --- */
.token-counter {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 5px 12px;
  background: rgba(255, 255, 255, 0.03);
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 8px;
  font-size: 0.75rem;
  color: #999;
  transition: all 0.2s cubic-bezier(0.25, 0.8, 0.25, 1);
  cursor: pointer;
  user-select: none;
  flex-shrink: 0;

  &:hover {
    background: rgba(255, 255, 255, 0.08);
    border-color: rgba(255, 255, 255, 0.3);
    color: #ddd;
    .static-icon { opacity: 1; }
  }

  &:active { transform: scale(0.96); }

  .token-icon {
    color: var(--accent-color);
    flex-shrink: 0;
    &.static-icon { opacity: 0.6; transition: opacity 0.2s; }
  }

  .token-label { font-weight: 500; transition: color 0.2s; }

  .token-value {
    color: var(--accent-color);
    font-weight: 700;
    font-family: 'Fira Code', 'Cascadia Code', monospace;
  }

  .token-plus {
    display: inline-flex;
    align-items: center;
    padding: 1px 5px;
    background: rgba(16, 185, 129, 0.15);
    color: #10b981;
    border-radius: 4px;
    font-weight: 600;
    font-family: 'Fira Code', monospace;
    font-size: 0.7rem;
    animation: tokenPop 0.3s cubic-bezier(0.175, 0.885, 0.32, 1.275);
  }
}

/* --- ТУМБЛЕР CLOUD SYNC --- */
.header-sync-toggle {
  display: flex;
  align-items: center;
  gap: 8px;
  background: rgba(255, 255, 255, 0.03);
  padding: 4px 8px;
  border-radius: 8px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  transition: all 0.2s;

  &:hover { background: rgba(255, 255, 255, 0.08); }

  svg {
    color: #888;
    transition: color 0.3s;
    &.synced-icon { color: #4caf50; }
  }
}

/* --- МЕНЮ ЭКСПОРТА --- */
.export-dropdown-wrapper {
  position: relative;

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

      &:hover { background: #2a2a2a; color: #fff; }
      &:disabled { opacity: 0.5; cursor: not-allowed; }

      .item-text {
        display: flex;
        flex-direction: column;
        span { font-size: 0.85rem; font-weight: 500; }
        small { font-size: 0.7rem; color: #666; }
      }
    }

    .menu-divider {
      height: 1px;
      background: #333;
      margin: 4px 0;
    }
  }
}

/* --- ОБЛАСТЬ СООБЩЕНИЙ И ВВОДА --- */
.messages-viewport {
  flex-grow: 1;
  position: relative;
  overflow: hidden;

  @media print {
    display: block !important;
    height: auto !important;
    overflow: visible !important;
    position: static !important;
    background-color: transparent !important;
  }
}

.input-area {
  padding: 0 24px 6px 24px;
  display: flex;
  justify-content: center;
  background: linear-gradient(to top, #212121 80%, transparent);

  @media (max-width: 768px) { padding: 12px; }
  @media (max-width: 600px) { padding: 0 10px 10px; }
  @media print { display: none !important; }

  .input-wrapper {
    width: 100%;
    max-width: 800px;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
}
</style>