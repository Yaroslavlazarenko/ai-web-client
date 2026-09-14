<!-- src/components/layout/sidebar-left/SidebarCategories.vue -->
<script setup lang="ts">
/**
 * SidebarCategories — unified horizontal row of filter bubbles (All, Favorites, Folders, + New)
 * where each item displays a circle with the count and its name underneath.
 * Supports selecting active view, drag-and-drop moving of chats, and right-click folder editing.
 */
import { computed } from 'vue';
import { useSessionStore } from '../../../stores/sessions';
import { useUIStore } from '../../../stores/ui';
import { useChatStore } from '../../../stores/chat';
import { Star, Plus, Folder, Sparkles } from 'lucide-vue-next';

const props = defineProps<{
  activeTab: 'all' | 'favorites';
}>();

const emit = defineEmits<{
  (e: 'update:activeTab', tab: 'all' | 'favorites'): void;
}>();

const sessionStore = useSessionStore();
const ui = useUIStore();
const chat = useChatStore();

const categories = computed(() => sessionStore.categories);
const activeCategoryId = computed(() => sessionStore.activeCategoryId);

// Counts
const totalCount = computed(() => chat.sessions.length);
const favoritesCount = computed(() => chat.sessions.filter(s => s.isFavorite).length);

const sessionCounts = computed(() => {
  const counts: Record<string, number> = {};
  for (const s of chat.sessions) {
    if (s.categoryId) {
      counts[s.categoryId] = (counts[s.categoryId] || 0) + 1;
    }
  }
  return counts;
});

const isAllActive = computed(() => props.activeTab === 'all' && activeCategoryId.value === null);
const isFavoritesActive = computed(() => props.activeTab === 'favorites' && activeCategoryId.value === null);

const handleSelectAll = () => {
  sessionStore.setActiveCategory(null);
  emit('update:activeTab', 'all');
};

const handleSelectFavorites = () => {
  sessionStore.setActiveCategory(null);
  emit('update:activeTab', 'favorites');
};

const handleSelectCategory = (catId: string) => {
  emit('update:activeTab', 'all');
  sessionStore.setActiveCategory(catId);
};

const handleOpenCreateModal = () => {
  ui.openCategoryModal(null);
};

const handleEditCategory = (cat: any) => {
  ui.openCategoryModal(cat);
};

// Drag & Drop
const handleDragOver = (e: DragEvent) => {
  e.preventDefault();
  if (e.dataTransfer) {
    e.dataTransfer.dropEffect = 'move';
  }
};

const handleDropOnCategory = async (e: DragEvent, catId: string | null) => {
  e.preventDefault();
  const sessionId = e.dataTransfer?.getData('text/plain') || e.dataTransfer?.getData('sessionId');
  if (sessionId) {
    await sessionStore.setSessionCategory(sessionId, catId);
  }
};
</script>

<template>
  <div class="unified-bubbles-container" data-no-swipe="true">
    <div class="bubbles-scroll-track" data-no-swipe="true">
      <!-- 1. "ALL" Bubble -->
      <button 
        class="bubble-item-btn" 
        :class="{ active: isAllActive }"
        @click="handleSelectAll"
        @dragover="handleDragOver"
        @drop="handleDropOnCategory($event, null)"
        title="All chats"
      >
        <div class="circle-badge all-circle">
          <span class="count-val">{{ totalCount }}</span>
        </div>
        <span class="bubble-title">All</span>
      </button>

      <!-- 2. "FAVORITES" Bubble -->
      <button 
        class="bubble-item-btn" 
        :class="{ active: isFavoritesActive }"
        @click="handleSelectFavorites"
        title="Favorite chats"
      >
        <div class="circle-badge fav-circle">
          <Star :size="11" class="fav-icon" :fill="favoritesCount > 0 ? 'currentColor' : 'none'" />
          <span class="count-val">{{ favoritesCount }}</span>
        </div>
        <span class="bubble-title">Favorites</span>
      </button>

      <!-- 3..N. CATEGORY FOLDERS -->
      <div 
        v-for="cat in categories" 
        :key="cat.id"
        class="category-bubble-wrapper"
      >
        <button 
          class="bubble-item-btn"
          :class="{ active: activeCategoryId === cat.id }"
          @click="handleSelectCategory(cat.id)"
          @contextmenu.prevent="handleEditCategory(cat)"
          @dragover="handleDragOver"
          @drop="handleDropOnCategory($event, cat.id)"
          :title="`Folder: ${cat.name} (Right-click to edit)`"
        >
          <div 
            class="circle-badge cat-circle"
            :style="{
              borderColor: cat.color || 'var(--accent-color)',
              color: cat.color || 'var(--accent-color)',
              background: activeCategoryId === cat.id 
                ? `color-mix(in srgb, ${cat.color || 'var(--accent-color)'} 18%, var(--color-card))` 
                : 'var(--color-card)',
              boxShadow: activeCategoryId === cat.id 
                ? `0 0 0 0.125rem ${cat.color || 'var(--accent-color)'}` 
                : 'none'
            }"
          >
            <span class="count-val">{{ sessionCounts[cat.id] || 0 }}</span>
          </div>
          <span class="bubble-title">{{ cat.name }}</span>
        </button>
      </div>

      <!-- N+1. ADD NEW FOLDER BUBBLE -->
      <button 
        class="bubble-item-btn add-new-btn" 
        @click="handleOpenCreateModal"
        title="Create new folder"
      >
        <div class="circle-badge new-circle">
          <Plus :size="16" />
        </div>
        <span class="bubble-title">New</span>
      </button>
    </div>
  </div>
</template>

<style scoped lang="scss">
.unified-bubbles-container {
  padding: 0.25rem 0.75rem 0.625rem;
  flex-shrink: 0;
  border-bottom: 0.0625rem solid var(--color-border);
  margin-bottom: 0.5rem;

  .bubbles-scroll-track {
    display: flex;
    align-items: flex-start;
    gap: 0.625rem;
    overflow-x: auto;
    padding: 0.375rem 0.25rem 0.375rem;
    scrollbar-width: none;
    overscroll-behavior-x: contain;
    touch-action: pan-x;
    &::-webkit-scrollbar { display: none; }
  }

  .category-bubble-wrapper {
    display: inline-flex;
    flex-shrink: 0;
  }

  .bubble-item-btn {
    display: inline-flex;
    flex-direction: column;
    align-items: center;
    gap: 0.35rem;
    background: transparent;
    border: none;
    padding: 0.125rem 0;
    cursor: pointer;
    flex-shrink: 0;
    width: 3.25rem;
    outline: none;
    transition: all var(--transition-normal);

    &:hover {
      .circle-badge {
        transform: translateY(-0.0625rem);
        border-color: var(--color-border-hover);
      }
      .bubble-title {
        color: var(--color-text-primary);
      }
    }

    &.active {
      .bubble-title {
        color: var(--color-text-primary);
        font-weight: 600;
      }
    }

    .circle-badge {
      width: 2.375rem;
      height: 2.375rem;
      min-width: 2.375rem;
      min-height: 2.375rem;
      border-radius: 50%;
      background: var(--color-card);
      border: 0.0625rem solid var(--color-border);
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 0.125rem;
      font-size: 0.8rem;
      font-weight: 600;
      font-family: 'Fira Code', monospace;
      color: var(--color-text-secondary);
      transition: all var(--transition-normal);
      box-sizing: border-box;
      flex-shrink: 0;

      .count-val {
        line-height: 1;
      }
    }

    .bubble-title {
      font-size: 0.6875rem;
      line-height: 1.2;
      color: var(--color-text-muted);
      text-align: center;
      max-width: 3.25rem;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      transition: color var(--transition-normal);
    }

    /* All Circle Active */
    &.active .all-circle {
      border-color: var(--accent-color);
      color: var(--accent-color);
      background: color-mix(in srgb, var(--accent-color) 15%, var(--color-card));
      box-shadow: 0 0 0 0.125rem var(--accent-color);
    }

    /* Favorites Circle */
    .fav-circle {
      color: #f59e0b;
      .fav-icon {
        color: #f59e0b;
      }
    }
    &.active .fav-circle {
      border-color: #f59e0b;
      background: color-mix(in srgb, #f59e0b 15%, var(--color-card));
      box-shadow: 0 0 0 0.125rem #f59e0b;
    }

    /* Add New Button */
    &.add-new-btn {
      .new-circle {
        border-style: dashed;
        color: var(--color-text-muted);
        background: transparent;
      }

      &:hover .new-circle {
        border-color: var(--accent-color);
        color: var(--accent-color);
        background: rgba(var(--accent-rgb), 0.08);
      }
    }
  }
}
</style>
