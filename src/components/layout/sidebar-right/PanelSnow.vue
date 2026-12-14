<!-- src/components/layout/sidebar-right/PanelSnow.vue -->
<script setup lang="ts">
/**
 * PanelSnow — compact snow overlay controls shown beneath the Appearance row in the
 * right sidebar's Extra tab whenever the snow toggle button is enabled. Lets the user
 * switch between six snow styles and adjust live overlay opacity via the `ui` store.
 */
import { computed, type Component } from 'vue';
import { useUIStore, type SnowVariant } from '@/stores/ui';
import BaseRange from '@/components/ui/BaseRange.vue';
import {
  CloudSnow,
  Snowflake,
  Feather,
  Wind,
  Aperture,
  MousePointer2,
  Eye,
} from 'lucide-vue-next';

interface VariantOption {
  id: SnowVariant;
  label: string;
  description: string;
  icon: Component;
}

const ui = useUIStore();

const variantOptions: VariantOption[] = [
  {
    id: 'soft',
    label: 'Soft Drift',
    description: 'Classic cozy snowfall with 3-tier parallax depth and gentle sway.',
    icon: CloudSnow,
  },
  {
    id: 'crystals',
    label: 'Crystals',
    description: 'Detailed 6-point ice crystals rotating and tumbling smoothly.',
    icon: Snowflake,
  },
  {
    id: 'minimal',
    label: 'Fine Dust',
    description: 'Subtle, slow micro-snowflakes designed for minimal reading distraction.',
    icon: Feather,
  },
  {
    id: 'blizzard',
    label: 'Flurry',
    description: 'Wind-swept winter flurry with breathing gusts and motion streaks.',
    icon: Wind,
  },
  {
    id: 'bokeh',
    label: 'Bokeh',
    description: 'Dreamy soft-focus glowing snow orbs floating past crisp dust.',
    icon: Aperture,
  },
  {
    id: 'interactive',
    label: 'Breeze',
    description: 'Balanced snow that softly parts and swirls around your cursor.',
    icon: MousePointer2,
  },
];

const activeVariant = computed(
  () => variantOptions.find((v) => v.id === ui.snowVariant) || variantOptions[0]
);

const opacityPercent = computed(() => Math.round(ui.snowOpacity * 100));
</script>

<template>
  <div class="snow-panel card-box">
    <div class="section-block">
      <div class="row-between">
        <span class="sub-label">Snow Style</span>
        <span class="preview-pill">{{ activeVariant.label }}</span>
      </div>

      <div class="variant-grid" role="radiogroup" aria-label="Snow style">
        <button
          v-for="option in variantOptions"
          :key="option.id"
          type="button"
          class="variant-btn"
          :class="{ active: ui.snowVariant === option.id }"
          :aria-checked="ui.snowVariant === option.id"
          role="radio"
          @click="ui.snowVariant = option.id"
        >
          <component :is="option.icon" :size="13" class="variant-icon" />
          <span class="variant-name">{{ option.label }}</span>
        </button>
      </div>

      <p class="variant-desc">{{ activeVariant.description }}</p>
    </div>

    <div class="section-divider"></div>

    <div class="section-block" data-no-swipe>
      <div class="row-between opacity-header">
        <div class="opacity-label-group">
          <Eye :size="13" class="small-icon" />
          <span class="sub-label">Opacity</span>
        </div>
        <span class="opacity-value">{{ opacityPercent }}%</span>
      </div>
      <BaseRange
        v-model="ui.snowOpacity"
        :min="0.05"
        :max="1"
        :step="0.05"
      />
    </div>
  </div>
</template>

<style scoped lang="scss">
.snow-panel {
  margin-top: 0.55rem;
  background: var(--color-card);
  border: 0.0625rem solid rgba(var(--color-text-muted-rgb, 120, 120, 120), 0.3);
  border-radius: var(--radius-xl);
  padding: 0.8rem;
  display: flex;
  flex-direction: column;
  gap: 0.7rem;
  animation: snowPanelIn 0.22s ease-out forwards;
}

@keyframes snowPanelIn {
  from {
    opacity: 0;
    transform: translateY(-0.35rem);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

.section-block {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.section-divider {
  height: 0.0625rem;
  background: rgba(var(--color-text-muted-rgb, 120, 120, 120), 0.2);
}

.row-between {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.sub-label {
  font-size: 0.74rem;
  font-weight: 600;
  color: var(--color-text-muted);
}

.preview-pill {
  font-size: 0.66rem;
  font-weight: 600;
  color: var(--accent-color);
  background: rgba(var(--accent-rgb), 0.12);
  padding: 0.1rem 0.45rem;
  border-radius: 999px;
}

.variant-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.35rem;
}

.variant-btn {
  display: flex;
  align-items: center;
  gap: 0.38rem;
  padding: 0.42rem 0.55rem;
  border-radius: var(--radius-md);
  border: 0.0625rem solid var(--color-border);
  background: var(--color-input);
  color: var(--color-text-secondary);
  font-size: 0.73rem;
  font-weight: 600;
  cursor: pointer;
  text-align: left;
  min-width: 0;
  transition: all var(--transition-normal) ease;

  &:hover:not(.active) {
    color: var(--color-text-primary);
    border-color: var(--color-text-muted);
    background: var(--color-background-soft);
  }

  &.active {
    color: var(--accent-color);
    border-color: var(--accent-color);
    background: rgba(var(--accent-rgb), 0.12);

    .variant-icon {
      color: var(--accent-color);
    }
  }
}

.variant-icon {
  flex-shrink: 0;
  color: var(--color-text-muted);
  transition: color var(--transition-normal) ease;
}

.variant-name {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.variant-desc {
  margin: 0;
  font-size: 0.69rem;
  line-height: 1.35;
  color: var(--color-text-muted);
}

.opacity-header {
  margin-bottom: -0.15rem;
}

.opacity-label-group {
  display: flex;
  align-items: center;
  gap: 0.4rem;
}

.small-icon {
  color: var(--color-text-muted);
  flex-shrink: 0;
}

.opacity-value {
  font-size: 0.78rem;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: var(--color-text-secondary);
}
</style>
