<!-- src/components/layout/sidebar-left/SidebarSearch.vue -->
<script setup lang="ts">
/**
 * SidebarSearch — renders search results inside the left sidebar. Debounced search over
 * chat titles (in-memory) and message bodies (text index worker), scoped to
 * the active tab (all vs. favorites). Clicking a result switches/scrolls to it; hovering
 * a message shows a transient context preview via the chat store.
 */
import { computed, ref, shallowRef, watch } from 'vue';
import { useChatStore } from '../../../stores/chat';
import { useUIStore } from '../../../stores/ui';
import { searchAllMessages, type MessageHit } from '../../../utils/textIndex';
import type { ChatSession } from '../../../types/chat';
import BaseSpinner from '../../ui/BaseSpinner.vue';

const props = defineProps<{
  query: string,          // The current search text entered by the user.
  activeTab: 'all' | 'favorites' // Which session set to search within.
}>();
const chat = useChatStore();
const ui = useUIStore();

const chatResults = ref<ChatSession[]>([]);
const messageResults = shallowRef<MessageHit[]>([]);
const isSearching = ref(false);
const isIncomplete = ref(false); // results are shown, but older chats are still being read

// A common word matches thousands of messages: render them as the list is scrolled
const PAGE = 60;
const shownCount = ref(PAGE);
const shownResults = computed(() => messageResults.value.slice(0, shownCount.value));
const handleResultsScroll = (e: Event) => {
  const el = e.currentTarget as HTMLElement;
  if (shownCount.value < messageResults.value.length && el.scrollHeight - el.scrollTop - el.clientHeight < 600) {
    shownCount.value += PAGE;
  }
};

let debounceTimer: ReturnType<typeof setTimeout> | null = null;
let latestSearch = 0;

// Search with debounce on text OR tab change
watch([() => props.query, () => props.activeTab], ([newQ, tab]) => {
  if (debounceTimer) clearTimeout(debounceTimer);
  const search = ++latestSearch;
  if (!newQ.trim()) {
    chatResults.value = [];
    messageResults.value = [];
    return;
  }

  isSearching.value = true;
  debounceTimer = setTimeout(async () => {
    const q = newQ.trim().toLowerCase();

    // 1. Filter sessions by tab
    const allowedSessions = chat.sessions.filter(s => tab === 'all' || s.isFavorite);
    const allowedIds = new Set(allowedSessions.map(s => s.id));

    // 2. Find matches in chat titles
    chatResults.value = allowedSessions.filter(s => s.title.toLowerCase().includes(q));

    // 3. Find matches in messages of the allowed chats; the first search shows results
    //    while the index is still being built
    const show = (hits: MessageHit[]) => {
      if (search !== latestSearch) return;
      messageResults.value = hits.filter(m => allowedIds.has(m.sessionId));
      if (messageResults.value.length > 0) isSearching.value = false;
    };
    shownCount.value = PAGE;
    isIncomplete.value = true;
    show(await searchAllMessages(q, show));
    if (search === latestSearch) {
      isSearching.value = false;
      isIncomplete.value = false;
    }
  }, 150);
}, { immediate: true });

const getSessionTitle = (sessionId: string) => {
  const session = chat.sessions.find(s => s.id === sessionId);
  return session ? session.title : 'Unknown Chat';
};

// Timer to delay showing the preview
let hoverTimer: ReturnType<typeof setTimeout> | null = null;

// Spawn a material-style ripple element at the click position on a result item.
const createRipple = (e: MouseEvent) => {
  const target = e.currentTarget as HTMLElement;
  const circle = document.createElement('span');
  const diameter = Math.max(target.clientWidth, target.clientHeight);
  const radius = diameter / 2;
  const rect = target.getBoundingClientRect();

  circle.style.width = circle.style.height = `${diameter}px`;
  circle.style.left = `${e.clientX - rect.left - radius}px`;
  circle.style.top = `${e.clientY - rect.top - radius}px`;
  circle.classList.add('ripple');
  target.appendChild(circle);
  setTimeout(() => circle.remove(), 600);
};

// After a short hover delay, ask the chat store to preview the message's context.
const handleHoverEnter = (msg: MessageHit) => {
  if (hoverTimer) clearTimeout(hoverTimer);
  hoverTimer = setTimeout(() => {
    chat.setPreviewContext(msg.sessionId, msg.id);
  }, 300);
};

const handleHoverLeave = () => {
  if (hoverTimer) clearTimeout(hoverTimer);
  chat.setPreviewContext(null, null);
};

// Switch to the message's session (if needed) and scroll the timeline to it.
const handleMessageClick = async (e: MouseEvent, msg: MessageHit) => {
  createRipple(e);
  if (hoverTimer) clearTimeout(hoverTimer);
  chat.setPreviewContext(null, null);

  if (chat.currentSessionId !== msg.sessionId) {
    await chat.switchSession(msg.sessionId);
  }

  chat.triggerScrollToMessage(msg.id);
  if (window.innerWidth < 768) ui.closeAll();
};

// Open the clicked chat session result.
const handleChatClick = async (e: MouseEvent, session: ChatSession) => {
  createRipple(e);
  if (hoverTimer) clearTimeout(hoverTimer);
  chat.setPreviewContext(null, null);

  if (chat.currentSessionId !== session.id) {
    await chat.switchSession(session.id);
  }
  if (window.innerWidth < 768) ui.closeAll();
};
</script>

<template>
  <div class="search-results-area" @scroll.passive="handleResultsScroll">
    <div v-if="isSearching" class="loading-state">
      <BaseSpinner size="md" color="var(--accent-color)" />
    </div>

    <div v-else-if="chatResults.length === 0 && messageResults.length === 0" class="empty-state">
      No results found for "{{ query }}" in {{ activeTab === 'all' ? 'Recent' : 'Favorites' }}
    </div>

    <div v-else class="results-list">

      <!-- FOUND CHATS -->
      <template v-if="chatResults.length > 0">
        <div class="search-section-title">Chats</div>
        <div
            v-for="session in chatResults"
            :key="'chat-' + session.id"
            class="result-item"
            @click="handleChatClick($event, session)"
        >
          <div class="result-header">
            <span class="chat-name" style="font-weight: 500;">{{ session.title }}</span>
            <span class="msg-date">{{ new Date(session.createdAt).toLocaleDateString() }}</span>
          </div>
        </div>
      </template>

      <!-- FOUND MESSAGES -->
      <template v-if="messageResults.length > 0">
        <div class="search-section-title" :style="chatResults.length > 0 ? 'margin-top: 0.75rem;' : ''">Messages</div>
        <div
            v-for="msg in shownResults"
            :key="msg.id"
            class="result-item"
            @mouseenter="handleHoverEnter(msg)"
            @mouseleave="handleHoverLeave"
            @click="handleMessageClick($event, msg)"
        >
          <div class="result-header">
            <span class="chat-name">{{ getSessionTitle(msg.sessionId) }}</span>
            <span class="msg-date">{{ new Date(msg.timestamp).toLocaleDateString() }}</span>
          </div>
          <div class="result-snippet" :class="msg.role">
            <span class="role-badge">{{ msg.role === 'user' ? 'You' : 'AI' }}</span>
            {{ msg.snippet }}...
          </div>
        </div>
      </template>

      <div v-if="isIncomplete" class="loading-state">
        <BaseSpinner size="sm" color="var(--accent-color)" />
      </div>

    </div>
  </div>
</template>

<style scoped lang="scss">
@keyframes ripple-effect { to { transform: scale(4); opacity: 0; } }

.search-results-area {
  flex: 1;
  overflow-y: auto;
  padding: 0 0.625rem;
  &::-webkit-scrollbar { width: 0.25rem; }
  &::-webkit-scrollbar-thumb { background: var(--color-border); border-radius: var(--radius-sm); }
}

.search-section-title {
  font-size: 0.75rem;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--color-text-muted);
  padding: 0.5rem 1rem 0.25rem 1rem;
  font-weight: 600;
}

.loading-state, .empty-state {
  padding: 1.25rem;
  text-align: center;
  color: var(--color-text-muted);
  font-size: 0.85rem;
}

.result-item {
  position: relative;
  overflow: hidden;
  padding: 0.75rem;
  background: var(--color-background-mute);
  border-radius: var(--radius-lg);
  margin-bottom: 0.5rem;
  cursor: pointer;
  border: 0.0625rem solid var(--color-border);
  transition: all var(--transition-normal) ease;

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

  &:hover {
    background: var(--color-border);
    border-color: var(--accent-color);
  }

  .result-header {
    display: flex;
    justify-content: space-between;
    margin-bottom: 0.375rem;
    font-size: 0.75rem;

    .chat-name { font-weight: 600; color: var(--color-text-primary); }
    .msg-date { color: var(--color-text-muted); }
  }

  .result-snippet {
    font-size: 0.8rem;
    color: var(--color-text-secondary);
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
      background: var(--color-border-hover);
      color: var(--color-text-primary);
    }
    &.user .role-badge { background: var(--accent-color); }
    &.model .role-badge { background: var(--color-success); }
  }
}
</style>