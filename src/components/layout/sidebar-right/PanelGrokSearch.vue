<!-- src/components/layout/sidebar-right/PanelGrokSearch.vue -->
<script setup lang="ts">
import { useConfigStore } from '../../../stores/config';
import BaseSwitch from '../../ui/BaseSwitch.vue';
import BaseDropdown from '../../ui/BaseDropdown.vue';
import { Search } from 'lucide-vue-next';

const config = useConfigStore();

const grokModels = [
  { value: 'grok-3-auto', label: 'grok-3-auto', description: 'Auto-select (Default)' },
  { value: 'grok-3-fast', label: 'grok-3-fast', description: 'Fast responses' },
  { value: 'grok-4', label: 'grok-4', description: 'Expert mode' },
  { value: 'grok-4-mini-thinking-tahoe', label: 'grok-4-mini-thinking', description: 'Chain of thought' }
];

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

const toggleGrokSearch = (e: MouseEvent | TouchEvent) => {
  if (config.isBanana) return;
  // Prevent toggling if clicking on the dropdown or switch itself
  if ((e.target as HTMLElement).closest('.base-switch')) return;
  if ((e.target as HTMLElement).closest('.grok-model-select')) return;
  
  createRipple(e);
  config.useGrokSearch = !config.useGrokSearch;
};
</script>

<template>
  <div class="settings-group" :class="{ 'is-disabled': config.isBanana }">
    <label class="group-label">Grok AI</label>
    <div class="card-box interactive-card" @click="toggleGrokSearch" :title="config.isBanana ? 'Search disabled for Nano Banana' : ''">
      <div class="ripple-container"></div>

      <div class="row-between">
        <div class="tool-info">
          <Search class="tool-icon" :size="18" />
          <div class="tool-text">
            <span class="tool-title">Enable Grok Search</span>
            <span class="tool-desc">{{ config.isBanana ? 'Disabled for current model' : 'Pre-process via xAI' }}</span>
          </div>
        </div>
        <BaseSwitch v-model="config.useGrokSearch" size="md" :disabled="config.isBanana" />
      </div>

      <div v-if="config.useGrokSearch && !config.isBanana" class="grok-model-select" @click.stop>
        <label class="sub-label">Grok Model</label>
        <BaseDropdown v-model="config.grokModel" :options="grokModels" />
      </div>

    </div>
  </div>
</template>

<style scoped lang="scss">
/* Базовые стили, идентичные SidebarRight.vue */
.settings-group {
  display: flex;
  flex-direction: column;
  position: relative;
  z-index: var(--z-header);
  
  &.is-disabled {
    opacity: 0.5;
    pointer-events: none;
    filter: grayscale(1);
  }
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

/* Специфичные стили для выпадающего списка Grok */
.grok-model-select {
  margin-top: 1rem;
  padding-top: 1rem;
  border-top: 0.0625rem solid rgba(var(--color-text-muted-rgb, 120, 120, 120), 0.2);
  animation: slideDownFade 0.3s ease-out forwards;
}

.sub-label {
  display: block;
  font-size: 0.75rem;
  color: var(--color-text-muted);
  margin-bottom: 0.5rem;
}

/* Плавное появление списка при включении тумблера */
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

/* Интерактивная карточка */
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

/* Эффект волны */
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

/* Поднимаем контент над волной */
.row-between, .grok-model-select {
  position: relative;
  z-index: 2;
}
</style>