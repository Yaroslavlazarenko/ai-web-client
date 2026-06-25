<!-- src/components/chat/message/parts/MessageSources.vue -->
<script setup lang="ts">
/**
 * MessageSources — renders grounding/web sources for a model message as clickable
 * pills that open the source URL in a new tab. Hidden when print/exporting.
 */
import type { Source } from '../../../../types/chat';
import { Globe, ExternalLink } from 'lucide-vue-next';

defineProps<{ sources: Source[] }>(); // Grounding sources ({ title, uri }); the row hides itself when empty
</script>

<template>
  <div v-if="sources.length > 0" class="sources-container">
    <a
        v-for="(source, idx) in sources" :key="idx"
        :href="source.uri" target="_blank" rel="noopener noreferrer"
        class="source-pill"
    >
      <Globe :size="12" />
      <span class="source-title">{{ source.title }}</span>
      <ExternalLink :size="12" />
    </a>
  </div>
</template>

<style scoped lang="scss">
.sources-container { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-top: 0.75rem; padding-top: 0.75rem; border-top: 0.0625rem dashed var(--color-background-soft); }
@media print { .sources-container { display: none !important; } }

.source-pill {
  display: flex; align-items: center; gap: 0.375rem; padding: 0.25rem 0.625rem; background: var(--color-background-mute); border: 0.0625rem solid rgba(var(--accent-rgb), 0.1);
  border-radius: 1.25rem; text-decoration: none; color: var(--color-text-secondary); font-size: 0.75rem; font-weight: 500; transition: all var(--transition-normal) ease;
  &:hover { background: rgba(var(--accent-rgb), 0.1); border-color: var(--accent-color); color: var(--accent-color); transform: translateY(-0.0625rem); }
  .source-title { max-width: 11.25rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
}
</style>