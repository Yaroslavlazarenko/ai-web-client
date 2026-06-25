<!-- src/components/ui/BaseTextarea.vue -->
<script setup lang="ts">
/**
 * BaseTextarea — multi-line text field with optional label and hint.
 * When `autoResize` is enabled, the field grows to fit its content (capped via
 * CSS max-height). Use with `v-model`.
 */
import { ref, watch, nextTick, onMounted } from 'vue';

const props = withDefaults(defineProps<{
  modelValue: string; // Field value (v-model)
  placeholder?: string; // Placeholder shown when empty
  label?: string; // Optional label above the field
  hint?: string; // Helper text shown below the field
  rows?: number; // Initial visible rows (defaults to 3)
  autoResize?: boolean; // Feature: automatically grow to fit the content
}>(), {
  rows: 3,
  autoResize: false
});

// Emitted with the new string value on every input event
const emit = defineEmits(['update:modelValue']);
const textareaRef = ref<HTMLTextAreaElement | null>(null);

// Recompute the element height from its scroll height (only when auto-resizing)
const adjustHeight = () => {
  if (!props.autoResize || !textareaRef.value) return;
  textareaRef.value.style.height = 'auto';
  textareaRef.value.style.height = `${textareaRef.value.scrollHeight}px`;
};

// Re-fit on value changes (after DOM update) when auto-resize is on
watch(() => props.modelValue, () => {
  if (props.autoResize) nextTick(adjustHeight);
});

// Fit to initial content on mount when auto-resize is on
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

  /* CHANGED: Removed display: flex so it doesn't break resize and height calculation */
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
  /* CHANGED: Removed flex: 1, added block display */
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

  /* CHANGED: Cap the height (max 40% of the screen height),
     so the field never covers the whole menu on a phone */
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