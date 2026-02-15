<script setup lang="ts">
import { ref, watch } from 'vue';

const props = defineProps<{
  modelValue: string;
  title: string;
  isOpen: boolean;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void;
  (e: 'close'): void;
  (e: 'save'): void;
}>();

const localContent = ref(props.modelValue);

// Синхронизируем локальный текст при открытии
watch(() => props.isOpen, (open) => {
  if (open) localContent.value = props.modelValue;
});

const handleSave = () => {
  emit('update:modelValue', localContent.value);
  emit('save');
  emit('close');
};
</script>

<template>
  <Teleport to="body">
    <Transition name="fade">
      <div v-if="isOpen" class="modal-overlay" @click="$emit('close')">
        <div class="modal-content" @click.stop>
          <header class="modal-header">
            <div class="title-group">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="icon-blue">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>
              </svg>
              <h3>Editing: {{ title }}</h3>
            </div>
            <div class="header-actions">
              <button class="save-btn" @click="handleSave">Save Changes</button>
              <button class="close-btn" @click="$emit('close')">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
              </button>
            </div>
          </header>

          <div class="modal-body">
            <textarea
                v-model="localContent"
                class="file-textarea"
                placeholder="File content..."
                spellcheck="false"
            ></textarea>
          </div>

          <footer class="modal-footer">
            <span class="char-count">{{ localContent.length }} characters</span>
            <p class="hint">Changes will be applied to the attachment in this message.</p>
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

.icon-blue { color: #4facfe; }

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
  background: #4facfe;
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
  padding: 12px 20px;
  background: #252525;
  border-top: 1px solid #333;
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.char-count { color: #555; font-size: 0.8rem; }
.hint { color: #444; font-size: 0.75rem; margin: 0; }

.fade-enter-active, .fade-leave-active { transition: opacity 0.2s; }
.fade-enter-from, .fade-leave-to { opacity: 0; }
</style>