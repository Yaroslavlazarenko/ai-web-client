<script setup lang="ts">
/**
 * ApiKeyModal — first-run credentials gate for the Gemini provider.
 * Visibility is driven by the auth store's `showAuthModal` flag; on save it stores
 * the API key/base URL and asks the config store to refresh the model list, surfacing
 * an inline error if the credentials are invalid or yield no models.
 */
import { ref } from 'vue';
import { useAuthStore } from '../../stores/auth';
import { useConfigStore } from '../../stores/config';
import BaseModal from '../ui/BaseModal.vue';
import BaseInput from '../ui/BaseInput.vue';
import BaseButton from '../ui/BaseButton.vue';

const auth = useAuthStore();
const config = useConfigStore();
const inputKey = ref(auth.apiKey);
const inputBaseUrl = ref(auth.baseUrl);
const localError = ref('');

// Persist credentials, then validate them by fetching the model list; show an inline error on failure.
const handleSave = async () => {
  const key = inputKey.value?.trim() || '';
  const url = inputBaseUrl.value?.trim() || '';
  
  if (!key) { 
    localError.value = 'API Key is required to continue'; 
    return; 
  }
  
  localError.value = '';
  
  try {
    auth.setCredentials(key, url); 
    await config.refreshModels(true);
    
    if (config.models.length === 0 && config.customProviders.length === 0) {
      throw new Error('No models available for this key');
    }
  } catch (err: any) {
    localError.value = 'Invalid API Key or Base URL. Please check your settings.';
  }
};
</script>

<template>
  <BaseModal :is-open="auth.showAuthModal" max-width="27.5rem" @close="() => {}" class="api-modal-override">
    <template #header>
      <div class="header-centered">
        <div class="icon-circle">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2zm0 18a8 8 0 1 1 8-8 8 8 0 0 1-8 8z"/><path d="M12 7v5l3 3"/>
          </svg>
        </div>
        <h2>Gemini Configuration</h2>
        <p>Enter your Google AI Studio credentials to start chatting.</p>
      </div>
    </template>

    <template #default>
      <div class="form-body" @keydown.enter="handleSave">
        <div class="input-group">
          <BaseInput v-model="inputKey" type="password" label="API Key" placeholder="AIzaSy..." />
          <a href="https://aistudio.google.com/app/apikey" target="_blank" class="helper-link">Get a free key from Google AI Studio →</a>
        </div>
        <div class="input-group">
          <BaseInput v-model="inputBaseUrl" type="text" label="Base URL (Optional)" placeholder="https://generativelanguage.googleapis.com" />
          <small>Change this only if you use a proxy or a local bridge.</small>
        </div>
        <div v-if="localError" class="error-msg">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
          </svg>
          {{ localError }}
        </div>
      </div>
    </template>

    <template #footer>
      <BaseButton class="submit-btn" :loading="config.isLoading" @click="handleSave">Save & Continue</BaseButton>
    </template>
  </BaseModal>
</template>

<style scoped lang="scss">
:deep(.modal-content) { border-radius: 1.25rem; box-shadow: 0 1.25rem 3.125rem rgba(0, 0, 0, 0.5); }
:deep(.modal-header) { padding: 2rem 2rem 1.25rem !important; border-bottom: none !important; display: block; }
:deep(.modal-body) { padding: 0 2rem 1.5rem !important; }
:deep(.modal-footer) { padding: 0 2rem 2rem !important; border-top: none !important; justify-content: center !important; }

.header-centered {
  text-align: center;
  h2 { margin: 0 0 0.5rem; color: var(--color-text-primary); font-size: 1.5rem; font-weight: 600; }
  p { color: var(--color-text-muted); font-size: 0.9rem; line-height: 1.4; margin: 0; }
}

.icon-circle { width: 3.125rem; height: 3.125rem; background: rgba(var(--accent-rgb), 0.1); color: var(--accent-color); border-radius: var(--radius-round); display: flex; align-items: center; justify-content: center; margin: 0 auto 1rem; }
.input-group { margin-bottom: 1.25rem; }
.helper-link { display: inline-block; margin-top: 0.5rem; color: var(--accent-color); font-size: 0.75rem; text-decoration: none; &:hover { text-decoration: underline; } }
small { display: block; margin-top: 0.375rem; color: var(--color-text-muted); font-size: 0.75rem; }
.error-msg { background: rgba(var(--accent-rgb), 0.1); color: var(--color-error); padding: 0.625rem 0.875rem; border-radius: 0.5rem; font-size: 0.8rem; display: flex; align-items: center; gap: 0.5rem; border: 0.0625rem solid rgba(255, 107, 107, 0.2); }

.base-button.submit-btn {
  width: 100% !important; background: var(--accent-color) !important; color: var(--color-on-accent) !important; border: none !important;
  padding: 0.875rem !important; border-radius: var(--radius-xl) !important; font-weight: 600 !important; font-size: 1rem !important;
  &:hover:not(:disabled) { background: var(--color-border) !important; transform: translateY(-0.0625rem); }
  &:disabled { background: var(--color-border) !important; color: var(--color-text-muted) !important; transform: none; }
}
</style>
