<script setup lang="ts">
import { ref, onMounted, nextTick, watch } from 'vue';

// Заменяем initialText на стандартный modelValue
const props = defineProps<{ modelValue: string }>();
const emit = defineEmits(['update:modelValue', 'save', 'saveRegenerate', 'cancel']);

const text = ref(props.modelValue);
const textareaRef = ref<HTMLTextAreaElement | null>(null);

// Синхронизируем текст с родителем при каждом нажатии клавиши
watch(text, (val) => {
  emit('update:modelValue', val);
});

const adjustHeight = () => {
  if (!textareaRef.value) return;
  textareaRef.value.style.height = 'auto';
  textareaRef.value.style.height = Math.min(textareaRef.value.scrollHeight, window.innerHeight * 0.7) + 'px';
};

onMounted(async () => {
  await nextTick();
  adjustHeight();
  textareaRef.value?.focus();
});

const onKeydown = (e: KeyboardEvent) => {
  if (e.key === 'Escape'){
    e.stopPropagation();
    emit('cancel');
  }

  if (e.key === 'Enter') {
    if (e.altKey) {
      e.preventDefault();
      e.stopPropagation();
      emit('save'); // Теперь текст передавать не нужно, он уже в родителе
    } else if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      e.stopPropagation();
      emit('saveRegenerate');
    }
  }
};
</script>

<template>
  <div class="edit-container">
    <textarea
        ref="textareaRef"
        v-model="text"
        class="edit-textarea"
        @input="adjustHeight"
        @keydown="onKeydown"
    ></textarea>
    <div class="edit-hint">
      <span class="key-label">Alt + Enter</span> save |
      <span class="key-label">Ctrl + Enter</span> save & run
    </div>
  </div>
</template>

<style scoped>
/* Стили остаются без изменений */
.edit-container { display: flex; flex-direction: column; gap: 8px; margin-top: 8px; }
.edit-textarea {
  width: 100%;
  min-height: 100px;
  background: #1a1a1a;
  border: 1px solid #444;
  color: #fff;
  padding: 14px;
  border-radius: 12px;
  font-family: 'Fira Code', monospace;
  font-size: 1rem;
  line-height: 1.6;
  outline: none;
  resize: none;
  overflow-y: auto;
  transition: border-color 0.2s;
}
.edit-textarea:focus { border-color: var(--accent-color); box-shadow: 0 0 0 3px rgba(var(--accent-rgb), 0.1); }
.edit-hint { font-size: 0.7rem; color: #555; text-align: right; }
.key-label { color: #888; font-weight: 600; }
</style>