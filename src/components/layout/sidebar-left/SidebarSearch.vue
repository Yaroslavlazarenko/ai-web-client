<!-- src/components/layout/sidebar-left/SidebarSearch.vue -->
<script setup lang="ts">
import { ref, watch } from 'vue';
import { useChatStore } from '../../../stores/chat';
import { useUIStore } from '../../../stores/ui';
import { searchMessages } from '../../../utils/db';
import type { Message, ChatSession } from '../../../types/chat';
import BaseSpinner from '../../ui/BaseSpinner.vue';

const props = defineProps<{ query: string, activeTab: 'all' | 'favorites' }>();
const chat = useChatStore();
const ui = useUIStore();

const chatResults = ref<ChatSession[]>([]);
const messageResults = ref<Message[]>([]);
const isSearching = ref(false);

let debounceTimer: ReturnType<typeof setTimeout> | null = null;

// Ищем с дебаунсом по изменению текста ИЛИ вкладки
watch([() => props.query, () => props.activeTab], ([newQ, tab]) => {
  if (debounceTimer) clearTimeout(debounceTimer);
  if (!newQ.trim()) {
    chatResults.value = [];
    messageResults.value = [];
    return;
  }

  isSearching.value = true;
  debounceTimer = setTimeout(async () => {
    const q = newQ.trim().toLowerCase();

    // 1. Фильтруем сессии по вкладке
    const allowedSessions = chat.sessions.filter(s => tab === 'all' || s.isFavorite);
    const allowedIds = new Set(allowedSessions.map(s => s.id));

    // 2. Ищем совпадения в названиях чатов
    chatResults.value = allowedSessions.filter(s => s.title.toLowerCase().includes(q));

    // 3. Ищем совпадения в сообщениях (IndexedDB)
    const rawMessages = await searchMessages(q);

    // 4. Оставляем сообщения только из разрешенных чатов
    messageResults.value = rawMessages.filter(m => allowedIds.has(m.sessionId));

    isSearching.value = false;
  }, 400);
}, { immediate: true });

const getSessionTitle = (sessionId: string) => {
  const session = chat.sessions.find(s => s.id === sessionId);
  return session ? session.title : 'Unknown Chat';
};

// Таймер для задержки появления превью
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

const handleMessageClick = async (msg: Message) => {
  if (hoverTimer) clearTimeout(hoverTimer);
  chat.setPreviewContext(null, null);

  if (chat.currentSessionId !== msg.sessionId) {
    await chat.switchSession(msg.sessionId);
  }

  chat.triggerScrollToMessage(msg.id);
  if (window.innerWidth < 768) ui.closeAll();
};

const handleChatClick = async (session: ChatSession) => {
  if (hoverTimer) clearTimeout(hoverTimer);
  chat.setPreviewContext(null, null);

  if (chat.currentSessionId !== session.id) {
    await chat.switchSession(session.id);
  }
  if (window.innerWidth < 768) ui.closeAll();
};
</script>

<template>
  <div class="search-results-area">
    <div v-if="isSearching" class="loading-state">
      <BaseSpinner size="md" color="var(--accent-color)" />
    </div>

    <div v-else-if="chatResults.length === 0 && messageResults.length === 0" class="empty-state">
      No results found for "{{ query }}" in {{ activeTab === 'all' ? 'Recent' : 'Favorites' }}
    </div>

    <div v-else class="results-list">

      <!-- НАЙДЕННЫЕ ЧАТЫ -->
      <template v-if="chatResults.length > 0">
        <div class="search-section-title">Chats</div>
        <div
            v-for="session in chatResults"
            :key="'chat-' + session.id"
            class="result-item"
            @click="handleChatClick(session)"
        >
          <div class="result-header">
            <span class="chat-name" style="font-weight: 500;">{{ session.title }}</span>
            <span class="msg-date">{{ new Date(session.createdAt).toLocaleDateString() }}</span>
          </div>
        </div>
      </template>

      <!-- НАЙДЕННЫЕ СООБЩЕНИЯ -->
      <template v-if="messageResults.length > 0">
        <div class="search-section-title" :style="chatResults.length > 0 ? 'margin-top: 0.75rem;' : ''">Messages</div>
        <div
            v-for="msg in messageResults"
            :key="msg.id"
            class="result-item"
            @mouseenter="handleHoverEnter(msg)"
            @mouseleave="handleHoverLeave"
            @click="handleMessageClick(msg)"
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
      </template>

    </div>
  </div>
</template>

<style scoped lang="scss">
.search-results-area {
  flex: 1;
  overflow-y: auto;
  padding: 0 0.625rem;
  &::-webkit-scrollbar { width: 0.25rem; }
  &::-webkit-scrollbar-thumb { background: #333; border-radius: var(--radius-sm); }
}

.search-section-title {
  font-size: 0.75rem;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: #666;
  padding: 0.5rem 1rem 0.25rem 1rem;
  font-weight: 600;
}

.loading-state, .empty-state {
  padding: 1.25rem;
  text-align: center;
  color: #666;
  font-size: 0.85rem;
}

.result-item {
  padding: 0.75rem;
  background: #252525;
  border-radius: var(--radius-lg);
  margin-bottom: 0.5rem;
  cursor: pointer;
  border: 0.0625rem solid transparent;
  transition: all var(--transition-normal) ease;

  &:hover {
    background: #2a2a2a;
    border-color: var(--accent-color);
  }

  .result-header {
    display: flex;
    justify-content: space-between;
    margin-bottom: 0.375rem;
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
      padding: 0.0625rem 0.25rem;
      border-radius: var(--radius-sm);
      margin-right: 0.25rem;
      background: #444;
      color: #fff;
    }
    &.user .role-badge { background: var(--accent-color); }
    &.model .role-badge { background: #3fb950; }
  }
}
</style>