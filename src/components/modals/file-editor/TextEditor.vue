<!-- src/components/modals/file-editor/TextEditor.vue -->
<script setup lang="ts">
/**
 * TextEditor — plain text/code editing surface used by FileEditorModal. A focused
 * textarea bound to v-model, with keyboard shortcuts: Alt+Enter saves, Ctrl/Cmd+Enter
 * saves & regenerates (blocked while the model is generating).
 */
import { ref, watch, onMounted, nextTick } from 'vue';
import { useChatStore } from '../../../stores/chat';

const props = defineProps<{
  modelValue: string; // Current text content being edited.
}>();
const emit = defineEmits([
  'update:modelValue', // Emits content on each keystroke.
  'save',              // Request a plain save (Alt+Enter).
  'save-regenerate',   // Request save + regenerate the response (Ctrl/Cmd+Enter).
]);

const chat = useChatStore();
const localContent = ref(props.modelValue);
const textareaRef = ref<HTMLTextAreaElement | null>(null);

watch(() => props.modelValue, (newVal) => { localContent.value = newVal; });

// Handle save shortcuts: Alt+Enter = save, Ctrl/Cmd+Enter = save & regenerate.
const onKeydown = (e: KeyboardEvent) => {
  if (e.key === 'Enter') {
    if (e.altKey) {
      e.preventDefault(); e.stopPropagation();
      emit('update:modelValue', localContent.value);
      emit('save');
    } else if (e.ctrlKey || e.metaKey) {
      e.preventDefault(); e.stopPropagation();
      // Block regeneration while the model is responding
      if (!chat.isGenerating) {
        emit('update:modelValue', localContent.value);
        emit('save-regenerate');
      }
    }
  }
};

onMounted(async () => {
  await nextTick();
  textareaRef.value?.focus();
});
</script>

<template>
  <div class="editor-wrapper">
    <textarea
        ref="textareaRef"
        v-model="localContent"
        class="file-textarea"
        placeholder="File content..."
        spellcheck="false"
        @input="emit('update:modelValue', localContent)"
        @keydown="onKeydown"
    ></textarea>

    <div class="footer-bar">
      <div class="footer-left"><span class="char-count">{{ localContent.length }} chars</span></div>
      <div class="footer-right">
        <p class="hint">
          <span class="key">Alt</span>+<span class="key">Enter</span> save |
          <!-- During generation, show the disabled hint state -->
          <span :style="{ opacity: chat.isGenerating ? 0.3 : 1 }">
            <span class="key">Ctrl</span>+<span class="key">Enter</span> save & run
          </span>
        </p>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.editor-wrapper { display: flex; flex-direction: column; flex: 1; height: 100%; width: 100%; }
.file-textarea { flex: 1; background: transparent; border: none; color: var(--color-text-primary); padding: 1.5rem; font-family: 'Fira Code', monospace; font-size: 0.95rem; line-height: 1.6; resize: none; outline: none; &::-webkit-scrollbar { width: 0.5rem; } &::-webkit-scrollbar-thumb { background: var(--color-border); border-radius: var(--radius-lg); } }
.footer-bar { display: flex; justify-content: space-between; align-items: center; padding: 0.625rem 1.25rem; background: var(--color-input); border-top: 0.0625rem solid var(--color-border); flex-shrink: 0; }
.char-count { color: var(--color-text-muted); font-size: 0.75rem; }
.hint { 
  color: var(--color-text-muted); font-size: 0.75rem; margin: 0; 
  .key { background: var(--color-background-soft); padding: 0.0625rem 0.25rem; border-radius: var(--radius-sm); border: 0.0625rem solid rgba(var(--accent-rgb), 0.1); font-weight: 600; }
  
  @media (max-width: 48rem) {
    display: none;
  }
}
</style>