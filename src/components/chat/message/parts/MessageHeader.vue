<script setup lang="ts">
/**
 * MessageHeader — the row above a message body: the (mobile) avatar, the role name
 * ("You" / "Gemini"), and, for model replies, how long generation took.
 */
import MessageAvatar from '../MessageAvatar.vue';

defineProps<{
  role: 'user' | 'model' | 'error'; // Message role, selects the displayed name and avatar
  generationTime?: number;          // Model reply generation time in ms (shown as seconds)
  model?: string;                   // Concrete or requested model name
}>();
</script>

<template>
  <div class="header-row">
    <MessageAvatar :role="role" class="mobile-avatar" />
    <span class="role-name">{{ role === 'user' ? 'You' : 'Model' }}</span>

    <span v-if="role === 'model' && generationTime" class="generation-time">
      {{ (generationTime / 1000).toFixed(1) }}s
    </span>

    <span v-if="role === 'model' && model" class="model-badge" :title="'Model: ' + model">
      {{ model.replace(/^models\//, '') }}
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

.model-badge {
  font-size: 0.68rem;
  color: var(--color-text-muted);
  background: var(--color-bg-secondary, rgba(255, 255, 255, 0.05));
  border: 1px solid var(--color-border-subtle, rgba(255, 255, 255, 0.1));
  padding: 0.05rem 0.35rem;
  border-radius: 0.25rem;
  margin-left: 0.35rem;
  font-family: 'Fira Code', monospace;
  font-weight: 500;
  display: inline-flex;
  align-items: center;
  line-height: 1.2;
}

/* --- MOBILE LAYOUT --- */
@media (max-width: 48rem) {
  /* Keep generation time and model badge visible on mobile */
  .mobile-avatar {
    display: none !important;
  }

  .role-name {
    display: none !important;
  }

  .header-row {
    gap: 0;
    margin-bottom: 0.25rem;
    flex-shrink: 0;
  }

  /* Remove the dot before the generation time on mobile if role-name is hidden */
  .generation-time::before {
    display: none;
  }

  .generation-time {
    margin-left: 0;
  }
}
</style>