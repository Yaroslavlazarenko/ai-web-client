<script setup lang="ts">
import { ref, watch, onUnmounted, nextTick } from 'vue';

const props = defineProps<{
  modelValue: string;
  title: string;
  isOpen: boolean;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void;
  (e: 'close'): void;
  (e: 'save'): void;
  (e: 'save-regenerate'): void;
}>();

const localContent = ref(props.modelValue);
const textareaRef = ref<HTMLTextAreaElement | null>(null);

/**
 * Логика сохранения
 */
const handleSave = () => {
  emit('update:modelValue', localContent.value);
  emit('save');
  emit('close');
};

const handleSaveRegenerate = () => {
  emit('update:modelValue', localContent.value);
  emit('save-regenerate');
  emit('close');
};

/**
 * ГЛОБАЛЬНЫЙ обработчик клавиш
 */
const onGlobalKeydown = (e: KeyboardEvent) => {
  if (!props.isOpen) return;

  if (e.key === 'Enter') {
    if (e.altKey) {
      // Alt + Enter -> Сохранить
      e.preventDefault();
      handleSave();
    } else if (e.ctrlKey || e.metaKey) {
      // Ctrl + Enter -> Сохранить и запустить
      e.preventDefault();
      handleSaveRegenerate();
    }
  } else if (e.key === 'Escape') {
    // Esc -> Закрыть
    e.preventDefault();
    emit('close');
  }
};

const isCopied = ref(false); // Состояние для визуального подтверждения

const handleCopy = async () => {
  try {
    await navigator.clipboard.writeText(localContent.value);
    isCopied.value = true;

    // Возвращаем иконку через 2 секунды
    setTimeout(() => {
      isCopied.value = false;
    }, 2000);
  } catch (err) {
    console.error('Failed to copy: ', err);
  }
};

/**
 * Управление слушателем событий
 */
watch(() => props.isOpen, async (open) => {
  if (open) {
    localContent.value = props.modelValue;
    // Добавляем слушатель на всё окно
    window.addEventListener('keydown', onGlobalKeydown);

    // Автофокус для удобства ввода
    await nextTick();
    textareaRef.value?.focus();
  } else {
    // Удаляем слушатель, когда модалка закрыта
    window.removeEventListener('keydown', onGlobalKeydown);
  }
}, { immediate: true });

// Чистим память при уничтожении компонента
onUnmounted(() => {
  window.removeEventListener('keydown', onGlobalKeydown);
});
</script>

<template>
  <Teleport to="body">
    <Transition name="fade">
      <div v-if="isOpen" class="modal-overlay" @click="$emit('close')">
        <div class="modal-content" @click.stop>

          <header class="modal-header">
            <div class="title-group">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="icon-accent">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>
              </svg>
              <h3>Editing: {{ title }}</h3>
            </div>

            <div class="header-actions">

              <!-- КНОПКА КОПИРОВАНИЯ -->
              <button
                  class="copy-btn-modal"
                  :class="{ 'copied': isCopied }"
                  @click="handleCopy"
                  :title="isCopied ? 'Copied!' : 'Copy content'"
              >
                <svg v-if="!isCopied" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
                  <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
                </svg>
                <svg v-else width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <polyline points="20 6 9 17 4 12"></polyline>
                </svg>
                <span class="btn-text">{{ isCopied ? 'Copied' : 'Copy' }}</span>
              </button>

              <div class="separator"></div> <!-- Разделитель для красоты -->

              <button class="save-btn" @click="handleSave" title="Alt + Enter">
                Save
              </button>

              <button class="close-btn" @click="$emit('close')" title="Esc">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
                </svg>
              </button>
            </div>
          </header>

          <div class="modal-body">
            <textarea
                ref="textareaRef"
                v-model="localContent"
                class="file-textarea"
                placeholder="File content..."
                spellcheck="false"
            ></textarea>
          </div>

          <footer class="modal-footer">
            <div class="footer-left">
              <span class="char-count">{{ localContent.length }} characters</span>
            </div>
            <div class="footer-right">
              <p class="hint">
                <span class="key">Alt</span>+<span class="key">Enter</span> save |
                <span class="key">Ctrl</span>+<span class="key">Enter</span> save & run
              </p>
            </div>
          </footer>

        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.modal-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.8);
  backdrop-filter: blur(8px);
  z-index: 10000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
}

.separator {
  width: 1px;
  height: 24px;
  background: #333;
  margin: 0 4px;
}

/* Кнопка копирования */
.copy-btn-modal {
  background: transparent;
  border: 1px solid #333;
  color: #888;
  padding: 6px 12px;
  border-radius: 6px;
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 0.8rem;
  transition: all 0.2s;
}

.copy-btn-modal:hover {
  background: #2a2a2a;
  color: #fff;
  border-color: #555;
}

.copy-btn-modal.copied {
  border-color: #4caf50;
  color: #4caf50;
  background: rgba(76, 175, 80, 0.1);
}

.btn-text {
  font-weight: 500;
}

/* Адаптив: на мобильных скрываем текст "Copy", оставляем только иконку */
@media (max-width: 600px) {
  .btn-text {
    display: none;
  }
  .copy-btn-modal {
    padding: 8px;
  }
}

.modal-content {
  background: #1e1e1e;
  width: 100%;
  max-width: 900px;
  height: 80vh;
  border-radius: 16px;
  border: 1px solid #333;
  display: flex;
  flex-direction: column;
  box-shadow: 0 30px 60px rgba(0,0,0,0.5);
  overflow: hidden;
}

.modal-header {
  padding: 16px 20px;
  background: #252525;
  border-bottom: 1px solid #333;
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.title-group {
  display: flex;
  align-items: center;
  gap: 12px;
}

.icon-accent { color: var(--accent-color); }

.modal-header h3 {
  margin: 0;
  font-size: 1rem;
  color: #fff;
  font-weight: 600;
}

.header-actions {
  display: flex;
  align-items: center;
  gap: 12px;
}

.save-btn {
  background: var(--accent-color);
  color: #fff;
  border: none;
  padding: 6px 14px;
  border-radius: 6px;
  font-weight: 600;
  font-size: 0.85rem;
  cursor: pointer;
  transition: opacity 0.2s;
}

.save-btn:hover { opacity: 0.9; }

.close-btn {
  background: transparent;
  border: none;
  color: #666;
  cursor: pointer;
  display: flex;
}

.close-btn:hover { color: #fff; }

.modal-body {
  flex: 1;
  padding: 0;
  background: #171717;
}

.file-textarea {
  width: 100%;
  height: 100%;
  background: transparent;
  border: none;
  color: #d1d1d1;
  padding: 24px;
  font-family: 'Fira Code', 'Consolas', monospace;
  font-size: 0.95rem;
  line-height: 1.6;
  resize: none;
  outline: none;
}

.modal-footer {
  padding: 10px 20px;
  background: #252525;
  border-top: 1px solid #333;
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.char-count { color: #555; font-size: 0.75rem; }

.hint {
  color: #666;
  font-size: 0.75rem;
  margin: 0;
}

.key {
  color: #888;
  background: rgba(255, 255, 255, 0.05);
  padding: 1px 4px;
  border-radius: 4px;
  border: 1px solid rgba(255, 255, 255, 0.1);
  font-weight: 600;
}

.fade-enter-active, .fade-leave-active { transition: opacity 0.2s; }
.fade-enter-from, .fade-leave-to { opacity: 0; }
</style>