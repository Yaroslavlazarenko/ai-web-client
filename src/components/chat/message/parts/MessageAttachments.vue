<!-- src/components/chat/message/parts/MessageAttachments.vue -->
<script setup lang="ts">
import type { Attachment } from '../../../../types/chat';
import FilePreview from '../../../shared/FilePreview.vue';

defineProps<{
  messageId: string;
  attachments: Attachment[];
}>();

const emit = defineEmits(['view', 'edit', 'remove']);
</script>

<template>
  <div v-if="attachments.length > 0" class="attachments-list">
    <FilePreview
        v-for="file in attachments"
        :key="file.id"
        :file="file"
        mode="message"
        @view="f => emit('view', f)"
        @edit="f => emit('edit', f)"
        @remove="id => emit('remove', id)"
    />
  </div>
</template>

<style scoped lang="scss">
.attachments-list { display: flex; flex-direction: column; gap: 8px; margin-top: 14px; }
</style>