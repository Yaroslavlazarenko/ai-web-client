<!-- src/components/layout/sidebar-right/PanelCustomProviders.vue -->
<script setup lang="ts">
/**
 * PanelCustomProviders — right-sidebar panel listing custom OpenAI-, Gemini- or
 * Hermes-compatible API providers. Clicking a card (or "+") opens a modal form to
 * edit (or add) a single provider, mirroring the MCP server form. On save it fetches
 * the provider's model list (to validate the key/URL and populate models) and persists
 * to `config.customProviders`. Custom headers are edited as key/value rows and stored
 * as a JSON string.
 */
import { ref, computed } from 'vue';
import { useConfigStore, type CustomProvider } from '../../../stores/config';
import BaseButton from '../../ui/BaseButton.vue';
import BaseModal from '../../ui/BaseModal.vue';
import BaseDropdown from '../../ui/BaseDropdown.vue';
import { Plus, X, RefreshCw, Plug } from 'lucide-vue-next';
import { fetchOpenAIModels } from '../../../api/openai';
import { fetchAvailableModels } from '../../../api/gemini';
import { fetchHermesModels } from '../../../api/hermes';

type ProviderType = CustomProvider['type'];

const config = useConfigStore();

const providerTypeOptions = [
  { value: 'openai', label: 'OpenAI Compatible' },
  { value: 'gemini', label: 'Gemini Compatible' },
  { value: 'hermes', label: 'Hermes Agent' }
];

const typeLabels: Record<ProviderType, string> = {
  openai: 'OpenAI',
  gemini: 'Gemini',
  hermes: 'Hermes Agent'
};

// Short card subtitle: "<type> · <N> models".
const providerSubtitle = (provider: CustomProvider) => {
  const count = provider.models ? provider.models.split(',').filter(Boolean).length : 0;
  return `${typeLabels[provider.type] || provider.type} · ${count} model${count === 1 ? '' : 's'}`;
};

// --- Provider form modal state ---
const isFormOpen = ref(false);
const editingId = ref<string | null>(null);
const isSaving = ref(false);
const formError = ref('');
const confirmingDelete = ref(false);

const formName = ref('');
const formType = ref<ProviderType>('openai');
const formBaseUrl = ref('');
const formApiKey = ref('');
const formHeaders = ref<{ key: string; value: string }[]>([]);

// Id of the provider whose model list is currently being refreshed from its card.
const refreshingId = ref<string | null>(null);

const baseUrlPlaceholder = computed(() => {
  if (formType.value === 'hermes') return 'e.g. http://127.0.0.1:8642/v1';
  if (formType.value === 'gemini') return 'https://generativelanguage.googleapis.com/v1beta';
  return 'https://api.openai.com/v1';
});

const namePlaceholder = computed(() => {
  if (formType.value === 'hermes') return 'e.g. Hermes Agent or Cloud Hermes';
  return 'e.g. Groq, OpenRouter, Together AI';
});

const apiKeyPlaceholder = computed(() => {
  if (formType.value === 'hermes') return 'sk-... / API_SERVER_KEY (if enabled on server)';
  return 'sk-...';
});

// Convert the stored JSON headers string into editable key/value rows.
const headersToRows = (headersStr?: string) => {
  if (!headersStr || !headersStr.trim()) return [];
  try {
    const parsed = JSON.parse(headersStr);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return [];
    return Object.entries(parsed).map(([key, value]) => ({ key, value: String(value) }));
  } catch {
    return [];
  }
};

// Build the headers object from the form rows, skipping rows without a name.
const rowsToHeaders = (): Record<string, string> | undefined => {
  const headers: Record<string, string> = {};
  for (const h of formHeaders.value) {
    const k = h.key.trim();
    if (k) headers[k] = h.value.trim();
  }
  return Object.keys(headers).length ? headers : undefined;
};

// Parse a stored custom-headers JSON string into an object (used for card refreshes).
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
const fetchModelsForProvider = async (providerType: ProviderType, apiKey: string, baseUrl: string, headers?: Record<string, string>) => {
  if (providerType === 'openai') {
    return await fetchOpenAIModels(apiKey, baseUrl, headers);
  } else if (providerType === 'hermes') {
    return await fetchHermesModels(apiKey, baseUrl, headers);
  } else {
    const models = await fetchAvailableModels(apiKey, baseUrl, headers);
    return models.map(m => m.name.replace('models/', ''));
  }
};

// Reset the form to a blank "add" state and open the modal.
const openAddModal = () => {
  editingId.value = null;
  formName.value = '';
  formType.value = 'openai';
  formBaseUrl.value = '';
  formApiKey.value = '';
  formHeaders.value = [];
  formError.value = '';
  confirmingDelete.value = false;
  isFormOpen.value = true;
};

// Populate the form from an existing provider and open the modal in "edit" mode.
const openEditModal = (provider: CustomProvider) => {
  editingId.value = provider.id;
  formName.value = provider.name;
  formType.value = provider.type;
  formBaseUrl.value = provider.baseUrl;
  formApiKey.value = provider.apiKey || '';
  formHeaders.value = headersToRows(provider.customHeaders);
  formError.value = '';
  confirmingDelete.value = false;
  isFormOpen.value = true;
};

const closeFormModal = () => {
  if (isSaving.value) return;
  isFormOpen.value = false;
};

const addHeader = () => {
  formHeaders.value.push({ key: '', value: '' });
};

const removeHeader = (index: number) => {
  formHeaders.value.splice(index, 1);
};

// Validate the form, fetch the model list, then add or update the provider.
const saveProvider = async () => {
  formError.value = '';
  const name = formName.value.trim();
  const baseUrl = formBaseUrl.value.trim();

  if (!name) {
    formError.value = 'Provider name is required.';
    return;
  }
  if (!baseUrl) {
    formError.value = 'Base URL is required.';
    return;
  }
  if (config.customProviders.some(p => p.name === name && p.id !== editingId.value)) {
    formError.value = 'A provider with this name already exists.';
    return;
  }

  const headers = rowsToHeaders();
  isSaving.value = true;

  try {
    const fetchedModels = await fetchModelsForProvider(formType.value, formApiKey.value.trim(), baseUrl, headers);
    if (!fetchedModels || fetchedModels.length === 0) {
      throw new Error("No models found. Please check API key and URL.");
    }

    const data = {
      name,
      type: formType.value,
      baseUrl,
      apiKey: formApiKey.value.trim(),
      models: fetchedModels.join(','),
      customHeaders: headers ? JSON.stringify(headers) : ''
    };

    if (editingId.value) {
      const idx = config.customProviders.findIndex(p => p.id === editingId.value);
      if (idx !== -1) {
        config.customProviders[idx] = { ...config.customProviders[idx], ...data };
      }
    } else {
      config.customProviders.push({ id: crypto.randomUUID(), ...data });
    }

    isFormOpen.value = false;
  } catch (err: any) {
    console.error("Save provider error:", err);
    formError.value = err.message || 'Failed to fetch models';
  } finally {
    isSaving.value = false;
  }
};

// Delete the edited provider; the first click arms the button, the second confirms.
const deleteProvider = () => {
  if (!editingId.value) return;
  if (!confirmingDelete.value) {
    confirmingDelete.value = true;
    return;
  }
  config.customProviders = config.customProviders.filter(p => p.id !== editingId.value);
  isFormOpen.value = false;
};

// Re-fetch and update the model list for an existing provider.
const refreshModels = async (provider: CustomProvider) => {
  if (refreshingId.value) return;
  refreshingId.value = provider.id;
  try {
    const fetchedModels = await fetchModelsForProvider(
      provider.type, provider.apiKey, provider.baseUrl, parseCustomHeaders(provider.customHeaders)
    );
    if (fetchedModels && fetchedModels.length > 0) {
      provider.models = fetchedModels.join(',');
    }
  } catch (err) {
    console.error("Refresh provider models error:", err);
  } finally {
    refreshingId.value = null;
  }
};
</script>

<template>
  <div class="settings-group">
    <div class="group-header">
      <label class="group-label">Custom Providers</label>
      <button class="header-btn" @click="openAddModal" title="Add Provider">
        <Plus :size="14" />
      </button>
    </div>

    <div class="providers-list">
      <div
        v-for="provider in config.customProviders"
        :key="provider.id"
        class="card-box interactive-card"
        @click="openEditModal(provider)"
        title="Edit provider"
      >
        <div class="row-between">
          <div class="provider-info">
            <Plug class="provider-icon" :size="18" />
            <div class="provider-text">
              <span class="provider-title">{{ provider.name }}</span>
              <span class="provider-desc">{{ providerSubtitle(provider) }}</span>
            </div>
          </div>
          <button
            class="icon-btn"
            :class="{ 'is-active': refreshingId === provider.id }"
            @click.stop="refreshModels(provider)"
            :disabled="!!refreshingId"
            title="Refresh models"
          >
            <RefreshCw :size="16" :class="{ spinning: refreshingId === provider.id }" />
          </button>
        </div>
      </div>

      <button v-if="config.customProviders.length === 0" class="empty-card" @click="openAddModal">
        <Plus :size="14" /> Add a custom provider
      </button>
    </div>

    <!-- Provider Form Modal -->
    <BaseModal :isOpen="isFormOpen" @close="closeFormModal" :title="editingId ? 'Edit Provider' : 'Add Provider'">
      <form class="edit-form" @submit.prevent="saveProvider">
        <div class="form-group">
          <label>Provider Name <span class="required">*</span></label>
          <input type="text" v-model="formName" class="text-input" :placeholder="namePlaceholder" />
        </div>

        <div class="form-row">
          <div class="form-group url-group">
            <label>Base URL <span class="required">*</span></label>
            <input type="text" v-model="formBaseUrl" class="text-input" :placeholder="baseUrlPlaceholder" />
          </div>

          <div class="form-group type-group">
            <label>API Type <span class="required">*</span></label>
            <BaseDropdown v-model="formType" :options="providerTypeOptions" />
          </div>
        </div>

        <div class="form-group">
          <label>API Key</label>
          <input type="password" v-model="formApiKey" class="text-input" :placeholder="apiKeyPlaceholder" autocomplete="off" />
        </div>

        <div class="form-group">
          <div class="headers-header">
            <label>Custom Headers (Optional)</label>
            <BaseButton type="button" variant="secondary" size="sm" @click="addHeader">
              <Plus :size="14" style="margin-right: 0.25rem;" /> Add Header
            </BaseButton>
          </div>

          <div v-if="formHeaders.length > 0" class="headers-list">
            <div v-for="(header, index) in formHeaders" :key="index" class="header-row">
              <input type="text" v-model="header.key" class="text-input" placeholder="Header-Name" style="flex: 1;" />
              <input type="text" v-model="header.value" class="text-input" placeholder="Value" style="flex: 2;" />
              <button type="button" class="icon-btn delete-btn" @click="removeHeader(index)" title="Remove Header">
                <X :size="16" />
              </button>
            </div>
          </div>
          <div v-else class="empty-headers">
            No custom headers configured.
          </div>
        </div>

        <div v-if="formError" class="error-msg">{{ formError }}</div>
        <div v-else-if="isSaving" class="saving-hint">Fetching models to verify the connection…</div>

        <!-- Hidden submit so Enter in any field saves the form -->
        <button type="submit" hidden></button>
      </form>

      <template #footer>
        <BaseButton
          v-if="editingId"
          variant="danger"
          class="delete-provider-btn"
          @click="deleteProvider"
          :disabled="isSaving"
        >
          {{ confirmingDelete ? 'Confirm Delete' : 'Delete' }}
        </BaseButton>
        <BaseButton variant="ghost" @click="closeFormModal" :disabled="isSaving">Cancel</BaseButton>
        <BaseButton variant="primary" @click="saveProvider" :loading="isSaving">
          {{ editingId ? 'Save Changes' : 'Add Provider' }}
        </BaseButton>
      </template>
    </BaseModal>
  </div>
</template>

<style scoped lang="scss">
.settings-group {
  display: flex;
  flex-direction: column;
}

.group-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 0.5rem;
}

.group-label {
  font-size: 0.8rem;
  color: var(--color-text-muted);
  font-weight: 600;
  margin-bottom: 0;
}

.header-btn {
  background: none;
  border: none;
  color: var(--color-text-muted);
  cursor: pointer;
  padding: 0.2rem;
  border-radius: var(--radius-sm);
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.2s ease;

  &:hover {
    color: var(--color-text-primary);
    background: var(--color-background-soft);
  }
}

.providers-list {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.card-box {
  background: var(--color-card);
  border: 0.0625rem solid rgba(var(--color-text-muted-rgb, 120, 120, 120), 0.3);
  padding: 1rem;
  border-radius: var(--radius-xl);
}

.interactive-card {
  cursor: pointer;
  user-select: none;
  -webkit-user-select: none;
  transition: background var(--transition-normal);

  &:hover {
    background: var(--color-background);
  }
}

.row-between {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.provider-info {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  min-width: 0;
}

.provider-icon {
  color: var(--color-text-primary);
  flex-shrink: 0;
}

.provider-text {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.provider-title {
  font-size: 0.85rem;
  color: var(--color-text-primary);
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.provider-desc {
  font-size: 0.7rem;
  color: var(--color-text-muted);
}

.icon-btn {
  background: none;
  border: none;
  padding: 0.25rem;
  color: var(--color-text-muted);
  cursor: pointer;
  border-radius: var(--radius-sm);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  transition: all 0.2s ease;

  &:hover:not(:disabled) {
    color: var(--color-text-primary);
    background: var(--color-background-soft);
  }

  &:disabled {
    cursor: default;
  }

  &.is-active {
    color: var(--accent-color);
  }
}

.delete-btn:hover:not(:disabled) {
  background: rgba(var(--color-error-rgb, 231, 76, 60), 0.1);
  color: var(--color-error);
}

.empty-card {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.375rem;
  width: 100%;
  padding: 1rem;
  background: none;
  color: var(--color-text-muted);
  font-size: 0.8rem;
  font-family: inherit;
  border: 0.0625rem dashed rgba(var(--color-text-muted-rgb, 120, 120, 120), 0.4);
  border-radius: var(--radius-xl);
  cursor: pointer;
  transition: all 0.2s ease;

  &:hover {
    color: var(--color-text-primary);
    border-color: var(--accent-color);
    background: var(--color-background-soft);
  }
}

/* Form (mirrors the MCP server form) */
.edit-form {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.form-group label {
  font-size: 0.85rem;
  font-weight: 500;
  margin-bottom: 0.5rem;
  display: block;
}

.required {
  color: var(--color-error);
}

.form-row {
  display: flex;
  gap: 1rem;

  .url-group { flex: 2; min-width: 0; }
  .type-group { flex: 1; min-width: 0; }

  @media (max-width: 30rem) {
    flex-direction: column;
  }
}

.text-input {
  background: var(--color-input);
  border: 0.0625rem solid var(--color-border);
  color: var(--color-text-primary);
  border-radius: 0.375rem;
  padding: 0.5rem;
  font-family: inherit;
  font-size: 0.85rem;
  width: 100%;
  box-sizing: border-box;

  &:focus {
    outline: none;
    border-color: var(--accent-color);
  }
}

.headers-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 0.5rem;

  label { margin-bottom: 0; }
}

.headers-list {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.header-row {
  display: flex;
  gap: 0.5rem;
  align-items: center;
}

.empty-headers {
  font-size: 0.8rem;
  color: var(--color-text-muted);
  font-style: italic;
  padding: 0.5rem;
  background: var(--color-background-soft);
  border-radius: 0.375rem;
  text-align: center;
}

.error-msg {
  color: var(--color-error);
  font-size: 0.85rem;
}

.saving-hint {
  color: var(--color-text-muted);
  font-size: 0.8rem;
}

.delete-provider-btn {
  margin-right: auto;
}

@keyframes spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}
.spinning { animation: spin 1s linear infinite; }
</style>
