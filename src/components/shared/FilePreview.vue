<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, watch } from 'vue';
import type { Attachment } from '../../types/chat';

import {
  FileText,   // Для обычного текста (.txt, .md)
  FileCode,   // Для кода (.js, .py, .ts)
  FileSpreadsheet, // Для таблиц (.csv, .xlsx)
  FileCheck,  // Для Word (.docx)
  Presentation, // Для презентаций (.pptx)
  BookOpen,   // Для книг (.epub)
  FileBox,    // Для PDF
  File        // Резервная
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

const fileLabel = computed(() => {
  if (props.file.type === 'image') return 'Image';
  if (props.file.type === 'pdf') return 'PDF Document';

  const name = props.file.name.toLowerCase();
  if (name.endsWith('.csv')) return 'CSV Table';
  if (name.endsWith('.xlsx')) return 'Excel Table';
  if (name.endsWith('.pptx')) return 'Presentation';
  if (name.endsWith('.epub')) return 'E-Book';
  if (name.endsWith('.docx')) return 'Word Document';

  return 'Text File';
});

const fileIconComponent = computed(() => {
  const name = props.file.name.toLowerCase();

  if (props.file.type === 'pdf' || name.endsWith('.pdf')) return FileBox;
  if (name.endsWith('.xlsx') || name.endsWith('.csv')) return FileSpreadsheet;
  if (name.endsWith('.docx')) return FileCheck;
  if (name.endsWith('.pptx')) return Presentation;
  if (name.endsWith('.epub')) return BookOpen;
  if (/\.(js|ts|vue|py|json|html|css|cpp|c|java)$/.test(name)) return FileCode;

  return FileText; // Дефолт для всех остальных (txt, md и т.д.)
});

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

const formattedSize = computed(() => {
  if (!props.file.content) return '0 B';

  // 1. Вычисляем размер в байтах
  const len = props.file.content.length;

  // Для бинарных файлов (картинки, PDF), которые мы перевели в Base64,
  // реальный размер файла был на ~25% меньше, чем длина строки Base64.
  const bytes = (props.file.type === 'image' || props.file.type === 'pdf')
      ? len * 0.75
      : len; // Текст считаем символ за байт

  // 2. Умное форматирование в KB, MB, GB
  if (bytes < 1024) return bytes.toFixed(0) + ' B';

  const k = 1024;
  const sizes =['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));

  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
});

// --- СВЕЖИЙ BLOB URL ---
const objectUrl = ref('');

// Функция генерирует новую валидную ссылку из Base64
const loadPreview = async () => {
  if (props.file.type !== 'image' || !props.file.content) return;

  try {
    const mime = props.file.mimeType || 'image/jpeg';
    // Нативный быстрый конвертер из Base64 в Blob
    const res = await fetch(`data:${mime};base64,${props.file.content}`);
    const blob = await res.blob();

    // Очищаем старую ссылку, чтобы не было утечек памяти
    if (objectUrl.value) {
      URL.revokeObjectURL(objectUrl.value);
    }

    objectUrl.value = URL.createObjectURL(blob);
  } catch (e) {
    console.warn("Failed to decode image preview", e);
  }
};

onMounted(() => {
  loadPreview();
});

// Если картинку обрезали в редакторе (content изменился) -> генерируем превью заново
watch(() => props.file.content, () => {
  loadPreview();
});

onUnmounted(() => {
  if (objectUrl.value) {
    URL.revokeObjectURL(objectUrl.value);
  }
});

// Надежный источник картинки
const imageSrc = computed(() => {
  // 1. Идеальный вариант: свежий оптимизированный Blob URL
  if (objectUrl.value) return objectUrl.value;

  // 2. Страховка: пока Blob создается (или если произошла ошибка), отдаем сырой Base64
  if (props.file.type === 'image' && props.file.content) {
    return `data:${props.file.mimeType || 'image/jpeg'};base64,${props.file.content}`;
  }

  return '';
});
</script>

<template>
  <div class="file-card" :class="[mode, { 'is-image': file.type === 'image' }]">

    <!-- Иконка / Превью -->
    <div
        class="icon-box clickable"
        @click="emit('view', file)"
    >
      <img v-if="file.type === 'image'" :src="imageSrc" class="preview-img" alt="preview" />

      <!-- ДИНАМИЧЕСКАЯ ИКОНКА ВМЕСТО СТАРОГО SVG -->
      <component
          v-else
          :is="fileIconComponent"
          :size="20"
          :stroke-width="1.5"
      />
    </div>

    <!-- Информация -->
    <div class="file-info">
      <span class="file-name" :title="file.name">{{ file.name }}</span>
      <span class="file-meta">
        {{ fileLabel }} • {{ formattedSize }}
      </span>
    </div>

    <!-- Кнопки действий -->
    <div class="actions-group">
      <!-- VIEW (Только в чате) -->
      <button
          class="action-btn"
          @click="emit('view', file)"
          title="View"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>
        </svg>
      </button>

      <!-- EDIT (Текст и Картинки) -->
      <button
          v-if="file.type === 'text-file' || file.type === 'image'"
          class="action-btn"
          @click="emit('edit', file)"
          title="Edit"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
          <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
        </svg>
      </button>

      <!-- EXPAND (Только черновик текста) -->
      <button
          v-if="mode === 'draft' && file.type === 'text-file'"
          class="action-btn"
          @click="emit('expand', file.id)"
          title="Expand to text"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/>
          <line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/>
        </svg>
      </button>

      <!-- DELETE -->
      <div class="delete-wrapper">
        <button
            class="action-btn delete"
            @click.stop="handleDeleteClick"
            title="Remove"
        >
          <svg v-if="!showConfirm" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
          </svg>
          <svg v-else width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M20 6L9 17l-5-5"/>
          </svg>
        </button>

        <Transition name="slide-in">
          <div v-if="showConfirm && mode === 'message'" class="confirm-badge">Confirm?</div>
        </Transition>
      </div>

    </div>
  </div>
</template>

<style scoped lang="scss">
/* --- АНИМАЦИИ И ПЕРЕХОДЫ --- */
.slide-in-enter-active,
.slide-in-leave-active {
  transition: all 0.2s;
}

.slide-in-enter-from,
.slide-in-leave-to {
  opacity: 0;
  transform: translateX(5px);
}

/* --- КАРТОЧКА ФАЙЛА --- */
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
    max-width: 300px;
  }

  &:hover {
    background: #2a2a2a;
    border-color: #444;

    /* Показываем кнопки при наведении на карточку */
    .actions-group {
      opacity: 1;
      transform: translateX(0);
    }
  }

  /* --- ИКОНКА / ПРЕВЬЮ --- */
  .icon-box {
    width: 36px;
    height: 36px;
    background: #333;
    color: var(--accent-color);
    border-radius: 6px;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    overflow: hidden;

    &.clickable {
      cursor: zoom-in;
    }

    .preview-img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
  }

  /* --- ИНФОРМАЦИЯ О ФАЙЛЕ --- */
  .file-info {
    display: flex;
    flex-direction: column;
    min-width: 0;
    flex: 1;

    .file-name {
      font-size: 0.85rem;
      color: #eee;
      font-weight: 500;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .file-meta {
      font-size: 0.7rem;
      color: #777;
    }
  }

  /* --- КНОПКИ ДЕЙСТВИЙ --- */
  .actions-group {
    display: flex;
    align-items: center;
    gap: 4px;
    opacity: 0;
    transform: translateX(10px);
    transition: all 0.2s ease;

    .action-btn {
      background: transparent;
      border: none;
      color: #888;
      cursor: pointer;
      padding: 6px;
      border-radius: 6px;
      display: flex;
      transition: all 0.2s;

      &:hover {
        background: #383838;
        color: #fff;
      }

      &.delete:hover {
        background: rgba(255, 107, 107, 0.15);
        color: #ff6b6b;
      }
    }

    /* Обертка для удаления и бейджа */
    .delete-wrapper {
      position: relative;
      display: flex;
      align-items: center;

      .confirm-badge {
        position: absolute;
        right: 100%;
        margin-right: 8px;
        background: #ff6b6b;
        color: white;
        font-size: 0.7rem;
        padding: 2px 6px;
        border-radius: 4px;
        white-space: nowrap;
        pointer-events: none;
      }
    }
  }
}
</style>