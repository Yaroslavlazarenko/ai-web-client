<!-- src/components/layout/sidebar-right/PanelFileStorage.vue -->
<script setup lang="ts">
import { useConfigStore } from '../../../stores/config';
import BaseSwitch from '../../ui/BaseSwitch.vue';
import { Database, HardDrive } from 'lucide-vue-next';

const config = useConfigStore();
</script>

<template>
  <div class="settings-group">
    <label class="group-label">File Storage</label>
    <div class="card-box">
      <div class="row-between">
        <div class="info-side">
          <div class="title-row">
            <Database :size="16" class="icon" />
            <span class="title">Use GCS Bucket</span>
          </div>
          <p class="desc">
            {{ config.useGcsBucket 
                ? 'Files are uploaded to Google Cloud Storage (only when session > 5MB).' 
                : 'Files are sent as Base64 (suitable for small images/documents).' 
            }}
          </p>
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
  color: #888;
  font-weight: 600;
  margin-bottom: 0.5rem;
}

.card-box {
  background: #1e1e1e;
  border: 0.0625rem solid #2a2a2a;
  padding: 1rem;
  border-radius: 0.75rem;
}

.row-between {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
}

.info-side {
  flex: 1;
}

.title-row {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin-bottom: 0.25rem;
  color: #eee;
  
  .icon {
    color: #888;
  }
  
  .title {
    font-size: 0.9rem;
    font-weight: 500;
  }
}

.desc {
  font-size: 0.75rem;
  color: #666;
  line-height: 1.4;
  margin: 0;
}
</style>
