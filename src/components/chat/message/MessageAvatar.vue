<!-- src/components/chat/message/MessageAvatar.vue -->
<script setup lang="ts">
/**
 * MessageAvatar — small role badge shown next to a message: user, model (Gemini),
 * or error, each with its own icon and color styling.
 */
import { User, Sparkles, TriangleAlert } from 'lucide-vue-next';

defineProps<{ role: 'user' | 'model' | 'error' }>(); // Message role, selects the icon and color variant
</script>

<template>
  <div class="avatar" :class="role">
    <User v-if="role === 'user'" :size="18" />
    <Sparkles v-else-if="role === 'model'" :size="18" />
    <TriangleAlert v-else :size="18" />
  </div>
</template>

<style lang="scss" scoped>
.avatar {
  width: 2rem;
  height: 2rem;
  border-radius: 0.5rem;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--color-border);
  color: var(--color-text-secondary);

  &.user {
    background: var(--accent-color);
    color: var(--color-on-accent);
  }

  &.model {
    background: var(--color-input);
    color: var(--accent-color);
    border: 0.0625rem solid var(--color-border);
  }

  &.error {
    background: rgba(var(--accent-rgb), 0.1);
    color: var(--color-error);
    border: 0.0625rem solid var(--color-error);
  }
}

/* See useTopEdge */
[data-at-top] .avatar {
  position: sticky;
  top: 0.625rem;
}
</style>