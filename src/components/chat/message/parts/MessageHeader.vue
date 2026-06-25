<script setup lang="ts">
/**
 * MessageHeader — the row above a message body: the (mobile) avatar, the role name
 * ("You" / "Gemini"), and, for model replies, how long generation took.
 */
import MessageAvatar from '../MessageAvatar.vue';

defineProps<{
  role: 'user' | 'model' | 'error'; // Message role, selects the displayed name and avatar
  generationTime?: number;          // Model reply generation time in ms (shown as seconds)
}>();
</script>

<template>
  <div class="header-row">
    <MessageAvatar :role="role" class="mobile-avatar" />
    <span class="role-name">{{ role === 'user' ? 'You' : 'Gemini' }}</span>

    <span v-if="role === 'model' && generationTime" class="generation-time">
      {{ (generationTime / 1000).toFixed(1) }}s
    </span>
  </div>
</template>

<style scoped lang="scss">
.mobile-avatar { display: none; }
.header-row { margin-bottom: 0.5rem; display: flex; align-items: center; }
.role-name { font-weight: 700; font-size: 0.85rem; color: var(--color-text-primary); text-transform: capitalize; letter-spacing: 0.0313rem; }
.generation-time {
  font-size: 0.7rem;
  color: var(--color-text-muted);
  margin-left: 0.25rem;
  font-weight: 500;
  font-family: 'Fira Code', monospace;
}
.generation-time::before {
  content: '·';
  margin-right: 0.25rem;
  color: var(--color-text-muted);
}

/* --- MOBILE LAYOUT --- */
@media (max-width: 48rem) {
  /* Completely hide the avatar and name */
  .mobile-avatar {
    display: none !important;
  }

  .role-name {
    display: none !important;
  }

  .header-row {
    gap: 0;
    margin-bottom: 0;
    flex-shrink: 0;
  }

  /* Remove the dot before the generation time, since the name is gone */
  .generation-time::before {
    display: none;
  }

  .generation-time {
    margin-left: 0;
  }
}
</style>