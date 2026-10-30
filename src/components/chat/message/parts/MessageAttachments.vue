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

const getAudioSrc = (file: Attachment) => {
  if (file.url) return file.url;
  if (file.gcsUri) return file.gcsUri;
  if (file.content) {
    const mime = file.mimeType || 'audio/wav';
    return `data:${mime};base64,${file.content}`;
  }
  return '';
};
</script>

<template>
  <div v-if="attachments.length > 0" class="attachments-list">
    <div
        v-for="file in attachments"
        :key="file.id"
        class="attachment-item"
    >
      <FilePreview
          :file="file"
          mode="message"
      />
      <!-- Inline Audio Player for audio attachments -->
      <div v-if="(file.mimeType && file.mimeType.startsWith('audio/')) || file.name.endsWith('.wav') || file.name.endsWith('.mp3')" class="inline-audio-box">
        <audio controls :src="getAudioSrc(file)" class="inline-audio-player"></audio>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.attachments-list { display: flex; flex-direction: column; gap: 0.5rem; margin-top: 0.875rem; }
.attachment-item { display: flex; flex-direction: column; gap: 0.375rem; }
.inline-audio-box {
  padding: 0.25rem 0.5rem;
  background: var(--color-background-soft, rgba(255, 255, 255, 0.05));
  border-radius: 0.5rem;
  border: 1px solid var(--color-border, rgba(255, 255, 255, 0.1));
}
.inline-audio-player {
  width: 100%;
  height: 2.25rem;
  outline: none;
}
</style>