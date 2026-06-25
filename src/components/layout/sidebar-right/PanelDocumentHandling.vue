<script setup lang="ts">
/**
 * PanelDocumentHandling — right-sidebar panel toggling "Sandbox Mode": uploading
 * documents as raw links instead of inline content. Backed by `config.rawDocumentMode`
 * and only enabled when GCS bucket upload (`config.useGcsBucket`) is on.
 */
import { useConfigStore } from '../../../stores/config';
import BaseSwitch from '../../ui/BaseSwitch.vue';
import { FileDown } from 'lucide-vue-next';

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

// Toggle raw-document/sandbox mode on card click (no-op when disabled or when hitting the switch).
const toggleRawDocument = (e: MouseEvent | TouchEvent) => {
  if (!config.useGcsBucket) return;
  if ((e.target as HTMLElement).closest('.base-switch')) return;
  
  createRipple(e);
  config.rawDocumentMode = !config.rawDocumentMode;
};
</script>

<template>
  <div class="settings-group">
    <label class="group-label">Document Handling</label>
    <div 
      class="card-box interactive-card" 
      :class="{ 'disabled-card': !config.useGcsBucket }"
      @click="toggleRawDocument"
    >
      <div class="ripple-container"></div>

      <div class="row-between">
        <div class="tool-info">
          <FileDown class="tool-icon" :size="18" />
          <div class="tool-text">
            <span class="tool-title">Sandbox Mode (Links)</span>
            <span class="tool-desc">Upload documents as raw links</span>
          </div>
        </div>
        <BaseSwitch 
          v-model="config.rawDocumentMode" 
          :disabled="!config.useGcsBucket"
          size="md" 
        />
      </div>
      <div v-if="!config.useGcsBucket" class="disabled-hint">
        Requires "Bucket Upload" to be enabled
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

.interactive-card {
  cursor: pointer;
  position: relative;
  user-select: none;
  -webkit-user-select: none;
  transition: background var(--transition-normal);

  &:hover {
    background: var(--color-background);
  }

  &.disabled-card {
    opacity: 0.6;
    cursor: not-allowed;
    &:hover {
      background: var(--color-card);
    }
  }
}

.disabled-hint {
  font-size: 0.7rem;
  color: var(--color-error, #e74c3c);
  margin-top: 0.5rem;
  font-weight: 500;
}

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

.row-between {
  position: relative;
  z-index: 2;
}
</style>