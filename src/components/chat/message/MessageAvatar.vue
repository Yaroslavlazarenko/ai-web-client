<!-- src/components/chat/message/MessageAvatar.vue -->
<script setup lang="ts">
import { User, Sparkles, TriangleAlert } from 'lucide-vue-next';

defineProps<{ role: 'user' | 'model' | 'error' }>();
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
  width: 32px;
  height: 32px;
  border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  position: sticky;
  top: 10px;
  background: #333;
  color: #aaa;

  &.user {
    background: var(--accent-color);
    color: white;
  }

  &.model {
    background: #2f2f2f;
    color: var(--accent-color);
    border: 1px solid #444;
  }

  &.error {
    background: rgba(255, 107, 107, 0.1);
    color: #ff6b6b;
    border: 1px solid rgba(255, 107, 107, 0.3);
  }
}
</style>