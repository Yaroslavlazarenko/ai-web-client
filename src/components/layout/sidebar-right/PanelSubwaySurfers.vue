<script setup lang="ts">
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
</script>

<template>
  <div class="settings-group">
    <div class="card-box">
      <div class="row-between" style="margin-bottom: 0.5rem;">
        <div class="flex-center" style="gap: 0.5rem; color: var(--color-text);">
          <Gamepad2 :size="16" />
          <span style="font-weight: 500;">Subway Surfers Mode</span>
        </div>
        <BaseSwitch v-model="ui.isSubwaySurfersMode" />
      </div>
      <div v-if="ui.isSubwaySurfersMode" style="margin-top: 0.75rem; padding-top: 0.75rem; border-top: 1px solid var(--color-border); display: flex; flex-direction: column; gap: 0.75rem;">
         <BaseDropdown 
          v-model="ui.subwaySurfersVisibility" 
          :options="visibilityOptions" 
        />
        <div>
          <div class="row-between" style="margin-bottom: 0.25rem;">
            <div class="flex-center" style="gap: 0.35rem; color: var(--color-text); font-size: 0.85rem;">
              <Zap :size="14" />
              <span>Game Speed</span>
            </div>
            <span style="font-size: 0.85rem; font-variant-numeric: tabular-nums; color: var(--color-text-muted);">{{ ui.subwaySurfersSpeed.toFixed(1) }}x</span>
          </div>
          <BaseRange v-model="ui.subwaySurfersSpeed" :min="0.5" :max="3" :step="0.1" />
        </div>
      </div>
      <div style="font-size: 0.8rem; color: var(--color-text-muted); margin-top: 0.75rem; line-height: 1.4;">
        Play Subway Surfers to keep your brain stimulated.
      </div>
    </div>
  </div>
</template>

<style scoped>
.settings-group { display: flex; flex-direction: column; }
.card-box { 
  background: var(--color-card); 
  border: 0.0625rem solid rgba(var(--color-text-muted-rgb, 120, 120, 120), 0.3); 
  padding: 1rem; 
  border-radius: var(--radius-xl); 
}
.row-between { display: flex; align-items: center; justify-content: space-between; }
.flex-center { display: flex; align-items: center; }
</style>
