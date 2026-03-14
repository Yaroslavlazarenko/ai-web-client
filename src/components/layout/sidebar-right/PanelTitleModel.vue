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
.group-label { font-size: 0.8rem; color: #888; font-weight: 600; margin-bottom: 8px; }
.card-box { background: #1e1e1e; border: 1px solid #2a2a2a; padding: 16px; border-radius: 12px; }
</style>