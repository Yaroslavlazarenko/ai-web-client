<!-- src/components/layout/sidebar/right/PanelEnvironment.vue -->
<script setup lang="ts">
import { useAuthStore } from '../../../stores/auth';
import BaseBadge from '../../ui/BaseBadge.vue';
import BaseButton from '../../ui/BaseButton.vue';
import { LogOut } from 'lucide-vue-next';

const auth = useAuthStore();
</script>

<template>
  <div class="settings-group mt-auto">
    <label class="group-label">Environment</label>
    <div class="card-box p-0">
      <div class="env-row">
        <span class="label">Gemini API</span>
        <BaseBadge :variant="auth.apiKey ? 'success' : 'error'" size="sm">
          {{ auth.apiKey ? 'Authorized' : 'Missing' }}
        </BaseBadge>
      </div>
      <div class="env-row">
        <span class="label">Voice (Mistral)</span>
        <BaseBadge variant="success" size="sm">
          Backend Stream
        </BaseBadge>
      </div>
      <div class="env-row">
        <span class="label">Provider</span>
        <span class="val-text">Google AI Studio</span>
      </div>
      <div class="env-row">
        <span class="label">Endpoint</span>
        <span class="url-text" :title="auth.baseUrl">{{ auth.baseUrl.replace('https://', '') }}</span>
      </div>

      <div class="env-row justify-center" v-if="auth.apiKey" style="border-bottom: none; padding-top: 0.75rem;">
        <BaseButton variant="danger" size="sm" @click="auth.logout" style="border: 0.0625rem solid rgba(var(--color-error-rgb), 0.3) !important;">
          <LogOut :size="14" /> Reset API Credentials
        </BaseButton>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.settings-group { display: flex; flex-direction: column; }
.mt-auto { margin-top: auto; }
.group-label { font-size: 0.8rem; color: var(--color-text-muted); font-weight: 600; margin-bottom: 0.5rem; }
.card-box { 
  background: var(--color-card); 
  border: 0.0625rem solid rgba(var(--color-text-muted-rgb, 120, 120, 120), 0.3); 
  border-radius: var(--radius-xl); 
  padding: 0 1rem; 
}
.env-row {
  display: flex; justify-content: space-between; align-items: center; padding: 0.75rem 0; border-bottom: 0.0625rem solid rgba(var(--color-text-muted-rgb, 120, 120, 120), 0.2); font-size: 0.75rem;
  &.justify-center { justify-content: center; }
  .label { color: var(--color-text-muted); }
  .val-text { color: var(--color-text-secondary); }
  .url-text { color: var(--color-text-muted); max-width: 8.125rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
}
</style>