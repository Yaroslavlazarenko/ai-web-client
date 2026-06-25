<script setup lang="ts">
/**
 * MessageAttachments — lists the attachments belonging to a sent message as FilePreview
 * cards in "message" mode (view/remove). Remove/edit actions flow through the
 * `attachmentContext` provided by the parent ChatMessage.
 */
import type { Attachment } from '../../../../types/chat';
import FilePreview from '../../../shared/FilePreview.vue';

defineProps<{
  messageId: string;          // Owning message id (used by FilePreview's attachment context callbacks)
  attachments: Attachment[];  // Attachments to display; the list hides itself when empty
}>();
</script>

<template>
  <div v-if="attachments.length > 0" class="attachments-list">
    <FilePreview
        v-for="file in attachments"
        :key="file.id"
        :file="file"
        mode="message"
    />
  </div>
</template>


<style scoped lang="scss">
.attachments-list { display: flex; flex-direction: column; gap: 0.5rem; margin-top: 0.875rem; }
</style>