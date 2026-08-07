<!-- src/components/layout/sidebar-left/SidebarLeft.vue -->
<script setup lang="ts">
/**
 * SidebarLeft — container for the left sidebar. Owns the search query and the
 * Recent/Favorites tab state, and switches between the session list (SidebarSessions)
 * and search results (SidebarSearch). Also mounts SidebarHeader and SidebarStorage.
 */
import { ref } from 'vue';
import SidebarHeader from './SidebarHeader.vue';
import SidebarSessions from './SidebarSessions.vue';
import SidebarStorage from './SidebarStorage.vue';
import SidebarSearch from './SidebarSearch.vue';
import BaseInput from '../../ui/BaseInput.vue';
import { Search, X } from 'lucide-vue-next';

const searchQuery = ref('');
const activeTab = ref<'all' | 'favorites'>('all'); // Tabs state lives here now
</script>

<template>
  <aside class="sidebar-left">
    <div class="top-section">
      <SidebarHeader />

      <!-- Search field -->
      <div class="search-container">
        <BaseInput
            v-model="searchQuery"
            placeholder="Search chats & messages..."
        >
          <template #prefix>
            <Search :size="16" class="search-icon" />
          </template>
          <template #suffix v-if="searchQuery">
            <button class="clear-btn" @click="searchQuery = ''"><X :size="14" /></button>
          </template>
        </BaseInput>
      </div>

      <!-- Tabs (Recent / Favorites) -->
      <div class="nav-tabs">
        <button :class="{ active: activeTab === 'all' }" @click="activeTab = 'all'">Recent</button>
        <button :class="{ active: activeTab === 'favorites' }" @click="activeTab = 'favorites'">Favorites</button>
      </div>

      <!-- Toggling between the chat list / search results (passing the active tab) -->
      <SidebarSearch v-if="searchQuery.trim()" :query="searchQuery" :active-tab="activeTab" />
      <SidebarSessions v-else :active-tab="activeTab" />
    </div>

    <SidebarStorage />
  </aside>
</template>

<style scoped lang="scss">
.sidebar-left {
  width: 100%;
  background-color: transparent;
  border-right: none;
  display: flex;
  flex-direction: column;
  height: 100%;
  flex-shrink: 0;
  color: var(--color-text-primary);
  overflow: hidden;

  .top-section {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-height: 0;
  }
}

.search-container {
  padding: 0 1rem 0.75rem;
  flex-shrink: 0;

  .search-icon {
    color: var(--color-text-muted);
    margin-left: 0.75rem;
  }

  .clear-btn {
    background: none;
    border: none;
    color: var(--color-text-muted);
    margin-right: 0.75rem;
    cursor: pointer;
    display: flex;
    padding: 0.125rem;
    &:hover { color: var(--color-text-primary); }
  }

  :deep(.input-wrapper) {
    background: var(--color-card);
    border-color: var(--color-border);
  }
}

.nav-tabs {
  display: flex; gap: 0.5rem; padding: 0 1rem 0.625rem;
  button {
    background: none; border: 0.0625rem solid transparent; color: var(--color-text-muted); font-size: 0.75rem; text-transform: uppercase; font-weight: 800; letter-spacing: 0.0313rem; cursor: pointer; padding: 0.25rem 0.5rem; border-radius: var(--radius-md); transition: all var(--transition-normal);
    &.active {
      color: var(--color-text-primary);
      background: var(--color-active-item-bg);
      border-color: var(--color-border);
    }
    &:hover:not(.active) { color: var(--color-text-primary); background: var(--color-background-soft); border-color: var(--color-border); }
  }
}
</style>