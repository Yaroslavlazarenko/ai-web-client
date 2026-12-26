<!-- src/components/modals/ApiKeyModal.vue -->
<script setup lang="ts">
/**
 * ApiKeyModal / WelcomeModal — first-run configuration gate to set up the primary AI provider
 * (Gemini, OpenAI, Hermes) and optional MCP Relay settings (base URL and key).
 * Visibility is driven by the auth store's `showAuthModal` flag.
 */
import { ref, computed, watch } from 'vue';
import { useAuthStore } from '../../stores/auth';
import { useConfigStore, type CustomProvider, fetchModelsForProvider } from '../../stores/config';
import { useMcpStore } from '../../stores/mcp';
import { useUIStore } from '../../stores/ui';
import { applyRemoteConfig } from '../../composables/useConfigImport';
import BaseModal from '../ui/BaseModal.vue';
import BaseInput from '../ui/BaseInput.vue';
import BaseButton from '../ui/BaseButton.vue';
import { Sparkles, Zap, Server, Plug, AlertCircle, ExternalLink, X, Share2, Archive, Cpu } from 'lucide-vue-next';

const auth = useAuthStore();
const config = useConfigStore();
const mcp = useMcpStore();
const ui = useUIStore();

const hasConfiguredProvider = computed(() => {
  return Boolean(auth.apiKey || config.customProviders.length > 0);
});

// Setup modes: 'quick' (simple 1-key login for entire network) vs 'custom' (granular URLs/keys)
const hasQuickEndpoints = Boolean(
  (import.meta.env.VITE_GEMINI_API_BASE_URL || '').trim() ||
  (import.meta.env.VITE_UTILS_API_BASE_URL || '').trim()
);
const defaultSetupMode = (): 'quick' | 'custom' =>
  hasConfiguredProvider.value || !hasQuickEndpoints ? 'custom' : 'quick';
const setupMode = ref<'quick' | 'custom'>(defaultSetupMode());
const quickApiKey = ref(auth.apiKey || '');

type ProviderType = 'gemini' | 'openai' | 'anthropic' | 'hermes';

// Initial provider type: Gemini if configured or default, otherwise if custom provider exists use its type
const initialProviderType = (): ProviderType => {
  if (auth.apiKey) return 'gemini';
  if (config.customProviders.length > 0) return config.customProviders[0].type;
  return 'gemini';
};

const selectedType = ref<ProviderType>(initialProviderType());

// Provider-specific input state to preserve inputs when toggling types
const geminiKey = ref(auth.apiKey || '');
const geminiBaseUrl = ref(auth.baseUrl || '');

const initialOpenAI = config.customProviders.find(p => p.type === 'openai');
const openaiName = ref(initialOpenAI?.name || 'OpenAI');
const openaiUrl = ref(initialOpenAI?.baseUrl || 'https://api.openai.com/v1');
const openaiKey = ref(initialOpenAI?.apiKey || '');

const initialAnthropic = config.customProviders.find(p => p.type === 'anthropic');
const anthropicName = ref(initialAnthropic?.name || 'Anthropic');
const anthropicUrl = ref(initialAnthropic?.baseUrl || 'https://api.anthropic.com');
const anthropicKey = ref(initialAnthropic?.apiKey || '');

const initialHermes = config.customProviders.find(p => p.type === 'hermes');
const hermesName = ref(initialHermes?.name || 'Hermes Agent');
const hermesUrl = ref(initialHermes?.baseUrl || 'http://127.0.0.1:8642/v1');
const hermesKey = ref(initialHermes?.apiKey || '');

// MCP Relay inputs (optional)
const mcpRelayUrl = ref(mcp.relayUrl || '');
const mcpRelayKey = ref(mcp.relayApiKey || '');

const localError = ref('');
const isSaving = ref(false);

watch(() => auth.showAuthModal, (isOpen) => {
  if (isOpen) {
    setupMode.value = defaultSetupMode();
    quickApiKey.value = auth.apiKey || '';
    geminiKey.value = auth.apiKey || '';
    geminiBaseUrl.value = auth.baseUrl || '';
    mcpRelayUrl.value = mcp.relayUrl || '';
    mcpRelayKey.value = mcp.relayApiKey || '';
    localError.value = '';
  }
}, { immediate: true });

const providerOptions = [
  {
    type: 'gemini' as ProviderType,
    title: 'Google Gemini',
    desc: 'Google AI Studio models',
    icon: Sparkles
  },
  {
    type: 'openai' as ProviderType,
    title: 'OpenAI Compatible',
    desc: 'OpenAI, OpenRouter, Groq, Ollama',
    icon: Zap
  },
  {
    type: 'anthropic' as ProviderType,
    title: 'Anthropic (Claude)',
    desc: 'Claude API or compatible proxy',
    icon: Cpu
  },
  {
    type: 'hermes' as ProviderType,
    title: 'Hermes Agent',
    desc: 'Local or cloud Hermes agent',
    icon: Server
  }
];

const closeModal = () => {
  if (hasConfiguredProvider.value) {
    auth.showAuthModal = false;
    localError.value = '';
  }
};

const handleSave = async () => {
  localError.value = '';
  isSaving.value = true;
  const hadConfiguredProvider = hasConfiguredProvider.value;

  try {
    // QUICK MODE: One unified key configures AI Gateway, UtilityHub, and MCP Relay!
    if (setupMode.value === 'quick') {
      const key = quickApiKey.value.trim();
      if (!key) {
        throw new Error('Please enter your API Key to log in.');
      }

      const defaultGatewayUrl = (import.meta.env.VITE_GEMINI_API_BASE_URL || '').trim().replace(/\/+$/, '');
      const defaultRelayUrl = (import.meta.env.VITE_MCP_RELAY_URL || '').trim().replace(/\/+$/, '');
      const defaultUtilsUrl = (import.meta.env.VITE_UTILS_API_BASE_URL || '').trim().replace(/\/+$/, '');

      if (!defaultGatewayUrl && !defaultUtilsUrl) {
        throw new Error('Quick login endpoints are not configured in this build. Please use Custom URLs & Providers.');
      }

      let defaultGatewayHost = '';
      try {
        if (defaultGatewayUrl) defaultGatewayHost = new URL(defaultGatewayUrl).hostname.toLowerCase();
      } catch {}

      // 1. Try to bootstrap live services with the user-provided key via UtilityHub
      let liveConfigApplied = false;
      if (defaultUtilsUrl) {
        try {
          const liveTokenResp = await fetch(`${defaultUtilsUrl}/share/live-token?_t=${Date.now()}`, {
            headers: { 'X-API-Key': key }
          });
          if (liveTokenResp.ok) {
            const tokenData = await liveTokenResp.json();
            if (tokenData.token) {
              const configResp = await fetch(`${defaultUtilsUrl}/share/${encodeURIComponent(tokenData.token)}?_t=${Date.now()}`, {
                cache: 'no-store'
              });
              if (configResp.ok) {
                const remotePreset = await configResp.json();
                remotePreset.toolsApiKey = key;
                remotePreset.mcpApiKey = key;
                if (Array.isArray(remotePreset.providers) && defaultGatewayHost) {
                  for (const p of remotePreset.providers) {
                    if (p.baseUrl && String(p.baseUrl).toLowerCase().includes(defaultGatewayHost)) {
                      p.apiKey = key;
                    }
                  }
                }
                if (Array.isArray(remotePreset.mcpServers)) {
                  for (const s of remotePreset.mcpServers) {
                    if (s.headers && s.headers['X-API-Key']) {
                      s.headers['X-API-Key'] = key;
                    }
                  }
                }
                await applyRemoteConfig(remotePreset, { refreshLive: true });
                liveConfigApplied = true;
              }
            }
          }
        } catch (liveErr) {
          console.warn('Could not bootstrap live preset with key, falling back to basic auth setup:', liveErr);
        }
      }

      if (!liveConfigApplied) {
        if (!defaultGatewayUrl) {
          throw new Error('Could not bootstrap services automatically and no default gateway URL is configured. Please use Custom URLs & Providers.');
        }
        auth.setCredentials(key, defaultGatewayUrl);
        if (defaultRelayUrl) mcp.setRelayConfig(defaultRelayUrl, key);
        if (defaultUtilsUrl) {
          config.toolsApiKey = key;
          config.toolsBackendUrl = defaultUtilsUrl;
        }
        await config.refreshModels(true);
      }

      if (config.models.length === 0) {
        throw new Error('Could not connect to AI Gateway with this key. Please verify credentials.');
      }

      if (!config.selectedModelId) {
        config.selectedModelId = 'gemini-smartest';
      }

      auth.showAuthModal = false;
      return;
    }

    // CUSTOM MODE: Detailed manual settings
    // 1. Save optional MCP relay config if entered
    mcp.setRelayConfig(mcpRelayUrl.value, mcpRelayKey.value);

    // 2. Validate and save selected provider
    if (selectedType.value === 'gemini') {
      const key = geminiKey.value.trim();
      const url = geminiBaseUrl.value.trim();

      if (!key) {
        throw new Error('API Key is required for Google Gemini.');
      }

      auth.setCredentials(key, url);
      await config.refreshModels(true);

      if (config.models.length === 0) {
        throw new Error('No models found for this Gemini API key or URL. Please verify credentials.');
      }

      // Sync into customProviders so it appears in the Custom Providers list
      const modelsList = config.models
        .map(m => m?.name?.replace(/^models\//, ''))
        .filter(Boolean)
        .join(',');

      const existingIdx = config.customProviders.findIndex(p => p.type === 'gemini');
      const providerName = url.includes('google') ? 'Google Gemini' : 'Gemini Proxy';

      if (existingIdx !== -1) {
        config.customProviders[existingIdx] = {
          ...config.customProviders[existingIdx],
          name: config.customProviders[existingIdx].name || providerName,
          type: 'gemini',
          baseUrl: url,
          apiKey: key,
          models: modelsList
        };
      } else {
        config.customProviders.unshift({
          id: crypto.randomUUID(),
          name: providerName,
          type: 'gemini',
          baseUrl: url,
          apiKey: key,
          models: modelsList
        });
      }

      if (!config.selectedModelId) {
        const flashModel = config.models.find(m => m?.name?.includes('flash'))?.name;
        config.selectedModelId = flashModel || config.models[0]?.name || '';
      }
    } else if (selectedType.value === 'openai') {
      const name = openaiName.value.trim() || 'OpenAI';
      const url = openaiUrl.value.trim();
      const key = openaiKey.value.trim();

      if (!url) {
        throw new Error('Base URL is required for OpenAI-compatible provider.');
      }

      const fetchedModels = await fetchModelsForProvider('openai', key, url);
      if (!fetchedModels || fetchedModels.length === 0) {
        throw new Error('Could not fetch models from the provider endpoint. Please check Base URL and API Key.');
      }

      const existingIdx = config.customProviders.findIndex(p => p.name.toLowerCase() === name.toLowerCase());
      let providerId: string;

      if (existingIdx !== -1) {
        providerId = config.customProviders[existingIdx].id;
        config.customProviders[existingIdx] = {
          ...config.customProviders[existingIdx],
          name,
          type: 'openai',
          baseUrl: url,
          apiKey: key,
          models: fetchedModels.join(',')
        };
      } else {
        providerId = crypto.randomUUID();
        const newProvider: CustomProvider = {
          id: providerId,
          name,
          type: 'openai',
          baseUrl: url,
          apiKey: key,
          models: fetchedModels.join(',')
        };
        config.customProviders.push(newProvider);
      }

      if (!config.selectedModelId || !config.models.length) {
        config.selectedModelId = `${providerId}::${fetchedModels[0]}`;
      }
    } else if (selectedType.value === 'anthropic') {
      const name = anthropicName.value.trim() || 'Anthropic';
      const url = anthropicUrl.value.trim() || 'https://api.anthropic.com';
      const key = anthropicKey.value.trim();

      if (!url) {
        throw new Error('Base URL is required for Anthropic provider.');
      }

      const fetchedModels = await fetchModelsForProvider('anthropic', key, url);
      if (!fetchedModels || fetchedModels.length === 0) {
        throw new Error('Could not fetch models from the Anthropic endpoint. Please check Base URL and API Key.');
      }

      const existingIdx = config.customProviders.findIndex(p => p.name.toLowerCase() === name.toLowerCase());
      let providerId: string;

      if (existingIdx !== -1) {
        providerId = config.customProviders[existingIdx].id;
        config.customProviders[existingIdx] = {
          ...config.customProviders[existingIdx],
          name,
          type: 'anthropic',
          baseUrl: url,
          apiKey: key,
          models: fetchedModels.join(',')
        };
      } else {
        providerId = crypto.randomUUID();
        const newProvider: CustomProvider = {
          id: providerId,
          name,
          type: 'anthropic',
          baseUrl: url,
          apiKey: key,
          models: fetchedModels.join(',')
        };
        config.customProviders.push(newProvider);
      }

      if (!config.selectedModelId || !config.models.length) {
        config.selectedModelId = `${providerId}::${fetchedModels[0]}`;
      }
    } else if (selectedType.value === 'hermes') {
      const name = hermesName.value.trim() || 'Hermes Agent';
      const url = hermesUrl.value.trim();
      const key = hermesKey.value.trim();

      if (!url) {
        throw new Error('Base URL is required for Hermes Agent.');
      }

      const fetchedModels = await fetchModelsForProvider('hermes', key, url);
      if (!fetchedModels || fetchedModels.length === 0) {
        throw new Error('Could not fetch models from Hermes endpoint. Please check Base URL and server status.');
      }

      const existingIdx = config.customProviders.findIndex(p => p.name.toLowerCase() === name.toLowerCase());
      let providerId: string;

      if (existingIdx !== -1) {
        providerId = config.customProviders[existingIdx].id;
        config.customProviders[existingIdx] = {
          ...config.customProviders[existingIdx],
          name,
          type: 'hermes',
          baseUrl: url,
          apiKey: key,
          models: fetchedModels.join(',')
        };
      } else {
        providerId = crypto.randomUUID();
        const newProvider: CustomProvider = {
          id: providerId,
          name,
          type: 'hermes',
          baseUrl: url,
          apiKey: key,
          models: fetchedModels.join(',')
        };
        config.customProviders.push(newProvider);
      }

      if (!config.selectedModelId || !config.models.length) {
        config.selectedModelId = `${providerId}::${fetchedModels[0]}`;
      }
    }

    // Dismiss modal on success
    auth.showAuthModal = false;
  } catch (err: any) {
    localError.value = err?.message || 'Failed to connect to provider. Please check your settings.';
    auth.showAuthModal = true;
    if (!hadConfiguredProvider) {
      config.customProviders = [];
      try {
        localStorage.removeItem('gemini_custom_providers');
      } catch {}
    }
  } finally {
    isSaving.value = false;
  }
};
</script>

<template>
  <BaseModal
    :is-open="auth.showAuthModal"
    max-width="36rem"
    @close="closeModal"
    class="api-modal-override"
  >
    <template #header>
      <div class="welcome-header">
        <button
          v-if="hasConfiguredProvider"
          class="close-btn"
          @click="closeModal"
          title="Close"
          type="button"
        >
          <X :size="18" />
        </button>

        <div class="icon-circle">
          <Sparkles v-if="selectedType === 'gemini'" :size="24" />
          <Zap v-else-if="selectedType === 'openai'" :size="24" />
          <Cpu v-else-if="selectedType === 'anthropic'" :size="24" />
          <Server v-else :size="24" />
        </div>

        <h2>{{ hasConfiguredProvider ? 'Provider & MCP Settings' : 'Welcome to AI Web Client' }}</h2>
        <p>{{ hasConfiguredProvider ? 'Configure your primary AI provider and optional MCP relay proxy.' : 'Add your first AI provider to start chatting. You can also connect an MCP relay.' }}</p>
      </div>
    </template>

    <template #default>
      <div class="form-body" @keydown.enter.prevent="handleSave">
        <!-- Mode Switcher: Quick Single-Key Login vs Advanced Custom URLs -->
        <div v-if="hasQuickEndpoints" class="mode-tabs">
          <button
            type="button"
            class="mode-tab-btn"
            :class="{ active: setupMode === 'quick' }"
            @click="setupMode = 'quick'"
          >
            ⚡ Quick Key Login
          </button>
          <button
            type="button"
            class="mode-tab-btn"
            :class="{ active: setupMode === 'custom' }"
            @click="setupMode = 'custom'"
          >
            ⚙️ Custom URLs & Providers
          </button>
        </div>

        <div class="import-shortcuts-row">
          <button 
            type="button" 
            class="import-invite-btn"
            @click="auth.showAuthModal = false; ui.openConfigShareModal();"
          >
            <Share2 :size="14" />
            <span>Import config link or JSON</span>
          </button>
          <button 
            type="button" 
            class="import-invite-btn"
            @click="auth.showAuthModal = false; ui.openBackupModal('import');"
          >
            <Archive :size="14" />
            <span>Restore Backup (.zip)</span>
          </button>
        </div>

        <!-- QUICK MODE -->
        <template v-if="setupMode === 'quick'">
          <div class="quick-intro-box">
            <span class="quick-intro-title">🔑 Unified Network Access</span>
            <p class="quick-intro-desc">
              Entering your access key automatically configures the AI Gateway, MCP Relay Tools, and UtilityHub services in one click.
            </p>
          </div>

          <div class="input-group">
            <BaseInput
              v-model="quickApiKey"
              type="password"
              label="Unified Access API Key"
              placeholder="your-access-api-key"
            />
            <small>Used seamlessly across Universal Gateway, MCP Relay, and UtilityHub.</small>
          </div>
        </template>

        <!-- CUSTOM / ADVANCED MODE -->
        <template v-else>
          <!-- Provider Type Selector -->
          <div class="section-title">Select Provider</div>
        <div class="provider-grid">
          <button
            v-for="opt in providerOptions"
            :key="opt.type"
            type="button"
            class="provider-card"
            :class="{ active: selectedType === opt.type }"
            @click="selectedType = opt.type"
          >
            <component :is="opt.icon" :size="20" class="provider-icon" />
            <div class="provider-text">
              <span class="provider-title">{{ opt.title }}</span>
              <span class="provider-desc">{{ opt.desc }}</span>
            </div>
          </button>
        </div>

        <!-- Provider Specific Fields -->
        <div class="provider-fields">
          <!-- Gemini -->
          <template v-if="selectedType === 'gemini'">
            <div class="input-group">
              <BaseInput
                v-model="geminiKey"
                type="password"
                label="API Key"
                placeholder="AIzaSy..."
              />
              <a
                href="https://aistudio.google.com/app/apikey"
                target="_blank"
                rel="noopener noreferrer"
                class="helper-link"
              >
                Get a free key from Google AI Studio
                <ExternalLink :size="12" style="display: inline; vertical-align: middle; margin-left: 0.2rem;" />
              </a>
            </div>
            <div class="input-group">
              <BaseInput
                v-model="geminiBaseUrl"
                type="text"
                label="Base URL (Optional)"
                placeholder="https://generativelanguage.googleapis.com"
              />
              <small>Leave empty to use official Google API, or enter a custom proxy.</small>
            </div>
          </template>

          <!-- OpenAI -->
          <template v-else-if="selectedType === 'openai'">
            <div class="input-group">
              <BaseInput
                v-model="openaiName"
                type="text"
                label="Provider Name"
                placeholder="e.g. OpenAI, OpenRouter, Groq"
              />
            </div>
            <div class="input-group">
              <BaseInput
                v-model="openaiUrl"
                type="text"
                label="Base URL"
                placeholder="https://api.openai.com/v1"
              />
              <small>Endpoint URL supporting OpenAI-compatible /v1/chat/completions.</small>
            </div>
            <div class="input-group">
              <BaseInput
                v-model="openaiKey"
                type="password"
                label="API Key"
                placeholder="sk-..."
              />
            </div>
          </template>

          <!-- Anthropic -->
          <template v-else-if="selectedType === 'anthropic'">
            <div class="input-group">
              <BaseInput
                v-model="anthropicName"
                type="text"
                label="Provider Name"
                placeholder="e.g. Anthropic, Claude Proxy"
              />
            </div>
            <div class="input-group">
              <BaseInput
                v-model="anthropicUrl"
                type="text"
                label="Base URL"
                placeholder="https://api.anthropic.com"
              />
              <small>Endpoint URL supporting Anthropic Messages API (/v1/messages).</small>
            </div>
            <div class="input-group">
              <BaseInput
                v-model="anthropicKey"
                type="password"
                label="API Key"
                placeholder="sk-ant-..."
              />
            </div>
          </template>

          <!-- Hermes -->
          <template v-else-if="selectedType === 'hermes'">
            <div class="input-group">
              <BaseInput
                v-model="hermesName"
                type="text"
                label="Provider Name"
                placeholder="e.g. Hermes Agent"
              />
            </div>
            <div class="input-group">
              <BaseInput
                v-model="hermesUrl"
                type="text"
                label="Base URL"
                placeholder="http://127.0.0.1:8642/v1"
              />
              <small>Endpoint URL of your local or remote Hermes server.</small>
            </div>
            <div class="input-group">
              <BaseInput
                v-model="hermesKey"
                type="password"
                label="API Key (Optional)"
                placeholder="API_SERVER_KEY (if enabled on server)"
              />
            </div>
          </template>
        </div>

        <!-- MCP Relay Section (Optional) -->
        <div class="mcp-relay-box">
          <div class="mcp-relay-header">
            <div class="mcp-relay-title-row">
              <Plug :size="16" class="mcp-icon" />
              <span class="mcp-title">MCP Relay (Optional)</span>
            </div>
            <span class="mcp-subtitle">Configure an MCP relay proxy to forward Model Context Protocol tool requests.</span>
          </div>

          <div class="mcp-relay-grid">
            <div class="input-group no-margin">
              <BaseInput
                v-model="mcpRelayUrl"
                type="text"
                label="Relay Base URL (Optional)"
                placeholder="e.g. http://localhost:8000"
              />
            </div>
            <div class="input-group no-margin">
              <BaseInput
                v-model="mcpRelayKey"
                type="password"
                label="Relay Key (Optional)"
                placeholder="e.g. mcp-secret-key"
              />
            </div>
          </div>
        </div>
        </template>

        <!-- Error Message -->
        <div v-if="localError" class="error-msg">
          <AlertCircle :size="16" style="flex-shrink: 0;" />
          <span>{{ localError }}</span>
        </div>
      </div>
    </template>

    <template #footer>
      <div class="footer-actions">
        <BaseButton
          v-if="hasConfiguredProvider"
          variant="secondary"
          @click="closeModal"
          :disabled="isSaving || config.isLoading"
        >
          Cancel
        </BaseButton>
        <BaseButton
          class="submit-btn"
          variant="primary"
          :loading="isSaving || config.isLoading"
          @click="handleSave"
        >
          {{ hasConfiguredProvider ? 'Save Settings' : 'Save & Get Started' }}
        </BaseButton>
      </div>
    </template>
  </BaseModal>
</template>

<style scoped lang="scss">
.mode-tabs {
  display: flex;
  gap: 0.5rem;
  background: var(--surface-secondary, rgba(255, 255, 255, 0.05));
  padding: 0.25rem;
  border-radius: 0.5rem;
  margin-bottom: 1.25rem;
}

.mode-tab-btn {
  flex: 1;
  padding: 0.5rem 0.75rem;
  font-size: 0.85rem;
  font-weight: 600;
  border: none;
  background: transparent;
  color: var(--text-secondary, #94a3b8);
  border-radius: 0.375rem;
  cursor: pointer;
  transition: var(--transition-ui);

  &:hover {
    color: var(--text-primary, #f8fafc);
  }

  &.active {
    background: var(--surface-primary, rgba(255, 255, 255, 0.1));
    color: var(--text-primary, #f8fafc);
  }
}

.import-shortcuts-row {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.5rem;
  margin-bottom: 1rem;
}

.import-invite-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.4rem 0.85rem;
  font-size: 0.78rem;
  color: var(--color-primary, #4285f4);
  background: rgba(66, 133, 244, 0.08);
  border: 1px dashed rgba(66, 133, 244, 0.4);
  border-radius: 0.375rem;
  cursor: pointer;
  transition: var(--transition-ui);

  &:hover {
    background: rgba(66, 133, 244, 0.15);
    border-color: var(--color-primary, #4285f4);
  }
}

.quick-intro-box {
  background: rgba(59, 130, 246, 0.08);
  border: 1px solid rgba(59, 130, 246, 0.2);
  padding: 0.85rem 1rem;
  border-radius: 0.5rem;
  margin-bottom: 1.25rem;

  .quick-intro-title {
    font-size: 0.9rem;
    font-weight: 600;
    color: #60a5fa;
    display: block;
    margin-bottom: 0.25rem;
  }

  .quick-intro-desc {
    font-size: 0.8rem;
    color: var(--text-secondary, #94a3b8);
    margin: 0;
    line-height: 1.4;
  }
}

:deep(.modal-content) {
  border-radius: 1.25rem;
  box-shadow: 0 1.25rem 3.125rem rgba(0, 0, 0, 0.5);
  max-height: 90vh;
  display: flex;
  flex-direction: column;
}

:deep(.modal-header) {
  padding: 1.75rem 2rem 1rem !important;
  border-bottom: none !important;
  display: block;
  position: relative;
}

:deep(.modal-body) {
  padding: 0 2rem 1.25rem !important;
  overflow-y: auto;
}

:deep(.modal-footer) {
  padding: 1rem 2rem 1.75rem !important;
  border-top: 1px solid rgba(var(--color-text-muted-rgb, 120, 120, 120), 0.15) !important;
  justify-content: flex-end !important;
}

.welcome-header {
  text-align: center;
  position: relative;

  h2 {
    margin: 0 0 0.5rem;
    color: var(--color-text-primary);
    font-size: 1.35rem;
    font-weight: 600;
  }

  p {
    color: var(--color-text-muted);
    font-size: 0.85rem;
    line-height: 1.4;
    margin: 0;
  }
}

.close-btn {
  position: absolute;
  top: -0.5rem;
  right: -0.5rem;
  background: transparent;
  border: none;
  color: var(--color-text-muted);
  cursor: pointer;
  padding: 0.35rem;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: var(--transition-ui);

  &:hover {
    color: var(--color-text-primary);
    background: rgba(var(--color-text-muted-rgb, 120, 120, 120), 0.15);
  }
}

.icon-circle {
  width: 3.125rem;
  height: 3.125rem;
  background: rgba(var(--accent-rgb), 0.12);
  color: var(--accent-color);
  border-radius: var(--radius-round);
  display: flex;
  align-items: center;
  justify-content: center;
  margin: 0 auto 0.85rem;
  transition: var(--transition-ui);
}

.section-title {
  font-size: 0.8rem;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--color-text-muted);
  margin-bottom: 0.6rem;
}

.provider-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 0.6rem;
  margin-bottom: 1.25rem;

  @media (max-width: 580px) {
    grid-template-columns: 1fr;
  }
}

.provider-card {
  background: var(--color-background-soft);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  padding: 0.75rem 0.6rem;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 0.4rem;
  transition: var(--transition-ui);
  font-family: inherit;

  .provider-icon {
    color: var(--color-text-muted);
    transition: color 0.2s ease;
  }

  .provider-title {
    font-size: 0.82rem;
    font-weight: 600;
    color: var(--color-text-primary);
    display: block;
  }

  .provider-desc {
    font-size: 0.68rem;
    color: var(--color-text-muted);
    line-height: 1.2;
    display: block;
  }

  &:hover {
    border-color: rgba(var(--accent-rgb), 0.5);
    background: var(--color-card);

    .provider-icon {
      color: var(--accent-color);
    }
  }

  &.active {
    border-color: var(--accent-color);
    background: rgba(var(--accent-rgb), 0.08);
    box-shadow: 0 0 0 1px var(--accent-color);

    .provider-icon {
      color: var(--accent-color);
    }

    .provider-title {
      color: var(--accent-color);
    }
  }
}

.provider-fields {
  margin-bottom: 1rem;
}

.input-group {
  margin-bottom: 1rem;

  &.no-margin {
    margin-bottom: 0;
  }
}

.helper-link {
  display: inline-block;
  margin-top: 0.4rem;
  color: var(--accent-color);
  font-size: 0.75rem;
  text-decoration: none;

  &:hover {
    text-decoration: underline;
  }
}

small {
  display: block;
  margin-top: 0.35rem;
  color: var(--color-text-muted);
  font-size: 0.72rem;
  line-height: 1.3;
}

.mcp-relay-box {
  background: var(--color-background-soft);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  padding: 0.85rem 1rem 1rem;
  margin-top: 0.75rem;
  margin-bottom: 1rem;
}

.mcp-relay-header {
  margin-bottom: 0.75rem;

  .mcp-relay-title-row {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    font-size: 0.85rem;
    font-weight: 600;
    color: var(--color-text-primary);
  }

  .mcp-icon {
    color: var(--accent-color);
  }

  .mcp-subtitle {
    display: block;
    font-size: 0.72rem;
    color: var(--color-text-muted);
    margin-top: 0.2rem;
    line-height: 1.3;
  }
}

.mcp-relay-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.75rem;

  @media (max-width: 580px) {
    grid-template-columns: 1fr;
  }
}

.error-msg {
  background: rgba(255, 107, 107, 0.12);
  color: var(--color-error);
  padding: 0.65rem 0.85rem;
  border-radius: var(--radius-md);
  font-size: 0.8rem;
  display: flex;
  align-items: center;
  gap: 0.5rem;
  border: 1px solid rgba(255, 107, 107, 0.25);
  margin-top: 0.5rem;
  line-height: 1.4;
}

.footer-actions {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  width: 100%;
  justify-content: flex-end;
}

.submit-btn {
  background: var(--accent-color) !important;
  color: var(--color-on-accent) !important;
  border: none !important;
  font-weight: 600 !important;
  padding: 0.65rem 1.25rem !important;

  &:hover:not(:disabled) {
    filter: brightness(1.1);
  }
}
</style>
