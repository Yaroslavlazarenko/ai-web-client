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
        <span class="label">Voice (Groq)</span>
        <BaseBadge :variant="auth.groqApiKey ? 'success' : 'default'" size="sm">
          {{ auth.groqApiKey ? 'Ready' : 'Not Configured' }}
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

      <div class="env-row justify-center" v-if="auth.apiKey" style="border-bottom: none; padding-top: 12px;">
        <BaseButton variant="danger" size="sm" @click="auth.logout">
          <LogOut :size="14" /> Reset API Credentials
        </BaseButton>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.settings-group { display: flex; flex-direction: column; }
.mt-auto { margin-top: auto; }
.group-label { font-size: 0.8rem; color: #888; font-weight: 600; margin-bottom: 8px; }
.card-box { background: #1e1e1e; border: 1px solid #2a2a2a; border-radius: 12px; padding: 0 16px; }
.env-row {
  display: flex; justify-content: space-between; align-items: center; padding: 12px 0; border-bottom: 1px solid #252525; font-size: 0.75rem;
  &.justify-center { justify-content: center; }
  .label { color: #555; }
  .val-text { color: #aaa; }
  .url-text { color: #444; max-width: 130px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
}
</style>