<!-- src/components/modals/FileEditorModal.vue -->
<script setup lang="ts">
import { ref, watch, onUnmounted, computed } from 'vue';
import BaseModal from '../ui/BaseModal.vue';
import BaseButton from '../ui/BaseButton.vue';

import TextEditor from './file-editor/TextEditor.vue';
import TableEditor from './file-editor/TableEditor.vue';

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

const localContent = ref('');
const isCopied = ref(false);

const isTableMode = computed(() => {
  const name = props.title.toLowerCase();
  return name.endsWith('.csv') || name.endsWith('.xlsx');
});

const isExcel = computed(() => props.title.toLowerCase().endsWith('.xlsx'));

watch(() => props.isOpen, (open) => {
  if (open) {
    localContent.value = props.modelValue;
    document.body.classList.add('file-editor-active');
  } else {
    document.body.classList.remove('file-editor-active');
  }
}, { immediate: true });

onUnmounted(() => {
  document.body.classList.remove('file-editor-active');
});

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

const handleCopy = async () => {
  try {
    await navigator.clipboard.writeText(localContent.value);
    isCopied.value = true;
    setTimeout(() => { isCopied.value = false; }, 2000);
  } catch (err) {
    console.error('Failed to copy: ', err);
  }
};
</script>

<template>
  <BaseModal :is-open="isOpen" :max-width="isTableMode ? '95vw' : '1000px'" @close="$emit('close')">

    <!-- ШАПКА -->
    <template #header>
      <div class="title-group">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="icon-accent">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>
        </svg>
        <h3>Editing: {{ title }}</h3>
      </div>

      <div class="header-actions">
        <BaseButton class="copy-btn-modal" :class="{ 'copied': isCopied }" @click="handleCopy">
          <svg v-if="!isCopied" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
          </svg>
          <span v-else>Copied!</span>
        </BaseButton>

        <div class="separator"></div>

        <BaseButton class="save-btn" @click="handleSave">Save</BaseButton>
        <BaseButton class="close-btn" @click="$emit('close')" title="Esc">✕</BaseButton>
      </div>
    </template>

    <!-- ТЕЛО (Динамическое) -->
    <template #default>
      <TableEditor
          v-if="isTableMode"
          v-model="localContent"
          :is-excel="isExcel"
      />
      <TextEditor
          v-else
          v-model="localContent"
          @save="handleSave"
          @save-regenerate="handleSaveRegenerate"
      />
    </template>

  </BaseModal>
</template>

<!-- ГЛОБАЛЬНЫЕ СТИЛИ ДЛЯ МОДАЛКИ FULL-BLEED -->
<style lang="scss">
body.file-editor-active {
  .modal-content {
    height: 90vh !important;
    max-height: 90vh !important;
    display: flex !important; flex-direction: column !important; border-radius: 16px !important; box-shadow: 0 30px 60px rgba(0, 0, 0, 0.5) !important; padding: 0 !important; background: #1e1e1e !important; overflow: hidden; }
  .modal-header { padding: 16px 20px !important; background: #252525 !important; border-bottom: 1px solid #333 !important; flex-shrink: 0 !important; }
  .modal-body { flex: 1 1 auto !important; display: flex !important; flex-direction: column !important; background: #171717 !important; padding: 0 !important; min-height: 0 !important; }
}
</style>

<style scoped lang="scss">
.title-group { display: flex; align-items: center; gap: 12px; .icon-accent { color: var(--accent-color); } h3 { margin: 0; font-size: 1rem; color: #fff; font-weight: 600; } }
.header-actions {
  display: flex; align-items: center; gap: 12px;
  .base-button.copy-btn-modal { background: transparent !important; border: 1px solid #333 !important; color: #888 !important; padding: 6px 12px !important; border-radius: 6px !important; display: flex !important; align-items: center !important; gap: 6px !important; font-size: 0.8rem !important; transition: all 0.2s !important; &:hover { background: #2a2a2a !important; color: #fff !important; border-color: #555 !important; } &.copied { color: #4caf50 !important; border-color: #4caf50 !important; } }
  .separator { width: 1px; height: 24px; background: #333; margin: 0 4px; }
  .base-button.save-btn { background: var(--accent-color) !important; color: #fff !important; border: none !important; padding: 6px 14px !important; border-radius: 6px !important; font-weight: 600 !important; font-size: 0.85rem !important; }
  .base-button.close-btn { background: transparent !important; border: none !important; color: #666 !important; font-size: 1.2rem !important; padding: 0 4px !important; width: auto !important; height: auto !important; &:hover { color: #fff !important; } }
}
</style>