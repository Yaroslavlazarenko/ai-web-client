<!-- src/components/layout/header/HeaderTokenCounter.vue -->
<script setup lang="ts">
/**
 * HeaderTokenCounter — compact header badges showing the session's total token count
 * (+ pending prompt tokens) and estimated saved cost in USD. Clicking tokens forces a
 * recount via the chat store; clicking the cost badge navigates to the global stats page.
 * Renders full vs. compact number formats depending on viewport (CSS-driven).
 */
import { useChatStore } from '../../../stores/chat';
import { useRouter } from 'vue-router';
import BaseSpinner from '../../ui/BaseSpinner.vue';
import { Zap, CircleDollarSign } from 'lucide-vue-next';

const chat = useChatStore();
const router = useRouter();

// Regular formatting (Desktop)
const formatTokens = (num: number) => num.toLocaleString('en-US');
const formatCost = (val?: number) => val ? val.toFixed(4) : '0.0000';

// Compact formatting (Mobile)
const formatCompactTokens = (num: number) => {
  return Intl.NumberFormat('en-US', { notation: "compact", maximumFractionDigits: 1 }).format(num);
};
const formatCompactCost = (val?: number) => val ? val.toFixed(2) : '0.00';
</script>

<template>
  <div class="metrics-wrapper">
    <!-- TOKENS -->
    <div class="token-counter" @click="chat.updateSessionTokens(true)">
      <BaseSpinner v-if="chat.isCountingTokens" size="sm" class="token-icon" />
      <Zap v-else :size="14" class="token-icon static-icon" />

      <span class="token-label text-label hide-mobile">Tokens:</span>

      <!-- Dual display: CSS decides what to show -->
      <span class="token-value">
        <span class="hide-mobile">{{ formatTokens(chat.totalSessionTokens) }}</span>
        <span class="show-mobile">{{ formatCompactTokens(chat.totalSessionTokens) }}</span>
      </span>

      <span v-if="chat.promptTokens > 0" class="token-plus">
        <span class="hide-mobile">+{{ formatTokens(chat.promptTokens) }}</span>
        <span class="show-mobile">+{{ formatCompactTokens(chat.promptTokens) }}</span>
      </span>
    </div>

    <!-- MONEY -->
    <Transition name="pop">
      <div
          v-if="chat.currentSession"
          class="cost-saver-badge"
          @click="router.push('/stats')"
          title="Click to view global stats"
      >
        <CircleDollarSign :size="14" />
        <span class="cost-value">
          <span class="hide-mobile">{{ formatCost(chat.currentSession.savedCostUSD) }}</span>
          <span class="show-mobile">{{ formatCompactCost(chat.currentSession.savedCostUSD) }}</span>
        </span>
      </div>
    </Transition>
  </div>
</template>

<style scoped lang="scss">
@keyframes tokenPop { 0% { opacity: 0; transform: scale(0.8) translateX(-0.3125rem); } 100% { opacity: 1; transform: scale(1) translateX(0); } }

.metrics-wrapper { display: flex; align-items: center; gap: 0.5rem; }

.token-counter {
  display: flex; align-items: center; gap: 0.375rem; padding: 0.3125rem 0.75rem; background: var(--color-background); border: 0.0625rem solid rgba(var(--color-text-muted-rgb, 120, 120, 120), 0.3); border-radius: 0.5rem; font-size: 0.75rem; color: var(--color-text-muted); cursor: pointer; user-select: none; flex-shrink: 0; transition: var(--transition-ui);
  &:hover { background: rgba(255, 255, 255, 0.08); border-color: var(--color-text-muted); color: var(--color-text-primary); .static-icon { opacity: 1; } }
  &:active { transform: scale(0.96); }
  .token-icon { color: var(--accent-color); flex-shrink: 0; &.static-icon { opacity: 0.6; transition: opacity var(--transition-normal); } }
  .token-label { font-weight: 500; }
  .token-value { color: var(--accent-color); font-weight: 700; font-family: 'Fira Code', monospace; }
  .token-plus { display: inline-flex; padding: 0.0625rem 0.3125rem; background: rgba(var(--color-success-rgb, 76, 175, 80), 0.15); color: var(--color-success); border-radius: var(--radius-sm); font-weight: 600; font-family: 'Fira Code', monospace; font-size: 0.7rem; animation: tokenPop 0.3s; }
}

.cost-saver-badge {
  display: flex; align-items: center; gap: 0.25rem; padding: 0.3125rem 0.625rem; background: rgba(var(--color-success-rgb, 76, 175, 80), 0.1); border: 0.0625rem solid rgba(var(--color-success-rgb, 76, 175, 80), 0.3); border-radius: 0.5rem; color: var(--color-success); font-size: 0.75rem; font-weight: 700; font-family: 'Fira Code', monospace; user-select: none; cursor: pointer; transition: var(--transition-ui);
  &:hover { background: rgba(var(--color-success-rgb, 76, 175, 80), 0.2); transform: translateY(-0.0625rem); }
}

.pop-enter-active { animation: motion-rise-in var(--motion-in) var(--ease-out) var(--motion-lead) both; }
.pop-leave-active { animation: motion-rise-out var(--motion-out) ease-out var(--motion-lead) both; }

/* --- RESPONSIVE MAGIC --- */
.show-mobile { display: none; }

@media (max-width: 37.5rem) {
  .hide-mobile { display: none !important; }
  .show-mobile { display: inline !important; }

  .metrics-wrapper { gap: 0.25rem; }

  .token-counter, .cost-saver-badge {
    padding: 0.1875rem 0.375rem;
    gap: 0.1875rem;
    font-size: 0.7rem;
    border-radius: var(--radius-md);
  }

  .token-icon { width: 0.75rem; height: 0.75rem; }

  .token-counter .token-plus {
    padding: 0 0.1875rem;
    font-size: 0.65rem;
  }
}
</style>