<script setup lang="ts">
import { useChatStore } from '../../../stores/chat';
import BaseSpinner from '../../ui/BaseSpinner.vue';
import { Zap } from 'lucide-vue-next';

const chat = useChatStore();
const formatTokens = (num: number) => num.toLocaleString('en-US');
</script>

<template>
  <!-- Убрали класс mobile-hide -->
  <div class="token-counter" @click="chat.updateSessionTokens(true)">
    <BaseSpinner v-if="chat.isCountingTokens" size="sm" class="token-icon" />
    <Zap v-else :size="14" class="token-icon static-icon" />

    <!-- Добавили класс text-label для скрытия на мобилках -->
    <span class="token-label text-label">Tokens:</span>

    <span class="token-value">{{ formatTokens(chat.totalSessionTokens) }}</span>
    <span v-if="chat.promptTokens > 0" class="token-plus">+{{ formatTokens(chat.promptTokens) }}</span>
  </div>
</template>

<style scoped lang="scss">
@keyframes tokenPop { 0% { opacity: 0; transform: scale(0.8) translateX(-5px); } 100% { opacity: 1; transform: scale(1) translateX(0); } }

.token-counter {
  display: flex; align-items: center; gap: 6px; padding: 5px 12px; background: rgba(255, 255, 255, 0.03); border: 1px solid rgba(255, 255, 255, 0.1); border-radius: 8px; font-size: 0.75rem; color: #999; cursor: pointer; user-select: none; flex-shrink: 0; transition: all 0.2s;

  &:hover { background: rgba(255, 255, 255, 0.08); border-color: rgba(255, 255, 255, 0.3); color: #ddd; .static-icon { opacity: 1; } }
  &:active { transform: scale(0.96); }

  .token-icon { color: var(--accent-color); flex-shrink: 0; &.static-icon { opacity: 0.6; transition: opacity 0.2s; } }
  .token-label { font-weight: 500; }
  .token-value { color: var(--accent-color); font-weight: 700; font-family: 'Fira Code', monospace; }
  .token-plus { display: inline-flex; padding: 1px 5px; background: rgba(16, 185, 129, 0.15); color: #10b981; border-radius: 4px; font-weight: 600; font-family: 'Fira Code', monospace; font-size: 0.7rem; animation: tokenPop 0.3s; }

  /* --- Адаптив для мобильных устройств --- */
  @media (max-width: 600px) {
    padding: 4px 8px;
    gap: 4px;
    font-size: 0.7rem;

    /* Скрываем само слово "Tokens:", оставляем только иконку молнии и цифры */
    .text-label {
      display: none;
    }

    .token-plus {
      padding: 1px 3px;
      font-size: 0.65rem;
    }
  }
}
</style>