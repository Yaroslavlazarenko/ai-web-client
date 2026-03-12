<!-- src/components/layout/sidebar-left/SidebarSearch.vue -->
<script setup lang="ts">
import { ref, watch } from 'vue';
import { useChatStore } from '../../../stores/chat';
import { useUIStore } from '../../../stores/ui';
import { searchMessages } from '../../../utils/db';
import type { Message } from '../../../types/chat';
import BaseSpinner from '../../ui/BaseSpinner.vue';

const props = defineProps<{ query: string }>();
const chat = useChatStore();
const ui = useUIStore();

const results = ref<Message[]>([]);
const isSearching = ref(false);

let debounceTimer: ReturnType<typeof setTimeout> | null = null;

// Ищем с дебаунсом
watch(() => props.query, (newQ) => {
  if (debounceTimer) clearTimeout(debounceTimer);
  if (!newQ.trim()) {
    results.value =[];
    return;
  }

  isSearching.value = true;
  debounceTimer = setTimeout(async () => {
    results.value = await searchMessages(newQ.trim());
    isSearching.value = false;
  }, 400);
}, { immediate: true });

const getSessionTitle = (sessionId: string) => {
  const session = chat.sessions.find(s => s.id === sessionId);
  return session ? session.title : 'Unknown Chat';
};

// Таймер для задержки появления превью (чтобы не моргало, когда просто ведешь мышкой)
let hoverTimer: ReturnType<typeof setTimeout> | null = null;

const handleHoverEnter = (msg: Message) => {
  if (hoverTimer) clearTimeout(hoverTimer);
  hoverTimer = setTimeout(() => {
    chat.setPreviewContext(msg.sessionId, msg.id);
  }, 300);
};

const handleHoverLeave = () => {
  if (hoverTimer) clearTimeout(hoverTimer);
  chat.setPreviewContext(null, null);
};

const handleResultClick = async (msg: Message) => {
  if (hoverTimer) clearTimeout(hoverTimer);
  chat.setPreviewContext(null, null);

  if (chat.currentSessionId !== msg.sessionId) {
    await chat.switchSession(msg.sessionId);
  }

  chat.triggerScrollToMessage(msg.id);
  if (window.innerWidth < 768) ui.closeAll();
};
</script>

<template>
  <div class="search-results-area">
    <div v-if="isSearching" class="loading-state">
      <BaseSpinner size="md" color="var(--accent-color)" />
    </div>

    <div v-else-if="results.length === 0" class="empty-state">
      No messages found for "{{ query }}"
    </div>

    <div v-else class="results-list">
      <div
          v-for="msg in results"
          :key="msg.id"
          class="result-item"
          @mouseenter="handleHoverEnter(msg)"
          @mouseleave="handleHoverLeave"
          @click="handleResultClick(msg)"
      >
        <div class="result-header">
          <span class="chat-name">{{ getSessionTitle(msg.sessionId) }}</span>
          <span class="msg-date">{{ new Date(msg.timestamp).toLocaleDateString() }}</span>
        </div>
        <div class="result-snippet" :class="msg.role">
          <span class="role-badge">{{ msg.role === 'user' ? 'You' : 'AI' }}</span>
          {{ msg.text.substring(0, 100) }}...
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.search-results-area {
  flex: 1;
  overflow-y: auto;
  padding: 0 10px;
  &::-webkit-scrollbar { width: 4px; }
  &::-webkit-scrollbar-thumb { background: #333; border-radius: 4px; }
}

.loading-state, .empty-state {
  padding: 20px;
  text-align: center;
  color: #666;
  font-size: 0.85rem;
}

.result-item {
  padding: 12px;
  background: #252525;
  border-radius: 10px;
  margin-bottom: 8px;
  cursor: pointer;
  border: 1px solid transparent;
  transition: all 0.2s ease;

  &:hover {
    background: #2a2a2a;
    border-color: var(--accent-color);
  }

  .result-header {
    display: flex;
    justify-content: space-between;
    margin-bottom: 6px;
    font-size: 0.75rem;

    .chat-name { font-weight: 600; color: #fff; }
    .msg-date { color: #888; }
  }

  .result-snippet {
    font-size: 0.8rem;
    color: #aaa;
    line-height: 1.4;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;

    .role-badge {
      font-size: 0.65rem;
      padding: 1px 4px;
      border-radius: 4px;
      margin-right: 4px;
      background: #444;
      color: #fff;
    }
    &.user .role-badge { background: var(--accent-color); }
    &.model .role-badge { background: #3fb950; }
  }
}
</style>