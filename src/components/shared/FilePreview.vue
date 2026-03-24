<!-- src/components/shared/FilePreview.vue -->
<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, watch } from 'vue';
import type { Attachment } from '../../types/chat';

// Подключаем наши UI-атомы
import BaseButton from '../ui/BaseButton.vue';
import BaseBadge from '../ui/BaseBadge.vue';

// Импортируем иконки
import {
  FileText, FileCode, FileSpreadsheet, FileCheck,
  Presentation, BookOpen, FileBox, Eye, Edit2,
  Maximize2, Trash2, Check, Link
} from 'lucide-vue-next';

const props = withDefaults(defineProps<{
  file: Attachment;
  mode?: 'draft' | 'message';
}>(), {
  mode: 'message'
});

const emit = defineEmits<{
  (e: 'remove', id: string): void;
  (e: 'edit', file: Attachment): void;
  (e: 'view', file: Attachment): void;
  (e: 'expand', id: string): void;
}>();

const showConfirm = ref(false);
let deleteTimeout: ReturnType<typeof setTimeout> | null = null;

// --- ОПРЕДЕЛЕНИЕ ТИПА ФАЙЛА ---
const fileLabel = computed(() => {
  if (props.file.type === 'link') return 'Cloud Link';
  if (props.file.type === 'image') return 'Image';
  if (props.file.type === 'pdf') return 'PDF Document';

  const name = props.file.name.toLowerCase();
  if (name.endsWith('.csv')) return 'CSV Table';
  if (/\.(xlsx|xlsm|xlsb|xls|ods)$/.test(name)) return 'Spreadsheet';

  if (name.endsWith('.pptx')) return 'Presentation';
  if (name.endsWith('.epub')) return 'E-Book';
  if (name.endsWith('.docx')) return 'Word Document';

  return 'Text File';
});

const fileIconComponent = computed(() => {
  if (props.file.type === 'link') return Link;

  const name = props.file.name.toLowerCase();

  if (props.file.type === 'pdf' || name.endsWith('.pdf')) return FileBox;
  if (/\.(xlsx|xlsm|xlsb|xls|ods|csv)$/.test(name)) return FileSpreadsheet;

  if (name.endsWith('.docx')) return FileCheck;
  if (name.endsWith('.pptx')) return Presentation;
  if (name.endsWith('.epub')) return BookOpen;
  if (/\.(js|ts|vue|py|json|html|css|cpp|c|java)$/.test(name)) return FileCode;

  return FileText;
});

// --- ЛОГИКА УДАЛЕНИЯ ---
const handleDeleteClick = () => {
  if (props.mode === 'draft') {
    emit('remove', props.file.id);
    return;
  }

  if (showConfirm.value) {
    if (deleteTimeout) clearTimeout(deleteTimeout);
    emit('remove', props.file.id);
    showConfirm.value = false;
  } else {
    showConfirm.value = true;
    if (deleteTimeout) clearTimeout(deleteTimeout);
    deleteTimeout = setTimeout(() => showConfirm.value = false, 3000);
  }
};

// --- РАЗМЕР И ПРЕВЬЮ ---
const formattedSize = computed(() => {
  if (props.file.type === 'link') return 'Remote';
  if (!props.file.content) return '0 B';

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
  } catch (e) {
    console.warn("Failed to decode image preview", e);
  }
};

onMounted(() => loadPreview());
watch(() => props.file.content, () => loadPreview());
onUnmounted(() => { if (objectUrl.value) URL.revokeObjectURL(objectUrl.value); });

const imageSrc = computed(() => {
  if (objectUrl.value) return objectUrl.value;
  if (props.file.type === 'image' && props.file.content) {
    return `data:${props.file.mimeType || 'image/jpeg'};base64,${props.file.content}`;
  }
  return '';
});

// --- Логика клика (открываем ссылки в новой вкладке) ---
const handleView = () => {
  if (props.file.type === 'link' && props.file.url) {
    window.open(props.file.url, '_blank', 'noopener,noreferrer');
  } else {
    emit('view', props.file);
  }
};
</script>

<template>
  <div class="file-card" :class="[mode, { 'is-image': file.type === 'image' }]">

    <div class="icon-box clickable" @click="handleView">
      <img v-if="file.type === 'image'" :src="imageSrc" class="preview-img" alt="preview" />
      <component v-else :is="fileIconComponent" :size="20" :stroke-width="1.5" />
    </div>

    <div class="file-info">
      <span class="file-name" :title="file.name">{{ file.name }}</span>

      <div class="file-meta" :title="fileLabel + ' • ' + formattedSize">
        <span class="meta-type">{{ fileLabel }}</span>
        <span class="meta-dot">•</span>
        <span class="meta-size">{{ formattedSize }}</span>
      </div>
    </div>

    <div class="actions-group">

      <BaseButton variant="ghost" size="icon" @click="handleView" title="View">
        <Eye :size="16" />
      </BaseButton>

      <!-- Исправлено: убрано && file.type !== 'link' -->
      <BaseButton
          v-if="file.type === 'text-file' || file.type === 'image'"
          variant="ghost"
          size="icon"
          @click="emit('edit', file)"
          title="Edit"
      >
        <Edit2 :size="16" />
      </BaseButton>

      <BaseButton
          v-if="mode === 'draft' && file.type === 'text-file'"
          variant="ghost"
          size="icon"
          @click="emit('expand', file.id)"
          title="Expand to text"
      >
        <Maximize2 :size="16" />
      </BaseButton>

      <div class="delete-wrapper">
        <BaseButton
            :variant="showConfirm ? 'danger' : 'ghost'"
            size="icon"
            @click.stop="handleDeleteClick"
            :title="showConfirm ? 'Click again to confirm' : 'Remove'"
        >
          <Check v-if="showConfirm" :size="16" />
          <Trash2 v-else :size="16" class="trash-icon" />
        </BaseButton>

        <Transition name="slide-in">
          <BaseBadge
              v-if="showConfirm && mode === 'message'"
              variant="error"
              size="sm"
              class="confirm-badge"
          >
            Confirm?
          </BaseBadge>
        </Transition>
      </div>

    </div>
  </div>
</template>

<style scoped lang="scss">
.slide-in-enter-active, .slide-in-leave-active { transition: all 0.2s; }
.slide-in-enter-from, .slide-in-leave-to { opacity: 0; transform: translateX(5px); }

.file-card {
  display: flex;
  align-items: center;
  background: #252525;
  border: 1px solid #333;
  padding: 8px 10px;
  border-radius: 10px;
  gap: 12px;
  transition: all 0.2s ease;
  position: relative;
  overflow: hidden;
  max-width: 100%;

  &.draft {
    height: 48px;
    max-width: 320px;
  }

  &:hover {
    background: #2a2a2a;
    border-color: #444;

    .actions-group {
      opacity: 1;
      transform: translateX(0);
    }
  }
}

.icon-box {
  width: 32px;
  height: 32px;
  background: #1e1e1e;
  color: var(--accent-color);
  border-radius: 6px;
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
}

.file-info {
  display: flex;
  flex-direction: column;
  justify-content: center;
  min-width: 0;
  flex: 1;

  .file-name {
    font-size: 0.85rem;
    color: #eee;
    font-weight: 500;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    line-height: 1.2;
  }

  .file-meta {
    display: flex;
    align-items: center;
    gap: 4px;
    font-size: 0.7rem;
    color: #777;
    margin-top: 2px;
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
  gap: 4px;
  opacity: 0;
  transform: translateX(10px);
  transition: all 0.2s ease;

  .trash-icon {
    color: #888;
    transition: color 0.2s;
  }

  /* Красим корзину в красный при наведении, если это не состояние confirm */
  :deep(.base-button:hover) .trash-icon {
    color: #ff6b6b;
  }

  .delete-wrapper {
    position: relative;
    display: flex;
    align-items: center;

    .confirm-badge {
      position: absolute;
      right: 100%;
      margin-right: 8px;
      pointer-events: none;
    }
  }
}

/* На мобильных устройствах кнопки видны всегда */
@media (max-width: 768px) {
  .actions-group {
    opacity: 1;
    transform: translateX(0);
  }
}
</style>