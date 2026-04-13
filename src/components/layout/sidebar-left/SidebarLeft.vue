<!-- src/components/layout/sidebar-left/SidebarLeft.vue -->
<script setup lang="ts">
import { ref } from 'vue';
import SidebarHeader from './SidebarHeader.vue';
import SidebarSessions from './SidebarSessions.vue';
import SidebarStorage from './SidebarStorage.vue';
import SidebarSearch from './SidebarSearch.vue';
import BaseInput from '../../ui/BaseInput.vue';
import { Search, X } from 'lucide-vue-next';

const searchQuery = ref('');
const activeTab = ref<'all' | 'favorites'>('all'); // Стейт вкладок теперь здесь
</script>

<template>
  <aside class="sidebar-left">
    <div class="top-section">
      <SidebarHeader />

      <!-- Поле поиска -->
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

      <!-- Вкладки (Recent / Favorites) -->
      <div class="nav-tabs">
        <button :class="{ active: activeTab === 'all' }" @click="activeTab = 'all'">Recent</button>
        <button :class="{ active: activeTab === 'favorites' }" @click="activeTab = 'favorites'">Favorites</button>
      </div>

      <!-- Переключение Списка чатов / Результатов поиска (с передачей вкладки) -->
      <SidebarSearch v-if="searchQuery.trim()" :query="searchQuery" :active-tab="activeTab" />
      <SidebarSessions v-else :active-tab="activeTab" />
    </div>

    <SidebarStorage />
  </aside>
</template>

<style scoped lang="scss">
.sidebar-left {
  width: 100%;
  background-color: #171717;
  border-right: 1px solid #2a2a2a;
  display: flex;
  flex-direction: column;
  height: 100%;
  flex-shrink: 0;
  color: #ececec;
  overflow: hidden;

  .top-section {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-height: 0;
  }
}

.search-container {
  padding: 0 16px 12px;
  flex-shrink: 0;

  .search-icon {
    color: #666;
    margin-left: 12px;
  }

  .clear-btn {
    background: none;
    border: none;
    color: #888;
    margin-right: 12px;
    cursor: pointer;
    display: flex;
    padding: 2px;
    &:hover { color: #fff; }
  }

  :deep(.input-wrapper) {
    background: #1e1e1e;
    border-color: #333;
  }
}

.nav-tabs {
  display: flex; gap: 8px; padding: 0 16px 10px;
  button {
    background: none; border: none; color: #555; font-size: 0.75rem; text-transform: uppercase; font-weight: 800; letter-spacing: 0.5px; cursor: pointer; padding: 4px 8px; border-radius: 6px; transition: all 0.2s;
    &.active { color: #fff; background: rgba(255,255,255,0.1); }
    &:hover:not(.active) { color: #ddd; background: rgba(255,255,255,0.05); }
  }
}
</style>