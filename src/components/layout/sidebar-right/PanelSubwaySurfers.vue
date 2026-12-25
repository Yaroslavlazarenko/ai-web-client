<!-- src/components/layout/sidebar-right/PanelSubwaySurfers.vue -->
<script setup lang="ts">
/**
 * PanelSubwaySurfers — right-sidebar "Entertainment" panel toggling the Subway Surfers
 * game overlay and its nested settings (visibility mode + game speed). Backed by the
 * ui store (isSubwaySurfersMode / subwaySurfersVisibility / subwaySurfersSpeed).
 */
import { useUIStore } from '../../../stores/ui';
import BaseSwitch from '../../ui/BaseSwitch.vue';
import BaseDropdown from '../../ui/BaseDropdown.vue';
import BaseRange from '../../ui/BaseRange.vue';
import { Gamepad2, Zap } from 'lucide-vue-next';

const ui = useUIStore();

const visibilityOptions = [
  { value: 'generating', label: 'Only when generating', description: 'Show game only while waiting for AI' },
  { value: 'always', label: 'Always show', description: 'Keep the game open permanently' }
];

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

// Toggle the game overlay on card click (ignoring clicks on the switch or nested settings).
const toggleSubwaySurfers = (e: MouseEvent | TouchEvent) => {
  // Prevent toggling if clicking on the switch or inner controls
  if ((e.target as HTMLElement).closest('.base-switch')) return;
  if ((e.target as HTMLElement).closest('.nested-settings')) return;
  
  createRipple(e);
  ui.isSubwaySurfersMode = !ui.isSubwaySurfersMode;
};
</script>

<template>
  <div class="settings-group">
    <label class="group-label">Entertainment</label>
    <div class="card-box interactive-card" @click="toggleSubwaySurfers">
      <div class="ripple-container"></div>

      <div class="row-between">
        <div class="tool-info">
          <Gamepad2 class="tool-icon" :size="18" />
          <div class="tool-text">
            <span class="tool-title">Subway Surfers</span>
            <span class="tool-desc">Play a game while you wait</span>
          </div>
        </div>
        <BaseSwitch v-model="ui.isSubwaySurfersMode" size="md" />
      </div>

      <div v-if="ui.isSubwaySurfersMode" class="nested-settings" @click.stop>
        <div class="setting-item">
          <label class="sub-label">Visibility</label>
          <BaseDropdown 
            v-model="ui.subwaySurfersVisibility" 
            :options="visibilityOptions" 
          />
        </div>

        <div class="setting-item">
          <div class="row-between" style="margin-bottom: 0.5rem;">
            <div class="tool-info" style="gap: 0.5rem;">
              <Zap class="tool-icon-small" :size="14" />
              <span class="sub-label" style="margin-bottom: 0;">Game Speed</span>
            </div>
            <span class="speed-value">{{ ui.subwaySurfersSpeed.toFixed(1) }}x</span>
          </div>
          <BaseRange v-model="ui.subwaySurfersSpeed" :min="0.5" :max="3" :step="0.1" />
        </div>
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

.tool-icon-small {
  color: var(--color-text-muted);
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

/* Specific styles for the nested Subway Surfers settings */
.nested-settings {
  margin-top: 1rem;
  padding-top: 1rem;
  border-top: 0.0625rem solid rgba(var(--color-text-muted-rgb, 120, 120, 120), 0.2);
  display: flex;
  flex-direction: column;
  gap: 1rem;
  animation: slideDownFade var(--motion-in) var(--ease-out) var(--motion-lead) both;
}

.setting-item {
  display: flex;
  flex-direction: column;
}

.sub-label {
  display: block;
  font-size: 0.75rem;
  color: var(--color-text-muted);
  margin-bottom: 0.5rem;
}

.speed-value {
  font-size: 0.85rem;
  font-variant-numeric: tabular-nums;
  color: var(--color-text-muted);
}

/* Smooth appearance of the settings when the toggle is enabled */
@keyframes slideDownFade {
  from {
    opacity: 0;
    transform: translateY(-0.5rem);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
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

/* Raise the content above the ripple */
.row-between, .nested-settings {
  position: relative;
  z-index: 2;
}
</style>
