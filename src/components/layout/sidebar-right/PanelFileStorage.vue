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
                ? 'Files are uploaded to Google Cloud Storage (recommended for large files).' 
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
  margin-bottom: 8px;
}

.card-box {
  background: #1e1e1e;
  border: 1px solid #2a2a2a;
  padding: 16px;
  border-radius: 12px;
}

.row-between {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.info-side {
  flex: 1;
}

.title-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 4px;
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
