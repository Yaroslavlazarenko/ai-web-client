<!-- src/components/shared/McpToolIcon.vue -->
<script setup lang="ts">
/**
 * McpToolIcon — renders an attached custom image icon for an MCP server or tool
 * with automatic fallback to a clean vector icon if unset or unreachable.
 */
import { ref, watch } from 'vue';
import { Server, Wrench } from 'lucide-vue-next';

const props = withDefaults(defineProps<{
  src?: string;
  alt?: string;
  size?: number;
  fallback?: 'wrench' | 'server';
  rounded?: boolean;
  boxed?: boolean;
}>(), {
  size: 20,
  fallback: 'wrench',
  rounded: true,
  boxed: true,
});

const hasError = ref(false);

watch(() => props.src, () => {
  hasError.value = false;
});
</script>

<template>
  <span
    class="mcp-tool-icon"
    :class="{ 'is-rounded': rounded, 'is-boxed': boxed, 'has-image': Boolean(src && !hasError) }"
    :style="{ width: `${size}px`, height: `${size}px` }"
  >
    <img
      v-if="src && !hasError"
      :src="src"
      :alt="alt || 'MCP Icon'"
      class="mcp-tool-icon-img"
      draggable="false"
      @error="hasError = true"
    />
    <Server v-else-if="fallback === 'server'" :size="Math.max(12, Math.round(size * 0.68))" class="mcp-tool-icon-fallback" />
    <Wrench v-else :size="Math.max(11, Math.round(size * 0.62))" class="mcp-tool-icon-fallback" />
  </span>
</template>

<style scoped lang="scss">
.mcp-tool-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  overflow: hidden;
  background: transparent;
  border: none;
  color: var(--color-text-secondary);
  box-sizing: border-box;
  user-select: none;

  &.is-rounded {
    border-radius: 0.3125rem;
  }

  &.is-boxed {
    background: color-mix(in srgb, var(--color-background-mute) 85%, transparent);
    border: 1px solid var(--color-border);

    &.has-image {
      background: var(--color-card);
    }
  }
}

.mcp-tool-icon-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.mcp-tool-icon-fallback {
  display: block;
  flex-shrink: 0;
}
</style>
