<!-- src/App.vue -->
<script setup lang="ts">
import {onMounted, onUnmounted, ref} from 'vue';
import { useAuthStore } from './stores/auth';
import { useConfigStore } from './stores/config';
import { useUIStore } from './stores/ui';
import { useChatStore } from './stores/chat';
import { useRouter } from 'vue-router';
import { useSessionStore } from './stores/sessions';
import BaseButton from './components/ui/BaseButton.vue';
import BaseSpinner from './components/ui/BaseSpinner.vue';
import BaseModal from './components/ui/BaseModal.vue';
import SidebarLeft from './components/layout/sidebar-left/SidebarLeft.vue';
import SubwaySurfersOverlay from './components/layout/SubwaySurfersOverlay.vue';
import ApiKeyModal from './components/modals/ApiKeyModal.vue';

import { printChat } from './utils/printService';
import { useResizable } from './composables/useResizable';

const sessionStore = useSessionStore();
const auth = useAuthStore();
const config = useConfigStore();
const ui = useUIStore();
const chat = useChatStore();
const router = useRouter();
const sharedChatId = ref<string | null>(null);
const isImporting = ref(false);

const { isDragging: isDraggingLeft, startDrag: startDragLeft } = useResizable(
    'left',
    (newWidth) => { ui.leftSidebarWidth = newWidth; },
    230,
    450
    );

const handleShortcuts = (e: KeyboardEvent) => {
  const code = e.code;
  if (e.key === 'Escape') {
    if (chat.isGenerating) chat.stopGeneration();
  }
  if ((e.ctrlKey || e.metaKey) && code === 'KeyS' && !e.altKey && !e.shiftKey) {
    e.preventDefault();

    if (chat.currentSessionId) {
      if (!auth.googleToken) {
        auth.loginWithGoogle().catch(err => console.warn('Google login cancelled', err));
      } else {
        if (!sessionStore.isSessionSaving(chat.currentSessionId)) {
          sessionStore.forceSyncToDrive(chat.currentSessionId);
        }
      }
    }
    return;
  }
  if ((e.ctrlKey || e.metaKey) && code === 'KeyP' && !e.altKey && !e.shiftKey) {
    e.preventDefault();
    printChat(chat.messages, chat.currentSession?.title);
    return;
  }
  if ((e.ctrlKey || e.metaKey) && e.altKey && code === 'KeyN') {
    e.preventDefault();
    chat.createNewChat();
    if (router.currentRoute.value.name !== 'chat') router.push('/');
    return;
  }
  if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
    if (code === 'KeyW') {
      e.preventDefault();
      chat.prevSession();
      if (router.currentRoute.value.name !== 'chat') router.push('/');
    }
    if (code === 'KeyS') {
      e.preventDefault();
      chat.nextSession();
      if (router.currentRoute.value.name !== 'chat') router.push('/');
    }
    if (code === 'KeyR') {
      e.preventDefault();
      chat.retryLastMessage();
      if (router.currentRoute.value.name !== 'chat') router.push('/');
    }
  }
};

onMounted(async () => {
  await sessionStore.initDB();
  if (auth.apiKey) config.refreshModels();
  window.addEventListener('keydown', handleShortcuts);

  window.addEventListener('afterprint', () => {
    ui.isPrinting = false;
  });

  const urlParams = new URLSearchParams(window.location.search);
  const chatId = urlParams.get('chat');
  if (chatId) {
    sharedChatId.value = chatId;
    window.history.replaceState({}, document.title, window.location.pathname);
    if (auth.googleToken) {
      await handleImport();
    }
  }
});

const handleImport = async () => {
  if (!sharedChatId.value) return;

  if (!auth.googleToken) {
    await auth.loginWithGoogle();
  }

  if (auth.googleToken) {
    isImporting.value = true;
    try {
      await sessionStore.importSharedChat(sharedChatId.value);
    } finally {
      isImporting.value = false;
      sharedChatId.value = null;
    }
  }
};

onUnmounted(() => {
  window.removeEventListener('keydown', handleShortcuts);
  window.removeEventListener('afterprint', () => ui.isPrinting = false);
});
</script>

<template>
  <div v-if="!sessionStore.isLoaded" class="db-loading-screen">
    <div class="spinner-wrapper mb-4">
      <BaseSpinner size="lg" color="var(--accent-color)" />
    </div>
    <p>Loading secure storage...</p>
  </div>

  <div v-else class="app-container" :style="{ '--left-width': ui.leftSidebarWidth + 'px', '--sidebar-right-width': ui.isRightSidebarOpen ? ui.rightSidebarWidth + 'px' : '0px' }">
    <ApiKeyModal />

    <BaseModal 
        :is-open="!!ui.errorMessage" 
        title="Error" 
        @close="ui.errorMessage = null"
    >
      <div class="error-modal-content">
        <p>{{ ui.errorMessage }}</p>
        <div class="modal-actions" style="margin-top: 1.25rem; display: flex; justify-content: flex-end;">
          <BaseButton variant="primary" @click="ui.errorMessage = null">OK</BaseButton>
        </div>
      </div>
    </BaseModal>

    <div v-if="sharedChatId" class="share-overlay">
      <div class="share-box">
        <template v-if="isImporting">
          <div class="spinner-wrapper mb-4">
            <BaseSpinner size="lg" color="var(--accent-color)" />
          </div>
          <h2>Downloading Chat...</h2>
          <p>Please wait while we fetch the messages from Google Drive.</p>
        </template>

        <template v-else>
          <h2>Shared Chat Detected</h2>
          <p>Someone shared a Gemini chat with you. Connect your Google Drive to download and view it.</p>
          <div style="display: flex; gap: 0.75rem; margin-top: 1.25rem;">
            <BaseButton
                variant="primary"
                :loading="auth.isGoogleSyncing || isImporting"
                style="flex: 1"
                @click="handleImport"
            >
              Connect & Open
            </BaseButton>
            <BaseButton
                variant="ghost"
                style="flex: 1"
                @click="sharedChatId = null"
            >
              Cancel
            </BaseButton>
          </div>
        </template>
      </div>
    </div>

    <div
        class="mobile-backdrop"
        :class="{ 'is-visible': ui.isLeftSidebarOpen }"
        @click="ui.closeAll"
    ></div>

    <div
        class="sidebar-left-wrapper"
        :inert="!ui.isLeftSidebarOpen"
        :class="{
          'collapsed': !ui.isLeftSidebarOpen,
          'no-transition': isDraggingLeft
        }"
    >
      <SidebarLeft />
      <div class="sidebar-resizer" @mousedown="startDragLeft"></div>
    </div>

    <main class="main-content">
      <RouterView />
    </main>

    <SubwaySurfersOverlay />
  </div>
</template>

<style lang="scss" scoped>
.app-container {
  display: flex;
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  overflow: hidden;
  background: var(--color-background);
}

.main-content {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  position: relative;
  z-index: 1;
}

.db-loading-screen {
  display: flex;
  flex-direction: column;
  width: 100vw;
  height: 100vh;
  align-items: center;
  justify-content: center;
  background: var(--color-background);
  color: var(--accent-color);
  font-family: system-ui, sans-serif;
  z-index: var(--z-overlay);

  .spinner-wrapper {
    margin-bottom: 1rem;
  }

  p {
    color: var(--color-text-muted);
    font-size: 0.9rem;
  }
}

.sidebar-left-wrapper {
  width: var(--left-width);
  height: 100%;
  flex-shrink: 0;
  border-right: 0.0625rem solid var(--color-border);
  background: var(--color-sidebar);
  transition: transform 0.3s cubic-bezier(0.25, 0.8, 0.25, 1), width 0.3s ease;
  z-index: var(--z-sidebar);
  position: relative;

  &.no-transition {
    transition: none !important;
  }

  &.collapsed {
    width: 0 !important;
    border-right: none;

    .sidebar-resizer {
      display: none;
      pointer-events: none;
    }

    @media (max-width: 48rem) {
      transform: translateX(-100%);
      border-right: 0.0625rem solid var(--color-border);
    }
  }

  @media (max-width: 48rem) {
    position: absolute;
    left: 0;
    top: 0;
    bottom: 0;
    width: 17.5rem !important;
    transform: translateX(0);
    box-shadow: 0.3125rem 0 0.9375rem rgba(0, 0, 0, 0.5);
  }
}

.sidebar-resizer {
  position: absolute;
  top: 0;
  right: calc(var(--sidebar-resizer-width) / -2);
  bottom: 0;
  width: var(--sidebar-resizer-width);
  cursor: col-resize;
  z-index: var(--z-sidebar-resizer);
  background: transparent;
  transition: background var(--transition-normal) ease;

  &:hover,
  .sidebar-left-wrapper.no-transition & {
    background: var(--accent-color);
    opacity: 0.5;
  }

  @media (max-width: 48rem) {
    display: none;
  }
}

.mobile-backdrop {
  display: none;
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.6);
  backdrop-filter: blur(0.125rem);
  z-index: 40;
  opacity: 0;
  transition: opacity 0.3s;
  pointer-events: none;

  @media (max-width: 48rem) {
    display: block;

    &.is-visible {
      opacity: 1;
      pointer-events: auto;
    }
  }
}

.share-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0,0,0,0.8);
  backdrop-filter: blur(0.3125rem);
  z-index: var(--z-tooltip);
  display: flex;
  align-items: center;
  justify-content: center;
}

.share-box {
  background: var(--color-card);
  padding: 1.875rem;
  border-radius: 1rem;
  border: 0.0625rem solid var(--color-border);
  max-width: 25rem;
  text-align: center;

  .spinner-wrapper {
    display: flex;
    justify-content: center;
    margin-bottom: 1rem;
  }

  h2 {
    margin: 0 0 0.625rem 0;
    color: var(--color-text-primary);
  }

  p {
    margin: 0;
    color: var(--color-text-secondary);
    font-size: 0.9rem;
    line-height: 1.5;
  }
}

@media print {
  :global(html), :global(body), :global(#app) {
    height: auto !important;
    overflow: visible !important;
    position: static !important;
    background: var(--color-background) !important;
  }

  :global(.app-container), :global(.main-content) {
    position: static !important;
    height: auto !important;
    overflow: visible !important;
    display: block !important;
  }

  :global(.sidebar-left-wrapper),
  :global(.sidebar-right-wrapper),
  :global(.sidebar-resizer),
  :global(.mobile-backdrop),
  :global(.modal-overlay),
  :global(.db-loading-screen) {
    display: none !important;
  }

  :global(*) {
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
  }
}
</style>