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
  padding: 8px 14px;
  background: #222;
  border-top: 1px solid #333;
}

.edit-actions {
  display: flex;
  gap: 8px;
}
</style>