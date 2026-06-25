<script setup lang="ts">
/**
 * SidebarStorage — footer panel of the left sidebar showing IndexedDB (chats) and
 * localStorage (config) usage as progress bars, with buttons to wipe all chats or reset
 * all settings. Usage figures come from the useStorageStats composable.
 */
import { watch } from 'vue';
import { useRouter, useRoute } from 'vue-router';
import { useChatStore } from '../../../stores/chat';
import { useAuthStore } from '../../../stores/auth';
import { useUIStore } from '../../../stores/ui';
import { useStorageStats } from '../../../composables/useStorageStats';
import BaseButton from '../../ui/BaseButton.vue';

const chat = useChatStore();
const auth = useAuthStore();
const ui = useUIStore();
const router = useRouter();
const route = useRoute();

const { lsUsage, dbUsage, formatBytes, updateStorageStats } = useStorageStats();

// Update the stats when the number of chats changes
watch(() => chat.sessions.length, () => updateStorageStats());

// Delete every chat session after confirmation, then refresh stats and route home.
const handleClearChats = () => {
  if (chat.sessions.length === 0) return;
  if (confirm('Are you sure you want to delete ALL chats? This action cannot be undone.')) {
    chat.sessions.forEach(s => chat.deleteSession(s.id));
    updateStorageStats();
    if (route.name !== 'chat') router.push({ name: 'chat' });
    if (window.innerWidth < 768) ui.closeAll();
  }
};

// Reset all configuration (API key, prompts, UI prefs) by logging out, after confirmation.
const handleClearConfig = () => {
  if (confirm('Reset ALL settings? This will wipe your API key, prompts, and UI preferences.')) {
    auth.logout();
  }
};
</script>

<template>
  <div class="storage-panel">
    <!-- Database (Chats) -->
    <div class="storage-item">
      <div class="storage-header">
        <span class="storage-label">Database (Chats)</span>
        <div class="storage-actions">
          <span class="storage-value">{{ formatBytes(dbUsage.used) }} / {{ dbUsage.total ? formatBytes(dbUsage.total) : '∞' }}</span>
          <BaseButton class="clear-storage-btn" @click="handleClearChats" :disabled="chat.sessions.length === 0" title="Delete all chats">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
          </BaseButton>
        </div>
      </div>
      <div class="progress-bar">
        <div class="progress-fill db-fill" :style="{ width: `${dbUsage.percent}%` }" :class="{ 'warning': dbUsage.percent > 80, 'danger': dbUsage.percent > 95 }"></div>
      </div>
    </div>

    <!-- Local Store (Config) -->
    <div class="storage-item">
      <div class="storage-header">
        <span class="storage-label">Local Store (Config)</span>
        <div class="storage-actions">
          <span class="storage-value">{{ formatBytes(lsUsage.used) }} / 5 MB</span>
          <BaseButton class="clear-storage-btn" @click="handleClearConfig" title="Reset all settings">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
          </BaseButton>
        </div>
      </div>
      <div class="progress-bar">
        <div class="progress-fill ls-fill" :style="{ width: `${lsUsage.percent}%` }" :class="{ 'warning': lsUsage.percent > 80, 'danger': lsUsage.percent > 95 }"></div>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.storage-panel {
  flex-shrink: 0; padding: 1rem; background: color-mix(in srgb, var(--color-background-soft) 45%, transparent); border-top: 0.0625rem solid var(--color-border); display: flex; flex-direction: column; gap: 0.75rem;
  .storage-item {
    display: flex; flex-direction: column; gap: 0.375rem;
    .storage-header {
      display: flex; justify-content: space-between; align-items: center; font-size: 0.7rem;
      .storage-label { color: var(--color-text-muted); text-transform: uppercase; letter-spacing: 0.0313rem; font-weight: 600; }
      .storage-actions { display: flex; align-items: center; gap: 0.5rem; .storage-value { color: var(--color-text-secondary); font-family: 'Fira Code', monospace; } }
      .clear-storage-btn { width: 1.5rem !important; height: 1.5rem !important; background: transparent !important; border: none !important; padding: 0 !important; color: var(--color-text-muted) !important; &:hover:not(:disabled) { color: var(--color-error) !important; background: rgba(var(--accent-rgb), 0.1) !important; } &:disabled { opacity: 0.3 !important; } }
    }
    .progress-bar {
      width: 100%; height: 0.375rem; background: var(--color-border); border-radius: var(--radius-sm); overflow: hidden;
      .progress-fill { height: 100%; border-radius: var(--radius-sm); transition: width var(--transition-slow) ease, background-color 0.3s ease; &.db-fill { background-color: var(--accent-color); } &.ls-fill { background-color: #ce93d8; } &.warning { background-color: #fb8c00 !important; } &.danger { background-color: var(--color-error) !important; } }
    }
  }
}
</style>