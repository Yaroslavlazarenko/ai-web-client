<!-- src/components/layout/header/HeaderTokenCounter.vue -->
<script setup lang="ts">
import { useChatStore } from '../../../stores/chat';
import { useRouter } from 'vue-router';
import BaseSpinner from '../../ui/BaseSpinner.vue';
import { Zap, CircleDollarSign } from 'lucide-vue-next';

const chat = useChatStore();
const router = useRouter();
const formatTokens = (num: number) => num.toLocaleString('en-US');

const formatCost = (val?: number) => {
  if (!val) return '0.0000';
  return val.toFixed(4); // Оставляем 4 знака после запятой
};
</script>

<template>
  <div class="metrics-wrapper">
    <div class="token-counter" @click="chat.updateSessionTokens(true)">
      <BaseSpinner v-if="chat.isCountingTokens" size="sm" class="token-icon" />
      <Zap v-else :size="14" class="token-icon static-icon" />

      <span class="token-label text-label">Tokens:</span>
      <span class="token-value">{{ formatTokens(chat.totalSessionTokens) }}</span>
      <span v-if="chat.promptTokens > 0" class="token-plus">+{{ formatTokens(chat.promptTokens) }}</span>
    </div>

    <!-- ОБНОВЛЕННЫЙ СЧЕТЧИК С МНОГОСТРОЧНЫМ TITLE -->
    <Transition name="pop">
      <div
          v-if="chat.currentSession?.savedCostUSD && chat.currentSession.savedCostUSD > 0"
          class="cost-saver-badge"
          @click="router.push('/stats')"
          :title="`Estimated Savings:\nTotal: $${formatCost(chat.currentSession.savedCostUSD)}\nInput (w/ cache): $${formatCost(chat.currentSession.savedCostInputUSD)}\nOutput: $${formatCost(chat.currentSession.savedCostOutputUSD)}\n\nClick to view global stats`"
        >
          <CircleDollarSign :size="14" />
          <span class="cost-value">{{ formatCost(chat.currentSession.savedCostUSD) }}</span>
      </div>
    </Transition>
  </div>
</template>

<style scoped lang="scss">
@keyframes tokenPop { 0% { opacity: 0; transform: scale(0.8) translateX(-5px); } 100% { opacity: 1; transform: scale(1) translateX(0); } }

.metrics-wrapper {
  display: flex;
  align-items: center;
  gap: 8px;
}

.token-counter {
  display: flex; align-items: center; gap: 6px; padding: 5px 12px; background: rgba(255, 255, 255, 0.03); border: 1px solid rgba(255, 255, 255, 0.1); border-radius: 8px; font-size: 0.75rem; color: #999; cursor: pointer; user-select: none; flex-shrink: 0; transition: all 0.2s;

  &:hover { background: rgba(255, 255, 255, 0.08); border-color: rgba(255, 255, 255, 0.3); color: #ddd; .static-icon { opacity: 1; } }
  &:active { transform: scale(0.96); }

  .token-icon { color: var(--accent-color); flex-shrink: 0; &.static-icon { opacity: 0.6; transition: opacity 0.2s; } }
  .token-label { font-weight: 500; }
  .token-value { color: var(--accent-color); font-weight: 700; font-family: 'Fira Code', monospace; }
  .token-plus { display: inline-flex; padding: 1px 5px; background: rgba(16, 185, 129, 0.15); color: #10b981; border-radius: 4px; font-weight: 600; font-family: 'Fira Code', monospace; font-size: 0.7rem; animation: tokenPop 0.3s; }
}

/* --- СТИЛИ КАССОВОГО АППАРАТА --- */
.cost-saver-badge {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 5px 10px;
  background: rgba(46, 204, 113, 0.1);
  border: 1px solid rgba(46, 204, 113, 0.3);
  border-radius: 8px;
  color: #2ecc71;
  font-size: 0.75rem;
  font-weight: 700;
  font-family: 'Fira Code', monospace;
  user-select: none;
  cursor: pointer;
  transition: all 0.3s ease;

  &:hover {
    background: rgba(46, 204, 113, 0.2);
    transform: translateY(-1px);
  }
}

.pop-enter-active, .pop-leave-active { transition: all 0.4s cubic-bezier(0.175, 0.885, 0.32, 1.275); }
.pop-enter-from, .pop-leave-to { opacity: 0; transform: scale(0.8) translateY(5px); }

@media (max-width: 600px) {
  .token-counter {
    padding: 4px 8px;
    gap: 4px;
    font-size: 0.7rem;
    .text-label { display: none; }
    .token-plus { padding: 1px 3px; font-size: 0.65rem; }
  }

  .cost-saver-badge {
    padding: 4px 8px;
    font-size: 0.7rem;
  }
}
</style>