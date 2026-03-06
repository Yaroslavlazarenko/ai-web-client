<script setup lang="ts">
import { ref } from 'vue';
import { useRouter, useRoute } from 'vue-router';
import { useChatStore } from '../../../stores/chat';
import { useUIStore } from '../../../stores/ui';
import { useStorageStats } from '../../../composables/useStorageStats';
import BaseButton from '../../ui/BaseButton.vue';

const chat = useChatStore();
const ui = useUIStore();
const router = useRouter();
const route = useRoute();
const { formatBytes } = useStorageStats();

const confirmingDeleteId = ref<string | null>(null);
let deleteTimeout: ReturnType<typeof setTimeout> | null = null;

const handleSessionClick = (sessionId: string) => {
  chat.switchSession(sessionId);
  if (route.name !== 'chat') router.push({ name: 'chat' });
  if (window.innerWidth < 768) ui.closeAll();
};

const handleDeleteClick = (e: Event, id: string) => {
  e.stopPropagation();
  if (confirmingDeleteId.value === id) {
    chat.deleteSession(id);
    confirmingDeleteId.value = null;
    if (deleteTimeout) clearTimeout(deleteTimeout);
  } else {
    confirmingDeleteId.value = id;
    if (deleteTimeout) clearTimeout(deleteTimeout);
    deleteTimeout = setTimeout(() => { confirmingDeleteId.value = null; }, 3000);
  }
};
</script>

<template>
  <nav class="sessions-nav">
    <div class="nav-label">Recent Conversations</div>
    <div class="sessions-scroll-area">

      <div v-if="!chat.sessions || chat.sessions.length === 0" class="empty-nav">
        No chats yet
      </div>

      <div
          v-for="session in chat.sessions"
          :key="session.id"
          class="session-item"
          :class="{ 'is-active': chat.currentSessionId === session.id }"
          @click="handleSessionClick(session.id)"
      >
        <div class="session-icon">
          <svg v-if="chat.isSessionGenerating(session.id)" class="spinner-mini" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M21 12a9 9 0 1 1-6.219-8.56"/>
          </svg>
          <svg v-else width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
          </svg>
        </div>

        <div class="session-info">
          <span class="session-title">{{ session.title }}</span>
          <span class="session-meta">{{ session.messageCount || 0 }} msgs • {{ formatBytes(session.sizeBytes || 0, 1) }}</span>
        </div>

        <BaseButton
            class="delete-session-btn"
            :class="{ 'confirm-state': confirmingDeleteId === session.id }"
            @click="handleDeleteClick($event, session.id)"
            :title="confirmingDeleteId === session.id ? 'Click again to delete' : 'Delete chat'"
        >
          <svg v-if="confirmingDeleteId !== session.id" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
          </svg>
          <svg v-else width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M20 6L9 17l-5-5"></path></svg>
        </BaseButton>
      </div>
    </div>
  </nav>
</template>

<style scoped lang="scss">
@keyframes spin { to { transform: rotate(360deg); } }
@keyframes shake { 0%, 100% { transform: translateY(-50%) translateX(0); } 25% { transform: translateY(-50%) translateX(-2px); } 75% { transform: translateY(-50%) translateX(2px); } }

.spinner-mini { animation: spin 1s linear infinite; transform-origin: center; }

.sessions-nav {
  flex: 1; display: flex; flex-direction: column; min-height: 0;
  .nav-label { flex-shrink: 0; font-size: 0.7rem; text-transform: uppercase; color: #555; font-weight: 800; letter-spacing: 0.8px; padding: 0 16px 10px; }
  .sessions-scroll-area {
    flex: 1; overflow-y: auto; padding: 0 10px;
    scrollbar-width: thin; scrollbar-color: #2a2a2a transparent;
    &::-webkit-scrollbar { width: 4px; }
    &::-webkit-scrollbar-thumb { background: #2a2a2a; border-radius: 10px; &:hover { background: #444; } }

    .empty-nav { padding: 20px; text-align: center; color: #444; font-size: 0.85rem; font-style: italic; }

    .session-item {
      position: relative; display: flex; align-items: center; gap: 12px; padding: 10px 12px; border-radius: 10px; cursor: pointer; margin-bottom: 2px; transition: background 0.2s; border: 1px solid transparent;
      &:hover { background: #212121; .delete-session-btn { opacity: 1 !important; } }
      &.is-active { background: #252525; border-color: #333; .session-icon { color: var(--accent-color); } }

      .session-icon { color: #555; flex-shrink: 0; display: flex; align-items: center; justify-content: center; width: 20px; }
      .session-info { flex: 1; min-width: 0; display: flex; flex-direction: column; padding-right: 28px; .session-title { font-size: 0.85rem; color: #ddd; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-weight: 500; } .session-meta { font-size: 0.7rem; color: #666; font-family: 'Fira Code', monospace; } }

      .delete-session-btn {
        opacity: 0 !important; position: absolute !important; right: 8px !important; top: 50% !important; transform: translateY(-50%) !important; width: 28px !important; height: 28px !important;
        background: transparent !important; border: none !important; color: #666 !important; padding: 0 !important; border-radius: 6px !important; transition: all 0.2s ease !important;
        &:hover { color: #ff6b6b !important; background: rgba(255, 255, 255, 0.05) !important; }
        &.confirm-state { opacity: 1 !important; color: #ff6b6b !important; background: rgba(255, 107, 107, 0.15) !important; animation: shake 0.3s ease-in-out !important; }
        @media (max-width: 768px) { opacity: 1 !important; }
      }
    }
  }
}
</style>