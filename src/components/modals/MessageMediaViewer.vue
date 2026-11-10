<!-- src/components/modals/MessageMediaViewer.vue -->
<script setup lang="ts">
/**
 * MessageMediaViewer — preview and download modal for attachments opened from a message.
 * Driven by the ui store's `viewingFile` slot. Routes content to:
 * - PDF iframe for PDFs
 * - TableViewer for spreadsheets/CSVs
 * - Audio player for audio files
 * - Video player for video files
 * - Dedicated binary/archive card for archives, Word documents (.doc/raw), and binary files
 * - TextViewer for plain text/code
 * Provides universal download support and prevents dumping base64 or corrupt binary characters.
 */
import { watch, onUnmounted, computed } from 'vue';
import { useUIStore } from '../../stores/ui';
import { useClipboard } from '../../composables/useClipboard';
import { getAttachmentMeta, isBinaryAttachment, downloadAttachment } from '../../utils/attachmentUtils';

import BaseModal from '../ui/BaseModal.vue';
import BaseButton from '../ui/BaseButton.vue';

import TableViewer from './media-viewer/TableViewer.vue';
import ImageLightbox from './media-viewer/ImageLightbox.vue';
import TextViewer from './media-viewer/TextViewer.vue';
import {
  Download, Copy, X, FileText, FileArchive,
  FileAudio, FileVideo, FileCheck, FileBox, ExternalLink
} from 'lucide-vue-next';

const ui = useUIStore();
const { isCopied: fileCopied, copy: copyFileContent } = useClipboard();

const meta = computed(() => {
  if (!ui.viewingFile) return null;
  return getAttachmentMeta(ui.viewingFile);
});

// Spreadsheet/CSV check
const isTableFile = computed(() => {
  if (!ui.viewingFile) return false;
  const name = (ui.viewingFile.name || '').toLowerCase();
  return /\.(csv|xlsx|xlsm|xlsb|xls|ods)$/.test(name);
});

// PDF check
const isPdfFile = computed(() => {
  if (!ui.viewingFile) return false;
  return ui.viewingFile.type === 'pdf' || (ui.viewingFile.name || '').toLowerCase().endsWith('.pdf');
});

const isAudioFile = computed(() => !!meta.value?.isAudio);
const isVideoFile = computed(() => !!meta.value?.isVideo);
const isArchiveFile = computed(() => !!meta.value?.isArchive);

// Binary/archive files that must NEVER be dumped into TextViewer as raw base64 or corrupt bytes
const isBinaryFile = computed(() => {
  if (!ui.viewingFile) return false;
  if (isPdfFile.value || isTableFile.value || isAudioFile.value || isVideoFile.value) return false;
  return !!meta.value?.isBinary || isBinaryAttachment(ui.viewingFile);
});

const canCopyText = computed(() => {
  if (!ui.viewingFile) return false;
  return !isPdfFile.value && !isAudioFile.value && !isVideoFile.value && !isBinaryFile.value && !meta.value?.isBinary;
});

const pdfSrc = computed(() => {
  if (!ui.viewingFile) return '';
  if (ui.viewingFile.url) return ui.viewingFile.url;
  if (ui.viewingFile.gcsUri) return ui.viewingFile.gcsUri;
  if (ui.viewingFile.content) {
    return `data:application/pdf;base64,${ui.viewingFile.content}`;
  }
  return '';
});

const audioSrc = computed(() => {
  if (!ui.viewingFile) return '';
  if (ui.viewingFile.url) return ui.viewingFile.url;
  if (ui.viewingFile.gcsUri) return ui.viewingFile.gcsUri;
  if (ui.viewingFile.content) {
    const mime = ui.viewingFile.mimeType || 'audio/wav';
    return `data:${mime};base64,${ui.viewingFile.content}`;
  }
  return '';
});

const videoSrc = computed(() => {
  if (!ui.viewingFile) return '';
  if (ui.viewingFile.url) return ui.viewingFile.url;
  if (ui.viewingFile.gcsUri) return ui.viewingFile.gcsUri;
  if (ui.viewingFile.content) {
    return `data:${ui.viewingFile.mimeType || 'video/mp4'};base64,${ui.viewingFile.content}`;
  }
  return '';
});

const googleDocsUrl = computed(() => {
  if (!ui.viewingFile) return '';
  const publicUrl = ui.viewingFile.gcsUri || ui.viewingFile.url;
  const name = (ui.viewingFile.name || '').toLowerCase();
  if (publicUrl && /\.(docx|doc|dot|pptx|ppt)$/.test(name)) {
    return `https://docs.google.com/viewer?url=${encodeURIComponent(publicUrl)}`;
  }
  return '';
});

const binaryIconComponent = computed(() => {
  if (!meta.value) return FileBox;
  if (meta.value.isArchive) return FileArchive;
  if (meta.value.isWord) return FileCheck;
  return FileBox;
});

const handleDownload = () => {
  if (ui.viewingFile) {
    downloadAttachment(ui.viewingFile);
  }
};

watch(() => ui.viewingFile, (newVal) => {
  if (newVal) {
    document.body.classList.add('media-viewer-active');
    document.body.classList.add('media-viewer-flush');
  } else {
    document.body.classList.remove('media-viewer-active');
    document.body.classList.remove('media-viewer-flush');
  }
});

onUnmounted(() => {
  document.body.classList.remove('media-viewer-active');
  document.body.classList.remove('media-viewer-flush');
});
</script>

<template>
  <BaseModal
      class="media-viewer-overlay media-viewer-flush"
      :is-open="!!ui.viewingFile"
      max-width="95vw"
      @close="ui.viewingFile = null"
      style="z-index: 10005;"
  >
    <template #header>
      <div class="title-group">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="icon-accent">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>
        </svg>
        <h3 :title="ui.viewingFile?.name">{{ ui.viewingFile?.name }}</h3>
      </div>

      <div class="header-actions">
        <!-- Download button: available for all files -->
        <BaseButton
            class="header-action-btn download-btn"
            @click="handleDownload"
            title="Download file to disk"
        >
          <Download :size="14" />
          <span>Download</span>
        </BaseButton>

        <!-- Copy raw text: only for actual text/table files -->
        <BaseButton
            v-if="canCopyText"
            class="header-action-btn copy-file-btn"
            :class="{ 'copied': fileCopied }"
            @click="copyFileContent(ui.viewingFile!.content)"
        >
          <template v-if="!fileCopied">
            <Copy :size="14" />
            <span>Copy raw text</span>
          </template>
          <span v-else>Copied!</span>
        </BaseButton>

        <div class="separator"></div>

        <BaseButton class="close-btn" @click="ui.viewingFile = null" title="Close">
          <X :size="20" />
        </BaseButton>
      </div>
    </template>

    <template #default>
      <iframe v-if="isPdfFile" :src="pdfSrc" class="pdf-frame"></iframe>
      <TableViewer v-else-if="isTableFile" :content="ui.viewingFile!.content" />

      <!-- Native audio player -->
      <div v-else-if="isAudioFile" class="media-player-wrapper audio-wrapper">
        <div class="media-info-card">
          <div class="media-icon-box">
            <FileAudio :size="52" class="media-icon" />
          </div>
          <div class="media-name">{{ ui.viewingFile?.name }}</div>
          <div class="media-meta">{{ meta?.label }} • {{ meta?.formattedSize }}</div>
          <audio controls :src="audioSrc" class="native-audio-player"></audio>
          <BaseButton variant="secondary" class="media-download-action" @click="handleDownload">
            <Download :size="16" />
            <span>Download Audio File</span>
          </BaseButton>
        </div>
      </div>

      <!-- Native video player -->
      <div v-else-if="isVideoFile" class="media-player-wrapper video-wrapper">
        <video controls :src="videoSrc" class="native-video-player"></video>
      </div>

      <!-- Clean binary file / archive / document card (prevents displaying base64 gibberish) -->
      <div v-else-if="isBinaryFile" class="binary-viewer-wrapper">
        <div class="binary-card">
          <div class="binary-icon-box">
            <component :is="binaryIconComponent" :size="56" class="binary-icon" />
          </div>
          <div class="binary-file-name">{{ ui.viewingFile?.name }}</div>
          <div class="binary-file-meta">{{ meta?.label }} • {{ meta?.formattedSize }}</div>
          <div class="binary-file-desc">
            <template v-if="isArchiveFile">
              This is a compressed archive. Download it to extract and view its files.
            </template>
            <template v-else-if="meta?.isWord">
              This is a Word document. Download it to open in an office application.
            </template>
            <template v-else>
              This is a binary file and cannot be displayed as plain text.
            </template>
          </div>
          <div class="binary-actions">
            <BaseButton variant="primary" class="download-action-btn" @click="handleDownload">
              <Download :size="16" />
              <span>Download File</span>
            </BaseButton>
            <a v-if="googleDocsUrl" :href="googleDocsUrl" target="_blank" rel="noopener noreferrer" class="google-docs-link">
              <BaseButton variant="secondary">
                <ExternalLink :size="16" />
                <span>Open in Google Docs Viewer</span>
              </BaseButton>
            </a>
          </div>
        </div>
      </div>

      <!-- Plain Text / Code Viewer -->
      <TextViewer v-else :content="ui.viewingFile?.content || ''" />
    </template>
  </BaseModal>

  <ImageLightbox :image="ui.fullScreenImage" @update:image="ui.fullScreenImage = $event" @close="ui.fullScreenImage = null" />
</template>

<!-- 1. GLOBAL STYLES (PIERCE THROUGH TELEPORT) -->
<style lang="scss">
.media-viewer-overlay {
  .modal-content { max-height: 85vh !important; display: flex !important; flex-direction: column !important; border-radius: 1rem !important; padding: 0 !important; overflow: hidden !important; }
  .modal-header { padding: 1rem 1.5rem !important; background: var(--color-input) !important; border-bottom: 0.0625rem solid var(--color-border) !important; flex-shrink: 0 !important; min-width: 0 !important; gap: 0.5rem !important; }
  .modal-body { padding: 1.5rem !important; background: var(--color-sidebar) !important; flex: 1 1 auto !important; min-height: 0 !important; overflow-y: auto !important; }

  &.media-viewer-flush {
    .modal-content {
      height: 95vh !important;
      max-height: 95vh !important;
    }
    .modal-body {
      padding: 0 !important;
      display: flex !important;
      flex-direction: column !important;
      overflow: hidden !important;
    }
  }

  @media (max-width: 48rem) {
    padding: 0 !important;
    align-items: stretch !important;
    justify-content: stretch !important;
    
    .modal-content,
    &.media-viewer-flush .modal-content {
      height: 100% !important;
      max-height: 100% !important;
      max-width: 100% !important;
      width: 100% !important;
      margin: 0 !important;
      border-radius: 0 !important;
      border: none !important;
      flex: 1 1 auto !important;
    }
  }
}
</style>

<!-- 2. LOCAL STYLES -->
<style scoped lang="scss">
.title-group {
  display: flex; align-items: center; gap: 0.75rem;
  min-width: 0; flex: 1;
  .icon-accent { color: var(--accent-color); flex-shrink: 0; }
  h3 { margin: 0; font-size: 1rem; color: var(--color-text-primary); font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
}

.header-actions {
  display: flex; align-items: center; gap: 0.5rem; flex-shrink: 0;
  
  .header-action-btn {
    background: transparent !important; border: 0.0625rem solid var(--color-border) !important; color: var(--color-text-secondary) !important;
    border-radius: var(--radius-md) !important; padding: 0.375rem 0.75rem !important; font-size: 0.8rem !important;
    display: flex !important; align-items: center !important; gap: 0.375rem !important; transition: all var(--transition-normal) !important;
    &:hover { background: var(--color-border) !important; color: var(--color-text-primary) !important; border-color: var(--color-text-muted) !important; }
    &.copied { border-color: var(--color-success) !important; color: var(--color-success) !important; background: rgba(76, 175, 80, 0.1) !important; }
  }

  .separator { width: 0.0625rem; height: 1.25rem; background: var(--color-border); margin: 0 0.25rem; }
  .base-button.close-btn { background: transparent !important; border: none !important; color: var(--color-text-muted) !important; padding: 0.25rem !important; width: auto !important; height: auto !important; &:hover { color: var(--color-text-primary) !important; } }

  @media (max-width: 48rem) {
    gap: 0.375rem;
    .header-action-btn span { display: none; }
    .header-action-btn { padding: 0.375rem !important; }
  }
}

.pdf-frame { flex: 1; width: 100%; height: 100%; border: none; background: var(--vt-c-white); }

/* Audio & Video Viewers */
.media-player-wrapper {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 2rem;
  background: var(--color-sidebar);

  &.video-wrapper {
    padding: 0;
    background: #000;
  }
}

.native-video-player {
  max-width: 100%;
  max-height: 80vh;
  outline: none;
}

.media-info-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1rem;
  background: var(--color-card);
  border: 0.0625rem solid var(--color-border);
  padding: 2.5rem;
  border-radius: var(--radius-xl);
  max-width: 32rem;
  width: 100%;
  box-shadow: 0 0.5rem 1.5rem rgba(0, 0, 0, 0.15);
  text-align: center;

  .media-icon-box {
    width: 5rem;
    height: 5rem;
    border-radius: 50%;
    background: rgba(var(--color-accent-rgb, 66, 133, 244), 0.1);
    color: var(--accent-color);
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .media-name {
    font-size: 1.1rem;
    font-weight: 600;
    color: var(--color-text-primary);
    word-break: break-all;
  }

  .media-meta {
    font-size: 0.85rem;
    color: var(--color-text-muted);
  }

  .native-audio-player {
    width: 100%;
    margin-top: 0.5rem;
  }

  .media-download-action {
    margin-top: 0.5rem;
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
  }
}

/* Binary & Archive File Card */
.binary-viewer-wrapper {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 2rem;
  background: var(--color-sidebar);
}

.binary-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1rem;
  background: var(--color-card);
  border: 0.0625rem solid var(--color-border);
  padding: 2.5rem 2rem;
  border-radius: var(--radius-xl);
  max-width: 30rem;
  width: 100%;
  box-shadow: 0 0.5rem 1.5rem rgba(0, 0, 0, 0.15);
  text-align: center;

  .binary-icon-box {
    width: 5.5rem;
    height: 5.5rem;
    border-radius: var(--radius-lg);
    background: rgba(var(--color-accent-rgb, 66, 133, 244), 0.1);
    color: var(--accent-color);
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .binary-file-name {
    font-size: 1.15rem;
    font-weight: 600;
    color: var(--color-text-primary);
    word-break: break-all;
  }

  .binary-file-meta {
    font-size: 0.875rem;
    color: var(--color-text-muted);
  }

  .binary-file-desc {
    font-size: 0.85rem;
    color: var(--color-text-secondary);
    line-height: 1.5;
    max-width: 22rem;
  }

  .binary-actions {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    width: 100%;
    margin-top: 0.5rem;

    .download-action-btn {
      width: 100%;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 0.5rem;
    }

    .google-docs-link {
      text-decoration: none;
      width: 100%;
      button {
        width: 100%;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 0.5rem;
      }
    }
  }
}
</style>
