<!-- src/components/layout/sidebar-left/SidebarLeft.vue -->
<script setup lang="ts">
/**
 * SidebarLeft — container for the left sidebar. Owns the search query, exposes the
 * Recent/Favorites tab state (kept in the ui store), and switches between the session
 * list (SidebarSessions), search results (SidebarSearch), or the artifacts gallery
 * (SidebarArtifacts). Also mounts SidebarHeader and SidebarStorage.
 */
import { ref, computed, watch } from 'vue';
import { useUIStore } from '../../../stores/ui';
import SidebarHeader from './SidebarHeader.vue';
import SidebarCategories from './SidebarCategories.vue';
import SidebarSessions from './SidebarSessions.vue';
import SidebarStorage from './SidebarStorage.vue';
import SidebarSearch from './SidebarSearch.vue';
import SidebarArtifacts from './SidebarArtifacts.vue';
import BaseInput from '../../ui/BaseInput.vue';
import { warmUpTextIndex } from '../../../utils/textIndex';
import { Search, X } from 'lucide-vue-next';

const searchQuery = ref('');
const ui = useUIStore();
// The panel stays mounted while it is closed; it opens again with all chats
watch(() => ui.isLeftSidebarOpen, (open) => {
  if (!open) setTimeout(() => { if (!ui.isLeftSidebarOpen) searchQuery.value = ''; }, 400);
});
const activeTab = computed({
  get: () => ui.sidebarTab,
  set: (tab: 'all' | 'favorites') => { ui.sidebarTab = tab; }
});
</script>

<template>
  <aside class="sidebar-left">
    <div class="top-section">
      <SidebarHeader />

      <template v-if="ui.sidebarView === 'artifacts'">
        <SidebarArtifacts />
      </template>

      <template v-else>
        <!-- Search field -->
        <div class="search-container" @focusin="warmUpTextIndex">
          <BaseInput
              v-model="searchQuery"
              placeholder="Search chats &amp; messages..."
          >
            <template #prefix>
              <Search :size="16" class="search-icon" />
            </template>
            <template #suffix v-if="searchQuery">
              <button class="clear-btn" @click="searchQuery = ''"><X :size="14" /></button>
            </template>
          </BaseInput>
        </div>

        <!-- Unified Categories / Tabs Row (All, Favorites, Folders, + New) -->
        <SidebarCategories v-model:active-tab="activeTab" />

        <!-- Toggling between the chat list / search results (passing the active tab) -->
        <SidebarSearch v-if="searchQuery.trim()" :query="searchQuery" :active-tab="activeTab" />
        <SidebarSessions v-else :active-tab="activeTab" />
      </template>
    </div>

    <SidebarStorage v-if="ui.sidebarView !== 'artifacts'" />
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
</style>
