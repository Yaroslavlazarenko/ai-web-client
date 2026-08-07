<!-- src/components/layout/header/ChatHeader.vue -->
<script setup lang="ts">
/**
 * ChatHeader — the top bar of the chat pane. Hosts sidebar toggles, the chat title,
 * token counter, new-chat / read-mode buttons, the Google Drive sync status indicator,
 * and the export menu. Pulls state from the ui/chat/auth/sessions stores and composes
 * HeaderTitle, HeaderTokenCounter, and HeaderExportMenu.
 */
import { ref, onMounted, onUnmounted } from 'vue';
import { useUIStore } from '../../../stores/ui';
import { useChatStore } from '../../../stores/chat';
import { useAuthStore } from '../../../stores/auth';
import { useSessionStore } from '../../../stores/sessions';

import BaseButton from '../../ui/BaseButton.vue';
import BaseSpinner from '../../ui/BaseSpinner.vue';
import { Cloud, MessageSquarePlus, BookOpen } from 'lucide-vue-next';

import HeaderTitle from './HeaderTitle.vue';
import HeaderTokenCounter from './HeaderTokenCounter.vue';
import HeaderExportMenu from './HeaderExportMenu.vue';

const ui = useUIStore();
const chat = useChatStore();
const auth = useAuthStore();
const sessionStore = useSessionStore();

const isMobile = ref(false);

const checkMobile = () => {
  isMobile.value = window.innerWidth < 768;
};

onMounted(() => {
  checkMobile();
  window.addEventListener('resize', checkMobile);
});

onUnmounted(() => {
  window.removeEventListener('resize', checkMobile);
});

// Start a fresh chat session; on mobile also collapse the sidebars to show it.
const handleNewChat = () => {
  chat.createNewChat();
  if (window.innerWidth < 768) {
    ui.closeAll();
  }
};
</script>

<template>
  <header 
      class="chat-header"
      :class="{ 
          'contrast-light': ui.isGlassmorphismEnabled && ui.isBackgroundLight === true,
          'contrast-dark': ui.isGlassmorphismEnabled && ui.isBackgroundLight === false,
          'no-transition': ui.isDraggingLeft || ui.isDraggingRight
      }"
  >
    <div class="header-left">
      <BaseButton class="toggle-sidebar-btn" @click="ui.toggleLeft" title="Toggle Sidebar">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path v-if="ui.isLeftSidebarOpen" d="M19 12H5M12 19l-7-7 7-7"/>
          <path v-else d="M3 12h18M3 6h18M3 18h18"/>
        </svg>
      </BaseButton>

      <HeaderTitle />
      <HeaderTokenCounter />
    </div>

    <div class="header-right">
      <div v-if="chat.isGenerating" class="typing-indicator mobile-hide">Thinking...</div>

      <!-- Button to create a new chat in the header -->
      <BaseButton 
        class="toggle-sidebar-btn new-chat-header-btn" 
        @click="handleNewChat" 
        title="New Chat"
      >
        <MessageSquarePlus :size="18" />
      </BaseButton>

      <!-- SMART, ULTRA-LIGHTWEIGHT INDICATOR AND CLOUD BUTTON (GOOGLE DRIVE) -->
      <div v-if="auth.googleToken && chat.currentSession && chat.currentSession.driveFileId" class="header-cloud-indicator">
        <button
            class="cloud-status-btn"
            :disabled="sessionStore.isSessionSaving(chat.currentSessionId)"
            @click="sessionStore.forceSyncToDrive(chat.currentSessionId!)"
            :title="
              sessionStore.isSessionSaving(chat.currentSessionId) ? 'Saving to Google Drive...' :
              !chat.currentSession.driveFileId ? 'Not saved in cloud. Click to upload.' :
              chat.currentSession.isCloudSynced ? 'Fully Synced with Google Drive' : 
              'Unsaved changes. Click to sync now (Ctrl+S)'
            "
        >
          <BaseSpinner
              v-slot:default
              v-if="sessionStore.isSessionSaving(chat.currentSessionId)"
              size="sm"
              class="cloud-sync-spinner"
          />
          <div v-else class="cloud-icon-composite">
            <Cloud
                :size="18"
                :class="{ 
                  'synced-cloud': chat.currentSession.driveFileId && chat.currentSession.isCloudSynced,
                  'pending-cloud': chat.currentSession.driveFileId && !chat.currentSession.isCloudSynced,
                  'not-uploaded-cloud': !chat.currentSession.driveFileId
                }"
            />
            
            <!-- Cloud with a checkmark (saved in Drive) -->
            <div v-if="chat.currentSession.driveFileId && chat.currentSession.isCloudSynced" class="cloud-badge success-badge">
              <svg width="6" height="6" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="4">
                <polyline points="20 6 9 17 4 12"></polyline>
              </svg>
            </div>

            <!-- Cloud with a floppy disk (there are changes, needs saving) -->
            <div v-else-if="chat.currentSession.driveFileId && !chat.currentSession.isCloudSynced" class="cloud-badge save-badge">
              <svg width="6" height="6" viewBox="0 0 24 24" fill="currentColor" stroke="none">
                <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2zM12 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm5 10v-6H7v6h10z"/>
              </svg>
            </div>

            <!-- Cloud with a plus sign (not yet linked to Drive) -->
            <div v-else class="cloud-badge not-uploaded-badge">
              <svg width="5" height="5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3">
                <path d="M12 5v14M5 12h14"/>
              </svg>
            </div>
          </div>
        </button>
      </div>

      <!-- Read mode button — hidden on mobile (available in the export menu) -->
      <BaseButton
        v-if="!isMobile"
        class="toggle-sidebar-btn read-mode-header-btn"
        @click="ui.isReadMode = true"
        title="Enter Read Mode"
      >
        <BookOpen :size="18" />
      </BaseButton>

      <HeaderExportMenu />

      <BaseButton class="toggle-sidebar-btn" @click="ui.toggleRight" title="Toggle Settings">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path v-if="ui.isRightSidebarOpen" d="M5 12h14M12 5l7 7-7 7"/>
          <path v-else d="M19 12H5M12 19l-7-7 7-7"/>
        </svg>
      </BaseButton>
    </div>
  </header>
</template>

<style scoped lang="scss">
.chat-header {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: var(--header-height); min-height: var(--header-height); display: flex; align-items: center; justify-content: space-between; padding: 0 1rem; background-color: color-mix(in srgb, var(--color-header) 65%, transparent); backdrop-filter: blur(16px); -webkit-backdrop-filter: blur(16px); border-bottom: 0.0625rem solid var(--color-border); z-index: var(--z-header);
  transition: 
    left 0.3s cubic-bezier(0.25, 0.8, 0.25, 1), 
    right 0.3s cubic-bezier(0.25, 0.8, 0.25, 1), 
    transform 0.3s cubic-bezier(0.25, 0.8, 0.25, 1),
    opacity 0.3s ease,
    background-color 0.2s ease;
  will-change: left, right, transform, opacity;

  &.read-mode-header {
    transform: translateY(-100%) !important;
    opacity: 0 !important;
    pointer-events: none !important;
  }

  &.no-transition {
    transition: none !important;
  }

  @media (max-width: 48rem) {
    left: 0 !important;
    right: 0 !important;
  }
}

.header-left { display: flex; align-items: center; gap: 0.75rem; flex: 1; min-width: 0; padding-right: 1rem; }
.header-right { display: flex; align-items: center; gap: 0.75rem; flex-shrink: 0; }

.toggle-sidebar-btn { background: transparent !important; border: none !important; color: var(--color-text-muted) !important; padding: 0.5rem !important; border-radius: 0.5rem !important; width: auto; height: auto; &:hover { background: var(--color-background-soft) !important; color: var(--color-text-primary) !important; } }
.typing-indicator { font-size: 0.8rem; color: var(--color-text-muted); font-style: italic; white-space: nowrap; }

/* --- STYLES FOR THE INTERACTIVE CLOUD BUTTON --- */
.header-cloud-indicator {
  display: flex;
  align-items: center;
  justify-content: center;
}

.cloud-status-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 2rem;
  height: 2rem;
  background: transparent;
  border: none;
  border-radius: var(--radius-md);
  cursor: pointer;
  color: var(--color-text-muted);
  transition: all var(--transition-normal);

  &:hover:not(:disabled) {
    background: var(--color-background-soft);
    color: var(--color-text-primary);
  }

  &:disabled {
    cursor: default;
  }

  .cloud-sync-spinner {
    color: var(--accent-color);
  }

  /* Composite container for the indicator */
  .cloud-icon-composite {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 1.25rem;
    height: 1.25rem;
  }

  /* Round badge icons in the corner of the cloud */
  .cloud-badge {
    position: absolute;
    bottom: -0.1875rem;
    right: -0.1875rem;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 0.625rem;
    height: 0.625rem;
    border-radius: 50%;
    border: 0.0625rem solid var(--color-card);
    box-shadow: 0 0.0625rem 0.1875rem rgba(0, 0, 0, 0.3);
    color: #fff !important;
    animation: popIn 0.2s ease;

    svg {
      color: #fff !important;
      stroke-width: 4px;
    }

    &.success-badge {
      background: var(--color-success, #2ecc71);
    }

    &.save-badge {
      background: #e67e22; /* Floppy disk (orange) */
    }

    &.not-uploaded-badge {
      background: var(--color-text-muted, #7f8c8d);
      
      svg {
        stroke-width: 3px;
      }
    }
  }

  svg {
    transition: all var(--transition-normal) ease;

    &.synced-cloud {
      color: var(--color-success, #2ecc71);
      filter: drop-shadow(0 0 0.125rem rgba(46, 204, 113, 0.3));
    }

    &.pending-cloud {
      color: #e67e22; /* Soft orange color for unsaved changes */
      animation: pulse-cloud 2s infinite ease-in-out;
    }

    &.not-uploaded-cloud {
      opacity: 0.4;
      color: var(--color-text-muted);
    }
  }
}

@keyframes popIn {
  from { transform: scale(0.6); opacity: 0; }
  to { transform: scale(1); opacity: 1; }
}

@keyframes pulse-cloud {
  0%, 100% { opacity: 0.6; }
  50% { opacity: 1; }
}

.mobile-hide { @media (max-width: 37.5rem) { display: none !important; } }

/* --- STRICT RESPONSIVE LAYOUT FOR MOBILE --- */
@media (max-width: 37.5rem) {
  /* Remove extra side padding from the header itself */
  .chat-header { padding: 0 0.375rem; }

  /* Pull the left and right side elements closer together */
  .header-left { gap: 0.25rem; padding-right: 0.25rem; }
  .header-right { gap: 0.25rem; }

  /* Reduce the invisible padding of the transparent buttons (menu, settings, export) */
  .toggle-sidebar-btn { padding: 0.25rem !important; }
}
</style>
