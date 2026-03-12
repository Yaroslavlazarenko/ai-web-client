<script setup lang="ts">
import MessageAvatar from '../MessageAvatar.vue';

defineProps<{
  role: 'user' | 'model' | 'error';
  generationTime?: number;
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
.header-row { margin-bottom: 8px; display: flex; align-items: center; }
.role-name { font-weight: 700; font-size: 0.85rem; color: #fff; text-transform: capitalize; letter-spacing: 0.5px; }
.generation-time {
  font-size: 0.7rem;
  color: #666;
  margin-left: 4px;
  font-weight: 500;
  font-family: 'Fira Code', monospace;
}
.generation-time::before {
  content: '·';
  margin-right: 4px;
  color: #555;
}

/* --- МОБИЛЬНАЯ ВЕРСТКА --- */
@media (max-width: 768px) {
  /* Полностью скрываем аватар и имя */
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

  /* Убираем точку перед временем генерации, так как имени больше нет */
  .generation-time::before {
    display: none;
  }

  .generation-time {
    margin-left: 0;
  }
}
</style>