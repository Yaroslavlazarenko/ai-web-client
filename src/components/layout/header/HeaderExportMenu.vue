<!-- src/components/layout/header/HeaderExportMenu.vue -->
<script setup lang="ts">
/**
 * HeaderExportMenu — the "..." dropdown in the chat header. Groups per-session actions
 * (rename, favorite, delete, read mode), Google Drive sync controls, and
 * share/export (link, Markdown, Text, PDF). Delegates work to the chat/sessions/ui/auth
 * stores plus the useChatExport and useChatShare composables.
 */
import { ref, onMounted, onUnmounted, computed } from 'vue';
import { useChatStore } from '../../../stores/chat';
import { useSessionStore } from '../../../stores/sessions';
import { useUIStore } from '../../../stores/ui';
import { useAuthStore } from '../../../stores/auth';
import { useChatExport } from '../../../composables/chat/useChatExport';
import { useChatShare } from '../../../composables/chat/useChatShare';
import BaseButton from '../../ui/BaseButton.vue';
import BaseSpinner from '../../ui/BaseSpinner.vue';
import BaseSwitch from '../../ui/BaseSwitch.vue';
import { 
  MoreVertical, Plus, Edit2, Sparkles, Star, Trash2, 
  FileText, Printer, Cloud, CheckCircle2, X, RefreshCw, Link, CloudOff, BookOpen, Archive,
  Folder, FolderPlus, Check, ChevronRight 
} from 'lucide-vue-next';

const chat = useChatStore();
const sessionStore = useSessionStore();
const ui = useUIStore();
const auth = useAuthStore();
const { handleExport } = useChatExport();
const { isSharing, sharingRole, successRole, handleGetShareLink } = useChatShare();

const showMenu = ref(false);
const menuRef = ref<HTMLElement | null>(null);
const isMobile = ref(false);

const checkMobile = () => {
  isMobile.value = window.innerWidth < 768;
};

const closeMenu = () => {
  if (showMenu.value) ui.suppressNextClick();
  showMenu.value = false;
};

// Close the dropdown in capture phase when clicking outside so message taps
// on mobile dismiss this menu instead of also opening MobileMessageMenu.
const handleClickOutside = (e: MouseEvent) => {
  if (showMenu.value && menuRef.value && !menuRef.value.contains(e.target as Node)) {
    ui.suppressNextClick();
    showMenu.value = false;
    e.stopPropagation();
  }
};

onMounted(() => {
  document.addEventListener('click', handleClickOutside, true);
  checkMobile();
  window.addEventListener('resize', checkMobile);
});

onUnmounted(() => {
  document.removeEventListener('click', handleClickOutside, true);
  window.removeEventListener('resize', checkMobile);
});

// Export the current chat in the chosen format and close the menu.
const runExport = (type: 'md' | 'txt' | 'pdf') => {
  handleExport(type);
  showMenu.value = false;
};

// --- SESSION ACTIONS ---

const handleNewChat = () => {
  chat.createNewChat();
  showMenu.value = false;
  if (window.innerWidth < 768) {
    ui.closeAll();
  }
};

const handleRename = () => {
  if (chat.currentSessionId) {
    ui.renamingSessionId = chat.currentSessionId;
  }
  showMenu.value = false;
};

// Auto-generate a session title from its messages via the configured title model.
const handleAutoGenerate = async () => {
  if (chat.currentSessionId) {
    await chat.generateChatTitle(chat.currentSessionId);
  }
  showMenu.value = false;
};

const handleToggleFavorite = () => {
  if (chat.currentSessionId) {
    chat.toggleFavorite(chat.currentSessionId);
  }
  showMenu.value = false;
};

const handleDeleteChat = () => {
  if (chat.currentSessionId && confirm("Are you sure you want to completely delete this chat session? This cannot be undone.")) {
    chat.deleteSession(chat.currentSessionId);
  }
  showMenu.value = false;
};

// --- CLOUD ACTIONS (GOOGLE DRIVE) ---

// Toggle automatic Google Drive sync for the current session.
const handleToggleCloudSync = (val: boolean) => {
  if (chat.currentSessionId) {
    sessionStore.setCloudSync(chat.currentSessionId, val);
  }
};

const handlePullFromDrive = async () => {
  if (chat.currentSessionId) {
    await sessionStore.pullSessionFromDrive(chat.currentSessionId);
  }
  showMenu.value = false;
};

const handleForceSync = async () => {
  if (chat.currentSessionId) {
    await sessionStore.forceSyncToDrive(chat.currentSessionId, { manual: true });
  }
  showMenu.value = false;
};

// Connect Google Drive if disconnected, then upload the current chat to Drive.
const handleUploadToDrive = () => {
  const sessionId = chat.currentSessionId;
  const isTemp = chat.currentSession?.isTemporary;
  if (!auth.googleToken) {
    showMenu.value = false;
    auth.loginWithGoogle()
      .then(() => {
        if (auth.googleToken && sessionId && !isTemp) {
          return sessionStore.forceSyncToDrive(sessionId, { manual: true });
        }
      })
      .catch((err) => console.warn('Google Drive connect cancelled or failed:', err));
    return;
  }
  handleForceSync();
};

const handleUnlinkFromDrive = () => {
  if (chat.currentSessionId) {
    sessionStore.unlinkFromDrive(chat.currentSessionId);
  }
  showMenu.value = false;
};

const handleEnterReadMode = () => {
  ui.isReadMode = true;
  showMenu.value = false;
};

const handleOpenBackup = (tab: 'export' | 'import' = 'export') => {
  ui.openBackupModal(tab);
  showMenu.value = false;
};

const showCategoryMenu = ref(false);

const currentCategory = computed(() => {
  if (!chat.currentSession?.categoryId) return null;
  return sessionStore.categories.find(c => c.id === chat.currentSession?.categoryId) || null;
});

const handleSetCategory = async (catId: string | null) => {
  if (chat.currentSessionId) {
    await sessionStore.setSessionCategory(chat.currentSessionId, catId);
    showCategoryMenu.value = false;
  }
};

const handleOpenNewCategory = () => {
  ui.openCategoryModal(null);
  showMenu.value = false;
};

const isFavorite = computed(() => {
  return chat.currentSession?.isFavorite || false;
});
</script>

<template>
  <div class="export-dropdown-wrapper" ref="menuRef">
    <BaseButton 
      class="toggle-sidebar-btn" 
      :class="{ 'active': showMenu }" 
      @click="showMenu = !showMenu" 
      title="Menu"
    >
      <MoreVertical :size="20" />
    </BaseButton>

    <div v-if="showMenu" class="dropdown-backdrop" @click.stop="closeMenu" @touchstart.stop.prevent="closeMenu"></div>

    <Transition name="fade-scale">
      <div v-if="showMenu" class="export-menu">
        
        <!-- SECTION: MANAGING THE CURRENT CHAT -->
        <template v-if="chat.currentSession">
          <div class="menu-header">Active Chat</div>

          <!-- Rename and auto-generate name options are shown ONLY on mobile -->
          <template v-if="isMobile">
            <button class="menu-item" @click="handleRename">
              <Edit2 :size="16" />
              <div class="item-text"><span>Rename Chat</span><small>Set custom name</small></div>
            </button>

            <button class="menu-item" @click="handleAutoGenerate" :disabled="chat.isGeneratingTitle">
              <BaseSpinner v-if="chat.isGeneratingTitle" size="sm" />
              <Sparkles v-else :size="16" />
              <div class="item-text"><span>Auto-generate Name</span><small>By first message</small></div>
            </button>
          </template>

          <button class="menu-item" @click="handleToggleFavorite">
            <Star :size="16" :fill="isFavorite ? 'currentColor' : 'none'" />
            <div class="item-text">
              <span>{{ isFavorite ? 'Remove Pin' : 'Add to Favorites' }}</span>
              <small>{{ isFavorite ? 'Unpin chat' : 'Pin to top' }}</small>
            </div>
          </button>

          <!-- Move to Folder Option -->
          <div class="category-menu-group">
            <button class="menu-item" @click="showCategoryMenu = !showCategoryMenu">
              <Folder :size="16" :style="currentCategory ? { color: currentCategory.color } : {}" />
              <div class="item-text">
                <span>{{ currentCategory ? currentCategory.name : 'Move to Folder' }}</span>
                <small>{{ currentCategory ? 'Change folder' : 'No folder' }}</small>
              </div>
              <ChevronRight :size="14" class="submenu-chevron" :class="{ open: showCategoryMenu }" />
            </button>

            <div v-if="showCategoryMenu" class="header-category-submenu">
              <button 
                class="submenu-btn"
                :class="{ active: !chat.currentSession.categoryId }"
                @click="handleSetCategory(null)"
              >
                <span>No folder (Root)</span>
                <Check v-if="!chat.currentSession.categoryId" :size="13" />
              </button>

              <button 
                v-for="cat in sessionStore.categories"
                :key="cat.id"
                class="submenu-btn"
                :class="{ active: chat.currentSession.categoryId === cat.id }"
                @click="handleSetCategory(cat.id)"
              >
                <span class="color-dot" :style="{ backgroundColor: cat.color || 'var(--accent-color)' }" />
                <span class="cat-name">{{ cat.name }}</span>
                <Check v-if="chat.currentSession.categoryId === cat.id" :size="13" />
              </button>

              <button class="submenu-btn create-cat-btn" @click="handleOpenNewCategory">
                <FolderPlus :size="13" />
                <span>+ New Folder...</span>
              </button>
            </div>
          </div>

          <!-- Read mode (ONLY on mobile devices in the dropdown menu) -->
          <button v-if="isMobile" class="menu-item" @click="handleEnterReadMode">
            <BookOpen :size="16" />
            <div class="item-text">
              <span>Read Mode</span>
              <small>Focus on reading</small>
            </div>
          </button>

          <!-- SECTION: GOOGLE DRIVE SYNC SETTINGS (never for temporary chats) -->
          <template v-if="!auth.googleToken && !chat.currentSession.isTemporary">
            <button
              class="menu-item"
              @click="handleUploadToDrive"
              :disabled="auth.isGoogleSyncing"
            >
              <BaseSpinner v-if="auth.isGoogleSyncing" size="sm" />
              <Cloud v-else :size="16" />
              <div class="item-text">
                <span>Upload to Google Drive</span>
                <small>Connect Drive &amp; upload</small>
              </div>
            </button>
          </template>

          <template v-else-if="auth.googleToken && !chat.currentSession.isTemporary">
            <!-- Enabling/disabling auto-sync -->
            <button class="menu-item" @click.stop="handleToggleCloudSync(!chat.currentSession.cloudSync)">
              <BaseSwitch 
                :model-value="chat.currentSession.cloudSync || false" 
                @update:model-value="handleToggleCloudSync"
                size="sm"
                style="pointer-events: none;"
              />
              <div class="item-text">
                <span>Auto-sync to Cloud</span>
                <small>Backup chat to Drive</small>
              </div>
            </button>

            <!-- Pulling changes (if the session already exists in the cloud) -->
            <button 
              v-if="chat.currentSession.driveFileId"
              class="menu-item" 
              @click="handlePullFromDrive"
              :disabled="sessionStore.pullingSessions[chat.currentSessionId!]"
            >
              <BaseSpinner v-if="sessionStore.pullingSessions[chat.currentSessionId!]" size="sm" />
              <RefreshCw v-else :size="16" />
              <div class="item-text">
                <span>Pull from Cloud</span>
                <small>Load latest from Drive</small>
              </div>
            </button>

            <!-- Link to Drive for chats without a driveFileId -->
            <button
              v-if="!chat.currentSession.driveFileId"
              class="menu-item"
              @click="handleForceSync"
              :disabled="sessionStore.isSessionSaving(chat.currentSessionId)"
            >
              <BaseSpinner v-slot:default v-if="sessionStore.isSessionSaving(chat.currentSessionId)" size="sm" />
              <Cloud v-else :size="16" />
              <div class="item-text">
                <span>Upload to Google Drive</span>
                <small>Save chat to Google Drive</small>
              </div>
            </button>

            <!-- Manual save to the cloud for chats with a driveFileId -->
            <button 
              v-else
              class="menu-item" 
              @click="handleForceSync"
              :disabled="sessionStore.isSessionSaving(chat.currentSessionId)"
            >
              <BaseSpinner v-slot:default v-if="sessionStore.isSessionSaving(chat.currentSessionId)" size="sm" />
              <Cloud v-else :size="16" />
              <div class="item-text">
                <span>Backup to Cloud</span>
                <small>Save to Drive now</small>
              </div>
            </button>

            <!-- Unlink from Drive -->
            <button 
              v-if="chat.currentSession.driveFileId || chat.currentSession.isCloudSynced || chat.currentSession.cloudSync"
              class="menu-item" 
              @click="handleUnlinkFromDrive"
            >
              <CloudOff :size="16" />
              <div class="item-text">
                <span>Unlink from Drive</span>
                <small>Remove cloud copy</small>
              </div>
            </button>
          </template>

          <button class="menu-item danger-item" @click="handleDeleteChat">
            <Trash2 :size="16" />
            <div class="item-text"><span>Delete Chat</span><small>Wipe session</small></div>
          </button>

          <div class="menu-divider"></div>
        </template>

        <!-- SECTION: SHARE & EXPORT -->
        <template v-if="chat.messages.length > 0">
          <div class="menu-header">Share & Export</div>

          <button class="menu-item" @click.stop="() => handleGetShareLink('reader')" :disabled="isSharing">
            <BaseSpinner v-if="sharingRole === 'reader'" size="sm" style="color: var(--accent-color)" />
            <CheckCircle2 v-else-if="successRole === 'reader'" :size="16" style="color: var(--color-success);" />
            <Link v-else :size="16" />
            <div class="item-text" :style="successRole === 'reader' ? 'color: var(--color-success);' : ''">
              <span v-if="successRole === 'reader'" style="font-weight: bold;">Copied!</span>
              <span v-else-if="sharingRole === 'reader'">Generating...</span>
              <span v-else>Share Link</span>
              <small v-if="!sharingRole && !successRole">View only</small>
            </div>
          </button>

          <button class="menu-item" @click="runExport('md')">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/></svg>
            <div class="item-text"><span>Export Markdown</span><small>.md file</small></div>
          </button>

          <button class="menu-item" @click="runExport('txt')">
            <FileText :size="16" />
            <div class="item-text"><span>Export Text</span><small>.txt file</small></div>
          </button>

          <button class="menu-item" @click="runExport('pdf')">
            <Printer :size="16" />
            <div class="item-text"><span>Print / PDF</span><small>Save as PDF</small></div>
          </button>
        </template>
        <template v-else-if="!chat.currentSession">
          <div class="menu-header" style="text-align: center; padding: 0.5rem 0;">No active chat</div>
        </template>
        <template v-else>
          <div class="menu-header" style="text-align: center; padding: 0.5rem 0; font-size: 0.65rem;">Chat is empty</div>
        </template>

        <div class="menu-divider"></div>

        <!-- SECTION: FULL BACKUP & RESTORE ARCHIVE -->
        <button class="menu-item highlight-item" @click="handleOpenBackup('export')">
          <Archive :size="16" />
          <div class="item-text"><span>Backup & Restore</span><small>Export / import archive</small></div>
        </button>

        <!-- SECTION: SHARE & TRANSFER CONFIG (PROVIDERS & MCP) -->
        <button class="menu-item highlight-item" @click="ui.openConfigShareModal(); showMenu = false;">
          <Share2 :size="16" />
          <div class="item-text"><span>Share AI Config</span><small>Export / import providers & MCP</small></div>
        </button>

      </div>
    </Transition>
  </div>
</template>

<style scoped lang="scss">
.toggle-sidebar-btn { background: transparent !important; border: none !important; color: var(--color-text-muted) !important; padding: 0.5rem !important; border-radius: 0.5rem !important; width: auto; height: auto; &:hover { background: var(--color-background-soft) !important; color: var(--color-text-primary) !important; } &.active { background: rgba(var(--accent-rgb), 0.1) !important; color: var(--color-text-primary) !important; } }
.export-dropdown-wrapper { position: relative; }
.dropdown-backdrop { position: fixed; inset: 0; z-index: 99; background: transparent; cursor: default; }
.fade-scale-enter-active { animation: motion-drop-in var(--motion-in) var(--ease-out) var(--motion-lead) both; }
.fade-scale-leave-active { animation: motion-drop-out var(--motion-out) ease-out var(--motion-lead) both; }

.export-menu {
  position: absolute; 
  top: calc(100% + 0.5rem); 
  right: 0; 
  width: 13.5rem; /* Slightly increased width for long lines in Russian/English */
  max-height: 24rem; /* Limit the menu height */
  overflow-y: auto; /* Enable vertical scrolling */
  background: var(--color-card); 
  border: 0.0625rem solid var(--color-border); 
  border-radius: var(--radius-xl); 
  box-shadow: 0 0.625rem 1.875rem rgba(0, 0, 0, 0.4); 
  display: flex; 
  flex-direction: column; 
  padding: 0.375rem; 
  z-index: var(--z-dropdown);
  scrollbar-width: thin;
  scrollbar-color: var(--color-border) transparent;

  &::-webkit-scrollbar {
    width: 0.25rem;
  }
  &::-webkit-scrollbar-thumb {
    background: var(--color-border);
    border-radius: var(--radius-md);
  }

  .menu-header { 
    font-size: 0.65rem; 
    text-transform: uppercase; 
    color: var(--color-text-muted); 
    font-weight: 700; 
    padding: 0.375rem 0.625rem 0.125rem 0.625rem; 
    letter-spacing: 0.05rem; 
  }

  .menu-item { 
    display: flex; 
    align-items: center; 
    gap: 0.625rem; 
    background: transparent; 
    border: none; 
    width: 100%; 
    padding: 0.5rem 0.625rem; 
    border-radius: 0.5rem; 
    cursor: pointer; 
    color: var(--color-text-secondary); 
    text-align: left; 
    transition: var(--transition-ui); 

    &:hover:not(:disabled) { 
      background: var(--color-border); 
      color: var(--color-text-primary); 
    } 

    &:disabled { 
      opacity: 0.5; 
      cursor: not-allowed; 
    } 

    .item-text { 
      display: flex; 
      flex-direction: column; 
      min-width: 0;
      flex: 1;

      span { 
        font-size: 0.825rem; 
        font-weight: 500; 
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      } 

      small { 
        font-size: 0.65rem; 
        color: var(--color-text-muted); 
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      } 
    } 

    &.highlight-item {
      color: var(--accent-color);
      background: rgba(var(--accent-rgb), 0.03);
      &:hover {
        background: rgba(var(--accent-rgb), 0.1);
        color: var(--accent-color);
      }
    }

    &.danger-item {
      &:hover {
        background: rgba(var(--color-error-rgb, 217, 48, 37), 0.1);
        color: var(--color-error, #d93025);
        small {
          color: var(--color-error, #d93025);
        }
      }
    }
  }

  .menu-divider { 
    height: 0.0625rem; 
    background: var(--color-border); 
    margin: 0.25rem 0; 
  }

  .category-menu-group {
    display: flex;
    flex-direction: column;

    .submenu-chevron {
      color: var(--color-text-muted);
      transition: transform var(--transition-normal) var(--ease-out);
      &.open {
        transform: rotate(90deg);
      }
    }

    .header-category-submenu {
      display: flex;
      flex-direction: column;
      gap: 0.125rem;
      padding: 0.25rem;
      margin: 0.125rem 0.25rem 0.375rem;
      background: var(--color-background-soft);
      border-radius: var(--radius-md);

      .submenu-btn {
        display: flex;
        align-items: center;
        gap: 0.5rem;
        padding: 0.375rem 0.5rem;
        background: transparent;
        border: none;
        border-radius: var(--radius-sm);
        color: var(--color-text-primary);
        font-size: 0.75rem;
        cursor: pointer;
        text-align: left;
        transition: var(--transition-ui);

        &:hover {
          background: var(--color-card);
        }

        &.active {
          color: var(--accent-color);
          font-weight: 600;
        }

        .color-dot {
          width: 0.45rem;
          height: 0.45rem;
          border-radius: var(--radius-round);
          flex-shrink: 0;
        }

        .cat-name {
          flex: 1;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }

        &.create-cat-btn {
          color: var(--accent-color);
          border-top: 0.0625rem solid var(--color-border);
          margin-top: 0.125rem;
          padding-top: 0.375rem;
        }
      }
    }
  }
}
</style>
