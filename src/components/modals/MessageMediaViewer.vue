<script setup lang="ts">
import type { Attachment } from '../../types/chat';
import { ref, watch, onUnmounted } from 'vue';

const props = defineProps<{
  viewingFile: Attachment | null;
  fullScreenImage: Attachment | null;
}>();

const emit = defineEmits(['closeFile', 'closeImage']);
const fileCopied = ref(false);

const copyFileContent = async (content: string) => {
  try {
    await navigator.clipboard.writeText(content);
    fileCopied.value = true;
    setTimeout(() => {
      fileCopied.value = false;
    }, 2000);
  } catch (err) {
    console.error('Failed to copy file content:', err);
  }
};

// --- ПЕРЕХВАТЧИК КЛАВИШИ ESCAPE ---
const handleKeydown = (e: KeyboardEvent) => {
  if (e.key === 'Escape') {
    if (props.fullScreenImage) {
      e.preventDefault();
      e.stopPropagation(); // Блокируем передачу события в App.vue
      emit('closeImage');
    } else if (props.viewingFile) {
      e.preventDefault();
      e.stopPropagation(); // Блокируем передачу события в App.vue
      emit('closeFile');
    }
  }
};

watch(() => props.viewingFile || props.fullScreenImage, (isOpen) => {
  if (isOpen) {
    window.addEventListener('keydown', handleKeydown, { capture: true });
  } else {
    window.removeEventListener('keydown', handleKeydown, { capture: true });
  }
});

onUnmounted(() => {
  window.removeEventListener('keydown', handleKeydown, { capture: true });
});
</script>

<template>
  <!-- 1. МОДАЛКА ПРОСМОТРА ТЕКСТОВЫХ ФАЙЛОВ -->
  <Teleport to="body">
    <Transition name="fade">
      <div v-if="viewingFile" class="file-modal-overlay" @click="emit('closeFile')">
        <div class="file-modal-content" @click.stop>

          <header class="modal-header">
            <div class="header-left">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="file-icon">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>
              </svg>
              <h3>{{ viewingFile.name }}</h3>
            </div>

            <div class="modal-actions">
              <button
                  class="copy-file-btn"
                  :class="{ 'copied': fileCopied }"
                  @click="copyFileContent(viewingFile.content)"
              >
                <template v-if="!fileCopied">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
                    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
                  </svg>
                  <span>Copy</span>
                </template>
                <span v-else>Copied!</span>
              </button>

              <button class="close-btn" @click="emit('closeFile')" title="Close">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <line x1="18" y1="6" x2="6" y2="18"></line>
                  <line x1="6" y1="6" x2="18" y2="18"></line>
                </svg>
              </button>
            </div>
          </header>

          <div class="modal-body" :class="{ 'no-padding': viewingFile.type === 'pdf' }">
            <iframe
                v-if="viewingFile.type === 'pdf'"
                :src="`data:application/pdf;base64,${viewingFile.content}`"
                width="100%" height="100%"
                style="border: none; background: #fff;">
            </iframe>
            <pre v-else><code>{{ viewingFile.content }}</code></pre>
          </div>

        </div>
      </div>
    </Transition>
  </Teleport>

  <!-- 2. ЛАЙТБОКС ДЛЯ ПОЛНОЭКРАННЫХ ИЗОБРАЖЕНИЙ -->
  <Teleport to="body">
    <Transition name="fade">
      <div v-if="fullScreenImage" class="image-lightbox" @click="emit('closeImage')">
        <button class="lightbox-close" @click="emit('closeImage')">✕</button>
        <img
            :src="`data:${fullScreenImage.mimeType || 'image/jpeg'};base64,${fullScreenImage.content}`"
            :alt="fullScreenImage.name"
            @click.stop
        />
        <div class="lightbox-caption">{{ fullScreenImage.name }}</div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.file-modal-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.85);
  backdrop-filter: blur(8px);
  z-index: 99999;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 40px;
}

.file-modal-content {
  background: #1e1e1e;
  width: 100%;
  max-width: 1000px;
  max-height: 85vh;
  border-radius: 20px;
  border: 1px solid #333;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  box-shadow: 0 30px 60px rgba(0, 0, 0, 0.6);
}

.modal-header {
  padding: 16px 24px;
  background: #252525;
  border-bottom: 1px solid #333;
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-shrink: 0;
}

.header-left {
  display: flex;
  align-items: center;
  gap: 12px;
}

.file-icon { color: var(--accent-color); }

.modal-header h3 {
  margin: 0;
  font-size: 1rem;
  color: #fff;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 400px;
}

.modal-actions {
  display: flex;
  align-items: center;
  gap: 12px;
}

.copy-file-btn {
  background: transparent;
  border: 1px solid #444;
  color: #ccc;
  border-radius: 6px;
  padding: 6px 14px;
  font-size: 0.8rem;
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 8px;
  transition: all 0.2s;
}

.copy-file-btn:hover {
  background: #333;
  color: #fff;
  border-color: #666;
}

.copy-file-btn.copied {
  border-color: #4caf50;
  color: #4caf50;
  background: rgba(76, 175, 80, 0.1);
}

.close-btn {
  background: transparent;
  border: none;
  color: #666;
  cursor: pointer;
  display: flex;
  padding: 4px;
  transition: color 0.2s;
}

.close-btn:hover { color: #fff; }

.modal-body {
  padding: 32px;
  overflow-y: auto;
  background: #171717;
  flex: 1;
}

.modal-body.no-padding {
  padding: 0 !important;
  overflow: hidden;
  /* Задаем жесткую высоту, чтобы iframe знал, от чего считать 100% */
  min-height: 90vh;
  display: flex;
  flex-direction: column;
}

.modal-body.no-padding iframe {
  flex: 1;
  width: 100%;
  height: 100%;
  border: none;
}

.modal-body pre {
  margin: 0;
  color: #d1d1d1;
  font-family: 'Fira Code', 'Cascadia Code', monospace;
  font-size: 0.95rem;
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-all;
}

.modal-body::-webkit-scrollbar { width: 8px; }
.modal-body::-webkit-scrollbar-thumb { background: #333; border-radius: 10px; }

.image-lightbox {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.95);
  z-index: 100000;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 40px;
}

.image-lightbox img {
  max-width: 95vw;
  max-height: 85vh;
  object-fit: contain;
  border-radius: 4px;
  box-shadow: 0 0 40px rgba(0, 0, 0, 0.5);
}

.lightbox-close {
  position: absolute;
  top: 20px;
  right: 20px;
  background: none;
  border: none;
  color: white;
  font-size: 40px;
  cursor: pointer;
  opacity: 0.5;
  transition: opacity 0.2s;
  line-height: 1;
}

.lightbox-close:hover { opacity: 1; }

.lightbox-caption {
  margin-top: 20px;
  color: #888;
  font-size: 0.9rem;
}

.fade-enter-active, .fade-leave-active {
  transition: opacity 0.25s ease;
}

.fade-enter-from, .fade-leave-to {
  opacity: 0;
}
</style>