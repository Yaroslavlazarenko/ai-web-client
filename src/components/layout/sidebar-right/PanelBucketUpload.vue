<!-- src/components/layout/sidebar-right/PanelBucketUpload.vue -->
<script setup lang="ts">
import { useConfigStore } from '../../../stores/config';
import BaseSwitch from '../../ui/BaseSwitch.vue';
import { CloudUpload } from 'lucide-vue-next';

const config = useConfigStore();
</script>

<template>
  <div class="settings-group">
    <label class="group-label">File Hosting</label>
    <div class="card-box">
      <div class="switch-row">
        <div class="switch-label">
          <div style="display: flex; align-items: center; gap: 0.5rem;">
             <CloudUpload :size="16" />
             <span style="font-weight: 500;">Bucket Upload</span>
          </div>
          <div class="switch-desc">Upload non-text files to cloud</div>
        </div>
        <BaseSwitch v-model="config.useGcsBucket" />
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.settings-group {
  display: flex;
  flex-direction: column;
}

.group-label {
  font-size: 0.8rem;
  color: var(--color-text-muted);
  font-weight: 600;
  margin-bottom: 0.5rem;
}

.card-box {
  background: var(--color-card);
  border: 0.0625rem solid rgba(var(--color-text-muted-rgb, 120, 120, 120), 0.3);
  padding: 1rem;
  border-radius: var(--radius-xl);
}

.switch-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 1rem;
}

.switch-label {
  display: flex;
  flex-direction: column;
  color: var(--color-text-primary);
  font-size: 0.9rem;
}

.switch-desc {
  font-size: 0.75rem;
  color: var(--color-text-muted);
  margin-top: 0.1rem;
  margin-left: 1.5rem; /* align with text after icon */
}
</style>
