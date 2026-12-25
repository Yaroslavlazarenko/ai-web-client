<!-- src/components/modals/ConfigShareModal.vue -->
<script setup lang="ts">
/**
 * ConfigShareModal — export, share via link/code, and import Custom Providers & MCP servers.
 * Lets users cherry-pick specific providers/servers or transfer everything seamlessly.
 */
import { ref, computed, watch, onMounted } from 'vue';
import { useUIStore } from '../../stores/ui';
import { useAuthStore } from '../../stores/auth';
import { useConfigStore, type CustomProvider } from '../../stores/config';
import { useMcpStore, type McpServerConfig } from '../../stores/mcp';
import BaseModal from '../ui/BaseModal.vue';
import BaseButton from '../ui/BaseButton.vue';
import { safeBtoa, safeAtob } from '../../utils/textUtils';
import { applyRemoteConfig, type RemoteShareConfig } from '../../composables/useConfigImport';
import {
  Share2, Download, Upload, Copy, Check, Server, Cpu, Link, Code2, AlertCircle, Sparkles
} from 'lucide-vue-next';

const ui = useUIStore();
const auth = useAuthStore();
const configStore = useConfigStore();
const mcpStore = useMcpStore();

const activeTab = ref<'export' | 'import'>('export');

// Export selections
const selectedProviderIds = ref<string[]>([]);
const selectedMcpIds = ref<string[]>([]);
const includeApiKeys = ref(true);
const includeMcpRelayUrl = ref(true);

// State for results & copying
const generatedCode = ref('');
const shareUrl = ref('');
const shortCloudUrl = ref('');
const liveInviteUrl = ref('');
const isCreatingCloudLink = ref(false);
const copiedField = ref<'code' | 'url' | 'cloud' | 'live' | null>(null);

// Import state
const importInput = ref('');
const importError = ref('');
const parsedImport = ref<RemoteShareConfig | null>(null);

const importSelectedProviders = ref<string[]>([]);
const importSelectedMcps = ref<string[]>([]);
const importMcpRelay = ref(false);
const importSuccessMsg = ref('');

// Auto-select all on modal open or auto-load if opened with a share link
const handleOpenChange = (isOpen: boolean) => {
  if (isOpen) {
    selectedProviderIds.value = configStore.customProviders.map(p => p.id);
    // Exclude Agent / internal execution MCP by default from export
    selectedMcpIds.value = mcpStore.servers
      .filter(s => !/agent/i.test(s.name))
      .map(s => s.id);
    generatedCode.value = '';
    shareUrl.value = '';
    copiedField.value = null;
    importError.value = '';
    parsedImport.value = null;
    importSuccessMsg.value = '';

    // Check if opened with a share link in the URL hash or search
    const currentHash = window.location.hash || '';
    const currentSearch = window.location.search || '';
    let foundConfig = '';
    if (currentHash.includes('config=')) {
      foundConfig = currentHash.split('config=')[1]?.split('&')[0] || '';
    } else if (currentSearch.includes('config=')) {
      const match = currentSearch.match(/[?&]config=([^&]+)/);
      if (match) foundConfig = decodeURIComponent(match[1]);
    }

    if (foundConfig) {
      activeTab.value = 'import';
      importInput.value = foundConfig;
      handleParseInput();
    } else {
      activeTab.value = 'export';
      importInput.value = '';
      liveInviteUrl.value = '';
      fetchLiveInviteLink();
      buildExportPayload();
    }
  }
};
watch(() => ui.isConfigShareModalOpen, handleOpenChange);
// The modal is loaded on first use, so it is usually mounted already open
onMounted(() => handleOpenChange(ui.isConfigShareModalOpen));

async function fetchLiveInviteLink() {
  try {
    const apiKey = configStore.getEffectiveToolsApiKey();
    if (!apiKey) return;
    const utilsBase = configStore.getEffectiveToolsUrl();
    const resp = await fetch(`${utilsBase}/share/live-token?_t=${Date.now()}`, {
      headers: { 'X-API-Key': apiKey },
      cache: 'no-store'
    });
    if (resp.ok) {
      const data = await resp.json();
      if (data.token) {
        liveInviteUrl.value = `${window.location.origin}/c/${data.token}`;
      }
    }
  } catch (e) {
    console.warn('Failed to fetch live invite token:', e);
  }
}

const allProvidersSelected = computed({
  get: () => selectedProviderIds.value.length === configStore.customProviders.length && configStore.customProviders.length > 0,
  set: (val: boolean) => {
    selectedProviderIds.value = val ? configStore.customProviders.map(p => p.id) : [];
    buildExportPayload();
  }
});

const allMcpsSelected = computed({
  get: () => selectedMcpIds.value.length === mcpStore.servers.length && mcpStore.servers.length > 0,
  set: (val: boolean) => {
    selectedMcpIds.value = val ? mcpStore.servers.map(s => s.id) : [];
    buildExportPayload();
  }
});

const totalSelectedCount = computed(() => {
  return selectedProviderIds.value.length + selectedMcpIds.value.length;
});

function toggleProvider(id: string) {
  if (selectedProviderIds.value.includes(id)) {
    selectedProviderIds.value = selectedProviderIds.value.filter(x => x !== id);
  } else {
    selectedProviderIds.value.push(id);
  }
  buildExportPayload();
}

function toggleMcp(id: string) {
  if (selectedMcpIds.value.includes(id)) {
    selectedMcpIds.value = selectedMcpIds.value.filter(x => x !== id);
  } else {
    selectedMcpIds.value.push(id);
  }
  buildExportPayload();
}

function buildExportPayload() {
  const providersToExport = configStore.customProviders
    .filter(p => selectedProviderIds.value.includes(p.id))
    .map(p => {
      const copy: any = { ...p };
      delete copy.id;
      if (!includeApiKeys.value) {
        copy.apiKey = '';
      }
      return copy;
    });

  const mcpsToExport = mcpStore.servers
    .filter(s => selectedMcpIds.value.includes(s.id) && !/agent/i.test(s.name))
    .map(s => {
      const copy: any = { ...s };
      delete copy.id;
      if (!includeApiKeys.value) {
        copy.apiKey = '';
        if (copy.headers) {
          const sanitizedHeaders: Record<string, string> = {};
          for (const [k, v] of Object.entries(copy.headers)) {
            if (/key|token|auth|secret|bearer/i.test(k)) {
              sanitizedHeaders[k] = '';
            } else {
              sanitizedHeaders[k] = v as string;
            }
          }
          copy.headers = sanitizedHeaders;
        }
      }
      return copy;
    });

  const payload = {
    version: 2,
    app: 'ai-web-client',
    createdAt: new Date().toISOString(),
    providers: providersToExport,
    mcpServers: mcpsToExport,
    mcpProxyUrl: includeMcpRelayUrl.value ? (mcpStore.customProxyUrl || undefined) : undefined,
    mcpApiKey: (includeMcpRelayUrl.value && includeApiKeys.value) ? (mcpStore.customApiKey || undefined) : undefined,
    toolsBackendUrl: configStore.getEffectiveToolsUrl() || undefined,
    toolsApiKey: includeApiKeys.value ? (configStore.getEffectiveToolsApiKey() || undefined) : undefined,
    skills: configStore.skills.map(s => ({
      id: s.id,
      name: s.name,
      enabled: s.enabled,
      builtin: Boolean(s.builtin),
      ...(s.builtin ? {} : { content: s.content })
    }))
  };

  const jsonStr = JSON.stringify(payload);
  const b64 = safeBtoa(jsonStr);
  generatedCode.value = b64;

  const currentUrl = new URL(window.location.href);
  currentUrl.searchParams.delete('config');
  currentUrl.hash = `config=${b64}`;
  shareUrl.value = currentUrl.toString();

  // Create short cloud share link via Utils backend
  createShortCloudLink(payload);
}

let createCloudTimer: any = null;
async function createShortCloudLink(payload: any) {
  if (createCloudTimer) clearTimeout(createCloudTimer);
  createCloudTimer = setTimeout(async () => {
    try {
      isCreatingCloudLink.value = true;
      const utilsBase = configStore.getEffectiveToolsUrl();
      const apiKey = configStore.getEffectiveToolsApiKey();
      const resp = await fetch(`${utilsBase}/share`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-API-Key': apiKey
        },
        body: JSON.stringify({
          name: 'Shared Preset',
          config: payload
        })
      });
      if (resp.ok) {
        const data = await resp.json();
        if (data.token) {
          shortCloudUrl.value = `${window.location.origin}/c/${data.token}`;
        }
      }
    } catch (e) {
      console.warn('Failed to generate short cloud link:', e);
    } finally {
      isCreatingCloudLink.value = false;
    }
  }, 300);
}

watch(includeApiKeys, () => {
  buildExportPayload();
});

function copyToClipboard(text: string, type: 'code' | 'url' | 'cloud' | 'live') {
  navigator.clipboard.writeText(text);
  copiedField.value = type;
  setTimeout(() => {
    if (copiedField.value === type) copiedField.value = null;
  }, 2500);
}

function downloadJsonFile() {
  const jsonStr = safeAtob(generatedCode.value);
  const blob = new Blob([jsonStr], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `ai-config-export-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

// Parse input in Import Tab
async function handleParseInput() {
  importError.value = '';
  parsedImport.value = null;
  importSuccessMsg.value = '';

  let raw = importInput.value.trim();
  if (!raw) return;

  // Handle /c/<token> short cloud links or token input
  let token = '';
  if (raw.includes('/c/')) {
    token = raw.split('/c/')[1]?.split('?')[0]?.split('#')[0] || '';
  } else if (/^[a-zA-Z0-9_-]{8,16}$/.test(raw) && !raw.startsWith('{')) {
    token = raw;
  }

  if (token) {
    try {
      const utilsBase = configStore.getEffectiveToolsUrl();
      const resp = await fetch(`${utilsBase}/share/${encodeURIComponent(token)}?_t=${Date.now()}`, {
        cache: 'no-store'
      });
      if (resp.ok) {
        const data = await resp.json();
        parsedImport.value = data;
        importSelectedProviders.value = (data.providers || []).map((_: any, idx: number) => String(idx));
        importSelectedMcps.value = (data.mcpServers || []).map((_: any, idx: number) => String(idx));
        importMcpRelay.value = Boolean(data.mcpProxyUrl && (!mcpStore.customProxyUrl || data.isLiveInvite));
        return;
      } else {
        throw new Error('Config token not found or expired on server');
      }
    } catch (e: any) {
      importError.value = `Failed to fetch cloud config: ${e.message}`;
      return;
    }
  }

  // Handle URL with hash or query parameter
  if (raw.includes('#config=')) {
    raw = raw.split('#config=')[1];
  } else if (raw.includes('config=')) {
    const match = raw.match(/[?&]config=([^&]+)/);
    if (match) raw = decodeURIComponent(match[1]);
  }

  let jsonStr = '';
  try {
    if (raw.startsWith('{')) {
      jsonStr = raw;
    } else {
      jsonStr = safeAtob(raw);
    }

    const data = JSON.parse(jsonStr);
    if (!data || (typeof data !== 'object')) {
      throw new Error('Invalid JSON format');
    }

    parsedImport.value = data;
    importSelectedProviders.value = (data.providers || []).map((_: any, idx: number) => String(idx));
    importSelectedMcps.value = (data.mcpServers || []).map((_: any, idx: number) => String(idx));
    // Only pre-check relay overwrite if user doesn't have an existing one configured
    importMcpRelay.value = Boolean(data.mcpProxyUrl && !mcpStore.customProxyUrl);
  } catch (e: any) {
    importError.value = `Failed to parse config: ${e.message || 'Corrupted or invalid code'}`;
  }
}

async function handleApplyImport() {
  if (!parsedImport.value) return;

  const { addedProvidersCount, addedMcpsCount } = await applyRemoteConfig(parsedImport.value, {
    selectedProviderIndices: importSelectedProviders.value.map(Number),
    selectedMcpIndices: importSelectedMcps.value.map(Number),
    applyMcpRelay: importMcpRelay.value,
    refreshLive: true
  });

  importSuccessMsg.value = `Successfully imported ${addedProvidersCount} provider(s) and ${addedMcpsCount} MCP server(s)!`;
  if (window.location.hash.includes('config=')) {
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }
  setTimeout(() => {
    ui.isConfigShareModalOpen = false;
  }, 1600);
}

function handleFileInput(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (ev) => {
    importInput.value = ev.target?.result as string || '';
    handleParseInput();
  };
  reader.readAsText(file);
}
</script>

<template>
  <BaseModal
    :is-open="ui.isConfigShareModalOpen"
    max-width="40rem"
    title="Transfer & Share Configuration"
    @close="ui.isConfigShareModalOpen = false"
  >
    <div class="modal-body-wrapper">
      <!-- Tabs header -->
      <div class="tabs-nav">
        <button 
          class="tab-btn" 
          :class="{ active: activeTab === 'export' }"
          @click="activeTab = 'export'"
        >
          <Share2 :size="16" />
          Export & Share
        </button>
        <button 
          class="tab-btn" 
          :class="{ active: activeTab === 'import' }"
          @click="activeTab = 'import'"
        >
          <Upload :size="16" />
          Import
        </button>
      </div>

      <!-- EXPORT TAB -->
      <div v-if="activeTab === 'export'" class="tab-pane">
        <p class="tab-desc">
          Select custom AI providers and MCP servers to bundle into a shareable link, code, or JSON file.
        </p>

        <!-- Providers checklist -->
        <div class="config-group">
          <div class="group-header">
            <div class="group-title">
              <Cpu :size="16" />
              <span>Custom Providers ({{ configStore.customProviders.length }})</span>
            </div>
            <label class="select-all-label" v-if="configStore.customProviders.length > 0">
              <input type="checkbox" v-model="allProvidersSelected" />
              Select All
            </label>
          </div>

          <div v-if="configStore.customProviders.length === 0" class="empty-list">
            No custom providers configured yet.
          </div>
          <div v-else class="items-list">
            <label 
              v-for="prov in configStore.customProviders" 
              :key="prov.id" 
              class="item-checkbox-card"
              :class="{ selected: selectedProviderIds.includes(prov.id) }"
            >
              <input 
                type="checkbox" 
                :checked="selectedProviderIds.includes(prov.id)"
                @change="toggleProvider(prov.id)"
              />
              <div class="item-info">
                <div class="item-name">{{ prov.name }}</div>
                <div class="item-sub">{{ prov.type.toUpperCase() }} · {{ prov.baseUrl }}</div>
              </div>
            </label>
          </div>
        </div>

        <!-- MCP checklist -->
        <div class="config-group">
          <div class="group-header">
            <div class="group-title">
              <Server :size="16" />
              <span>MCP Servers ({{ mcpStore.servers.length }})</span>
            </div>
            <label class="select-all-label" v-if="mcpStore.servers.length > 0">
              <input type="checkbox" v-model="allMcpsSelected" />
              Select All
            </label>
          </div>

          <div v-if="mcpStore.servers.length === 0" class="empty-list">
            No MCP servers configured yet.
          </div>
          <div v-else class="items-list">
            <template v-for="s in mcpStore.servers" :key="s.id">
              <label 
                v-if="!/agent/i.test(s.name)"
                class="item-checkbox-card"
                :class="{ selected: selectedMcpIds.includes(s.id) }"
              >
                <input 
                  type="checkbox" 
                  :checked="selectedMcpIds.includes(s.id)"
                  @change="toggleMcp(s.id)"
                />
                <div class="item-info">
                  <div class="item-name">{{ mcpStore.resolveServerDisplayName(s) }}</div>
                  <div class="item-sub">{{ s.type.toUpperCase() }} · {{ s.url }}</div>
                </div>
              </label>
            </template>
          </div>
        </div>

        <!-- Options -->
        <div class="export-options">
          <label class="option-row" style="margin-bottom: 0.65rem;">
            <input type="checkbox" v-model="includeApiKeys" />
            <div>
              <span class="option-title">Include API Keys & Auth Headers</span>
              <span class="option-desc">Keep keys inside the export. Uncheck if sharing publicly with others.</span>
            </div>
          </label>
          <label class="option-row" v-if="mcpStore.customProxyUrl">
            <input type="checkbox" v-model="includeMcpRelayUrl" />
            <div>
              <span class="option-title">Include MCP Relay Bridge URL</span>
              <span class="option-desc">{{ mcpStore.customProxyUrl }} (uncheck if recipient uses their own relay)</span>
            </div>
          </label>
        </div>

        <!-- Live Invite Link (always pulls current available services) -->
        <div v-if="liveInviteUrl" class="result-box">
          <div class="result-header">
            <div class="result-title"><Sparkles :size="14" style="color: #10b981;" /> Live Invite Link (Always Up-to-Date Services)</div>
            <button
              class="copy-btn"
              :class="{ copied: copiedField === 'live' }"
              @click="copyToClipboard(liveInviteUrl, 'live')"
            >
              <Check v-if="copiedField === 'live'" :size="14" />
              <Copy v-else :size="14" />
              {{ copiedField === 'live' ? 'Copied Invite' : 'Copy Invite Link' }}
            </button>
          </div>
          <input
            type="text"
            readonly
            :value="liveInviteUrl"
            class="result-input"
            @click="($event.target as HTMLInputElement).select()"
          />
        </div>

        <!-- Output sharing tools -->
        <div v-if="totalSelectedCount > 0" class="export-results">
          <!-- Short Cloud Share Link -->
          <div class="result-box" v-if="shortCloudUrl || isCreatingCloudLink">
            <div class="result-header">
              <div class="result-title"><Sparkles :size="14" style="color: #4285f4;" /> Short Cloud Link (Auto-Sync)</div>
              <button 
                v-if="shortCloudUrl"
                class="copy-btn" 
                :class="{ copied: copiedField === 'cloud' }"
                @click="copyToClipboard(shortCloudUrl, 'cloud')"
              >
                <Check v-if="copiedField === 'cloud'" :size="14" />
                <Copy v-else :size="14" />
                {{ copiedField === 'cloud' ? 'Copied Link' : 'Copy Short Link' }}
              </button>
            </div>
            <input 
              type="text" 
              readonly 
              :value="shortCloudUrl || 'Generating short link...'" 
              class="result-input" 
              @click="($event.target as HTMLInputElement).select()" 
            />
          </div>

          <!-- Direct Base64 Share URL -->
          <div class="result-box">
            <div class="result-header">
              <div class="result-title"><Link :size="14" /> Direct Standalone Link</div>
              <button 
                class="copy-btn" 
                :class="{ copied: copiedField === 'url' }"
                @click="copyToClipboard(shareUrl, 'url')"
              >
                <Check v-if="copiedField === 'url'" :size="14" />
                <Copy v-else :size="14" />
                {{ copiedField === 'url' ? 'Copied Link' : 'Copy Link' }}
              </button>
            </div>
            <input type="text" readonly :value="shareUrl" class="result-input" @click="($event.target as HTMLInputElement).select()" />
          </div>

          <!-- Base64 Bundle code -->
          <div class="result-box">
            <div class="result-header">
              <div class="result-title"><Code2 :size="14" /> Transfer Code (Base64)</div>
              <button 
                class="copy-btn" 
                :class="{ copied: copiedField === 'code' }"
                @click="copyToClipboard(generatedCode, 'code')"
              >
                <Check v-if="copiedField === 'code'" :size="14" />
                <Copy v-else :size="14" />
                {{ copiedField === 'code' ? 'Copied Code' : 'Copy Code' }}
              </button>
            </div>
            <textarea readonly :value="generatedCode" rows="2" class="result-textarea" @click="($event.target as HTMLTextAreaElement).select()"></textarea>
          </div>

          <!-- Action buttons -->
          <div class="export-actions">
            <BaseButton variant="secondary" size="md" @click="downloadJsonFile">
              <Download :size="16" />
              Download .json File
            </BaseButton>
          </div>
        </div>
        <div v-else class="zero-selected-hint">
          Please select at least one provider or MCP server above to generate export data.
        </div>
      </div>

      <!-- IMPORT TAB -->
      <div v-if="activeTab === 'import'" class="tab-pane">
        <p class="tab-desc">
          Paste a transfer code, share link, or upload an exported JSON file to restore configurations.
        </p>

        <div class="import-input-wrap">
          <textarea 
            v-model="importInput" 
            placeholder="Paste share link, base64 transfer code, or raw JSON config here..."
            rows="4"
            class="import-textarea"
            @input="handleParseInput"
          ></textarea>
          <div class="import-file-row">
            <label class="file-upload-btn">
              <Upload :size="14" />
              <span>Choose File (.json)</span>
              <input type="file" accept=".json,text/plain" @change="handleFileInput" style="display: none;" />
            </label>
            <BaseButton v-if="importInput" variant="secondary" size="sm" @click="handleParseInput">
              Inspect Config
            </BaseButton>
          </div>
        </div>

        <div v-if="importError" class="import-error-banner">
          <AlertCircle :size="16" />
          <span>{{ importError }}</span>
        </div>

        <!-- Parsed import review -->
        <div v-if="parsedImport" class="parsed-review-card">
          <div class="review-title">
            <Sparkles :size="16" />
            <span>Select items to import:</span>
          </div>

          <!-- Providers to import -->
          <div v-if="parsedImport.providers && parsedImport.providers.length > 0" class="import-subgroup">
            <div class="subgroup-name">Custom Providers:</div>
            <div class="items-list">
              <label 
                v-for="(prov, idx) in parsedImport.providers" 
                :key="idx" 
                class="item-checkbox-card"
                :class="{ selected: importSelectedProviders.includes(String(idx)) }"
              >
                <input 
                  type="checkbox" 
                  :value="String(idx)" 
                  v-model="importSelectedProviders"
                />
                <div class="item-info">
                  <div class="item-name">{{ prov.name }}</div>
                  <div class="item-sub">{{ (prov.type || 'gemini').toUpperCase() }} · {{ prov.baseUrl }}</div>
                </div>
              </label>
            </div>
          </div>

          <!-- MCPs to import -->
          <div v-if="parsedImport.mcpServers && parsedImport.mcpServers.length > 0" class="import-subgroup">
            <div class="subgroup-name">MCP Servers:</div>
            <div class="items-list">
              <label 
                v-for="(mcp, idx) in parsedImport.mcpServers" 
                :key="idx" 
                class="item-checkbox-card"
                :class="{ selected: importSelectedMcps.includes(String(idx)) }"
              >
                <input 
                  type="checkbox" 
                  :value="String(idx)" 
                  v-model="importSelectedMcps"
                />
                <div class="item-info">
                  <div class="item-name">{{ mcp.name }}</div>
                  <div class="item-sub">{{ (mcp.type || 'http').toUpperCase() }} · {{ mcp.url }}</div>
                </div>
              </label>
            </div>
          </div>

          <!-- MCP Relay URL to import (optional override) -->
          <div v-if="parsedImport.mcpProxyUrl" class="import-subgroup">
            <div class="subgroup-name">MCP Relay Bridge:</div>
            <label class="item-checkbox-card" :class="{ selected: importMcpRelay }">
              <input type="checkbox" v-model="importMcpRelay" />
              <div class="item-info">
                <div class="item-name">Apply Bridge URL: {{ parsedImport.mcpProxyUrl }}</div>
                <div class="item-sub" v-if="mcpStore.customProxyUrl">
                  Current: {{ mcpStore.customProxyUrl }} (will be overwritten if checked)
                </div>
                <div class="item-sub" v-else>
                  Configures the remote tool execution bridge
                </div>
              </div>
            </label>
          </div>

          <div v-if="importSuccessMsg" class="import-success-banner">
            <Check :size="16" />
            <span>{{ importSuccessMsg }}</span>
          </div>

          <div class="import-actions">
            <BaseButton 
              variant="primary" 
              size="md" 
              @click="handleApplyImport"
              :disabled="importSelectedProviders.length === 0 && importSelectedMcps.length === 0"
            >
              <Download :size="16" />
              Apply Selected Configurations
            </BaseButton>
          </div>
        </div>
      </div>
    </div>
  </BaseModal>
</template>

<style scoped>
.modal-body-wrapper {
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
}

.tabs-nav {
  display: flex;
  background: var(--color-bg-secondary);
  padding: 0.25rem;
  border-radius: var(--radius-lg);
  gap: 0.25rem;
}

.tab-btn {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  padding: 0.5rem 1rem;
  font-size: 0.85rem;
  font-weight: 500;
  border: none;
  background: transparent;
  color: var(--color-text-muted);
  border-radius: var(--radius-md);
  cursor: pointer;
  transition: var(--transition-ui);
}

.tab-btn:hover {
  color: var(--color-text);
}

.tab-btn.active {
  background: var(--color-surface);
  color: var(--color-text);
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1);
}

.tab-pane {
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
}

.tab-desc {
  font-size: 0.85rem;
  color: var(--color-text-muted);
  line-height: 1.4;
  margin: 0;
}

.config-group {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.group-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.group-title {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  font-size: 0.82rem;
  font-weight: 600;
  color: var(--color-text);
  text-transform: uppercase;
  letter-spacing: 0.03em;
}

.select-all-label {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  font-size: 0.78rem;
  color: var(--color-text-muted);
  cursor: pointer;
}

.empty-list {
  padding: 0.75rem 1rem;
  font-size: 0.8rem;
  color: var(--color-text-muted);
  background: var(--color-bg-secondary);
  border-radius: var(--radius-md);
  text-align: center;
}

.items-list {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  max-height: 11rem;
  overflow-y: auto;
  padding-right: 0.25rem;
}

.item-checkbox-card {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.5rem 0.75rem;
  background: var(--color-bg-secondary);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  cursor: pointer;
  transition: var(--transition-ui);
}

.item-checkbox-card:hover {
  background: var(--color-surface);
  border-color: var(--color-primary-dim, rgba(66, 133, 244, 0.4));
}

.item-checkbox-card.selected {
  background: var(--color-surface);
  border-color: var(--color-primary, #4285f4);
}

.item-info {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  overflow: hidden;
}

.item-name {
  font-size: 0.85rem;
  font-weight: 500;
  color: var(--color-text);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.item-sub {
  font-size: 0.72rem;
  font-family: monospace;
  color: var(--color-text-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.export-options {
  padding: 0.75rem;
  background: var(--color-bg-secondary);
  border-radius: var(--radius-md);
}

.option-row {
  display: flex;
  align-items: flex-start;
  gap: 0.6rem;
  cursor: pointer;
}

.option-title {
  display: block;
  font-size: 0.82rem;
  font-weight: 500;
  color: var(--color-text);
}

.option-desc {
  display: block;
  font-size: 0.72rem;
  color: var(--color-text-muted);
  margin-top: 0.15rem;
}

.export-results {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.result-box {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.result-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.result-title {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  font-size: 0.78rem;
  font-weight: 600;
  color: var(--color-text);
}

.copy-btn {
  display: flex;
  align-items: center;
  gap: 0.3rem;
  font-size: 0.75rem;
  padding: 0.2rem 0.5rem;
  background: var(--color-bg-secondary);
  border: 1px solid var(--color-border);
  color: var(--color-text);
  border-radius: var(--radius-sm);
  cursor: pointer;
  transition: var(--transition-ui);
}

.copy-btn:hover {
  background: var(--color-surface);
  border-color: var(--color-primary);
}

.copy-btn.copied {
  background: var(--color-success, #34a853);
  color: #fff;
  border-color: transparent;
}

.result-input, .result-textarea, .import-textarea {
  width: 100%;
  font-family: monospace;
  font-size: 0.78rem;
  padding: 0.5rem 0.65rem;
  background: var(--color-bg-secondary);
  border: 1px solid var(--color-border);
  color: var(--color-text);
  border-radius: var(--radius-md);
  box-sizing: border-box;
}

.result-textarea, .import-textarea {
  resize: vertical;
}

.export-actions {
  display: flex;
  justify-content: flex-end;
  margin-top: 0.25rem;
}

.zero-selected-hint {
  padding: 1rem;
  text-align: center;
  font-size: 0.82rem;
  color: var(--color-text-muted);
  border: 1px dashed var(--color-border);
  border-radius: var(--radius-md);
}

.import-input-wrap {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.import-file-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.file-upload-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  font-size: 0.8rem;
  color: var(--color-text);
  background: var(--color-bg-secondary);
  border: 1px solid var(--color-border);
  padding: 0.35rem 0.75rem;
  border-radius: var(--radius-md);
  cursor: pointer;
  transition: var(--transition-ui);
}

.file-upload-btn:hover {
  background: var(--color-surface);
  border-color: var(--color-primary);
}

.import-error-banner {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.6rem 0.85rem;
  background: rgba(234, 67, 53, 0.1);
  border: 1px solid rgba(234, 67, 53, 0.3);
  color: #ea4335;
  border-radius: var(--radius-md);
  font-size: 0.82rem;
}

.import-success-banner {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.6rem 0.85rem;
  background: rgba(52, 168, 83, 0.1);
  border: 1px solid rgba(52, 168, 83, 0.3);
  color: #34a853;
  border-radius: var(--radius-md);
  font-size: 0.82rem;
}

.parsed-review-card {
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
  padding: 0.85rem;
  background: var(--color-bg-secondary);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
}

.review-title {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  font-size: 0.85rem;
  font-weight: 600;
  color: var(--color-text);
}

.import-subgroup {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.subgroup-name {
  font-size: 0.78rem;
  font-weight: 600;
  color: var(--color-text-muted);
}

.import-actions {
  display: flex;
  justify-content: flex-end;
  margin-top: 0.5rem;
}
</style>
