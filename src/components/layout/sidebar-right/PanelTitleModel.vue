<!-- src/components/layout/sidebar-right/PanelTitleModel.vue -->
<script setup lang="ts">
// PanelTitleModel — right-sidebar panel for the ALTERNATE model and its thinking
// settings (used for one-off "send with alt model"). Wraps ModelSelector and keeps the
// alt thinking level valid for the chosen model; the "dynamic budget" toggle maps to -1.
import { computed, watch } from 'vue';
import { useConfigStore } from '../../../stores/config';
import { getModelCapabilities, getAllowedThinkingLevels } from '../../../utils/modelUtils';
import ModelSelector from '../../shared/ModelSelector.vue';
import BaseDropdown from '../../ui/BaseDropdown.vue';
import BaseCheckbox from '../../ui/BaseCheckbox.vue';
import BaseRange from '../../ui/BaseRange.vue';

const config = useConfigStore();

const altModelCaps = computed(() => getModelCapabilities(config.altModelId));
const altAvailableThinkingLevels = computed(() => getAllowedThinkingLevels(config.altModelId));

watch(() => config.altModelId, () => {
  const validValues = altAvailableThinkingLevels.value.map(l => l.value);
  if (!validValues.includes(config.altThinkingLevel)) {
    config.altThinkingLevel = 'high';
  }
});

const isAltDynamicBudget = computed({
  get: () => config.altThinkingBudget === -1,
  set: (val: boolean) => {
    if (val) config.altThinkingBudget = -1;
    else config.altThinkingBudget = 1024;
  }
});
</script>

<template>
  <div class="panel-sections">
    <div class="settings-group">
      <label class="group-label">Title Generation Model</label>
      <div class="card-box">
        <ModelSelector
            v-model="config.titleModelId"
            :models="config.sortedModels"
            :is-loading="config.isLoading"
            @refresh="config.refreshModels(true)"
        />
      </div>
    </div>

    <div class="settings-group mt-4">
      <label class="group-label">Alternative Model</label>
      <div class="card-box">
        <ModelSelector
            v-model="config.altModelId"
            :models="config.sortedModels"
            :is-loading="config.isLoading"
            @refresh="config.refreshModels(true)"
        />

        <div v-if="altModelCaps.supportsThinking" class="mt-3 pt-3 border-t">
          <div v-if="altModelCaps.thinkingType === 'level'">
            <p class="tool-desc mb-2">Reasoning Effort</p>
            <BaseDropdown 
              v-model="config.altThinkingLevel" 
              :options="altAvailableThinkingLevels" 
            />
          </div>
          <div v-else-if="altModelCaps.thinkingType === 'budget'">
            <p class="tool-desc mb-3">Token budget for internal reasoning.</p>
            <BaseCheckbox v-model="isAltDynamicBudget" label="Dynamic (Auto budget)" class="mb-2" />
            <BaseRange
                v-model="config.altThinkingBudget"
                :min="0" :max="24576" :step="512"
                :disabled="isAltDynamicBudget"
            />
            <div class="range-labels">
              <span>0 (Off)</span>
              <span>{{ isAltDynamicBudget ? 'Auto' : config.altThinkingBudget + ' tkns' }}</span>
              <span>Max</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.panel-sections { display: flex; flex-direction: column; gap: 1rem; }
.settings-group { display: flex; flex-direction: column; }
.group-label { font-size: 0.8rem; color: var(--color-text-muted); font-weight: 600; margin-bottom: 0.5rem; }
.card-box { 
  background: var(--color-card); 
  border: 0.0625rem solid rgba(var(--color-text-muted-rgb, 120, 120, 120), 0.3); 
  padding: 1rem; 
  border-radius: var(--radius-xl); 
}
.mt-4 { margin-top: 1rem; }
.mt-3 { margin-top: 0.75rem; }
.pt-3 { padding-top: 0.75rem; }
.mb-2 { margin-bottom: 0.5rem; }
.border-t { border-top: 0.0625rem solid rgba(var(--color-text-muted-rgb, 120, 120, 120), 0.2); }
.tool-desc { font-size: 0.7rem; color: var(--color-text-muted); margin: 0; }
.range-labels { display: flex; justify-content: space-between; font-size: 0.7rem; color: var(--color-text-muted); font-family: 'Fira Code', monospace; margin-top: 0.5rem; }
</style>