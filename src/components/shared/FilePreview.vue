<!-- src/components/shared/FilePreview.vue -->
<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, watch, inject } from 'vue';
import type { Attachment } from '../../types/chat';

import BaseButton from '../ui/BaseButton.vue';
import ConfirmButton from '../ui/ConfirmButton.vue';
import {
  FileText, FileCode, FileSpreadsheet, FileCheck,
  Presentation, BookOpen, FileBox, Eye, Edit2,
  Maximize2, Trash2, Link, Quote, FileVideo, FileAudio, FileArchive, Loader2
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

const fileLabel = computed(() => {
  if (props.file.type === 'quote') return 'Quoted Text';
  if (props.file.type === 'link') return 'Cloud Link';
  if (props.file.type === 'image') return 'Image';
  if (props.file.type === 'pdf') return 'PDF Document';
  const mime = props.file.mimeType || '';
  if (mime.startsWith('video/')) return 'Video File';
  if (mime.startsWith('audio/')) return 'Audio File';
  if (mime === 'application/zip' || mime === 'application/x-rar-compressed') return 'Archive';
  const name = props.file.name.toLowerCase();
  if (name.endsWith('.csv')) return 'CSV Table';
  if (/\.(xlsx|xlsm|xlsb|xls|ods)$/.test(name)) return 'Spreadsheet';
  if (name.endsWith('.pptx')) return 'Presentation';
  if (name.endsWith('.epub')) return 'E-Book';
  if (name.endsWith('.docx')) return 'Word Document';
  return 'Text File';
});

const fileIconComponent = computed(() => {
  if (props.file.type === 'quote') return Quote;
  if (props.file.type === 'link') return Link;
  const name = props.file.name.toLowerCase();
  if (props.file.type === 'pdf' || name.endsWith('.pdf')) return FileBox;
  const mime = props.file.mimeType || '';
  if (mime.startsWith('video/')) return FileVideo;
  if (mime.startsWith('audio/')) return FileAudio;
  if (mime === 'application/zip' || mime === 'application/x-rar-compressed') return FileArchive;
  if (/\.(xlsx|xlsm|xlsb|xls|ods|csv)$/.test(name)) return FileSpreadsheet;
  if (name.endsWith('.docx')) return FileCheck;
  if (name.endsWith('.pptx')) return Presentation;
  if (name.endsWith('.epub')) return BookOpen;
  if (/\.(js|ts|vue|py|json|html|css|cpp|c|java)$/.test(name)) return FileCode;
  return FileText;
});

const formattedSize = computed(() => {
  if (props.file.type === 'quote') return `${props.file.content.length} chars`;
  if (!props.file.content) return 'Remote';
  const len = props.file.content.length;
  const bytes = (props.file.type === 'image' || props.file.type === 'pdf') ? len * 0.75 : len;
  if (bytes < 1024) return bytes.toFixed(0) + ' B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
});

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
      // Исходный файл до сжатия
      return `data:${props.file.mimeType || 'image/jpeg'};base64,${props.file.originalContent}`;
    }
    if (props.file.content) {
      return `data:${props.file.mimeType || 'image/jpeg'};base64,${props.file.content}`;
    }
  }
  return '';
});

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
    <div class="icon-box clickable" @click="file.uploadStatus === 'uploading' ? null : handleView()">
      <img v-if="file.type === 'image'" :src="imageSrc" class="preview-img" alt="preview" />
      <component v-else :is="fileIconComponent" :size="20" :stroke-width="1.5" />
      <div v-if="file.uploadStatus === 'uploading'" class="upload-overlay">
        <Loader2 class="spin-icon" :size="16" />
      </div>
    </div>

    <div class="file-info">
      <span class="file-name" :title="file.name">{{ file.name }}</span>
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
          v-if="['text-file', 'image', 'quote'].includes(file.type)"
          variant="ghost" size="icon" @click="context?.edit(file)" title="Edit"
      >
        <Edit2 :size="16" />
      </BaseButton>

      <BaseButton
          v-if="mode === 'draft' && (file.type === 'text-file' || file.type === 'quote')"
          variant="ghost" size="icon" @click="context?.expand?.(file.id)" title="Expand to text"
      >
        <Maximize2 :size="16" />
      </BaseButton>

      <!-- Для черновика мгновенное удаление, для отправленного сообщения - с подтверждением -->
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
    background: color-mix(in srgb, var(--color-input) 65%, transparent);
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
      /* Разрешаем типу файла сжиматься и обрезаться троеточием */
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      flex-shrink: 1;
    }

    .meta-dot, .meta-size {
      /* Запрещаем точке и размеру сжиматься — они всегда будут видны полностью */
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

  /* Красим корзину в красный при наведении, если это не состояние confirm */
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

/* На мобильных устройствах кнопки видны всегда */
@media (max-width: 48rem) {
  .actions-group {
    opacity: 1;
    transform: translateX(0);
  }
}
</style>