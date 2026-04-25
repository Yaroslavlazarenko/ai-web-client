<!-- src/components/chat/message/parts/MessageEditToolbar.vue -->
<script setup lang="ts">
import BaseButton from '../../../ui/BaseButton.vue';
import { Paperclip } from 'lucide-vue-next';

defineProps<{
  isGenerating?: boolean;
  isNotes?: boolean; // <--- ДОБАВЛЕНО
}>();

const emit = defineEmits(['attach', 'cancel', 'save', 'saveRegenerate']);
</script>

<template>
  <div class="edit-toolbar">
    <BaseButton variant="ghost" size="icon" @click="emit('attach')" title="Attach file or image">
      <Paperclip :size="18" />
    </BaseButton>

    <div class="edit-actions">
      <BaseButton variant="ghost" size="sm" @click="emit('cancel')">Cancel</BaseButton>
      <BaseButton variant="secondary" size="sm" @click="emit('save')" :title="isNotes ? 'Ctrl + Enter' : 'Alt + Enter'">Save</BaseButton>
      <BaseButton
          v-if="!isNotes"
          variant="primary"
          size="sm"
          :disabled="isGenerating"
          @click="emit('saveRegenerate')"
          title="Ctrl + Enter"
      >
        Save & Run
      </BaseButton>
    </div>
  </div>
</template>

<style scoped lang="scss">
.edit-toolbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 0.5rem 0.875rem;
  background: var(--color-background-soft);
  border-top: 0.0625rem solid var(--color-border);
  position: sticky;
  bottom: 7.1875rem;
  z-index: var(--z-header);
  border-bottom-left-radius: 0.6875rem;
  border-bottom-right-radius: 0.6875rem;
  box-shadow: 0 -0.3125rem 0.9375rem rgba(0,0,0,0.15);
}

.edit-actions {
  display: flex;
  gap: 0.5rem;
}
</style>