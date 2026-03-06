<script setup lang="ts">
defineProps<{ role: 'user' | 'model' | 'error' }>();
</script>

<template>
  <div class="avatar" :class="role">
    <svg v-if="role === 'user'" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
      <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle>
    </svg>
    <svg v-else-if="role === 'model'" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
      <path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"></path>
    </svg>
    <span v-else>⚠️</span>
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
}
</style>