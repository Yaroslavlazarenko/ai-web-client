<!-- src/components/layout/sidebar-right/PanelBucketUpload.vue -->
<script setup lang="ts">
/**
 * PanelBucketUpload — right-sidebar settings panel toggling GCS "Bucket Upload":
 * whether non-text files are uploaded to cloud storage. Backed by `config.useGcsBucket`.
 */
import { useConfigStore } from '../../../stores/config';
import BaseSwitch from '../../ui/BaseSwitch.vue';
import { CloudUpload } from 'lucide-vue-next';

const config = useConfigStore();

// Spawn a material-style ripple into the card's ripple container at the pointer position.
const createRipple = (e: MouseEvent | TouchEvent) => {
  const target = e.currentTarget as HTMLElement;

  const circle = document.createElement('span');
  const diameter = Math.max(target.clientWidth, target.clientHeight);
  const radius = diameter / 2;

  let clientX = 0, clientY = 0;

  if ('touches' in e && (e as TouchEvent).touches.length > 0) {
    clientX = (e as TouchEvent).touches[0].clientX;
    clientY = (e as TouchEvent).touches[0].clientY;
  } else {
    clientX = (e as MouseEvent).clientX;
    clientY = (e as MouseEvent).clientY;
  }

  const rect = target.getBoundingClientRect();

  circle.style.width = circle.style.height = `${diameter}px`;
  circle.style.left = `${clientX - rect.left - radius}px`;
  circle.style.top = `${clientY - rect.top - radius}px`;
  circle.classList.add('ripple');

  const container = target.querySelector('.ripple-container');
  if (container) {
    container.appendChild(circle);
  }

  setTimeout(() => {
    circle.remove();
  }, 600);
};

// Toggle the GCS bucket-upload setting when the card is clicked (but not the switch itself).
const toggleBucketUpload = (e: MouseEvent | TouchEvent) => {
  // Prevent toggling if clicking on the switch itself
  if ((e.target as HTMLElement).closest('.base-switch')) return;
  
  createRipple(e);
  config.useGcsBucket = !config.useGcsBucket;
};
</script>

<template>
  <div class="settings-group">
    <label class="group-label">File Storage & Sandbox</label>
    <div class="card-box interactive-card" @click="toggleBucketUpload">
      <div class="ripple-container"></div>

      <div class="row-between">
        <div class="tool-info">
          <CloudUpload class="tool-icon" :size="18" />
          <div class="tool-text">
            <span class="tool-title">Cloud Bucket (Sandbox Links)</span>
            <span class="tool-desc">Upload files to bucket as download links for sandbox</span>
          </div>
        </div>
        <BaseSwitch v-model="config.useGcsBucket" size="md" />
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.settings-group {
  display: flex;
  flex-direction: column;
  position: relative;
  z-index: var(--z-header);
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

.row-between {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.tool-info {
  display: flex;
  align-items: center;
  gap: 0.75rem;
}

.tool-icon {
  color: var(--accent-color, #3498db);
  flex-shrink: 0;
}

.tool-text {
  display: flex;
  flex-direction: column;
}

.tool-title {
  font-size: 0.85rem;
  color: var(--color-text-primary);
  font-weight: 500;
}

.tool-desc {
  font-size: 0.7rem;
  color: var(--color-text-muted);
  margin: 0;
}

/* Interactive card */
.interactive-card {
  cursor: pointer;
  position: relative;
  user-select: none;
  -webkit-user-select: none;
  transition: background var(--transition-normal);

  &:hover {
    background: var(--color-background);
  }
}

/* Ripple effect */
@keyframes ripple-effect {
  to {
    transform: scale(4);
    opacity: 0;
  }
}

.ripple-container {
  position: absolute;
  inset: 0;
  overflow: hidden;
  border-radius: inherit;
  pointer-events: none;
  z-index: 1;
}

:deep(.ripple) {
  position: absolute;
  border-radius: var(--radius-round);
  transform: scale(0);
  animation: ripple-effect 0.6s linear;
  background: rgba(var(--accent-rgb), 0.1);
  pointer-events: none;
}

/* Lift content above ripple */
.row-between {
  position: relative;
  z-index: 2;
}
</style>
