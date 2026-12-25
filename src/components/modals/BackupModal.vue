<!-- src/components/modals/BackupModal.vue -->
<script setup lang="ts">
/**
 * BackupModal — modal for exporting and importing complete or partial archives
 * of all chat sessions (IndexedDB) and localStorage configuration using JSZip.
 * Includes real-time progress indicators for both export and import workflows.
 */
import { ref, shallowRef, computed, watch } from 'vue';
import { useUIStore } from '../../stores/ui';
import { useSessionStore } from '../../stores/sessions';
import { useBackupRestore } from '../../composables/useBackupRestore';
import {
  exportFullBackupArchive,
  exportChatsArchive,
  exportLocalStorageArchive,
  triggerDownloadBlob,
  isIOS,
  isSafari,
  parseBackupFile,
  restoreBackupData,
  type ParsedBackup,
  type BackupProgress
} from '../../utils/backup';
import BaseModal from '../ui/BaseModal.vue';
import BaseButton from '../ui/BaseButton.vue';
import BaseCheckbox from '../ui/BaseCheckbox.vue';
import BaseProgress from '../ui/BaseProgress.vue';
import BaseSpinner from '../ui/BaseSpinner.vue';
import { 
  Archive, Download, Upload, Database, Settings, 
  CheckCircle2, AlertCircle, FileArchive, RefreshCw, Layers, Sparkles, Share2, ExternalLink
} from 'lucide-vue-next';

const ui = useUIStore();
const sessionStore = useSessionStore();
const { syncStoresBeforeExport, reloadStoresAfterRestore, summarizeConfigBackup } = useBackupRestore();

const activeTab = ref<'export' | 'import'>(ui.backupModalTab || 'export');

watch(() => ui.isBackupModalOpen, (isOpen) => {
  if (isOpen) {
    activeTab.value = ui.backupModalTab || 'export';
  }
}, { immediate: true });

// Progress tracking
const activeProgress = ref<BackupProgress | null>(null);

// Ready download card state (retains blob & url so manual tap always succeeds on mobile)
const readyDownload = ref<{ url: string; filename: string; size: number; blob: Blob } | null>(null);

const canShareFiles = computed(() => {
  return typeof navigator !== 'undefined' && typeof navigator.share === 'function';
});

const formatBytes = (bytes: number) => {
  if (!+bytes) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(2))} ${sizes[i]}`;
};

const handleShareReadyDownload = async () => {
  if (!readyDownload.value) return;
  try {
    const file = new File([readyDownload.value.blob], readyDownload.value.filename, {
      type: 'application/zip'
    });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({
        files: [file],
        title: readyDownload.value.filename
      });
    } else {
      triggerDownloadBlob(readyDownload.value.blob, readyDownload.value.filename);
    }
  } catch (err: any) {
    if (err.name !== 'AbortError') {
      console.warn('Web share failed, falling back to direct download:', err);
      triggerDownloadBlob(readyDownload.value.blob, readyDownload.value.filename);
    }
  }
};

// Export states
const isExportingFull = ref(false);
const isExportingChats = ref(false);
const isExportingLS = ref(false);
const isAnyExporting = computed(() => isExportingFull.value || isExportingChats.value || isExportingLS.value);

// Import states
const fileInputRef = ref<HTMLInputElement | null>(null);
const isParsingFile = ref(false);
const parsedBackup = shallowRef<ParsedBackup | null>(null);
const selectedFileName = ref('');
const parseError = ref('');
const isRestoring = ref(false);
const restoreSuccess = ref<string | null>(null);

// Import options
const restoreChats = ref(true);
const chatMergeMode = ref<'merge' | 'replace'>('merge');
const restoreLocalStorage = ref(true);
const localStorageMergeMode = ref<'merge' | 'replace'>('merge');

// Temporary / Btw chats live only in memory and are never backed up
const totalChatsCount = computed(() => sessionStore.sessions.filter(s => !s.isTemporary).length);

// Summary of detected config items inside the uploaded archive for the import preview
const configSummary = computed(() => {
  if (!parsedBackup.value) return null;
  const ls = parsedBackup.value.localStorageData;
  if (!ls || Object.keys(ls).length === 0) return null;
  return summarizeConfigBackup(ls);
});

const handleClose = () => {
  if (isAnyExporting.value || isRestoring.value) return; // Prevent accidental close while working
  ui.isBackupModalOpen = false;
  parsedBackup.value = null;
  selectedFileName.value = '';
  parseError.value = '';
  restoreSuccess.value = null;
  activeProgress.value = null;
  readyDownload.value = null;
};

// Export handlers
const handleExportFull = async () => {
  isExportingFull.value = true;
  readyDownload.value = null;
  activeProgress.value = { stage: 'reading_db', message: 'Starting full backup...', percent: 0 };
  try {
    syncStoresBeforeExport();
    const res = await exportFullBackupArchive((prog) => {
      activeProgress.value = prog;
    });
    readyDownload.value = {
      url: res.url,
      filename: res.filename,
      size: res.blob.size,
      blob: res.blob
    };
  } catch (err: any) {
    ui.showError(`Export failed: ${err.message || err}`);
  } finally {
    isExportingFull.value = false;
    activeProgress.value = null;
  }
};

const handleExportChats = async () => {
  isExportingChats.value = true;
  readyDownload.value = null;
  activeProgress.value = { stage: 'reading_db', message: 'Starting chats backup...', percent: 0 };
  try {
    const res = await exportChatsArchive((prog) => {
      activeProgress.value = prog;
    });
    readyDownload.value = {
      url: res.url,
      filename: res.filename,
      size: res.blob.size,
      blob: res.blob
    };
  } catch (err: any) {
    ui.showError(`Chats export failed: ${err.message || err}`);
  } finally {
    isExportingChats.value = false;
    activeProgress.value = null;
  }
};

const handleExportLS = async () => {
  isExportingLS.value = true;
  readyDownload.value = null;
  activeProgress.value = { stage: 'packaging', message: 'Starting settings backup...', percent: 0 };
  try {
    syncStoresBeforeExport();
    const res = await exportLocalStorageArchive(true, (prog) => {
      activeProgress.value = prog;
    });
    readyDownload.value = {
      url: res.url,
      filename: res.filename,
      size: res.blob.size,
      blob: res.blob
    };
  } catch (err: any) {
    ui.showError(`Settings export failed: ${err.message || err}`);
  } finally {
    isExportingLS.value = false;
    activeProgress.value = null;
  }
};

// Import file handlers
const triggerFileInput = () => {
  if (fileInputRef.value) {
    fileInputRef.value.value = '';
    fileInputRef.value.click();
  }
};

const onFileSelected = async (e: Event) => {
  const target = e.target as HTMLInputElement;
  if (!target.files || target.files.length === 0) return;
  const file = target.files[0];
  await processFile(file);
};

const onFileDrop = async (e: DragEvent) => {
  e.preventDefault();
  if (e.dataTransfer && e.dataTransfer.files.length > 0) {
    const file = e.dataTransfer.files[0];
    await processFile(file);
  }
};

const processFile = async (file: File) => {
  isParsingFile.value = true;
  parseError.value = '';
  restoreSuccess.value = null;
  selectedFileName.value = file.name;
  activeProgress.value = { stage: 'parsing_archive', message: `Analyzing ${file.name}...`, percent: 10 };

  try {
    const result = await parseBackupFile(file, (prog) => {
      activeProgress.value = prog;
    });
    if (result.chats.length === 0 && Object.keys(result.localStorageData).length === 0) {
      throw new Error('No compatible chat sessions or configuration settings found in the archive.');
    }
    parsedBackup.value = result;
    restoreChats.value = result.chats.length > 0;
    restoreLocalStorage.value = Object.keys(result.localStorageData).length > 0;
  } catch (err: any) {
    console.error('Failed to parse backup archive:', err);
    parseError.value = err.message || 'Invalid or corrupted archive format.';
    parsedBackup.value = null;
  } finally {
    isParsingFile.value = false;
    activeProgress.value = null;
  }
};

const handleExecuteRestore = async () => {
  if (!parsedBackup.value) return;

  isRestoring.value = true;
  parseError.value = '';
  restoreSuccess.value = null;
  activeProgress.value = { stage: 'restoring_db', message: 'Starting restoration...', percent: 5 };

  try {
    const result = await restoreBackupData(
      parsedBackup.value,
      {
        restoreChats: restoreChats.value,
        chatMergeMode: chatMergeMode.value,
        restoreLocalStorage: restoreLocalStorage.value,
        localStorageMergeMode: localStorageMergeMode.value
      },
      (prog) => {
        activeProgress.value = prog;
      }
    );

    // Refresh all application stores from the restored storage
    await reloadStoresAfterRestore({
      restoredChats: restoreChats.value,
      restoredLocalStorage: restoreLocalStorage.value
    });

    restoreSuccess.value = `Successfully restored ${result.sessionsRestored} chat(s) (${result.messagesRestored} messages) and ${result.localStorageKeysRestored} settings.`;
    parsedBackup.value = null;
    selectedFileName.value = '';
  } catch (err: any) {
    console.error('Restore failed:', err);
    parseError.value = `Restore failed: ${err.message || err}`;
  } finally {
    isRestoring.value = false;
    activeProgress.value = null;
  }
};
</script>

<template>
  <BaseModal 
    :is-open="ui.isBackupModalOpen" 
    max-width="36rem" 
    @close="handleClose"
  >
    <template #header>
      <div class="modal-title-bar">
        <div class="title-with-icon">
          <div class="icon-circle">
            <Archive :size="20" />
          </div>
          <div>
            <h2>Backup & Restore</h2>
            <p>Export or import all chats and local configuration archives</p>
          </div>
        </div>
      </div>
    </template>

    <template #default>
      <div class="backup-modal-container">
        <!-- Navigation Tabs -->
        <div class="backup-tabs" v-if="!isAnyExporting && !isRestoring">
          <button 
            class="tab-button" 
            :class="{ active: activeTab === 'export' }" 
            @click="activeTab = 'export'"
          >
            <Download :size="16" />
            <span>Export Archive</span>
          </button>
          <button 
            class="tab-button" 
            :class="{ active: activeTab === 'import' }" 
            @click="activeTab = 'import'"
          >
            <Upload :size="16" />
            <span>Import Archive</span>
          </button>
        </div>

        <!-- ACTIVE OPERATION PROGRESS BAR -->
        <div v-if="activeProgress" class="progress-box">
          <div class="progress-info-row">
            <div class="progress-status">
              <BaseSpinner size="sm" color="var(--accent-color)" />
              <span class="status-msg">{{ activeProgress.message }}</span>
            </div>
            <span class="progress-percent">{{ activeProgress.percent }}%</span>
          </div>
          <BaseProgress :percent="activeProgress.percent" />
        </div>

        <!-- TAB 1: EXPORT -->
        <div v-if="activeTab === 'export'" class="tab-content export-tab">
          <!-- Ready Download Banner (always works on mobile / Safari) -->
          <div v-if="readyDownload" class="ready-download-banner">
            <div class="banner-top">
              <div class="banner-icon">
                <CheckCircle2 :size="22" />
              </div>
              <div class="banner-info">
                <span class="banner-title">Archive ready!</span>
                <span class="banner-sub">
                  <span class="file-name">{{ readyDownload.filename }}</span>
                  <span class="file-size">• {{ formatBytes(readyDownload.size) }}</span>
                </span>
              </div>
            </div>
            <p class="banner-hint">
              {{ isSafari() ? 'Safari requires a manual tap to save — use the button below:' : 'If download did not trigger automatically on your browser, tap below to save:' }}
            </p>
            <div class="banner-actions">
              <BaseButton
                v-if="isIOS() && canShareFiles"
                variant="primary"
                @click="handleShareReadyDownload"
                class="banner-share-btn-primary"
              >
                <Share2 :size="16" />
                <span>Save to Files / Share ({{ formatBytes(readyDownload.size) }})</span>
              </BaseButton>

              <a
                :href="readyDownload.url"
                :download="readyDownload.filename"
                class="direct-download-btn"
                :class="{ secondary: isIOS() && canShareFiles }"
              >
                <Download :size="16" />
                <span>{{ (isIOS() && canShareFiles) ? 'Direct Download' : `Save to Device (${formatBytes(readyDownload.size)})` }}</span>
              </a>

              <BaseButton
                v-if="!isIOS() && canShareFiles"
                variant="ghost"
                @click="handleShareReadyDownload"
                class="banner-share-btn"
              >
                <Share2 :size="16" />
                <span>Share / Save to Files</span>
              </BaseButton>
            </div>
          </div>

          <!-- Card 1: Full Backup -->
          <div class="backup-card highlight">
            <div class="card-icon-area">
              <Layers :size="24" class="card-icon" />
            </div>
            <div class="card-info">
              <div class="card-title-row">
                <span class="card-title">Full Backup Archive (.zip)</span>
                <span class="badge badge-primary">Recommended</span>
              </div>
              <p class="card-desc">
                Includes all {{ totalChatsCount }} chat sessions, messages, attachments, and all LocalStorage settings (API keys, prompts, themes).
              </p>
              <div class="card-actions">
                <BaseButton 
                  variant="primary" 
                  :loading="isExportingFull" 
                  :disabled="isAnyExporting"
                  @click="handleExportFull"
                  class="action-btn"
                >
                  <Download :size="16" />
                  <span>Download Full Backup</span>
                </BaseButton>
              </div>
            </div>
          </div>

          <!-- Card 2: Chats only -->
          <div class="backup-card">
            <div class="card-icon-area">
              <Database :size="22" class="card-icon" />
            </div>
            <div class="card-info">
              <span class="card-title">Chats Only Archive (.zip)</span>
              <p class="card-desc">
                Exports all {{ totalChatsCount }} chat sessions with their complete message history and attachments.
              </p>
              <div class="card-actions">
                <BaseButton 
                  variant="ghost" 
                  :loading="isExportingChats" 
                  :disabled="isAnyExporting"
                  @click="handleExportChats"
                  class="action-btn"
                >
                  <Download :size="16" />
                  <span>Export Chats Archive</span>
                </BaseButton>
              </div>
            </div>
          </div>

          <!-- Card 3: LocalStorage only -->
          <div class="backup-card">
            <div class="card-icon-area">
              <Settings :size="22" class="card-icon" />
            </div>
            <div class="card-info">
              <span class="card-title">Local Store (Config) Archive (.zip)</span>
              <p class="card-desc">
                Exports all API keys, custom providers, MCP servers & relay settings, skills, prompts, tools server, model statistics, and UI theme preferences.
              </p>
              <div class="card-actions">
                <BaseButton 
                  variant="ghost" 
                  :loading="isExportingLS" 
                  :disabled="isAnyExporting"
                  @click="handleExportLS"
                  class="action-btn"
                >
                  <Download :size="16" />
                  <span>Export Settings Archive</span>
                </BaseButton>
              </div>
            </div>
          </div>
        </div>

        <!-- TAB 2: IMPORT -->
        <div v-if="activeTab === 'import'" class="tab-content import-tab">
          <!-- Hidden file input -->
          <input 
            type="file" 
            ref="fileInputRef" 
            accept=".zip,.json" 
            style="display: none;" 
            @change="onFileSelected" 
          />

          <!-- Success banner -->
          <div v-if="restoreSuccess" class="alert-box success">
            <CheckCircle2 :size="18" />
            <div class="alert-text">{{ restoreSuccess }}</div>
          </div>

          <!-- Error banner -->
          <div v-if="parseError" class="alert-box error">
            <AlertCircle :size="18" />
            <div class="alert-text">{{ parseError }}</div>
          </div>

          <!-- Drop zone when no file is parsed yet -->
          <div 
            v-if="!parsedBackup && !isParsingFile" 
            class="drop-zone"
            @dragover.prevent
            @drop="onFileDrop"
            @click="triggerFileInput"
          >
            <div class="drop-icon-circle">
              <FileArchive :size="32" />
            </div>
            <h3>Click or drop backup file here</h3>
            <p>Supports <code>.zip</code> backup archives and <code>.json</code> exports</p>
            <BaseButton variant="primary" class="mt-3">
              <Upload :size="16" />
              <span>Select File</span>
            </BaseButton>
          </div>

          <!-- Parsed Archive Details & Options -->
          <div v-if="parsedBackup" class="parsed-preview">
            <div class="preview-header">
              <div class="file-badge">
                <FileArchive :size="16" />
                <span class="file-name">{{ selectedFileName }}</span>
              </div>
              <button 
                class="change-file-btn" 
                :disabled="isRestoring"
                @click="parsedBackup = null; selectedFileName = ''"
              >
                Change File
              </button>
            </div>

            <!-- Content breakdown -->
            <div class="detected-items">
              <div class="item-row">
                <div class="item-col">
                  <Database :size="16" class="col-icon" />
                  <span>Chats: <strong>{{ parsedBackup.chats.length }}</strong> sessions</span>
                </div>
                <div class="item-col">
                  <Settings :size="16" class="col-icon" />
                  <span>Settings: <strong>{{ Object.keys(parsedBackup.localStorageData).length }}</strong> keys</span>
                </div>
              </div>
              <div v-if="configSummary" class="config-pills">
                <span v-if="configSummary.providersCount > 0" class="config-pill">
                  Providers: <strong>{{ configSummary.providersCount }}</strong>
                </span>
                <span v-if="configSummary.mcpServersCount > 0" class="config-pill">
                  MCP Servers: <strong>{{ configSummary.mcpServersCount }}</strong>
                </span>
                <span v-if="configSummary.hasMcpRelay" class="config-pill">
                  MCP Relay
                </span>
                <span v-if="configSummary.skillsCount > 0" class="config-pill">
                  Skills: <strong>{{ configSummary.skillsCount }}</strong>
                </span>
                <span v-if="configSummary.hasSystemPrompt" class="config-pill">
                  System Prompt
                </span>
                <span v-if="configSummary.hasToolsServer" class="config-pill">
                  Tools Server
                </span>
                <span v-if="configSummary.customThemesCount > 0" class="config-pill">
                  Themes: <strong>{{ configSummary.customThemesCount }}</strong>
                </span>
                <span v-if="configSummary.hasStats" class="config-pill">
                  Cost Stats
                </span>
              </div>
            </div>

            <!-- Restore Options -->
            <div class="restore-config-section">
              <h4>Restore Options</h4>

              <!-- Chats Config -->
              <div class="option-group" v-if="parsedBackup.chats.length > 0">
                <BaseCheckbox 
                  v-model="restoreChats" 
                  :disabled="isRestoring"
                  label="Restore Chat Sessions" 
                  :description="`Import ${parsedBackup.chats.length} chat(s)`"
                />

                <div v-if="restoreChats" class="sub-options">
                  <span class="sub-label">Chat Import Mode:</span>
                  <div class="radio-row">
                    <label class="custom-radio-label">
                      <input type="radio" value="merge" v-model="chatMergeMode" :disabled="isRestoring" />
                      <span>Merge (Keep existing chats, overwrite matching IDs)</span>
                    </label>
                    <label class="custom-radio-label">
                      <input type="radio" value="replace" v-model="chatMergeMode" :disabled="isRestoring" />
                      <span>Replace All (Erase all current chats first)</span>
                    </label>
                  </div>
                </div>
              </div>

              <!-- LocalStorage Config -->
              <div class="option-group" v-if="Object.keys(parsedBackup.localStorageData).length > 0">
                <BaseCheckbox 
                  v-model="restoreLocalStorage" 
                  :disabled="isRestoring"
                  label="Restore LocalStorage Settings" 
                  :description="`Import ${Object.keys(parsedBackup.localStorageData).length} configuration key(s)`"
                />

                <div v-if="restoreLocalStorage" class="sub-options">
                  <span class="sub-label">Settings Import Mode:</span>
                  <div class="radio-row">
                    <label class="custom-radio-label">
                      <input type="radio" value="merge" v-model="localStorageMergeMode" :disabled="isRestoring" />
                      <span>Merge / Update (Update keys in current storage)</span>
                    </label>
                    <label class="custom-radio-label">
                      <input type="radio" value="replace" v-model="localStorageMergeMode" :disabled="isRestoring" />
                      <span>Replace All (Wipe current localStorage first)</span>
                    </label>
                  </div>
                </div>
              </div>
            </div>

            <!-- Execute Restore Actions -->
            <div class="restore-actions">
              <BaseButton 
                variant="ghost" 
                @click="parsedBackup = null; selectedFileName = ''"
                :disabled="isRestoring"
              >
                Cancel
              </BaseButton>
              <BaseButton 
                variant="primary" 
                :loading="isRestoring" 
                :disabled="!restoreChats && !restoreLocalStorage"
                @click="handleExecuteRestore"
              >
                <RefreshCw :size="16" v-if="!isRestoring" />
                <span>Restore Backup Now</span>
              </BaseButton>
            </div>
          </div>
        </div>
      </div>
    </template>
  </BaseModal>
</template>

<style scoped lang="scss">
.modal-title-bar {
  .title-with-icon {
    display: flex;
    align-items: center;
    gap: 0.875rem;

    .icon-circle {
      width: 2.5rem;
      height: 2.5rem;
      border-radius: var(--radius-md);
      background: rgba(var(--accent-rgb), 0.12);
      color: var(--accent-color);
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    h2 {
      margin: 0;
      font-size: 1.25rem;
      font-weight: 600;
      color: var(--color-text-primary);
    }

    p {
      margin: 0.125rem 0 0 0;
      font-size: 0.8rem;
      color: var(--color-text-muted);
    }
  }
}

.backup-modal-container {
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
}

.progress-box {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  padding: 0.875rem 1rem;
  background: color-mix(in srgb, var(--accent-color) 6%, var(--color-card));
  border: 0.0625rem solid rgba(var(--accent-rgb), 0.3);
  border-radius: var(--radius-lg);

  .progress-info-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-size: 0.85rem;

    .progress-status {
      display: flex;
      align-items: center;
      gap: 0.625rem;
      color: var(--color-text-primary);
      font-weight: 500;
    }

    .progress-percent {
      font-family: 'Fira Code', monospace;
      font-size: 0.85rem;
      font-weight: 600;
      color: var(--accent-color);
    }
  }
}

.backup-tabs {
  display: flex;
  gap: 0.5rem;
  background: var(--color-background-soft);
  padding: 0.25rem;
  border-radius: var(--radius-lg);
  border: 0.0625rem solid var(--color-border);

  .tab-button {
    flex: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0.5rem;
    padding: 0.625rem 1rem;
    font-size: 0.85rem;
    font-weight: 600;
    border-radius: var(--radius-md);
    border: none;
    background: transparent;
    color: var(--color-text-secondary);
    cursor: pointer;
    transition: all var(--transition-normal);

    &:hover:not(.active) {
      color: var(--color-text-primary);
      background: rgba(255, 255, 255, 0.04);
    }

    &.active {
      background: var(--color-card);
      color: var(--accent-color);
      box-shadow: 0 0.125rem 0.5rem rgba(0, 0, 0, 0.15);
    }
  }
}

.tab-content {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.ready-download-banner {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  padding: 1rem 1.125rem;
  background: color-mix(in srgb, #22c55e 12%, var(--color-card));
  border: 0.0625rem solid rgba(34, 197, 94, 0.4);
  border-radius: var(--radius-lg);
  animation: fadeIn 0.25s ease-out;

  .banner-top {
    display: flex;
    align-items: center;
    gap: 0.75rem;

    .banner-icon {
      width: 2.25rem;
      height: 2.25rem;
      border-radius: var(--radius-md);
      background: rgba(34, 197, 94, 0.18);
      color: #22c55e;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    .banner-info {
      display: flex;
      flex-direction: column;
      gap: 0.125rem;
      overflow: hidden;

      .banner-title {
        font-size: 0.95rem;
        font-weight: 600;
        color: #22c55e;
      }

      .banner-sub {
        font-size: 0.8rem;
        color: var(--color-text-secondary);
        display: flex;
        align-items: center;
        gap: 0.375rem;
        overflow: hidden;

        .file-name {
          text-overflow: ellipsis;
          overflow: hidden;
          white-space: nowrap;
        }

        .file-size {
          flex-shrink: 0;
          font-weight: 500;
        }
      }
    }
  }

  .banner-hint {
    margin: 0;
    font-size: 0.8rem;
    color: var(--color-text-muted);
  }

  .banner-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.625rem;
    margin-top: 0.25rem;

    .direct-download-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 0.5rem;
      padding: 0.625rem 1.125rem;
      background: #22c55e;
      color: #ffffff;
      font-size: 0.85rem;
      font-weight: 600;
      border-radius: var(--radius-md);
      text-decoration: none;
      transition: all var(--transition-normal);
      box-shadow: 0 0.125rem 0.375rem rgba(34, 197, 94, 0.3);

      &:hover {
        background: #16a34a;
        transform: translateY(-0.0625rem);
      }

      &:active {
        transform: translateY(0);
      }

      &.secondary {
        background: var(--color-background-soft);
        color: var(--color-text-primary);
        border: 0.0625rem solid var(--color-border);
        box-shadow: none;

        &:hover {
          background: rgba(255, 255, 255, 0.08);
          border-color: var(--color-text-secondary);
        }
      }
    }

    .banner-share-btn-primary {
      font-size: 0.85rem;
      font-weight: 600;
      background: #22c55e;
      color: #ffffff;
      box-shadow: 0 0.125rem 0.375rem rgba(34, 197, 94, 0.3);

      &:hover {
        background: #16a34a;
      }
    }

    .banner-share-btn {
      font-size: 0.85rem;
    }
  }
}

@keyframes fadeIn {
  from { opacity: 0; transform: translateY(-0.25rem); }
  to { opacity: 1; transform: translateY(0); }
}

.backup-card {
  display: flex;
  gap: 1rem;
  padding: 1.125rem;
  background: var(--color-card);
  border: 0.0625rem solid var(--color-border);
  border-radius: var(--radius-lg);
  transition: all var(--transition-normal);

  &.highlight {
    background: color-mix(in srgb, var(--accent-color) 4%, var(--color-card));
    border-color: rgba(var(--accent-rgb), 0.35);
  }

  .card-icon-area {
    width: 2.75rem;
    height: 2.75rem;
    border-radius: var(--radius-md);
    background: var(--color-background-soft);
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    color: var(--accent-color);
  }

  .card-info {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 0.375rem;

    .card-title-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem;
    }

    .card-title {
      font-size: 0.95rem;
      font-weight: 600;
      color: var(--color-text-primary);
    }

    .badge {
      font-size: 0.7rem;
      font-weight: 600;
      padding: 0.125rem 0.5rem;
      border-radius: var(--radius-round);

      &.badge-primary {
        background: rgba(var(--accent-rgb), 0.15);
        color: var(--accent-color);
      }
    }

    .card-desc {
      margin: 0;
      font-size: 0.8rem;
      color: var(--color-text-secondary);
      line-height: 1.4;
    }

    .card-actions {
      margin-top: 0.5rem;
      display: flex;
      gap: 0.5rem;

      .action-btn {
        display: inline-flex;
        align-items: center;
        gap: 0.5rem;
        font-size: 0.85rem;
      }
    }
  }
}

.drop-zone {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 2.5rem 1.5rem;
  border: 0.125rem dashed var(--color-border);
  border-radius: var(--radius-xl);
  background: var(--color-card);
  cursor: pointer;
  text-align: center;
  transition: all var(--transition-normal);

  &:hover {
    border-color: var(--accent-color);
    background: color-mix(in srgb, var(--accent-color) 3%, var(--color-card));
  }

  .drop-icon-circle {
    width: 3.5rem;
    height: 3.5rem;
    border-radius: var(--radius-round);
    background: rgba(var(--accent-rgb), 0.1);
    color: var(--accent-color);
    display: flex;
    align-items: center;
    justify-content: center;
    margin-bottom: 1rem;
  }

  h3 {
    margin: 0 0 0.375rem;
    font-size: 1.05rem;
    font-weight: 600;
    color: var(--color-text-primary);
  }

  p {
    margin: 0;
    font-size: 0.8rem;
    color: var(--color-text-muted);

    code {
      background: var(--color-background-soft);
      padding: 0.125rem 0.375rem;
      border-radius: var(--radius-sm);
      font-family: 'Fira Code', monospace;
    }
  }
}

.parsed-preview {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  background: var(--color-card);
  padding: 1.25rem;
  border-radius: var(--radius-lg);
  border: 0.0625rem solid var(--color-border);

  .preview-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;

    .file-badge {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      font-size: 0.85rem;
      font-weight: 600;
      color: var(--color-text-primary);
      background: var(--color-background-soft);
      padding: 0.375rem 0.75rem;
      border-radius: var(--radius-md);
      overflow: hidden;

      .file-name {
        max-width: 18rem;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
    }

    .change-file-btn {
      background: none;
      border: none;
      color: var(--accent-color);
      font-size: 0.8rem;
      cursor: pointer;
      &:hover { text-decoration: underline; }
      &:disabled { opacity: 0.5; cursor: not-allowed; }
    }
  }

  .detected-items {
    background: var(--color-background-soft);
    padding: 0.75rem 1rem;
    border-radius: var(--radius-md);

    .item-row {
      display: flex;
      flex-wrap: wrap;
      gap: 1.5rem;

      .item-col {
        display: flex;
        align-items: center;
        gap: 0.5rem;
        font-size: 0.85rem;
        color: var(--color-text-secondary);

        .col-icon {
          color: var(--accent-color);
        }
      }
    }

    .config-pills {
      display: flex;
      flex-wrap: wrap;
      gap: 0.375rem;
      margin-top: 0.625rem;
      padding-top: 0.625rem;
      border-top: 0.0625rem solid var(--color-border);

      .config-pill {
        font-size: 0.72rem;
        color: var(--color-text-secondary);
        background: var(--color-card);
        border: 0.0625rem solid var(--color-border);
        border-radius: var(--radius-round);
        padding: 0.15rem 0.55rem;

        strong {
          color: var(--color-text-primary);
        }
      }
    }
  }

  .restore-config-section {
    display: flex;
    flex-direction: column;
    gap: 0.875rem;

    h4 {
      margin: 0;
      font-size: 0.85rem;
      text-transform: uppercase;
      letter-spacing: 0.0313rem;
      color: var(--color-text-muted);
    }

    .option-group {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
      padding: 0.75rem;
      border-radius: var(--radius-md);
      border: 0.0625rem solid var(--color-border);

      .sub-options {
        margin-left: 1.75rem;
        display: flex;
        flex-direction: column;
        gap: 0.375rem;
        margin-top: 0.375rem;

        .sub-label {
          font-size: 0.75rem;
          font-weight: 600;
          color: var(--color-text-muted);
        }

        .radio-row {
          display: flex;
          flex-direction: column;
          gap: 0.25rem;

          .custom-radio-label {
            display: flex;
            align-items: center;
            gap: 0.5rem;
            font-size: 0.8rem;
            color: var(--color-text-secondary);
            cursor: pointer;

            input[type="radio"] {
              cursor: pointer;
              accent-color: var(--accent-color);
            }
          }
        }
      }
    }
  }

  .restore-actions {
    display: flex;
    justify-content: flex-end;
    gap: 0.75rem;
    margin-top: 0.5rem;
  }
}

.alert-box {
  display: flex;
  align-items: center;
  gap: 0.625rem;
  padding: 0.75rem 1rem;
  border-radius: var(--radius-md);
  font-size: 0.85rem;

  &.success {
    background: rgba(34, 197, 94, 0.1);
    color: #22c55e;
    border: 0.0625rem solid rgba(34, 197, 94, 0.2);
  }

  &.error {
    background: rgba(var(--color-error-rgb, 217, 48, 37), 0.1);
    color: var(--color-error, #d93025);
    border: 0.0625rem solid rgba(var(--color-error-rgb, 217, 48, 37), 0.2);
  }

  .alert-text {
    flex: 1;
  }
}
</style>
