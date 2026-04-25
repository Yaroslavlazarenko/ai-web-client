<!-- src/components/ui/BaseTextarea.vue -->
<script setup lang="ts">
import { ref, watch, nextTick, onMounted } from 'vue';

const props = withDefaults(defineProps<{
  modelValue: string;
  placeholder?: string;
  label?: string;
  hint?: string;
  rows?: number;
  autoResize?: boolean; // Фича: автоматически растягиваться по контенту
}>(), {
  rows: 3,
  autoResize: false
});

const emit = defineEmits(['update:modelValue']);
const textareaRef = ref<HTMLTextAreaElement | null>(null);

const adjustHeight = () => {
  if (!props.autoResize || !textareaRef.value) return;
  textareaRef.value.style.height = 'auto';
  textareaRef.value.style.height = `${textareaRef.value.scrollHeight}px`;
};

watch(() => props.modelValue, () => {
  if (props.autoResize) nextTick(adjustHeight);
});

onMounted(() => {
  if (props.autoResize) adjustHeight();
});
</script>

<template>
  <div class="base-textarea-group">
    <label v-if="label" class="base-label">{{ label }}</label>

    <div class="textarea-wrapper">
      <textarea
          ref="textareaRef"
          :value="modelValue"
          :placeholder="placeholder"
          :rows="rows"
          class="base-textarea"
          @input="emit('update:modelValue', ($event.target as HTMLTextAreaElement).value)"
      ></textarea>
    </div>

    <span v-if="hint" class="hint-text">{{ hint }}</span>
  </div>
</template>

<style scoped lang="scss">
.base-textarea-group {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
  width: 100%;
}

.base-label {
  font-size: 0.8rem;
  color: var(--color-text-muted);
  font-weight: 600;
}

.textarea-wrapper {
  background: var(--color-input);
  border: 0.0625rem solid var(--color-border);
  border-radius: var(--radius-lg);
  transition: all var(--transition-normal) ease;

  /* ИЗМЕНЕНО: Убрали display: flex, чтобы не ломать resize и вычисление высоты */
  display: block;
  position: relative;
  box-sizing: border-box;

  &:focus-within {
    border-color: var(--accent-color);
    background: var(--color-background-soft);
    box-shadow: 0 0 0 0.1875rem rgba(var(--accent-rgb), 0.1);
  }
}

.base-textarea {
  /* ИЗМЕНЕНО: Убрали flex: 1, добавили блочное отображение */
  display: block;
  width: 100%;
  box-sizing: border-box;
  background: transparent;
  border: none;
  color: var(--color-text-primary);
  padding: 0.75rem;
  font-size: 0.85rem;
  font-family: inherit;
  line-height: 1.5;
  resize: vertical;
  outline: none;

  /* ИЗМЕНЕНО: Ставим лимит высоты (максимум 40% от высоты экрана),
     чтобы поле никогда не перекрывало всё меню на телефоне */
  max-height: 40vh;

  &::-webkit-scrollbar {
    width: 0.375rem;
  }
  &::-webkit-scrollbar-thumb {
    background: var(--color-border-hover);
    border-radius: var(--radius-lg);
  }
}

.hint-text {
  font-size: 0.7rem;
  color: var(--color-text-muted);
}
</style>