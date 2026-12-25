<!-- src/components/layout/sidebar-left/SidebarSessions.vue -->
<script setup lang="ts">
/**
 * SidebarSessions — the virtualized (TanStack) list of chat sessions in the left sidebar.
 * Handles selecting/switching sessions, favorite toggling, category filtering & drag-and-drop moving,
 * per-session Drive sync badges, the long-press/right-click action menu (rename, auto-title, move to folder,
 * link/unlink Drive, delete), desktop hover tooltips, and click ripples. Backed by the chat/sessions/ui/auth stores.
 */
import { ref, computed, nextTick, onMounted, onUnmounted } from 'vue';
import { useVirtualizer } from '@tanstack/vue-virtual';
import { useRouter, useRoute } from 'vue-router';
import { useChatStore } from '../../../stores/chat';
import { useSessionStore } from '../../../stores/sessions';
import { useUIStore } from '../../../stores/ui';
import { useAuthStore } from '../../../stores/auth';
import { useStorageStats } from '../../../composables/useStorageStats';
import { prefetchMessages } from '../../../utils/db';
import { evenRows } from '../../../utils/evenRows';

import BaseButton from '../../ui/BaseButton.vue';
import ConfirmButton from '../../ui/ConfirmButton.vue';
import BaseSpinner from '../../ui/BaseSpinner.vue';
import { 
  Edit2, Sparkles, X, Star, NotebookPen, Cloud, CloudOff, 
  Folder, FolderPlus, Check, ChevronRight, Plus, HatGlasses 
} from 'lucide-vue-next';

// Receive the tab state from SidebarLeft
const props = defineProps<{
  activeTab: 'all' | 'favorites' // Which sessions to show: all, or only favorites.
}>();

const chat = useChatStore();
const sessionStore = useSessionStore();
const ui = useUIStore();
const auth = useAuthStore();
const router = useRouter();
const route = useRoute();
const { formatBytes } = useStorageStats(() => false);

const isMobile = ref(false);
const isTouchMode = ref(false);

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

// Category lookup helper
const getCategoryById = (catId?: string) => {
  if (!catId) return null;
  return sessionStore.categories.find(c => c.id === catId) || null;
};

const activeCategory = computed(() => {
  if (!sessionStore.activeCategoryId) return null;
  return sessionStore.categories.find(c => c.id === sessionStore.activeCategoryId) || null;
});

// Sessions to render, narrowed to favorites or active category.
const filteredSessions = computed(() => {
  let list = chat.sessions;
  if (props.activeTab === 'favorites') {
    list = list.filter(s => s.isFavorite);
  }
  if (sessionStore.activeCategoryId) {
    list = list.filter(s => s.categoryId === sessionStore.activeCategoryId);
  }
  return list;
});

// --- DRAG AND DROP ---
const onDragStart = (e: DragEvent, session: any) => {
  if (e.dataTransfer) {
    e.dataTransfer.setData('text/plain', session.id);
    e.dataTransfer.setData('sessionId', session.id);
    e.dataTransfer.effectAllowed = 'move';
  }
};

// --- RIPPLE ANIMATION (RIPPLE EFFECT) ---
const createRipple = (e: MouseEvent | TouchEvent) => {
  const target = e.currentTarget as HTMLElement;

  const circle = document.createElement('span');
  const diameter = Math.max(target.clientWidth, target.clientHeight);
  const radius = diameter / 2;

  let clientX = 0, clientY = 0;

  if ('touches' in e && e.touches.length > 0) {
    clientX = e.touches[0].clientX;
    clientY = e.touches[0].clientY;
  } else {
    clientX = (e as MouseEvent).clientX;
    clientY = (e as MouseEvent).clientY;
  }

  const rect = target.getBoundingClientRect();

  circle.style.width = circle.style.height = `${diameter}px`;
  circle.style.left = `${clientX - rect.left - radius}px`;
  circle.style.top = `${clientY - rect.top - radius}px`;
  circle.classList.add('ripple');

  target.appendChild(circle);

  setTimeout(() => {
    circle.remove();
  }, 600);
};

// --- POPUP MENU (Long Press / Right Click) ---
const activeMenuSession = ref<any>(null);
const activeMenuFullTitle = ref('');
const showCategorySubmenu = ref(false);
let pressTimer: ReturnType<typeof setTimeout> | null = null;
let isLongPressing = false;

// Start a long-press timer; on fire, open the action menu (and resolve a full title if truncated).
const onTouchStart = (e: TouchEvent, session: any) => {
  isTouchMode.value = true;
  handleMouseLeave();

  isLongPressing = false;
  showCategorySubmenu.value = false;
  pressTimer = setTimeout(async () => {
    isLongPressing = true;
    activeMenuSession.value = session;
    activeMenuFullTitle.value = session.title;

    if (navigator.vibrate) navigator.vibrate(50);

    if (session.title.includes('...')) {
      try {
        const msgs = await prefetchMessages(session.id);
        if (activeMenuSession.value?.id === session.id && msgs && msgs.length > 0) {
          activeMenuFullTitle.value = msgs[0].text || session.title;
        }
      } catch (err) {}
    }
  }, 500);
};

const onTouchMove = () => { if (pressTimer) clearTimeout(pressTimer); };
const onTouchEnd = () => { if (pressTimer) clearTimeout(pressTimer); };

// Desktop right-click opens the same action menu.
const onContextMenu = (e: MouseEvent, session: any) => {
  createRipple(e);
  showCategorySubmenu.value = false;
  activeMenuSession.value = session;
  activeMenuFullTitle.value = session.title;
};

// --- RENAMING & ACTIONS INSIDE THE SIDEBAR ---

const startEdit = (session: any) => {
  activeMenuSession.value = null;
  ui.renamingSessionId = session.id;
};

const triggerGenerate = async (session: any) => {
  activeMenuSession.value = null;
  await chat.generateChatTitle(session.id);
};

const handleMoveSessionToCategory = async (catId: string | null) => {
  if (!activeMenuSession.value) return;
  await sessionStore.setSessionCategory(activeMenuSession.value.id, catId);
  activeMenuSession.value = null;
  showCategorySubmenu.value = false;
};

const handleOpenCreateCategoryFromMenu = () => {
  activeMenuSession.value = null;
  ui.openCategoryModal(null);
};

// Click on a session: switch to it (ignored if this was actually a long-press), navigate, close on mobile.
const handleSessionClickWrapper = (e: MouseEvent, session: any) => {
  createRipple(e);
  if (isLongPressing) {
    isLongPressing = false;
    return;
  }
  chat.switchSession(session.id);
  if (route.name !== 'chat') router.push({ name: 'chat' });
  if (window.innerWidth < 768) ui.closeAll();
};

const handleCreateChatInFolder = () => {
  chat.createNewChat();
  if (route.name !== 'chat') router.push({ name: 'chat' });
  if (window.innerWidth < 768) ui.closeAll();
};

// --- HOVER TOOLTIPS (DESKTOP ONLY) ---
const hoveredSession = ref<any>(null);
const fullTitle = ref('');
const tooltipPos = ref({ top: 0, left: 0 });
let hoverTimer: ReturnType<typeof setTimeout> | null = null;

let prefetchTimer: ReturnType<typeof setTimeout> | undefined;
const handleMouseEnter = (e: MouseEvent, session: any) => {
  if (isTouchMode.value) return;

  if (hoverTimer) clearTimeout(hoverTimer);
  // Resting on a chat usually ends in a click: have its messages ready by then
  clearTimeout(prefetchTimer);
  if (session.id !== chat.currentSessionId) {
    prefetchTimer = setTimeout(() => prefetchMessages(session.id).catch(() => {}), 60);
  }
  const target = e.currentTarget as HTMLElement;
  const rect = target.getBoundingClientRect();
  let top = rect.top;
  const left = rect.right + 12;

  if (top + 150 > window.innerHeight) top = Math.max(10, window.innerHeight - 150);

  hoverTimer = setTimeout(async () => {
    tooltipPos.value = { top, left };
    fullTitle.value = session.title;
    hoveredSession.value = session;

    if (session.title.includes('...')) {
      try {
        const msgs = await prefetchMessages(session.id);
        if (hoveredSession.value?.id === session.id && msgs && msgs.length > 0) {
          fullTitle.value = msgs[0].text || session.title;
        }
      } catch (err) {}
    }
  }, 400);
};

const handleMouseLeave = () => {
  clearTimeout(prefetchTimer);
  if (hoverTimer) clearTimeout(hoverTimer);
  hoveredSession.value = null;
  fullTitle.value = '';
};

const handleScroll = () => {
  if (hoveredSession.value || hoverTimer) handleMouseLeave();
};

// --- VIRTUALIZATION OF THE SESSION LIST ---
const containerRef = ref<HTMLDivElement | null>(null);

const rows = evenRows(68);
const virtualizerOptions = computed(() => ({
  ...rows,
  count: filteredSessions.value.length,
  getItemKey: (index: number) => filteredSessions.value[index]?.id ?? index,
  getScrollElement: () => containerRef.value,
  overscan: 10,
}));

const virtualizer = useVirtualizer(virtualizerOptions);
const virtualItems = computed(() => virtualizer.value.getVirtualItems());
const totalSize = computed(() => virtualizer.value.getTotalSize());

const measureElement = (el: Element | unknown | null) => {
  virtualizer.value.measureElement(el as Element | null);
};
</script>

<template>
  <nav class="sessions-nav">
    <!-- Active Folder Banner -->
    <div 
      v-if="activeCategory" 
      class="active-folder-banner" 
      :style="{ borderColor: activeCategory.color || 'var(--accent-color)' }"
    >
      <div class="folder-title">
        <span class="folder-dot" :style="{ backgroundColor: activeCategory.color || 'var(--accent-color)' }"></span>
        <span class="folder-name">{{ activeCategory.name }}</span>
        <span class="folder-count">({{ filteredSessions.length }})</span>
      </div>
      <div class="folder-banner-actions">
        <button 
          class="folder-action-btn" 
          @click="ui.openCategoryModal(activeCategory)" 
          title="Edit folder"
        >
          <Edit2 :size="12" />
        </button>
        <button 
          class="folder-action-btn" 
          @click="sessionStore.setActiveCategory(null)" 
          title="Show all chats"
        >
          <X :size="12" />
        </button>
      </div>
    </div>

    <div ref="containerRef" class="sessions-scroll-area" @scroll.passive="handleScroll">
      <!-- Empty states -->
      <div v-if="filteredSessions.length === 0" class="empty-nav">
        <div v-if="activeCategory" class="empty-folder-content">
          <p>No chats in "{{ activeCategory.name }}"</p>
          <BaseButton variant="primary" class="create-chat-folder-btn" @click="handleCreateChatInFolder">
            <Plus :size="14" />
            <span>New Chat Here</span>
          </BaseButton>
        </div>
        <div v-else>
          {{ activeTab === 'favorites' ? 'No favorite chats yet' : 'No chats yet' }}
        </div>
      </div>

      <!-- Virtualized list -->
      <div v-else class="virtual-list-inner" :style="{ height: `${totalSize}px`, position: 'relative', width: '100%' }">
        <div
            v-for="virtualRow in virtualItems"
            :key="filteredSessions[virtualRow.index].id"
            :data-index="virtualRow.index"
            :ref="measureElement"
            class="virtual-row-item"
            :style="{
              position: 'absolute',
              top: `${virtualRow.start}px`,
              left: 0,
              width: '100%'
            }"
        >
          <div
              class="session-item"
              :class="{ 'is-active': chat.currentSessionId === filteredSessions[virtualRow.index].id }"
              :title="(!hoveredSession && !isTouchMode) ? filteredSessions[virtualRow.index].title : ''"
              draggable="true"
              @dragstart="onDragStart($event, filteredSessions[virtualRow.index])"
              @touchstart="onTouchStart($event, filteredSessions[virtualRow.index])"
              @touchmove="onTouchMove"
              @touchend="onTouchEnd"
              @contextmenu.prevent="onContextMenu($event, filteredSessions[virtualRow.index])"
              @click="handleSessionClickWrapper($event, filteredSessions[virtualRow.index])"
              @mouseenter="handleMouseEnter($event, filteredSessions[virtualRow.index])"
              @mouseleave="handleMouseLeave"
          >
            <div class="session-icon-column">
              <div class="session-icon-wrapper">
                <button
                    class="favorite-toggle-btn"
                    :class="{
                      'is-favorite': filteredSessions[virtualRow.index].isFavorite,
                      'is-generating': chat.isSessionGenerating(filteredSessions[virtualRow.index].id)
                    }"
                    @click.stop="chat.toggleFavorite(filteredSessions[virtualRow.index].id)"
                    title="Toggle Favorite"
                >
                  <Star class="star-icon" :size="16" :fill="filteredSessions[virtualRow.index].isFavorite ? 'currentColor' : 'none'" />

                  <svg v-if="chat.isSessionGenerating(filteredSessions[virtualRow.index].id)" class="chat-icon spinner-mini" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M21 12a9 9 0 1 1-6.219-8.56"/>
                  </svg>

                  <HatGlasses
                      v-else-if="filteredSessions[virtualRow.index].isTemporary"
                      class="chat-icon default-icon"
                      :size="16"
                  />

                  <NotebookPen
                      v-else-if="filteredSessions[virtualRow.index].isNotes"
                      class="chat-icon default-icon"
                      :size="16"
                  />

                  <svg
                      v-else
                      class="chat-icon default-icon"
                      width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
                  >
                    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
                  </svg>
                </button>
              </div>
              
              <!-- Smart composite session sync cloud -->
              <div v-if="auth.googleToken && filteredSessions[virtualRow.index].driveFileId" class="sidebar-cloud-indicator">
                <BaseSpinner
                    v-if="sessionStore.isSessionSaving(filteredSessions[virtualRow.index].id)"
                    size="sm"
                    class="cloud-sync-spinner-sidebar"
                    style="transform: scale(0.6);"
                />
                <div v-else class="cloud-icon-composite-sidebar">
                  <Cloud
                      :size="13"
                      :class="{ 
                        'synced-cloud-sidebar': filteredSessions[virtualRow.index].driveFileId && filteredSessions[virtualRow.index].isCloudSynced,
                        'pending-cloud-sidebar': filteredSessions[virtualRow.index].driveFileId && !filteredSessions[virtualRow.index].isCloudSynced,
                        'not-uploaded-cloud-sidebar': !filteredSessions[virtualRow.index].driveFileId
                      }"
                  />
                  
                  <div v-if="filteredSessions[virtualRow.index].driveFileId && filteredSessions[virtualRow.index].isCloudSynced" class="cloud-badge-sidebar success-badge-sidebar">
                    <svg width="4" height="4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="5">
                      <polyline points="20 6 9 17 4 12"></polyline>
                    </svg>
                  </div>

                  <div v-else-if="filteredSessions[virtualRow.index].driveFileId && !filteredSessions[virtualRow.index].isCloudSynced" class="cloud-badge-sidebar save-badge-sidebar">
                    <svg width="4" height="4" viewBox="0 0 24 24" fill="currentColor" stroke="none">
                      <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2zM12 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm5 10v-6H7v6h10z"/>
                    </svg>
                  </div>

                  <div v-else class="cloud-badge-sidebar not-uploaded-badge-sidebar">
                    <svg width="4" height="4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="4">
                      <path d="M12 5v14M5 12h14"/>
                    </svg>
                  </div>
                </div>
              </div>
            </div>

            <div class="session-info">
              <div class="title-row">
                <span class="session-title">{{ filteredSessions[virtualRow.index].title }}</span>
                <!-- Category badge if in All view -->
                <span 
                  v-if="!sessionStore.activeCategoryId && filteredSessions[virtualRow.index].categoryId && getCategoryById(filteredSessions[virtualRow.index].categoryId)" 
                  class="category-tag-chip"
                  :style="{ 
                    color: getCategoryById(filteredSessions[virtualRow.index].categoryId)?.color || 'var(--accent-color)',
                    background: `color-mix(in srgb, ${getCategoryById(filteredSessions[virtualRow.index].categoryId)?.color || 'var(--accent-color)'} 12%, transparent)`
                  }"
                >
                  {{ getCategoryById(filteredSessions[virtualRow.index].categoryId)?.name }}
                </span>
              </div>
              <span class="session-meta">{{ filteredSessions[virtualRow.index].messageCount || 0 }} msgs • {{ formatBytes(filteredSessions[virtualRow.index].sizeBytes || 0, 1) }}</span>
            </div>

            <div class="action-zone">
              <div v-if="filteredSessions[virtualRow.index].unreadCount" class="unread-badge">
                {{ filteredSessions[virtualRow.index].unreadCount > 99 ? '99+' : filteredSessions[virtualRow.index].unreadCount }}
              </div>

              <ConfirmButton
                  class="delete-session-btn"
                  :id="filteredSessions[virtualRow.index].id"
                  @click.stop="handleMouseLeave"
                  @confirm="chat.deleteSession(filteredSessions[virtualRow.index].id)"
                  title="Delete chat"
              />
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- ACTION MENU -->
    <Teleport to="body">
      <Transition name="fade-scale">
        <div v-if="activeMenuSession" class="mobile-action-menu-overlay" @click.self="activeMenuSession = null" @touchstart.self.prevent="activeMenuSession = null">
          <div class="mobile-action-menu" @click.stop>
            <div class="menu-header">
              <span class="full-text-preview">{{ activeMenuFullTitle }}</span>
            </div>

            <button class="menu-btn" @click="startEdit(activeMenuSession)">
              <Edit2 :size="18" /> Rename Chat
            </button>

            <!-- MOVE TO FOLDER / CATEGORY -->
            <div class="category-menu-section">
              <button class="menu-btn category-trigger" @click="showCategorySubmenu = !showCategorySubmenu">
                <Folder :size="18" />
                <span>Move to Folder</span>
                <ChevronRight :size="16" class="chevron-icon" :class="{ open: showCategorySubmenu }" />
              </button>

              <div v-if="showCategorySubmenu" class="category-submenu">
                <button 
                  class="submenu-item"
                  :class="{ active: !activeMenuSession.categoryId }"
                  @click="handleMoveSessionToCategory(null)"
                >
                  <span class="item-name">Root / No Folder</span>
                  <Check v-if="!activeMenuSession.categoryId" :size="14" />
                </button>

                <button 
                  v-for="cat in sessionStore.categories"
                  :key="cat.id"
                  class="submenu-item"
                  :class="{ active: activeMenuSession.categoryId === cat.id }"
                  @click="handleMoveSessionToCategory(cat.id)"
                >
                  <span class="color-dot" :style="{ backgroundColor: cat.color || 'var(--accent-color)' }" />
                  <span class="item-name">{{ cat.name }}</span>
                  <Check v-if="activeMenuSession.categoryId === cat.id" :size="14" />
                </button>

                <button class="submenu-item create-new-cat" @click="handleOpenCreateCategoryFromMenu">
                  <FolderPlus :size="14" />
                  <span>+ New Folder...</span>
                </button>
              </div>
            </div>

            <button class="menu-btn" @click="triggerGenerate(activeMenuSession)" :disabled="chat.isGeneratingTitle">
              <BaseSpinner v-if="chat.isGeneratingTitle" size="sm" />
              <Sparkles v-else :size="18" />
              Auto-generate Name
            </button>

            <button v-if="isMobile" class="menu-btn" @click="chat.toggleFavorite(activeMenuSession.id); activeMenuSession = null">
              <Star :size="18" :fill="activeMenuSession.isFavorite ? 'currentColor' : 'none'" />
              {{ activeMenuSession.isFavorite ? 'Remove from Favorites' : 'Add to Favorites' }}
            </button>

            <!-- Link to Drive for unsynced sessions (never for temporary chats) -->
            <button v-if="auth.googleToken && !activeMenuSession.driveFileId && !activeMenuSession.isTemporary" class="menu-btn" @click="sessionStore.forceSyncToDrive(activeMenuSession.id, { manual: true }); activeMenuSession = null">
              <Cloud :size="18" /> Link to Drive
            </button>

            <button v-if="!activeMenuSession.isTemporary && (activeMenuSession.driveFileId || activeMenuSession.isCloudSynced || activeMenuSession.cloudSync)" class="menu-btn" @click="sessionStore.unlinkFromDrive(activeMenuSession.id); activeMenuSession = null">
              <CloudOff :size="18" /> Unlink from Drive
            </button>

            <button class="menu-btn cancel" @click="activeMenuSession = null">
              <X :size="18" /> Cancel
            </button>
          </div>
        </div>
      </Transition>
    </Teleport>

    <!-- DESKTOP TOOLTIP -->
    <Teleport to="body">
      <Transition name="tooltip-fade">
        <div
            v-if="hoveredSession && !isTouchMode"
            class="session-tooltip"
            :style="{ top: tooltipPos.top + 'px', left: tooltipPos.left + 'px' }"
        >
          <h4>{{ fullTitle }}</h4>
          <span class="tt-date">{{ new Date(hoveredSession.createdAt).toLocaleString() }}</span>
        </div>
      </Transition>
    </Teleport>
  </nav>
</template>

<style scoped lang="scss">
@keyframes spin { to { transform: rotate(360deg); } }
@keyframes shake { 0%, 100% { transform: translateY(0) translateX(0); } 25% { transform: translateY(0) translateX(-0.125rem); } 75% { transform: translateY(0) translateX(0.125rem); } }
@keyframes ripple-effect { to { transform: scale(4); opacity: 0; } }

.spinner-mini { animation: spin 1s linear infinite; transform-origin: center; color: var(--color-text-muted);}

.sessions-nav {
  flex: 1; display: flex; flex-direction: column; min-height: 0;

  .active-folder-banner {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0.375rem 0.75rem;
    margin: 0 0.625rem 0.5rem;
    background: color-mix(in srgb, var(--color-background-soft) 80%, transparent);
    border-left: 0.1875rem solid var(--accent-color);
    border-radius: var(--radius-sm);

    .folder-title {
      display: flex;
      align-items: center;
      gap: 0.375rem;
      font-size: 0.75rem;
      font-weight: 600;
      color: var(--color-text-primary);

      .folder-dot {
        width: 0.5rem;
        height: 0.5rem;
        border-radius: var(--radius-round);
        flex-shrink: 0;
      }

      .folder-count {
        font-size: 0.7rem;
        color: var(--color-text-muted);
        font-family: 'Fira Code', monospace;
      }
    }

    .folder-banner-actions {
      display: flex;
      align-items: center;
      gap: 0.25rem;

      .folder-action-btn {
        background: transparent;
        border: none;
        padding: 0.125rem;
        color: var(--color-text-muted);
        cursor: pointer;
        display: flex;
        align-items: center;
        border-radius: var(--radius-sm);
        transition: var(--transition-ui);

        &:hover {
          color: var(--color-text-primary);
          background: var(--color-background-soft);
        }
      }
    }
  }

  .sessions-scroll-area {
    flex: 1; overflow-y: auto; padding: 0 0.625rem;
    -webkit-overflow-scrolling: touch;
    overscroll-behavior-y: contain;
    scrollbar-width: thin; scrollbar-color: var(--color-border) transparent;
    &::-webkit-scrollbar { width: 0.25rem; }
    &::-webkit-scrollbar-thumb { background: var(--color-border); border-radius: var(--radius-lg); &:hover { background: var(--color-border-hover); } }

    .empty-nav { 
      padding: 1.5rem 1rem; 
      text-align: center; 
      color: var(--color-text-muted); 
      font-size: 0.85rem; 
      font-style: italic; 

      .empty-folder-content {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 0.75rem;
        font-style: normal;

        p { margin: 0; }

        .create-chat-folder-btn {
          font-size: 0.8rem;
          padding: 0.375rem 0.75rem;
        }
      }
    }

    .session-item {
      position: relative;
      display: flex; align-items: flex-start; gap: 0.75rem; padding: 0.625rem 0.75rem;
      border-radius: var(--radius-lg); cursor: pointer; margin-bottom: 0.125rem;
      transition: background var(--transition-normal); border: 0.0625rem solid transparent;
      user-select: none; -webkit-user-select: none; -webkit-touch-callout: none;
      overflow: hidden;

      &:deep(.ripple) {
        position: absolute;
        border-radius: var(--radius-round);
        transform: scale(0);
        animation: ripple-effect 0.6s linear;
        background: rgba(var(--accent-rgb), 0.25);
        pointer-events: none;
        z-index: 1;
      }

      > * {
        position: relative;
        z-index: 2;
      }

      &.is-active {
        background: var(--color-active-item-bg);
        border-color: var(--color-border);
        .session-icon-wrapper { color: var(--color-text-primary); }
      }

      .session-icon-column {
        display: flex; flex-direction: column; align-items: center; justify-content: flex-start; flex-shrink: 0; width: 1.5rem; gap: 0.25rem;
      }

      .sidebar-cloud-indicator {
        display: flex;
        align-items: center;
        justify-content: center;
        margin-top: 0.125rem;
      }

      .cloud-sync-spinner-sidebar {
        color: var(--accent-color);
      }

      .cloud-icon-composite-sidebar {
        position: relative;
        display: flex;
        align-items: center;
        justify-content: center;
        width: 13px;
        height: 13px;
      }

      .cloud-badge-sidebar {
        position: absolute;
        bottom: -3px;
        right: -3px;
        display: flex;
        align-items: center;
        justify-content: center;
        width: 7px;
        height: 7px;
        border-radius: 50%;
        border: 1px solid var(--color-card);
        color: #fff !important;

        svg {
          color: #fff !important;
          stroke-width: 4px;
        }

        &.success-badge-sidebar {
          background: var(--color-success, #2ecc71);
        }

        &.save-badge-sidebar {
          background: #e67e22;
        }

        &.not-uploaded-badge-sidebar {
          background: var(--color-text-muted, #7f8c8d);
          
          svg {
            stroke-width: 3px;
          }
        }
      }

      svg {
        &.synced-cloud-sidebar {
          color: var(--color-success, #2ecc71);
        }

        &.pending-cloud-sidebar {
          color: #e67e22;
        }

        &.not-uploaded-cloud-sidebar {
          opacity: 0.3;
          color: var(--color-text-muted);
        }
      }

      .session-icon-wrapper {
        color: var(--color-text-muted); flex-shrink: 0; display: flex; align-items: center; justify-content: center; width: 1.5rem; height: 1.5rem; margin-top: 0rem; margin-left: -0.125rem;
      }

      .favorite-toggle-btn {
        background: none; border: none; padding: 0; display: flex; align-items: center; justify-content: center; width: 100%; height: 100%; color: inherit; cursor: pointer; border-radius: var(--radius-sm);

        .star-icon {
          display: none;
          transition: transform 0.25s cubic-bezier(0.34, 1.56, 0.64, 1), color var(--transition-normal) ease, fill 0.25s ease;
        }
        .chat-icon { display: block; }

        &.is-favorite:not(.is-generating) {
          color: var(--color-warning);
          .star-icon { display: block; }
          .chat-icon { display: none; }
        }

        &.is-generating.is-favorite {
          color: var(--color-warning);
        }
      }

      .session-info {
        flex: 1; min-width: 0; display: flex; flex-direction: column; margin-top: 0.125rem;

        .title-row {
          display: flex;
          align-items: center;
          gap: 0.375rem;
          min-width: 0;
        }

        .session-title { 
          font-size: 0.85rem; 
          color: var(--color-text-primary); 
          white-space: nowrap; 
          overflow: hidden; 
          text-overflow: ellipsis; 
          font-weight: 500; 
          flex: 1;
        }

        .category-tag-chip {
          font-size: 0.625rem;
          font-weight: 600;
          padding: 0.0625rem 0.3125rem;
          border-radius: var(--radius-round);
          white-space: nowrap;
          max-width: 5rem;
          overflow: hidden;
          text-overflow: ellipsis;
        }

        .session-meta { font-size: 0.7rem; color: var(--color-text-muted); font-family: 'Fira Code', monospace; margin-top: 0.125rem; }
      }

      .action-zone {
        display: flex; align-items: center; justify-content: flex-end; gap: 0.25rem; flex-shrink: 0; margin-top: 0.125rem;
      }

      .unread-badge {
        background: var(--accent-color); color: var(--color-text-primary); font-size: 0.65rem; font-weight: 700; padding: 0.125rem 0.375rem; border-radius: var(--radius-lg); min-width: 1.25rem; text-align: center; line-height: 1; display: flex; align-items: center; justify-content: center; transition: opacity var(--transition-normal), transform 0.2s;
      }

      .delete-session-btn {
        opacity: 0 !important; position: relative !important; width: 1.75rem !important; height: 1.75rem !important; display: flex !important; align-items: center !important; justify-content: center !important; background: transparent !important; border: none !important; color: var(--color-text-muted) !important; padding: 0 !important; border-radius: var(--radius-md) !important; transition: var(--transition-ui) !important; pointer-events: none;

        &:hover { color: var(--color-error) !important; background: var(--color-background-soft) !important; }
        &.confirm-state { opacity: 1 !important; pointer-events: auto !important; color: var(--color-error) !important; background: rgba(255, 107, 107, 0.15) !important; animation: shake 0.3s ease-in-out !important; z-index: 5; }

        @media (max-width: 48rem), (hover: none) {
          opacity: 1 !important; pointer-events: auto !important;
        }
      }

      @media (hover: hover) {
        &:hover {
          background: var(--color-background);
          .delete-session-btn { opacity: 1 !important; pointer-events: auto !important; z-index: var(--z-header); }

          .favorite-toggle-btn:not(.is-favorite) {
            .star-icon { display: block; color: var(--color-text-muted); }
            .chat-icon { display: none; }
          }

          .favorite-toggle-btn:hover {
            .star-icon {
              color: var(--color-warning);
              transform: scale(1.25);
            }
          }
        }
      }
    }
  }
}

/* === ACTION MENU === */
.mobile-action-menu-overlay {
  position: fixed; inset: 0; background: rgba(0,0,0,0.6); backdrop-filter: blur(0.125rem); z-index: var(--z-tooltip); display: flex; align-items: center; justify-content: center;
  @media (max-width: 48rem) { align-items: flex-end; }
}

.mobile-action-menu {
  background: var(--color-card); width: 100%; max-width: 22.5rem; border-radius: 1rem; padding: 1rem; display: flex; flex-direction: column; gap: 0.5rem; border: 0.0625rem solid var(--color-border); box-shadow: 0 0.625rem 2.5rem rgba(0, 0, 0, 0.5);
  @media (max-width: 48rem) { max-width: 100%; border-radius: 1rem 1rem 0 0; border-bottom: none; }

  .menu-header {
    padding: 0.25rem 0.75rem 1rem; border-bottom: 0.0625rem solid var(--color-border); margin-bottom: 0.5rem; color: var(--color-text-primary); font-size: 0.95rem; line-height: 1.4; text-align: left;
    .full-text-preview { display: -webkit-box; -webkit-line-clamp: 6; -webkit-box-orient: vertical; overflow: hidden; white-space: pre-wrap; word-wrap: break-word; }
  }

  .menu-btn {
    display: flex; align-items: center; gap: 0.75rem; width: 100%; padding: 0.875rem 1rem; background: var(--color-input); border: 0.0625rem solid transparent; border-radius: var(--radius-xl); color: var(--color-text-primary); font-size: 0.95rem; font-family: inherit; font-weight: 500; cursor: pointer; transition: var(--transition-ui);
    &:hover { background: var(--color-border); border-color: #444; }
    &:active { background: var(--color-border); transform: scale(0.98); }
    &:disabled { opacity: 0.5; cursor: not-allowed; transform: none; }
    svg { color: var(--accent-color); }
    &.cancel { margin-top: 0.5rem; background: transparent; color: var(--color-error); justify-content: center; svg { color: var(--color-error); } &:hover { background: rgba(var(--accent-rgb), 0.1); } }

    &.category-trigger {
      .chevron-icon {
        margin-left: auto;
        color: var(--color-text-muted);
        transition: transform var(--transition-normal) var(--ease-out);
        &.open {
          transform: rotate(90deg);
        }
      }
    }
  }

  .category-menu-section {
    display: flex;
    flex-direction: column;
    gap: 0.375rem;

    .category-submenu {
      display: flex;
      flex-direction: column;
      gap: 0.25rem;
      padding: 0.375rem;
      background: var(--color-background-soft);
      border-radius: var(--radius-lg);
      margin-top: -0.25rem;

      .submenu-item {
        display: flex;
        align-items: center;
        gap: 0.5rem;
        padding: 0.5rem 0.75rem;
        background: transparent;
        border: none;
        border-radius: var(--radius-md);
        color: var(--color-text-primary);
        font-size: 0.85rem;
        cursor: pointer;
        text-align: left;
        transition: var(--transition-ui);

        &:hover {
          background: var(--color-card);
        }

        &.active {
          background: var(--color-card);
          color: var(--accent-color);
          font-weight: 600;
        }

        .color-dot {
          width: 0.5rem;
          height: 0.5rem;
          border-radius: var(--radius-round);
          flex-shrink: 0;
        }

        .item-name {
          flex: 1;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }

        &.create-new-cat {
          border-top: 0.0625rem solid var(--color-border);
          margin-top: 0.25rem;
          padding-top: 0.5rem;
          color: var(--accent-color);
        }
      }
    }
  }
}

.fade-scale-enter-active { animation: motion-fade-in var(--motion-in) var(--ease-out) var(--motion-lead) both; }
.fade-scale-leave-active { animation: motion-fade-out var(--motion-out) ease-out var(--motion-lead) both; }
.fade-scale-enter-active .mobile-action-menu { animation: motion-zoom-in var(--motion-in) var(--ease-out) var(--motion-lead) both; }
.fade-scale-leave-active .mobile-action-menu { animation: motion-zoom-out var(--motion-out) ease-out var(--motion-lead) both; }
@media (max-width: 48rem) {
  .fade-scale-enter-active .mobile-action-menu { animation: motion-sheet-in var(--motion-sheet) var(--ease-out) var(--motion-lead) both; }
  .fade-scale-leave-active { animation-duration: var(--motion-in); }
  .fade-scale-leave-active .mobile-action-menu { animation: motion-sheet-out var(--motion-in) ease-out var(--motion-lead) both; }
}

/* === DESKTOP TOOLTIPS === */
.tooltip-fade-enter-active { animation: motion-fade-in var(--motion-in) var(--ease-out) var(--motion-lead) both; }
.tooltip-fade-leave-active { animation: motion-fade-out var(--motion-out) ease-out var(--motion-lead) both; }
.session-tooltip {
  position: fixed; z-index: 999999; max-width: 23.75rem; width: max-content; background: var(--color-background-mute); backdrop-filter: blur(0.75rem); border: 0.0625rem solid var(--color-border); border-radius: var(--radius-lg); box-shadow: 0 0.625rem 2.5rem rgba(0, 0, 0, 0.7); padding: 0.875rem 1.125rem; pointer-events: none; display: flex; flex-direction: column; gap: 0.5rem;
  &::before { content: ''; position: absolute; left: -0.375rem; top: 1.125rem; width: 0.625rem; height: 0.625rem; background: var(--color-background-mute); border-left: 0.0625rem solid var(--color-border-hover); border-bottom: 0.0625rem solid var(--color-border-hover); transform: rotate(45deg); }
  h4 { margin: 0; font-size: 0.9rem; color: var(--color-text-primary); line-height: 1.5; white-space: pre-wrap; word-wrap: break-word; display: -webkit-box; -webkit-line-clamp: 8; -webkit-box-orient: vertical; overflow: hidden; }
  .tt-date { font-size: 0.75rem; color: var(--color-text-muted); border-top: 0.0625rem solid var(--color-border); padding-top: 0.5rem; font-family: 'Fira Code', monospace; }
}
</style>
