<script setup lang="ts">
import { useRouter, useRoute } from 'vue-router';
import { useChatStore } from '../../../stores/chat';
import { useUIStore } from '../../../stores/ui';
import BaseButton from '../../ui/BaseButton.vue';
import { NotebookPen } from 'lucide-vue-next';

const chat = useChatStore();
const ui = useUIStore();
const router = useRouter();
const route = useRoute();

const handleNewChat = () => {
  chat.createNewChat();
  if (route.name !== 'chat') router.push({ name: 'chat' });
  if (window.innerWidth < 768) ui.closeAll();
};
</script>

<template>
  <div class="header-actions">
    <div class="logo-wrapper">
      <img src="/favicon.svg" alt="Gemini AI logo">
      <span class="logo-text">Gemini AI</span>
    </div>

    <!-- Новая обертка для кнопок -->
    <div class="action-buttons-group">
      <BaseButton class="new-chat-btn" @click="chat.openNotes" title="Open Notes">
        <NotebookPen :size="18" stroke-width="2.5" />
      </BaseButton>

      <BaseButton class="new-chat-btn" @click="handleNewChat" title="New Chat (Ctrl + Alt + N)">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
          <path d="M12 5v14M5 12h14"/>
        </svg>
      </BaseButton>

      <BaseButton class="mobile-close-btn" @click="ui.toggleLeft">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <line x1="18" y1="6" x2="6" y2="18"></line>
          <line x1="6" y1="6" x2="18" y2="18"></line>
        </svg>
      </BaseButton>
    </div>
  </div>
</template>

<style scoped lang="scss">
.header-actions {
  display: flex; justify-content: space-between; align-items: center; padding: 16px; margin-bottom: 4px;
  .logo-wrapper { display: flex; align-items: center; gap: 10px; img { width: 32px; height: 32px; } .logo-text { font-weight: 700; font-size: 1rem; color: #ececec; letter-spacing: -0.2px; } }

  .action-buttons-group { display: flex; gap: 6px; } /* <--- НОВОЕ */

  .base-button.new-chat-btn { width: 34px !important; height: 34px !important; border-radius: 8px !important; background: #252525 !important; border: 1px solid #333 !important; color: #fff !important; padding: 0 !important; &:hover { background: #333 !important; border-color: var(--accent-color) !important; color: var(--accent-color) !important; } }
  .base-button.mobile-close-btn { display: none !important; width: 34px !important; height: 34px !important; background: transparent !important; border: 1px solid #333 !important; border-radius: 8px !important; color: #888 !important; padding: 0 !important; &:hover { color: #fff !important; } @media (max-width: 768px) { display: flex !important; } }
}
</style>