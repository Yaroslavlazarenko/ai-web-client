<script setup lang="ts">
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
const inputGroqKey = ref(auth.groqApiKey);
const localError = ref('');

const handleSave = async () => {
  const key = inputKey.value.trim();
  const url = inputBaseUrl.value.trim();
  const groqKey = inputGroqKey.value.trim(); // <--- Добавили
  if (!key) { localError.value = 'API Key is required to continue'; return; }
  localError.value = '';
  try {
    auth.setCredentials(key, url, groqKey); // <--- Передаем 3-й аргумент
    await config.refreshModels()
    if (config.models.length === 0) throw new Error('No models available for this key');
  } catch (err: any) {
    localError.value = 'Invalid API Key or Base URL. Please check your settings.';
  }
};
</script>

<template>
  <BaseModal :is-open="auth.showAuthModal" max-width="440px" @close="() => {}" class="api-modal-override">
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
          <BaseInput v-model="inputGroqKey" type="password" label="Groq API Key (Voice Input)" placeholder="gsk_..." />
          <a href="https://console.groq.com/keys" target="_blank" class="helper-link">Optional. Get a free key from Groq for Whisper voice input →</a>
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
:deep(.modal-content) { border-radius: 20px; box-shadow: 0 20px 50px rgba(0, 0, 0, 0.5); }
:deep(.modal-header) { padding: 32px 32px 20px !important; border-bottom: none !important; display: block; }
:deep(.modal-body) { padding: 0 32px 24px !important; }
:deep(.modal-footer) { padding: 0 32px 32px !important; border-top: none !important; justify-content: center !important; }

.header-centered {
  text-align: center;
  h2 { margin: 0 0 8px; color: #fff; font-size: 1.5rem; font-weight: 600; }
  p { color: #888; font-size: 0.9rem; line-height: 1.4; margin: 0; }
}

.icon-circle { width: 50px; height: 50px; background: rgba(var(--accent-rgb), 0.1); color: var(--accent-color); border-radius: 50%; display: flex; align-items: center; justify-content: center; margin: 0 auto 16px; }
.input-group { margin-bottom: 20px; }
.helper-link { display: inline-block; margin-top: 8px; color: var(--accent-color); font-size: 0.75rem; text-decoration: none; &:hover { text-decoration: underline; } }
small { display: block; margin-top: 6px; color: #555; font-size: 0.75rem; }
.error-msg { background: rgba(255, 107, 107, 0.1); color: #ff6b6b; padding: 10px 14px; border-radius: 8px; font-size: 0.8rem; display: flex; align-items: center; gap: 8px; border: 1px solid rgba(255, 107, 107, 0.2); }

.base-button.submit-btn {
  width: 100% !important; background: #fff !important; color: #000 !important; border: none !important;
  padding: 14px !important; border-radius: 12px !important; font-weight: 600 !important; font-size: 1rem !important;
  &:hover:not(:disabled) { background: #e0e0e0 !important; transform: translateY(-1px); }
  &:disabled { background: #333 !important; color: #666 !important; transform: none; }
}
</style>