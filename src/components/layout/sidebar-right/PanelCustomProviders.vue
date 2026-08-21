<script setup lang="ts">
/**
 * PanelCustomProviders — right-sidebar panel to add/edit/delete custom OpenAI- or
 * Gemini-compatible API providers. On save it fetches the provider's model list (to
 * validate the key/URL and populate models) and persists to `config.customProviders`.
 * Supports per-provider custom headers (JSON) and refreshing models.
 */
import { ref, computed } from 'vue';
import { useConfigStore, type CustomProvider } from '../../../stores/config';
import BaseButton from '../../ui/BaseButton.vue';
import BaseInput from '../../ui/BaseInput.vue';
import BaseTextarea from '../../ui/BaseTextarea.vue';
import BaseDropdown from '../../ui/BaseDropdown.vue';
import BaseSpinner from '../../ui/BaseSpinner.vue';
import { Plus, Trash2, Edit2, Check, X, RefreshCw } from 'lucide-vue-next';
import { fetchOpenAIModels } from '../../../api/openai';
import { fetchAvailableModels } from '../../../api/gemini';
import { fetchHermesModels } from '../../../api/hermes';

const config = useConfigStore();

const isAdding = ref(false);
const isSaving = ref(false);
const saveError = ref('');
const editingId = ref<string | null>(null);

const newProvider = ref<Partial<CustomProvider>>({
  name: '',
  type: 'openai',
  baseUrl: '',
  apiKey: '',
  models: ''
});

const providerTypeOptions = [
  { value: 'openai', label: 'OpenAI Compatible' },
  { value: 'gemini', label: 'Gemini Compatible' },
  { value: 'hermes', label: 'Hermes Agent' }
];

// Open a blank add form.
const startAdding = () => {
  newProvider.value = { name: '', type: 'openai', baseUrl: '', apiKey: '', models: '', customHeaders: '' };
  isAdding.value = true;
  editingId.value = null;
  saveError.value = '';
};

const cancelEditing = () => {
  isAdding.value = false;
  editingId.value = null;
  saveError.value = '';
};

const baseUrlPlaceholder = computed(() => {
  if (newProvider.value.type === 'hermes') return 'https://your-hermes-server.com/v1 or http://127.0.0.1:8642/v1';
  if (newProvider.value.type === 'gemini') return 'https://generativelanguage.googleapis.com/v1beta';
  return 'https://api.openai.com/v1';
});

const namePlaceholder = computed(() => {
  if (newProvider.value.type === 'hermes') return 'e.g. Hermes Agent or Cloud Hermes';
  return 'e.g. Groq, OpenRouter, Together AI';
});

const apiKeyPlaceholder = computed(() => {
  if (newProvider.value.type === 'hermes') return 'sk-... / API_SERVER_KEY (if enabled on server)';
  return 'sk-...';
});

// Parse the custom-headers JSON string into an object, throwing on invalid/non-object input.
const parseCustomHeaders = (headersStr?: string): Record<string, string> | undefined => {
  if (!headersStr || !headersStr.trim()) return undefined;
  try {
    const parsed = JSON.parse(headersStr);
    if (typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error("Headers must be a JSON object");
    }
    return parsed;
  } catch (err) {
    throw new Error("Invalid JSON format for custom headers");
  }
};

// Fetch the available model names for a provider, dispatching to OpenAI, Gemini, or Hermes API.
const fetchModelsForProvider = async (providerType: string, apiKey: string, baseUrl: string, customHeaders?: string) => {
  const headersObj = parseCustomHeaders(customHeaders);
  if (providerType === 'openai') {
    return await fetchOpenAIModels(apiKey, baseUrl, headersObj);
  } else if (providerType === 'hermes') {
    return await fetchHermesModels(apiKey, baseUrl, headersObj);
  } else {
    const models = await fetchAvailableModels(apiKey, baseUrl, headersObj);
    return models.map(m => m.name.replace('models/', ''));
  }
};

// Validate, fetch the model list, then add or update the provider in the config store.
const saveProvider = async () => {
  if (!newProvider.value.name || !newProvider.value.baseUrl) {
    return;
  }
  
  isSaving.value = true;
  saveError.value = '';
  
  try {
    const fetchedModels = await fetchModelsForProvider(
      newProvider.value.type as string,
      newProvider.value.apiKey || '',
      newProvider.value.baseUrl,
      newProvider.value.customHeaders
    );
    
    if (!fetchedModels || fetchedModels.length === 0) {
      throw new Error("No models found. Please check API key and URL.");
    }
    
    newProvider.value.models = fetchedModels.join(',');
    
    if (editingId.value) {
      const idx = config.customProviders.findIndex(p => p.id === editingId.value);
      if (idx !== -1) {
        config.customProviders[idx] = { ...config.customProviders[idx], ...newProvider.value as CustomProvider };
      }
    } else {
      config.customProviders.push({
        id: crypto.randomUUID(),
        ...newProvider.value as CustomProvider
      });
    }
    
    cancelEditing();
  } catch (err: any) {
    console.error("Save provider error:", err);
    saveError.value = err.message || 'Failed to fetch models';
  } finally {
    isSaving.value = false;
  }
};

// Re-fetch and update the model list for an existing provider.
const refreshModels = async (provider: CustomProvider) => {
  isSaving.value = true;
  try {
    const fetchedModels = await fetchModelsForProvider(provider.type, provider.apiKey, provider.baseUrl, provider.customHeaders);
    if (fetchedModels && fetchedModels.length > 0) {
      provider.models = fetchedModels.join(',');
    }
  } catch (err) {
    console.error("Refresh provider models error:", err);
  } finally {
    isSaving.value = false;
  }
};

// Load an existing provider into the form for editing.
const editProvider = (provider: CustomProvider) => {
  newProvider.value = { ...provider };
  editingId.value = provider.id;
  isAdding.value = true;
  saveError.value = '';
};

const deleteProvider = (id: string) => {
  config.customProviders = config.customProviders.filter(p => p.id !== id);
};
</script>

<template>
  <div class="settings-group">
    <div class="group-header">
      <label class="group-label mb-0">Custom Providers</label>
      <BaseButton v-if="!isAdding" variant="ghost" size="icon" @click="startAdding">
        <Plus :size="16" />
      </BaseButton>
    </div>

    <div class="providers-list">
      <div v-for="provider in config.customProviders" :key="provider.id" class="provider-card">
        <div class="provider-info">
          <div class="provider-name">{{ provider.name }}</div>
          <div class="provider-type">{{ provider.type === 'hermes' ? 'Hermes Agent' : (provider.type === 'openai' ? 'OpenAI' : 'Gemini') }} ({{ provider.models?.split(',').length || 0 }} models)</div>
        </div>
        <div class="provider-actions">
          <BaseButton variant="ghost" size="icon" @click="refreshModels(provider)" :disabled="isSaving" title="Refresh models">
            <RefreshCw :size="14" :class="{ 'spinning': isSaving }" />
          </BaseButton>
          <BaseButton variant="ghost" size="icon" @click="editProvider(provider)" :disabled="isSaving">
            <Edit2 :size="14" />
          </BaseButton>
          <BaseButton variant="ghost" size="icon" class="text-danger" @click="deleteProvider(provider.id)" :disabled="isSaving">
            <Trash2 :size="14" />
          </BaseButton>
        </div>
      </div>
      
      <div v-if="config.customProviders.length === 0 && !isAdding" class="empty-state">
        No custom providers added yet.
      </div>
    </div>

    <!-- Edit/Add Form -->
    <div v-if="isAdding" class="provider-form card-box mt-2">
      <div class="form-title">{{ editingId ? 'Edit Provider' : 'Add Provider' }}</div>
      
      <div class="form-fields">
        <BaseInput v-model="newProvider.name" label="Provider Name" :placeholder="namePlaceholder" />
        
        <BaseDropdown
          v-model="newProvider.type"
          :options="providerTypeOptions"
          label="API Type"
        />
        
        <BaseInput v-model="newProvider.baseUrl" label="Base URL" :placeholder="baseUrlPlaceholder" />
        
        <BaseInput v-model="newProvider.apiKey" type="password" label="API Key" :placeholder="apiKeyPlaceholder" />
        
        <BaseTextarea v-model="newProvider.customHeaders" label="Custom Headers (JSON)" placeholder='{"X-Hermes-Session-Key": "my-session"}' />
      </div>

      <div v-if="saveError" class="error-text">
        {{ saveError }}
      </div>

      <div class="form-actions mt-3">
        <BaseButton variant="secondary" size="sm" @click="cancelEditing" :disabled="isSaving">
          <X :size="14" /> Cancel
        </BaseButton>
        <BaseButton variant="primary" size="sm" @click="saveProvider" :disabled="!newProvider.name || !newProvider.baseUrl || isSaving">
          <BaseSpinner v-if="isSaving" size="sm" color="var(--color-on-accent)" />
          <Check v-else :size="14" /> Save
        </BaseButton>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.settings-group { display: flex; flex-direction: column; gap: 0.5rem; margin-bottom: 1rem; }
.group-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.group-label { font-size: 0.8rem; color: var(--color-text-muted); font-weight: 600; }
.mb-0 { margin-bottom: 0; }
.mt-2 { margin-top: 0.5rem; }
.mt-3 { margin-top: 1rem; }

.providers-list {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.provider-card {
  background: var(--color-background-soft);
  border: 0.0625rem solid rgba(var(--color-text-muted-rgb, 120, 120, 120), 0.2);
  border-radius: var(--radius-md);
  padding: 0.75rem;
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.provider-info {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.provider-name {
  font-weight: 500;
  font-size: 0.9rem;
  color: var(--color-text-primary);
}

.provider-type {
  font-size: 0.75rem;
  color: var(--color-text-muted);
}

.provider-actions {
  display: flex;
  gap: 0.25rem;
}

.text-danger {
  color: var(--color-error);
}

.empty-state {
  text-align: center;
  padding: 1rem;
  color: var(--color-text-muted);
  font-size: 0.85rem;
  background: var(--color-background-soft);
  border-radius: var(--radius-md);
  border: 0.0625rem dashed rgba(var(--color-text-muted-rgb, 120, 120, 120), 0.3);
}

.card-box { 
  background: var(--color-card); 
  border: 0.0625rem solid rgba(var(--color-text-muted-rgb, 120, 120, 120), 0.3); 
  border-radius: var(--radius-lg); 
  padding: 1rem; 
}

.provider-form {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.form-title {
  font-weight: 600;
  font-size: 0.95rem;
  margin-bottom: 0.5rem;
}

.form-fields {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.form-actions {
  display: flex;
  justify-content: flex-end;
  gap: 0.5rem;
}

.error-text {
  color: var(--color-error);
  font-size: 0.8rem;
  margin-top: 0.5rem;
  padding: 0.5rem;
  background: rgba(var(--color-error-rgb, 255, 100, 100), 0.1);
  border-radius: var(--radius-sm);
}

@keyframes spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}
.spinning { animation: spin 1s linear infinite; }
</style>