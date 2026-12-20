<!-- src/components/layout/sidebar/right/PanelReasoning.vue -->
<script setup lang="ts">
/**
 * PanelReasoning — right-sidebar panel controlling the main model's reasoning effort.
 * Renders either a thinking-level dropdown (newer models) or a token-budget slider with
 * a Dynamic/Auto option (2.5-era models), based on the selected model's capabilities.
 * Only shown when the model supports thinking; disabled for "Nano Banana". Backed by config.
 */
import { computed, watch } from 'vue';
import { useConfigStore } from '../../../stores/config';
import { getModelCapabilities, getAllowedThinkingLevels, formatModelDisplayName } from "../../../utils/modelUtils";

import BaseDropdown from '../../ui/BaseDropdown.vue';
import BaseCheckbox from '../../ui/BaseCheckbox.vue';
import BaseRange from '../../ui/BaseRange.vue';

const config = useConfigStore();

const modelCaps = computed(() => {
  const modelInfo = config.sortedModels.find(
    m => m.name === config.selectedModelId || m.name === `models/${config.selectedModelId}`
  );
  return getModelCapabilities(config.selectedModelId, modelInfo?.supportedActions);
});
const availableThinkingLevels = computed(() => getAllowedThinkingLevels(config.selectedModelId));

// If the current level is not supported after switching models, reset to High
watch(() => config.selectedModelId, () => {
  const validValues = availableThinkingLevels.value.map(l => l.value);
  if (!validValues.includes(config.thinkingLevel)) {
    config.thinkingLevel = 'high';
  }
});

const isDynamicBudget = computed({
  get: () => config.thinkingBudget === -1,
  set: (val: boolean) => {
    if (val) config.thinkingBudget = -1;
    else config.thinkingBudget = 1024;
  }
});
</script>

<template>
  <div class="settings-group" :class="{ 'is-disabled': config.isBanana }">
    <label class="group-label">Main Model Reasoning</label>
    <div class="card-box" :title="config.isBanana ? 'Reasoning disabled for Nano Banana' : ''">

      <!-- v3+ models (Levels) -->
      <div v-if="modelCaps.supportsThinking && modelCaps.thinkingType === 'level'">
        <p class="tool-desc mb-3">Controls depth of thought for <b>{{ formatModelDisplayName(config.selectedModelId) }}</b>.</p>
        <BaseDropdown v-model="config.thinkingLevel" :options="availableThinkingLevels" :disabled="config.isBanana" />
      </div>

      <!-- v2.5 models (Budget) -->
      <div v-else-if="modelCaps.supportsThinking && modelCaps.thinkingType === 'budget'">
        <p class="tool-desc mb-3">Token budget for internal reasoning.</p>
        <BaseCheckbox v-model="isDynamicBudget" label="Dynamic (Auto budget)" class="mb-2" :disabled="config.isBanana" />

        <BaseRange
            v-model="config.thinkingBudget"
            :min="0" :max="24576" :step="512"
            :disabled="isDynamicBudget || config.isBanana"
        />

        <div class="range-labels">
          <span>0 (Off)</span>
          <span>{{ isDynamicBudget ? 'Auto' : config.thinkingBudget + ' tkns' }}</span>
          <span>Max</span>
        </div>
      </div>

      <div class="context-toggle" :class="{ 'context-toggle--separated': modelCaps.supportsThinking }">
        <BaseCheckbox
            v-model="config.includeThoughtsInContext"
            label="Include thoughts in context"
            :disabled="config.isBanana"
        />
        <p class="tool-desc mt-1">Resends prior thought parts (native / reasoning_content) in chat history.</p>
      </div>

    </div>
  </div>
</template>

<style scoped lang="scss">
.settings-group { 
  display: flex; 
  flex-direction: column; 
  
  &.is-disabled {
    opacity: 0.5;
    pointer-events: none;
    filter: grayscale(1);
  }
}
.group-label { font-size: 0.8rem; color: var(--color-text-muted); font-weight: 600; margin-bottom: 0.5rem; }
.card-box { 
  background: var(--color-card); 
  border: 0.0625rem solid rgba(var(--color-text-muted-rgb, 120, 120, 120), 0.3); 
  padding: 1rem; 
  border-radius: var(--radius-xl); 
}
.tool-desc { font-size: 0.7rem; color: var(--color-text-muted); margin: 0; }
.mb-2 { margin-bottom: 0.5rem; }
.mb-3 { margin-bottom: 0.75rem; }
.mt-1 { margin-top: 0.25rem; }
.context-toggle {
  &--separated {
    margin-top: 0.75rem;
    padding-top: 0.75rem;
    border-top: 0.0625rem solid rgba(var(--color-text-muted-rgb, 120, 120, 120), 0.2);
  }
}
.range-labels { display: flex; justify-content: space-between; font-size: 0.7rem; color: var(--color-text-muted); font-family: 'Fira Code', monospace; margin-top: 0.5rem; }
</style>