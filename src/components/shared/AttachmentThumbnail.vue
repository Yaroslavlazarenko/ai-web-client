<!-- src/components/shared/AttachmentThumbnail.vue -->
<script setup lang="ts">
/**
 * AttachmentThumbnail — small preview of an image attachment. Keeps the full-size picture
 * out of the page (see utils/imageThumbnail.ts); size and shape come from the parent's class.
 */
import { shallowRef, watch } from 'vue';
import type { Attachment } from '../../types/chat';
import { getThumbnail } from '../../utils/imageThumbnail';

const props = defineProps<{ file: Attachment }>();

const src = shallowRef<string | undefined>();
watch(() => [props.file.id, props.file.content, props.file.originalContent, props.file.url], async () => {
  const { file } = props;
  if (!file.content && !file.originalContent) {
    src.value = file.url; // generated or linked picture without a local copy
    return;
  }
  const thumbnail = await getThumbnail(file);
  if (file === props.file) src.value = thumbnail;
}, { immediate: true });
</script>

<template>
  <img :src="src" alt="preview" decoding="async" />
</template>
