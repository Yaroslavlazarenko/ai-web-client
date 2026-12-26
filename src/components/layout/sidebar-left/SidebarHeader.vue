<script setup lang="ts">
/**
 * SidebarHeader — the top of the left sidebar: app logo plus the Notes, New Temporary
 * Chat, New Chat, and mobile-close buttons. Uses the chat store (new chat / notes) and ui store (close on mobile).
 */
import { useRouter, useRoute } from 'vue-router';
import { useChatStore } from '../../../stores/chat';
import { useUIStore } from '../../../stores/ui';
import BaseButton from '../../ui/BaseButton.vue';
import { Blocks, HatGlasses } from 'lucide-vue-next';

const chat = useChatStore();
const ui = useUIStore();
const router = useRouter();
const route = useRoute();
const logoUrl = `${import.meta.env.BASE_URL}favicon.svg`;

const toggleArtifacts = () => {
  ui.sidebarView = ui.sidebarView === 'artifacts' ? 'chats' : 'artifacts';
};

// Create a chat, navigate to the chat route if elsewhere, and collapse sidebars on mobile.
const handleNewChat = () => {
  chat.createNewChat();
  if (route.name !== 'chat') router.push({ name: 'chat' });
  if (window.innerWidth < 768) ui.closeAll();
};

// Same as above, but the chat is temporary (in-memory only, never saved).
const handleNewTemporaryChat = () => {
  chat.createTemporaryChat();
  if (route.name !== 'chat') router.push({ name: 'chat' });
  if (window.innerWidth < 768) ui.closeAll();
};
</script>

<template>
  <div class="header-actions">
    <div class="logo-wrapper">
      <img :src="logoUrl" alt="Gem AI logo">
      <span class="logo-text">Gem AI</span>
    </div>

    <!-- New wrapper for the buttons -->
    <div class="action-buttons-group">
      <BaseButton class="new-chat-btn" :class="{ 'is-active-view': ui.sidebarView === 'artifacts' }" @click="toggleArtifacts" title="Artifacts Gallery">
        <Blocks :size="18" stroke-width="2.5" />
      </BaseButton>

      <BaseButton class="new-chat-btn" @click="handleNewTemporaryChat" title="New Temporary Chat — not saved (Ctrl + Alt + Shift + N)">
        <HatGlasses :size="18" stroke-width="2.25" />
      </BaseButton>

      <BaseButton class="new-chat-btn" @click="handleNewChat" title="New Chat (Ctrl + Alt + N)">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
          <path d="M12 5v14M5 12h14"/>
        </svg>
      </BaseButton>

      <BaseButton class="mobile-close-btn" @click="ui.toggleLeft">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <line x1="18" y1="6" x2="6" y2="18"></line>
          <line x1="6" y1="6" x2="18" y2="18"></line>
        </svg>
      </BaseButton>
    </div>
  </div>
</template>

<style scoped lang="scss">
.header-actions {
  display: flex; justify-content: space-between; align-items: center; padding: 1rem; margin-bottom: 0.25rem;
  .logo-wrapper { display: flex; align-items: center; gap: 0.625rem; img { width: 2rem; height: 2rem; } .logo-text { font-weight: 700; font-size: 1rem; color: var(--color-text-primary); letter-spacing: -0.0125rem; @media (max-width: 48rem) { display: none; } } }

  .action-buttons-group { display: flex; gap: 0.375rem; } /* <--- NEW */

  .base-button.new-chat-btn { width: 2.125rem !important; height: 2.125rem !important; border-radius: 0.5rem !important; background: var(--color-card) !important; border: 0.0625rem solid rgba(var(--color-text-muted-rgb, 120, 120, 120), 0.3) !important; color: var(--color-text-primary) !important; padding: 0 !important; &:hover { background: var(--color-border) !important; border-color: var(--accent-color) !important; color: var(--accent-color) !important; } &.is-active-view { background: var(--color-active-item-bg) !important; border-color: var(--accent-color) !important; color: var(--accent-color) !important; } }
  .base-button.mobile-close-btn { display: none !important; width: 2.125rem !important; height: 2.125rem !important; background: transparent !important; border: 0.0625rem solid rgba(var(--color-text-muted-rgb, 120, 120, 120), 0.3) !important; border-radius: 0.5rem !important; color: var(--color-text-muted) !important; padding: 0 !important; &:hover { color: var(--color-text-primary) !important; } @media (max-width: 48rem) { display: flex !important; } }
}
</style>