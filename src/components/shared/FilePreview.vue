<!-- src/components/shared/FilePreview.vue -->
<script setup lang="ts">
// FilePreview — a type-aware attachment card (code / image / PDF / spreadsheet /
// video / audio / archive / link / quote) used in both the composer ('draft' mode) and
// rendered messages ('message' mode). Shows an upload spinner during async upload and
// exposes view/edit/expand/remove actions via the injected `attachmentContext`.
// Props: file — the Attachment to render; mode — 'draft' (composer) or 'message'.
import { ref, computed, onMounted, onUnmounted, watch, inject } from 'vue';
import type { Attachment } from '../../types/chat';
import { getAttachmentMeta, downloadAttachment } from '../../utils/attachmentUtils';

import BaseButton from '../ui/BaseButton.vue';
import ConfirmButton from '../ui/ConfirmButton.vue';
import {
  FileText, FileCode, FileSpreadsheet, FileCheck,
  Presentation, BookOpen, FileBox, Eye, Edit2,
  Maximize2, Trash2, Link, Quote, FileVideo, FileAudio, FileArchive, Loader2, Download
} from 'lucide-vue-next';

export interface AttachmentContext {
  remove: (id: string) => void;
  expand?: (id: string) => void;
  edit: (file: Attachment) => void;
  view: (file: Attachment) => void;
}

const props = withDefaults(defineProps<{
  file: Attachment;
  mode?: 'draft' | 'message';
}>(), {
  mode: 'message'
});

const context = inject<AttachmentContext>('attachmentContext');

const meta = computed(() => getAttachmentMeta(props.file));

const fileLabel = computed(() => meta.value.label);

const fileIconComponent = computed(() => {
  if (props.file.type === 'quote') return Quote;
  if (props.file.type === 'link') return Link;
  if (props.file.type === 'pdf' || (props.file.name || '').toLowerCase().endsWith('.pdf')) return FileBox;
  if (meta.value.isVideo) return FileVideo;
  if (meta.value.isAudio) return FileAudio;
  if (meta.value.isArchive) return FileArchive;
  if (meta.value.isSpreadsheet) return FileSpreadsheet;
  if (meta.value.isWord) return FileCheck;
  if (meta.value.isPresentation) return Presentation;
  const name = (props.file.name || '').toLowerCase();
  if (name.endsWith('.epub')) return BookOpen;
  if (/\.(js|ts|vue|py|json|html|css|cpp|c|java|go|rs|php|rb|sh|sql)$/.test(name)) return FileCode;
  return FileText;
});

const formattedSize = computed(() => meta.value.formattedSize);

const canEdit = computed(() => {
  if (props.file.type === 'image' || props.file.type === 'quote') return true;
  if (props.file.type === 'text-file') {
    return !meta.value.isBinary && !meta.value.isWord && !meta.value.isPdf && !meta.value.isArchive;
  }
  return false;
});

const canExpand = computed(() => {
  if (props.mode !== 'draft') return false;
  if (props.file.type === 'quote') return true;
  if (props.file.type === 'text-file') {
    return !meta.value.isBinary && !meta.value.isWord && !meta.value.isPdf && !meta.value.isArchive;
  }
  return false;
});

const handleDownload = () => {
  downloadAttachment(props.file);
};

const objectUrl = ref('');
const loadPreview = async () => {
  if (props.file.type !== 'image' || !props.file.content) return;
  try {
    const mime = props.file.mimeType || 'image/jpeg';
    const res = await fetch(`data:${mime};base64,${props.file.content}`);
    const blob = await res.blob();
    if (objectUrl.value) URL.revokeObjectURL(objectUrl.value);
    objectUrl.value = URL.createObjectURL(blob);
  } catch (e) {}
};

onMounted(() => loadPreview());
watch(() => props.file.content, () => loadPreview());
onUnmounted(() => { if (objectUrl.value) URL.revokeObjectURL(objectUrl.value); });

const imageSrc = computed(() => {
  if (objectUrl.value) return objectUrl.value;
  if (props.file.type === 'image') {
    if (props.file.url) return props.file.url;
    if (props.file.gcsUri) return props.file.gcsUri;
    if (props.file.originalContent) {
      // Original file before compression
      return `data:${props.file.mimeType || 'image/jpeg'};base64,${props.file.originalContent}`;
    }
    if (props.file.content) {
      return `data:${props.file.mimeType || 'image/jpeg'};base64,${props.file.content}`;
    }
  }
  return '';
});

// Quotes jump back to the place they were quoted from (handled by ChatWindow/useQuoteJump)
const isQuote = computed(() => props.file.type === 'quote');
const handleJumpToQuote = () => {
  window.dispatchEvent(new CustomEvent('jump-to-quote', { detail: props.file }));
};

// Card click: jump for quotes, otherwise open the viewer
const handleCardClick = () => {
  if (props.file.uploadStatus === 'uploading') return;
  if (isQuote.value) handleJumpToQuote();
  else handleView();
};

const handleView = () => {
  if (props.file.type === 'link' && props.file.url) {
    window.open(props.file.url, '_blank', 'noopener,noreferrer');
  } else {
    context?.view(props.file);
  }
};
</script>

<template>
  <div class="file-card" :class="[mode, { 'is-image': file.type === 'image' }]">
    <div class="icon-box clickable" @click="handleCardClick" :title="isQuote ? 'Jump to quoted text' : undefined">
      <img v-if="file.type === 'image'" :src="imageSrc" class="preview-img" alt="preview" />
      <component v-else :is="fileIconComponent" :size="20" :stroke-width="1.5" />
      <div v-if="file.uploadStatus === 'uploading'" class="upload-overlay">
        <Loader2 class="spin-icon" :size="16" />
      </div>
    </div>

    <div class="file-info">
      <span
          class="file-name"
          :class="{ 'quote-jump-link': isQuote }"
          :title="isQuote ? 'Jump to quoted text' : file.name"
          @click="isQuote ? handleJumpToQuote() : undefined"
      >{{ file.name }}</span>
      <div class="file-meta" :title="fileLabel + ' • ' + formattedSize">
        <span class="meta-type">{{ file.uploadStatus === 'uploading' ? 'Uploading...' : fileLabel }}</span>
        <span class="meta-dot">•</span>
        <span class="meta-size">{{ file.uploadStatus === 'uploading' ? '' : formattedSize }}</span>
      </div>
    </div>

    <div class="actions-group">
      <BaseButton variant="ghost" size="icon" @click="handleView" title="View">
        <Eye :size="16" />
      </BaseButton>

      <BaseButton
          v-if="mode === 'message' && file.type !== 'quote' && file.type !== 'link'"
          variant="ghost" size="icon" @click="handleDownload" title="Download"
      >
        <Download :size="16" />
      </BaseButton>

      <BaseButton
          v-if="canEdit"
          variant="ghost" size="icon" @click="context?.edit(file)" title="Edit"
      >
        <Edit2 :size="16" />
      </BaseButton>

      <BaseButton
          v-if="canExpand"
          variant="ghost" size="icon" @click="context?.expand?.(file.id)" title="Expand to text"
      >
        <Maximize2 :size="16" />
      </BaseButton>

      <!-- For a draft, instant deletion; for a sent message, with confirmation -->
      <BaseButton
          v-if="mode === 'draft'"
          variant="ghost" size="icon" @click.stop="context?.remove(file.id)" title="Remove"
      >
        <Trash2 :size="16" class="trash-icon" />
      </BaseButton>

      <ConfirmButton
          v-else
          :id="file.id"
          @confirm="context?.remove(file.id)"
          title="Remove attachment"
      />
    </div>
  </div>
</template>

<style scoped lang="scss">
.slide-in-enter-active, .slide-in-leave-active { transition: all var(--transition-normal); }
.slide-in-enter-from, .slide-in-leave-to { opacity: 0; transform: translateX(0.3125rem); }

.file-card {
  display: flex;
  align-items: center;
  background: var(--color-input);
  border: 0.0625rem solid var(--color-border);
  padding: 0.5rem 0.625rem;
  border-radius: var(--radius-lg);
  gap: 0.75rem;
  transition: all var(--transition-normal) ease;
  position: relative;
  overflow: hidden;
  max-width: 100%;

  &.message {
    background: var(--color-file-card-bg);
    backdrop-filter: blur(12px);
    -webkit-backdrop-filter: blur(12px);
  }

  &.draft {
    height: 3rem;
    max-width: 20rem;
  }

  &:hover {
    background: var(--color-border);
    border-color: var(--color-border-hover);

    .actions-group {
      opacity: 1;
      transform: translateX(0);
    }
  }
}

.icon-box {
  width: 2rem;
  height: 2rem;
  background: var(--color-card);
  color: var(--accent-color);
  border-radius: var(--radius-md);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  overflow: hidden;

  &.clickable {
    cursor: zoom-in;
    &:hover { filter: brightness(1.2); }
  }

  .preview-img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  
  position: relative;
  
  .upload-overlay {
    position: absolute;
    top: 0; left: 0; right: 0; bottom: 0;
    background: rgba(0, 0, 0, 0.5);
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--color-text-primary);
  }
  
  .spin-icon {
    animation: spin 1s linear infinite;
  }
}

@keyframes spin {
  100% { transform: rotate(360deg); }
}

.file-info {
  display: flex;
  flex-direction: column;
  justify-content: center;
  min-width: 0;
  flex: 1;

  .file-name {
    font-size: 0.85rem;
    color: var(--color-text-primary);
    font-weight: 500;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    line-height: 1.2;
  }

  .file-meta {
    display: flex;
    align-items: center;
    gap: 0.25rem;
    font-size: 0.7rem;
    color: var(--color-text-muted);
    margin-top: 0.125rem;
    width: 100%;

    .meta-type {
      /* Allow the file type to shrink and be truncated with an ellipsis */
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      flex-shrink: 1;
    }

    .meta-dot, .meta-size {
      /* Prevent the dot and size from shrinking — they are always fully visible */
      white-space: nowrap;
      flex-shrink: 0;
    }
  }
}

.actions-group {
  display: flex;
  align-items: center;
  gap: 0.25rem;
  opacity: 0;
  transform: translateX(0.625rem);
  transition: all var(--transition-normal) ease;

  .trash-icon {
    color: var(--color-text-muted);
    transition: color var(--transition-normal);
  }

  /* Color the trash icon red on hover, unless it's the confirm state */
  :deep(.base-button:hover) .trash-icon {
    color: var(--color-error);
  }

  .delete-wrapper {
    position: relative;
    display: flex;
    align-items: center;

    .confirm-badge {
      position: absolute;
      right: 100%;
      margin-right: 0.5rem;
      pointer-events: none;
    }
  }
}

/* On mobile devices the buttons are always visible */
@media (max-width: 48rem) {
  .actions-group {
    opacity: 1;
    transform: translateX(0);
  }
}
.quote-jump-link {
  cursor: pointer;
  &:hover { text-decoration: underline; }
}
</style>