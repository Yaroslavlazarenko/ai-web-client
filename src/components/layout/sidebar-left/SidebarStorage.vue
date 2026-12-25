<script setup lang="ts">
/**
 * SidebarStorage — footer panel of the left sidebar showing IndexedDB (chats) and
 * localStorage (config) usage as progress bars, with buttons to export, import, wipe all chats or reset
 * all settings, and a dedicated button to open the full Backup & Restore modal.
 */
import { ref, watch } from 'vue';
import { useRouter, useRoute } from 'vue-router';
import { useChatStore } from '../../../stores/chat';
import { useAuthStore } from '../../../stores/auth';
import { useUIStore } from '../../../stores/ui';
import { useStorageStats } from '../../../composables/useStorageStats';
import { useBackupRestore } from '../../../composables/useBackupRestore';
import { exportChatsArchive, exportLocalStorageArchive } from '../../../utils/backup';
import BaseButton from '../../ui/BaseButton.vue';
import BaseSpinner from '../../ui/BaseSpinner.vue';
import { Download, Upload, Trash2, Archive } from 'lucide-vue-next';

const chat = useChatStore();
const auth = useAuthStore();
const ui = useUIStore();
const router = useRouter();
const route = useRoute();

const { lsUsage, dbUsage, formatBytes, updateStorageStats } = useStorageStats(() => ui.isLeftSidebarOpen);
const { syncStoresBeforeExport } = useBackupRestore();

const isExportingChats = ref(false);
const isExportingLS = ref(false);

// Update the stats when the number of chats changes
watch(() => chat.sessions.length, () => updateStorageStats());
// ...and when the panel opens again, after its movement
watch(() => ui.isLeftSidebarOpen, (open) => { if (open) setTimeout(updateStorageStats, 400); });

const handleExportChats = async () => {
  if (chat.sessions.length === 0) return;
  isExportingChats.value = true;
  try {
    await exportChatsArchive();
  } catch (err: any) {
    ui.showError(`Failed to export chats: ${err.message || err}`);
  } finally {
    isExportingChats.value = false;
  }
};

const handleExportLS = async () => {
  isExportingLS.value = true;
  try {
    syncStoresBeforeExport();
    await exportLocalStorageArchive(true);
  } catch (err: any) {
    ui.showError(`Failed to export settings: ${err.message || err}`);
  } finally {
    isExportingLS.value = false;
  }
};

const handleOpenImport = () => {
  ui.openBackupModal('import');
};

const handleOpenBackupModal = () => {
  ui.openBackupModal('export');
};

// Delete every chat session after confirmation, then refresh stats and route home.
const handleClearChats = async () => {
  if (chat.sessions.length === 0) return;
  if (confirm('Are you sure you want to delete ALL chats? This action cannot be undone.')) {
    await chat.clearAllSessions();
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
          
          <!-- Export Chats Archive -->
          <BaseButton 
            class="storage-icon-btn" 
            @click="handleExportChats" 
            :disabled="chat.sessions.length === 0 || isExportingChats" 
            title="Download archive of all chats (.zip)"
          >
            <BaseSpinner v-if="isExportingChats" size="sm" />
            <Download v-else :size="13" />
          </BaseButton>

          <!-- Import Archive -->
          <BaseButton 
            class="storage-icon-btn" 
            @click="handleOpenImport" 
            title="Import chats from archive"
          >
            <Upload :size="13" />
          </BaseButton>

          <!-- Clear Chats -->
          <BaseButton 
            class="storage-icon-btn danger-hover" 
            @click="handleClearChats" 
            :disabled="chat.sessions.length === 0" 
            title="Delete all chats"
          >
            <Trash2 :size="13" />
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

          <!-- Export Config Archive -->
          <BaseButton 
            class="storage-icon-btn" 
            @click="handleExportLS" 
            :disabled="isExportingLS" 
            title="Download settings archive (.zip)"
          >
            <BaseSpinner v-if="isExportingLS" size="sm" />
            <Download v-else :size="13" />
          </BaseButton>

          <!-- Import Config -->
          <BaseButton 
            class="storage-icon-btn" 
            @click="handleOpenImport" 
            title="Import settings from archive"
          >
            <Upload :size="13" />
          </BaseButton>

          <!-- Reset Config -->
          <BaseButton 
            class="storage-icon-btn danger-hover" 
            @click="handleClearConfig" 
            title="Reset all settings"
          >
            <Trash2 :size="13" />
          </BaseButton>
        </div>
      </div>
      <div class="progress-bar">
        <div class="progress-fill ls-fill" :style="{ width: `${lsUsage.percent}%` }" :class="{ 'warning': lsUsage.percent > 80, 'danger': lsUsage.percent > 95 }"></div>
      </div>
    </div>

    <!-- Full Backup & Restore Link/Button -->
    <button class="backup-manage-btn" @click="handleOpenBackupModal" title="Full Backup & Restore">
      <Archive :size="14" />
      <span>Backup & Restore (Archive)</span>
    </button>
  </div>
</template>

<style scoped lang="scss">
.storage-panel {
  flex-shrink: 0; 
  padding: 0.875rem 1rem; 
  background: color-mix(in srgb, var(--color-background-soft) 45%, transparent); 
  border-top: 0.0625rem solid var(--color-border); 
  display: flex; 
  flex-direction: column; 
  gap: 0.625rem;

  .storage-item {
    display: flex; 
    flex-direction: column; 
    gap: 0.375rem;

    .storage-header {
      display: flex; 
      justify-content: space-between; 
      align-items: center; 
      font-size: 0.7rem;

      .storage-label { 
        color: var(--color-text-muted); 
        text-transform: uppercase; 
        letter-spacing: 0.0313rem; 
        font-weight: 600; 
      }

      .storage-actions { 
        display: flex; 
        align-items: center; 
        gap: 0.375rem; 

        .storage-value { 
          color: var(--color-text-secondary); 
          font-family: 'Fira Code', monospace; 
          margin-right: 0.125rem;
        } 
      }

      .storage-icon-btn { 
        width: 1.375rem !important; 
        height: 1.375rem !important; 
        background: transparent !important; 
        border: none !important; 
        padding: 0 !important; 
        color: var(--color-text-muted) !important; 
        display: inline-flex;
        align-items: center;
        justify-content: center;
        border-radius: var(--radius-sm);
        transition: var(--transition-ui);

        &:hover:not(:disabled) { 
          color: var(--color-text-primary) !important; 
          background: var(--color-background-soft) !important; 
        } 

        &.danger-hover:hover:not(:disabled) {
          color: var(--color-error) !important; 
          background: rgba(var(--accent-rgb), 0.1) !important; 
        }

        &:disabled { 
          opacity: 0.3 !important; 
        } 
      }
    }

    .progress-bar {
      width: 100%; 
      height: 0.375rem; 
      background: var(--color-border); 
      border-radius: var(--radius-sm); 
      overflow: hidden;

      .progress-fill { 
        height: 100%; 
        border-radius: var(--radius-sm); 
        transition: width var(--transition-slow) ease, background-color 0.3s ease; 

        &.db-fill { background-color: var(--accent-color); } 
        &.ls-fill { background-color: #ce93d8; } 
        &.warning { background-color: #fb8c00 !important; } 
        &.danger { background-color: var(--color-error) !important; } 
      }
    }
  }

  .backup-manage-btn {
    margin-top: 0.125rem;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0.5rem;
    width: 100%;
    padding: 0.4rem 0.625rem;
    background: var(--color-card);
    border: 0.0625rem solid var(--color-border);
    border-radius: var(--radius-md);
    color: var(--color-text-secondary);
    font-size: 0.75rem;
    font-weight: 600;
    cursor: pointer;
    transition: var(--transition-ui);

    &:hover {
      background: var(--color-background-soft);
      color: var(--color-text-primary);
      border-color: rgba(var(--accent-rgb), 0.4);
    }
  }
}
</style>
