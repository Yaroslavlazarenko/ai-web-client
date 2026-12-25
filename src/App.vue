<!-- src/App.vue -->
<!--
  App.vue — the persistent root shell wrapping the router outlet. Beyond the layout
  (left sidebar + resizer, main content, global modals, Subway Surfers overlay), on
  mount it loads the IndexedDB session database and initializes the auth/config
  stores, and it owns several app-wide concerns: global keyboard shortcuts (Esc =
  stop generation, Ctrl+S = sync to Drive, Ctrl+P = print, Ctrl+Alt+N = new chat,
  Alt+W/S/R = session nav), mobile swipe-to-close gestures (with iOS back-swipe
  interception), KaTeX-aware clipboard copying, print mode, and shared-chat import
  from a `?chat=` URL parameter.
-->
<script setup lang="ts">
import {defineAsyncComponent, onMounted, onUnmounted, ref, watch} from 'vue';
import { useAuthStore } from './stores/auth';
import { useConfigStore } from './stores/config';
import { useUIStore } from './stores/ui';
import { useChatStore } from './stores/chat';
import { useRouter, useRoute } from 'vue-router';
import { useSessionStore } from './stores/sessions';
import { applyRemoteConfig } from './composables/useConfigImport';
import BaseButton from './components/ui/BaseButton.vue';
import BaseSpinner from './components/ui/BaseSpinner.vue';
import BaseModal from './components/ui/BaseModal.vue';
import SidebarLeft from './components/layout/sidebar-left/SidebarLeft.vue';
import { lazyOverlay } from './utils/lazyOverlay';
import { preloadChunks, whenIdle } from './utils/preload';

import { printChat } from './utils/printService';
import { useResizable } from './composables/useResizable';
import { ensureDBConnection, closeDB } from './utils/db';

const sessionStore = useSessionStore();
const auth = useAuthStore();
const config = useConfigStore();
const ui = useUIStore();
const chat = useChatStore();
const router = useRouter();
const route = useRoute();
const sharedChatId = ref<string | null>(null);

// Rarely needed overlays: each is loaded and mounted on first use
const SubwaySurfersOverlay = lazyOverlay(() => import('./components/layout/SubwaySurfersOverlay.vue'), () => ui.isSubwaySurfersMode);
const SnowOverlay = lazyOverlay(() => import('./components/layout/SnowOverlay.vue'), () => ui.isSnowEnabled);
const ApiKeyModal = lazyOverlay(() => import('./components/modals/ApiKeyModal.vue'), () => auth.showAuthModal);
const RenameSessionModal = lazyOverlay(() => import('./components/modals/RenameSessionModal.vue'), () => !!ui.renamingSessionId);
const BackupModal = lazyOverlay(() => import('./components/modals/BackupModal.vue'), () => ui.isBackupModalOpen);
const ConfigShareModal = lazyOverlay(() => import('./components/modals/ConfigShareModal.vue'), () => ui.isConfigShareModalOpen);
const CategoryModal = lazyOverlay(() => import('./components/modals/CategoryModal.vue'), () => ui.isCategoryModalOpen);

// The Btw window opens itself on the `open-btw` event; the request that causes it to load
// is handed over through `initialRequest`.
const btwRequest = ref<any>(null);
const BtwChatWindow = defineAsyncComponent(() => import('./components/chat/BtwChatWindow.vue'));
const handleFirstBtwRequest = (e: Event) => {
  btwRequest.value = (e as CustomEvent).detail;
  window.removeEventListener('open-btw', handleFirstBtwRequest);
};
window.addEventListener('open-btw', handleFirstBtwRequest);
const isImporting = ref(false);

const { isDragging: isDraggingLeft, startDrag: startDragLeft } = useResizable(
    'left',
    (newWidth) => { ui.leftSidebarWidth = newWidth; },
    230,
    450
);

watch(isDraggingLeft, (val) => {
  ui.isDraggingLeft = val;
});

const handleGlobalCopy = (event: ClipboardEvent) => {
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed) return;

  const range = selection.getRangeAt(0);

  const getClosestMath = (node: Node | null) => {
    if (!node) return null;
    const el = node instanceof Element ? node : node.parentElement;
    return el?.closest('.copyable-math, .math-block-wrapper');
  };

  let selectionModified = false;
  const startMath = getClosestMath(range.startContainer);
  if (startMath) {
    range.setStartBefore(startMath);
    selectionModified = true;
  }

  const endMath = getClosestMath(range.endContainer);
  if (endMath) {
    range.setEndAfter(endMath);
    selectionModified = true;
  }

  const container = document.createElement('div');
  for (let i = 0; i < selection.rangeCount; i++) {
    container.appendChild(selection.getRangeAt(i).cloneContents());
  }

  const mathElements = container.querySelectorAll('.copyable-math, .copyable-math-block');
  const codeHeaders = container.querySelectorAll('.code-header');
  
  if (mathElements.length === 0 && codeHeaders.length === 0 && !selectionModified) {
    return; // Nothing to do if there is no math and no code blocks
  }

  codeHeaders.forEach(header => header.remove());
  
  // Forcibly strip any visual cruft that may have slipped into the clipboard buffer
  container.querySelectorAll('.katex-html, .katex-mathml').forEach(el => el.remove());

  // First handle block formulas (math-block-wrapper)
  const mathBlocks = container.querySelectorAll('.math-block-wrapper');
  mathBlocks.forEach(wrapper => {
    // Inside the wrapper, find the element carrying data-clipboard-code
    const dataEl = wrapper.querySelector('[data-clipboard-code]');
    const rawLatex = dataEl ? decodeURIComponent(dataEl.getAttribute('data-clipboard-code') || '') : '';
    
    if (rawLatex) {
      const textFormat = `\n$$\n${rawLatex}\n$$\n`;
      const textNode = document.createTextNode(textFormat);
      if (wrapper.parentNode) {
        wrapper.parentNode.replaceChild(textNode, wrapper);
      }
    }
  });

  // Then handle inline formulas
  const inlineMaths = container.querySelectorAll('.copyable-math');
  inlineMaths.forEach(el => {
    const rawLatex = decodeURIComponent(el.getAttribute('data-clipboard-code') || '');
    const isMultiline = rawLatex.includes('\n') || rawLatex.includes('\\begin');
    const textFormat = isMultiline ? `\n$$\n${rawLatex}\n$$\n` : `$${rawLatex}$`;

    const textNode = document.createTextNode(textFormat);
    if (el.parentNode) {
      el.parentNode.replaceChild(textNode, el);
    }
  });

  container.style.position = 'absolute';
  container.style.left = '-9999px';
  container.style.whiteSpace = 'pre-wrap'; // critical for preserving line breaks!
  document.body.appendChild(container);

  const cleanText = container.innerText;
  document.body.removeChild(container);

  if (event.clipboardData) {
    event.clipboardData.setData('text/plain', cleanText);
    event.preventDefault();
  }
};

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
          sessionStore.forceSyncToDrive(chat.currentSessionId, { manual: true });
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
  // Must come before the plain new-chat check below, which doesn't look at Shift
  if ((e.ctrlKey || e.metaKey) && e.altKey && e.shiftKey && code === 'KeyN') {
    e.preventDefault();
    chat.createTemporaryChat();
    if (router.currentRoute.value.name !== 'chat') router.push('/');
    return;
  }
  if ((e.ctrlKey || e.metaKey) && e.altKey && code === 'KeyN') {
    e.preventDefault();
    chat.createNewChat();
    if (router.currentRoute.value.name !== 'chat') router.push('/');
    return;
  }
  // Alt/Option+Shift+R: regenerate the last response with the alternative model
  if (e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && code === 'KeyR') {
    e.preventDefault();
    chat.retryLastMessage(true);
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

// Sidebars close is handled via backdrop clicks, close buttons, and swipe-to-close gestures.
// No dummy history pushState is used to avoid native back-swipe page-dragging on mobile.

// --- SWIPE-TO-CLOSE FOR THE SIDEBARS ON MOBILE ---
let sidebarTouchStartX = 0;
let sidebarTouchStartY = 0;
let isSidebarSwipeCandidate = false;

const isHorizontalScrollable = (target: EventTarget | null): boolean => {
  let curr = target as HTMLElement | null;
  while (curr && curr !== document.body && curr !== document.documentElement) {
    if (
      curr.hasAttribute?.('data-no-swipe') ||
      curr.classList?.contains('bubbles-scroll-track') ||
      curr.classList?.contains('unified-bubbles-container')
    ) {
      return true;
    }
    const style = window.getComputedStyle(curr);
    if ((style.overflowX === 'auto' || style.overflowX === 'scroll') && curr.scrollWidth > curr.clientWidth) {
      return true;
    }
    curr = curr.parentElement;
  }
  return false;
};

const handleSidebarTouchStart = (e: TouchEvent) => {
  if (window.innerWidth >= 768) return;
  if (!ui.isLeftSidebarOpen && !ui.isRightSidebarOpen) return;

  const target = e.target as HTMLElement | null;

  // Never intercept touch or swipe gestures when touching inside horizontally scrollable areas
  // (e.g. the folder bubbles list), allowing users to smoothly browse folders on phones.
  if (isHorizontalScrollable(target)) {
    isSidebarSwipeCandidate = false;
    return;
  }

  const touch = e.touches[0];
  sidebarTouchStartX = touch.clientX;
  sidebarTouchStartY = touch.clientY;
  
  // If the touch starts near the screen edges (the system back/forward gesture zone)
  // while a sidebar is open, fully prevent the default touchstart behavior.
  // This reliably disables the browser's native whole-page drag animation on iOS Safari and Android Chrome.
  // Skip interactive controls: preventing touchstart also cancels the synthesized click,
  // which made edge-aligned buttons (e.g. the MCP pencil, the providers "+") untappable.
  const isInteractive = !!target?.closest('button, a, input, textarea, select, label, [role="button"], [role="switch"]');
  if (!isInteractive && (touch.clientX < 40 || touch.clientX > window.innerWidth - 40)) {
    if (e.cancelable) {
      e.preventDefault();
    }
  }
  
  if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
    // If the swipe starts from the very left edge, still allow closing (the system "Back" gesture zone)
    if (touch.clientX >= 35) {
      isSidebarSwipeCandidate = false;
      return;
    }
  }

  isSidebarSwipeCandidate = true;
};

const handleSidebarTouchMove = (e: TouchEvent) => {
  if (window.innerWidth >= 768 || !isSidebarSwipeCandidate) return;
  if (!ui.isLeftSidebarOpen && !ui.isRightSidebarOpen) return;

  const target = e.target as HTMLElement | null;
  if (isHorizontalScrollable(target)) {
    isSidebarSwipeCandidate = false;
    return;
  }

  const touch = e.touches[0];
  const deltaX = touch.clientX - sidebarTouchStartX;
  const deltaY = touch.clientY - sidebarTouchStartY;

  // If the swipe is mostly vertical, ignore it
  if (Math.abs(deltaY) > Math.abs(deltaX)) {
    return;
  }

  // 1. Intercept the system "Back" gesture (swipe from the left edge) to prevent the browser's ugly whole-page drag
  if (sidebarTouchStartX < 40 && deltaX > 10) {
    if (e.cancelable) e.preventDefault();
    
    if (deltaX > 40) {
      ui.isLeftSidebarOpen = false;
      ui.isRightSidebarOpen = false;
      isSidebarSwipeCandidate = false;
    }
    return;
  }

  // 2. Left menu open: swipe left to close
  if (ui.isLeftSidebarOpen && deltaX < -15) {
    if (e.cancelable) e.preventDefault();
    if (deltaX < -50) {
      ui.isLeftSidebarOpen = false;
      isSidebarSwipeCandidate = false;
    }
    return;
  }

  // 3. Right menu open: swipe right to close
  if (ui.isRightSidebarOpen && deltaX > 15) {
    if (e.cancelable) e.preventDefault();
    if (deltaX > 50) {
      ui.isRightSidebarOpen = false;
      isSidebarSwipeCandidate = false;
    }
    return;
  }
};

const handleSidebarTouchEnd = () => {
  isSidebarSwipeCandidate = false;
};

let lastResumeRefresh = Date.now();

const handleVisibilityOrResume = () => {
  if (document.visibilityState === 'visible') {
    ensureDBConnection().catch(err => console.warn('Failed to reconnect IndexedDB on resume:', err));
    // If the tab was inactive for more than 10 minutes, refresh models in background
    if (Date.now() - lastResumeRefresh > 10 * 60 * 1000) {
      lastResumeRefresh = Date.now();
      config.refreshAllProviders(true);
    }
  }
};

const handlePageShow = (e: PageTransitionEvent) => {
  // e.persisted is true when restored from mobile bfcache (iOS Safari / Android Chrome)
  if (e.persisted) {
    closeDB();
  }
  ensureDBConnection().catch(err => console.warn('Failed to ensure IndexedDB on pageshow:', err));
};

const isInviteFlowInitialized = ref(false);

const extractInviteToken = (): string => {
  const urlParams = new URLSearchParams(window.location.search);
  const hash = window.location.hash;
  const path = window.location.pathname;
  let token = urlParams.get('c') || urlParams.get('token') || '';
  if (!token && path.startsWith('/c/')) {
    token = path.slice(3).split('/')[0];
  } else if (!token && hash.startsWith('#c=')) {
    token = hash.slice(3).split('&')[0];
  }
  return token.trim();
};

const handleInviteTokenFromUrl = async (): Promise<boolean> => {
  const token = extractInviteToken();
  if (!token) return false;

  auth.showAuthModal = false;
  try {
    const utilsBase = config.getEffectiveToolsUrl();
    let remoteConfig: any = null;

    try {
      const resp = await fetch(`${utilsBase}/share/${encodeURIComponent(token)}?_t=${Date.now()}`, {
        cache: 'no-store',
      });
      if (resp.ok) {
        remoteConfig = await resp.json();
      }
    } catch (netErr) {
      console.warn('Network error fetching remote invite config:', netErr);
    }

    if (remoteConfig) {
      await applyRemoteConfig(remoteConfig, { refreshLive: true });
      if (
        window.location.pathname.startsWith('/c/') ||
        window.location.search.includes('c=') ||
        window.location.search.includes('token=') ||
        window.location.hash.startsWith('#c=')
      ) {
        await router.replace('/');
      }
      return true;
    } else if (config.customProviders.length === 0) {
      auth.showAuthModal = true;
    }
  } catch (e) {
    console.error('Failed to auto-apply cloud config:', e);
    if (config.customProviders.length === 0) {
      auth.showAuthModal = true;
    }
  }
  return false;
};

watch(() => route.fullPath, async () => {
  if (!isInviteFlowInitialized.value) return;
  if (
    route.path.startsWith('/c/') ||
    route.query.c ||
    route.query.token ||
    route.hash.startsWith('#c=')
  ) {
    await handleInviteTokenFromUrl();
  }
});

onMounted(async () => {
  await sessionStore.initDB();
  chat.resumeInFlightTasks();
  window.addEventListener('keydown', handleShortcuts);
  window.addEventListener('copy', handleGlobalCopy);

  // Register the mobile swipe gestures
  window.addEventListener('touchstart', handleSidebarTouchStart, { passive: false });
  window.addEventListener('touchmove', handleSidebarTouchMove, { passive: false });
  window.addEventListener('touchend', handleSidebarTouchEnd, { passive: true });

  // Re-establish IndexedDB when unlocking the phone or returning to tab
  document.addEventListener('visibilitychange', handleVisibilityOrResume);
  window.addEventListener('pageshow', handlePageShow);
  window.addEventListener('focus', handleVisibilityOrResume);

  window.addEventListener('afterprint', () => {
    ui.isPrinting = false;
  });

  const urlParams = new URLSearchParams(window.location.search);
  const chatId = urlParams.get('chat');
  if (chatId) {
    sharedChatId.value = chatId;
    window.history.replaceState({}, document.title, window.location.pathname);
    await handleImport();
  }

  const appliedInvite = await handleInviteTokenFromUrl();
  isInviteFlowInitialized.value = true;

  if (!appliedInvite) {
    const hash = window.location.hash;
    if (hash && hash.includes('config=')) {
      auth.showAuthModal = false;
      ui.openConfigShareModal();
    } else if (urlParams.get('config')) {
      auth.showAuthModal = false;
      ui.openConfigShareModal();
    }
    // Let the first screen settle: these only refresh data that is already shown from cache
    await whenIdle();
    config.refreshAllProviders(true);
    config.syncManagedSkills();
  }
  preloadChunks();
});

const handleImport = async () => {
  if (!sharedChatId.value) return;

  isImporting.value = true;
  try {
    await sessionStore.importSharedChat(sharedChatId.value);
  } finally {
    isImporting.value = false;
    sharedChatId.value = null;
  }
};

onUnmounted(() => {
  window.removeEventListener('open-btw', handleFirstBtwRequest);
  window.removeEventListener('keydown', handleShortcuts);
  window.removeEventListener('copy', handleGlobalCopy);
  window.removeEventListener('afterprint', () => ui.isPrinting = false);
  
  // Tear down the mobile swipe gestures
  window.removeEventListener('touchstart', handleSidebarTouchStart);
  window.removeEventListener('touchmove', handleSidebarTouchMove);
  window.removeEventListener('touchend', handleSidebarTouchEnd);

  // Tear down connection lifecycle listeners
  document.removeEventListener('visibilitychange', handleVisibilityOrResume);
  window.removeEventListener('pageshow', handlePageShow);
  window.removeEventListener('focus', handleVisibilityOrResume);
});
</script>

<template>
  <div v-if="!sessionStore.isLoaded" class="db-loading-screen">
    <div class="spinner-wrapper mb-4">
      <BaseSpinner size="lg" color="var(--accent-color)" />
    </div>
    <p>Loading secure storage...</p>
  </div>

  <div v-else class="app-container" :style="{ 
      '--left-width': ui.leftSidebarWidth + 'px', 
      '--sidebar-right-width': ui.isRightSidebarOpen ? ui.rightSidebarWidth + 'px' : '0px',
      '--main-margin-left': '0px'
    }">
    <ApiKeyModal />
    <RenameSessionModal />
    <!-- Floating "by the way" side chat (opened from the text-selection toolbar) -->
    <BtwChatWindow v-if="btwRequest" :initial-request="btwRequest" />
    <BackupModal />
    <ConfigShareModal />
    <CategoryModal />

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
          <p>Opening shared chat...</p>
          <div style="display: flex; gap: 0.75rem; margin-top: 1.25rem;">
            <BaseButton
                variant="primary"
                :loading="isImporting"
                style="flex: 1"
                @click="handleImport"
            >
              Open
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
        @click="ui.suppressNextClick(); ui.closeAll()"
        @touchstart.passive="ui.suppressNextClick(); ui.closeAll()"
    ></div>

    <Transition name="slide-left-panel">
      <div
          class="sidebar-left-wrapper"
          v-if="($route.name === 'chat' || $route.path === '/' || $route.path.startsWith('/c/')) && !ui.isReadMode && ui.isLeftSidebarOpen"
          :inert="!ui.isLeftSidebarOpen"
          :class="{ 'no-transition': isDraggingLeft }"
      >
        <SidebarLeft />
      </div>
    </Transition>

    <div 
        v-if="($route.name === 'chat' || $route.path === '/' || $route.path.startsWith('/c/')) && ui.isLeftSidebarOpen && !ui.isReadMode"
        class="sidebar-resizer" 
        @mousedown="startDragLeft"
        :style="{ left: `calc(${ui.leftSidebarWidth}px - var(--sidebar-resizer-width) / 2)` }"
        :class="{ 'no-transition': isDraggingLeft }"
    ></div>

    <main class="main-content" :class="{ 'no-transition': isDraggingLeft }">
      <RouterView />
    </main>

    <SubwaySurfersOverlay />
    <SnowOverlay />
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
  margin-left: var(--main-margin-left);
  will-change: margin-left, transform;
  -webkit-transform: translate3d(0, 0, 0);
  transform: translate3d(0, 0, 0);
  -webkit-backface-visibility: hidden;
  backface-visibility: hidden;

  &.no-transition {
    transition: none !important;
  }

  @media (max-width: 48rem) {
    margin-left: 0 !important;
  }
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
  position: relative; /* Relative positioning for perfect flex alignment on desktop */
  width: var(--left-width);
  height: 100%;
  flex-shrink: 0; /* Prevent the sidebar from shrinking */
  border-right: 0.0625rem solid var(--color-border);
  background: color-mix(in srgb, var(--color-sidebar) 80%, transparent);
  backdrop-filter: blur(20px);
  -webkit-backdrop-filter: blur(20px);
  transition: width 0.3s cubic-bezier(0.25, 0.8, 0.25, 1);
  will-change: width, transform;
  -webkit-transform: translate3d(0, 0, 0);
  transform: translate3d(0, 0, 0);
  -webkit-backface-visibility: hidden;
  backface-visibility: hidden;
  z-index: var(--z-sidebar);
  box-shadow: 0.25rem 0 1.5rem rgba(0, 0, 0, 0.15);
  overflow: hidden; /* Clean content clipping on every frame */

  &.no-transition {
    transition: none !important;
  }

  &.collapsed {
    width: 0 !important;
    border-right: none;
    box-shadow: none;
  }

  @media (max-width: 48rem) {
    position: absolute !important; /* On mobile, switch back to an absolute overlay */
    width: 17.5rem !important;
    transition: transform 0.3s cubic-bezier(0.25, 0.8, 0.25, 1) !important;
    transform: translateX(0);
    box-shadow: 0.3125rem 0 0.9375rem rgba(0, 0, 0, 0.5);

    &.collapsed {
      transform: translateX(-100%) !important;
      width: 17.5rem !important;
      border-right: 0.0625rem solid var(--color-border);
    }
  }
}

.sidebar-resizer {
  position: absolute;
  top: 0;
  bottom: 0;
  width: var(--sidebar-resizer-width);
  cursor: col-resize;
  z-index: var(--z-sidebar-resizer);
  background: transparent;
  transition: left 0.3s cubic-bezier(0.25, 0.8, 0.25, 1), background var(--transition-normal) ease;

  &.no-transition {
    transition: none !important;
  }

  &:hover,
  &.no-transition {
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
  z-index: var(--z-backdrop);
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
  :global(.snow-overlay),
  :global(.db-loading-screen) {
    display: none !important;
  }

  :global(*) {
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
  }
}
</style>