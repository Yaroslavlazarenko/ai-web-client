<!-- src/components/layout/sidebar-right/PanelTitleModel.vue -->
<script setup lang="ts">
import { useConfigStore } from '../../../stores/config';
import ModelSelector from '../../shared/ModelSelector.vue';

const config = useConfigStore();
</script>

<template>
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
</template>

<style scoped lang="scss">
.settings-group { display: flex; flex-direction: column; }
.group-label { font-size: 0.8rem; color: var(--color-text-muted); font-weight: 600; margin-bottom: 0.5rem; }
.card-box { 
  background: var(--color-card); 
  border: 0.0625rem solid rgba(var(--color-text-muted-rgb, 120, 120, 120), 0.3); 
  padding: 1rem; 
  border-radius: var(--radius-xl); 
}
</style>