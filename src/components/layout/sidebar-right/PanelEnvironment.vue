<!-- src/components/layout/sidebar-right/PanelEnvironment.vue -->
<script setup lang="ts">
/**
 * PanelEnvironment — right-sidebar panel showing the current API configuration: base URL
 * and whether an API key is set. Provides buttons to open the auth modal (edit/configure)
 * or clear credentials (logout). Reads/writes the auth store.
 */
import { useAuthStore } from '../../../stores/auth';
import BaseBadge from '../../ui/BaseBadge.vue';
import BaseButton from '../../ui/BaseButton.vue';
import { LogOut, KeyRound, Globe, Edit2 } from 'lucide-vue-next';

const auth = useAuthStore();
</script>

<template>
  <div class="settings-group mt-auto">
    <label class="group-label">API Configuration</label>
    <div class="card-box">
      
      <!-- Base URL Display -->
      <div class="config-section">
        <div class="config-header">
          <div class="header-left">
            <Globe :size="14" class="icon-muted" />
            <span class="label">Base URL</span>
          </div>
        </div>
        
        <div class="config-body mt-2 value-display">
          <span class="url-text" :title="auth.baseUrl">{{ auth.baseUrl }}</span>
        </div>
      </div>

      <div class="divider"></div>

      <!-- API Key Display -->
      <div class="config-section">
        <div class="config-header">
          <div class="header-left">
            <KeyRound :size="14" class="icon-muted" />
            <span class="label">API Key</span>
          </div>
          <BaseBadge :variant="auth.apiKey ? 'success' : 'error'" size="sm">
            {{ auth.apiKey ? 'Provided' : 'Missing' }}
          </BaseBadge>
        </div>
      </div>

      <div class="divider"></div>

      <!-- Actions -->
      <div class="actions-row">
        <BaseButton variant="secondary" size="sm" class="action-btn" @click="auth.showAuthModal = true">
          <Edit2 :size="14" /> {{ auth.apiKey ? 'Edit' : 'Configure' }}
        </BaseButton>
        <BaseButton variant="danger" size="sm" class="action-btn" @click="auth.logout" :disabled="!auth.apiKey">
          <LogOut :size="14" /> Clear
        </BaseButton>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.settings-group { display: flex; flex-direction: column; }
.mt-auto { margin-top: auto; }
.mt-2 { margin-top: 0.5rem; }
.group-label { font-size: 0.8rem; color: var(--color-text-muted); font-weight: 600; margin-bottom: 0.5rem; }
.card-box { 
  background: var(--color-card); 
  border: 0.0625rem solid rgba(var(--color-text-muted-rgb, 120, 120, 120), 0.3); 
  border-radius: var(--radius-xl); 
  padding: 1rem; 
}

.divider {
  height: 0.0625rem;
  background: rgba(var(--color-text-muted-rgb, 120, 120, 120), 0.2);
  margin: 0.75rem 0;
}

.config-section {
  display: flex;
  flex-direction: column;
}

.config-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  
  .header-left {
    display: flex;
    align-items: center;
    gap: 0.375rem;
  }
}

.label { color: var(--color-text-secondary); font-size: 0.75rem; font-weight: 500; }
.icon-muted { color: var(--color-text-muted); }

.value-display {
  background: var(--color-background-soft);
  padding: 0.5rem 0.75rem;
  border-radius: var(--radius-md);
  border: 0.0625rem solid rgba(var(--color-text-muted-rgb, 120, 120, 120), 0.1);
  font-family: 'Fira Code', monospace;
  font-size: 0.75rem;
}

.url-text {
  color: var(--color-text-primary);
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.actions-row {
  display: flex;
  gap: 0.5rem;
  
  .action-btn {
    flex: 1;
    display: flex;
    justify-content: center;
    align-items: center;
    gap: 0.375rem;
  }

  :deep(.base-button.var-secondary) {
    border-color: rgba(var(--color-text-muted-rgb, 120, 120, 120), 0.3);
  }

  :deep(.base-button.var-danger) {
    border: 0.0625rem solid rgba(var(--color-error-rgb), 0.3) !important;
  }
}
</style>