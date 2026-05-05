<script setup lang="ts">
import { ref } from 'vue';
import { useRouter } from 'vue-router';
import { useMcpStore } from '../stores/mcp';
import BaseButton from '../components/ui/BaseButton.vue';
import BaseModal from '../components/ui/BaseModal.vue';
import { ArrowLeft, Settings2, Edit2, ChevronDown, ChevronRight, Info } from 'lucide-vue-next';

const router = useRouter();
const mcpStore = useMcpStore();
const importJson = ref('');
const errorMsg = ref('');

// Editing state
const isEditModalOpen = ref(false);
const editingServerId = ref<string | null>(null);
const editServerJson = ref('');
const editErrorMsg = ref('');

// Collapse/Expand state
const expandedServers = ref<Set<string>>(new Set());
function toggleServerTools(serverId: string) {
    const newSet = new Set(expandedServers.value);
    if (newSet.has(serverId)) {
        newSet.delete(serverId);
    } else {
        newSet.add(serverId);
    }
    expandedServers.value = newSet;
}

const expandedTools = ref<Set<string>>(new Set());
function toggleToolDetails(toolName: string) {
    const newSet = new Set(expandedTools.value);
    if (newSet.has(toolName)) {
        newSet.delete(toolName);
    } else {
        newSet.add(toolName);
    }
    expandedTools.value = newSet;
}

function handleImport() {
    errorMsg.value = '';
    try {
        const parsed = JSON.parse(importJson.value);
        if (typeof parsed !== 'object' || parsed === null) {
            throw new Error('Expected a JSON object');
        }

        // Parse key-value pairs where key is server name and value is { url, headers }
        for (const [name, config] of Object.entries(parsed)) {
            if (typeof config === 'object' && config !== null) {
                const conf = config as { url?: string; headers?: Record<string, string> };
                if (conf.url) {
                    mcpStore.addServer({
                        name: name,
                        url: conf.url,
                        headers: conf.headers || {},
                        enabled: true
                    });
                }
            }
        }
        importJson.value = '';
    } catch (e: any) {
        errorMsg.value = `Parsing error: ${e.message}`;
    }
}

function openEditModal(server: any) {
    editingServerId.value = server.id;
    
    const serverObj: any = { url: server.url };
    if (server.headers && Object.keys(server.headers).length > 0) {
        serverObj.headers = server.headers;
    }
    
    const exportFormat = {
        [server.name]: serverObj
    };
    
    editServerJson.value = JSON.stringify(exportFormat, null, 2);
    editErrorMsg.value = '';
    isEditModalOpen.value = true;
}

function saveEdit() {
    try {
        const parsed = JSON.parse(editServerJson.value);
        if (typeof parsed !== 'object' || parsed === null) {
            throw new Error('Expected a JSON object');
        }
        
        const keys = Object.keys(parsed);
        if (keys.length !== 1) {
            throw new Error('JSON must contain exactly one server config');
        }
        
        const newName = keys[0];
        const config = parsed[newName];
        
        if (!config.url) {
            throw new Error('Server URL is required');
        }

        if (editingServerId.value) {
            mcpStore.updateServer(editingServerId.value, {
                name: newName,
                url: config.url,
                headers: config.headers || {}
            });
            isEditModalOpen.value = false;
        }
    } catch (e: any) {
        editErrorMsg.value = `Error: ${e.message}`;
    }
}
</script>

<template>
  <div class="page-layout">
    <header class="page-header">
      <div class="header-container">
        <div class="header-left">
          <BaseButton variant="ghost" class="back-link" @click="router.push('/')">
            <ArrowLeft :size="16" />
            <span>Back to Chat</span>
          </BaseButton>

          <div class="title-section">
            <h1>MCP Management</h1>
            <p class="subtitle">Configure remote tools (Model Context Protocol).</p>
          </div>
        </div>
      </div>
    </header>

    <main class="page-content">
      <div class="content-container mcp-view">
        <div class="mcp-section">
          <label class="section-label">MCP Proxy URL (baseUrl)</label>
          <input type="text" v-model="mcpStore.proxyUrl" class="text-input" :placeholder="mcpStore.defaultProxyUrl" />
          <p class="help-text">If at least one MCP is enabled, requests will be routed through this proxy.</p>
        </div>

        <div class="mcp-section">
          <label class="section-label">Import MCP Config (JSON)</label>
          <textarea 
            v-model="importJson" 
            class="json-input" 
            rows="6"
            placeholder='{
  "math_server": {
    "url": "https://math-mcp.fastmcp.app/mcp"
  }
}'
          ></textarea>
          <button class="primary-btn" @click="handleImport" :disabled="!importJson">Import Servers</button>
          <div v-if="errorMsg" class="error-msg">{{ errorMsg }}</div>
        </div>

        <div class="mcp-list">
          <div class="section-header" style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 1rem;">
            <h2 style="font-size: 1.2rem; margin: 0;">Servers</h2>
            <BaseButton variant="secondary" @click="mcpStore.fetchTools()" :disabled="mcpStore.isFetchingTools" v-if="mcpStore.isAnyServerEnabled">
              {{ mcpStore.isFetchingTools ? 'Refreshing...' : 'Refresh Tools' }}
            </BaseButton>
          </div>
          
          <div v-if="mcpStore.toolsError" class="error-msg" style="margin-bottom: 1rem;">
            Failed to fetch tools: {{ mcpStore.toolsError }}
          </div>

          <div v-for="server in mcpStore.servers" :key="server.id" style="margin-bottom: 1.5rem;">
            <div class="mcp-item" :class="{ 'is-disabled': !server.enabled }">
              <div class="mcp-item-info">
                <h3>{{ server.name }}</h3>
                <div class="mcp-url">{{ server.url }}</div>
                <div v-if="server.headers && Object.keys(server.headers).length" class="mcp-headers">
                  <span class="mcp-badge">Has Headers (Auth)</span>
                </div>
              </div>
              <div class="mcp-item-actions">
                <button v-if="server.enabled" class="edit-btn" @click="toggleServerTools(server.id)" :title="expandedServers.has(server.id) ? 'Hide Tools' : 'Show Tools'">
                   <ChevronDown v-if="expandedServers.has(server.id)" :size="16" />
                   <ChevronRight v-else :size="16" />
                </button>
                <label class="toggle">
                  <input type="checkbox" :checked="server.enabled" @change="mcpStore.toggleServer(server.id)" />
                  <span class="slider"></span>
                </label>
                <button class="edit-btn" @click="openEditModal(server)" title="Edit">
                  <Edit2 :size="16" />
                </button>
                <button class="delete-btn" @click="mcpStore.removeServer(server.id)" title="Delete">
                  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"></path><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"></path><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"></path></svg>
                </button>
              </div>
            </div>
            
            <!-- Инструменты для данного сервера -->
            <div v-if="server.enabled && !mcpStore.isFetchingTools && expandedServers.has(server.id)" class="server-tools-list" style="margin-left: 2rem; margin-top: 0.5rem; padding-left: 1rem; border-left: 2px solid var(--color-border);">
              <template v-if="mcpStore.availableTools.filter(t => t.serverName === server.name).length > 0">
                <div 
                  v-for="tool in mcpStore.availableTools.filter(t => t.serverName === server.name)" 
                  :key="tool.name" 
                  class="mcp-item-tool-wrapper"
                  style="margin-bottom: 0.5rem;"
                >
                  <div class="mcp-item mcp-item-tool" :class="{ 'is-disabled': mcpStore.excludedTools.includes(tool.name) }" :style="{ padding: '0.75rem', background: 'rgba(var(--color-background-rgb), 0.5)', borderBottomLeftRadius: expandedTools.has(tool.name) ? '0' : '12px', borderBottomRightRadius: expandedTools.has(tool.name) ? '0' : '12px', borderBottom: expandedTools.has(tool.name) ? 'none' : '1px solid var(--color-border)' }">
                    <div class="mcp-item-info">
                      <div style="display: flex; align-items: center; gap: 0.5rem;">
                        <h3 style="font-size: 1rem; margin: 0;">{{ tool.name }}</h3>
                        <button class="edit-btn" style="padding: 0.2rem;" @click="toggleToolDetails(tool.name)" title="Details">
                          <Info :size="14" />
                        </button>
                      </div>
                      <div class="mcp-url" style="font-size: 0.85rem; margin-top: 0.25rem;">{{ tool.description || 'No description provided.' }}</div>
                    </div>
                    <div class="mcp-item-actions">
                      <label class="toggle" style="transform: scale(0.8);">
                        <input type="checkbox" :checked="!mcpStore.excludedTools.includes(tool.name)" @change="mcpStore.toggleToolExclusion(tool.name, server.name)" />
                        <span class="slider"></span>
                      </label>
                    </div>
                  </div>
                  <!-- Tool Details Dropdown -->
                  <div v-if="expandedTools.has(tool.name)" class="tool-details-panel" style="background: rgba(var(--color-background-rgb), 0.3); border: 1px solid var(--color-border); border-top: none; border-bottom-left-radius: 12px; border-bottom-right-radius: 12px; padding: 1rem; font-size: 0.85rem;">
                    <div v-if="tool.parameters" style="margin-bottom: 0.5rem;">
                      <strong style="display: block; margin-bottom: 0.25rem; color: var(--color-text-primary);">Parameters (JSON Schema):</strong>
                      <pre style="background: var(--color-input); padding: 0.5rem; border-radius: 6px; overflow-x: auto; margin: 0;"><code>{{ JSON.stringify(tool.parameters, null, 2) }}</code></pre>
                    </div>
                    <div v-else style="color: var(--color-text-muted);">
                      <em>Takes no parameters.</em>
                    </div>
                  </div>
                </div>
              </template>
              <div v-else class="empty-tools" style="color: var(--color-text-muted); font-size: 0.85rem; padding: 0.5rem 0;">
                No tools exposed by this server.
              </div>
            </div>
          </div>

          <div v-if="mcpStore.servers.length === 0" class="empty-state">
            <Settings2 class="empty-icon" :size="48" />
            <p>No MCP servers added.</p>
          </div>
        </div>
      </div>
    </main>

    <BaseModal 
      :isOpen="isEditModalOpen" 
      @close="isEditModalOpen = false" 
      title="Edit MCP Server"
    >
      <div class="edit-form">
        <div class="form-group">
          <label>Server Configuration (JSON)</label>
          <textarea v-model="editServerJson" class="json-input" rows="8" placeholder="{}"></textarea>
          <p class="help-text" style="margin-top: 0.25rem;">Edit the JSON directly. The main key will be used as the server name.</p>
        </div>
        <div v-if="editErrorMsg" class="error-msg">{{ editErrorMsg }}</div>
      </div>
      <template #footer>
        <BaseButton variant="ghost" @click="isEditModalOpen = false">Cancel</BaseButton>
        <BaseButton variant="primary" @click="saveEdit">Save Changes</BaseButton>
      </template>
    </BaseModal>
  </div>
</template>

<style scoped>
.page-layout {
  display: flex;
  flex-direction: column;
  height: 100%;
  width: 100%;
  background-color: var(--color-background);
  color: var(--color-text-primary);
  overflow: hidden;
}

.page-header {
  background-color: var(--color-sidebar);
  border-bottom: 0.0625rem solid var(--color-border);
  padding: 1rem 0;
  flex-shrink: 0;
}

.header-container {
  max-width: 62.5rem;
  margin: 0 auto;
  padding: 0 2rem;
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  gap: 1.5rem;

  @media (max-width: 48rem) {
    flex-direction: column;
    align-items: flex-start;
    gap: 1rem;
    padding: 0 1.25rem;
  }
}

.header-left {
  display: flex;
  align-items: center;
  gap: 1.5rem;

  @media (max-width: 48rem) {
    flex-direction: column;
    align-items: flex-start;
    gap: 1rem;
  }
}

.back-link {
  color: var(--color-text-muted);
  padding: 0.5rem 1rem 0.5rem 0.75rem;
  border-radius: 0.5rem;
  white-space: nowrap;
}

.back-link:hover {
  color: var(--color-text-primary);
  background: rgba(var(--accent-rgb), 0.1);
}

.title-section {
  display: flex;
  align-items: center;
  gap: 1rem;
  flex-wrap: wrap;

  @media (max-width: 48rem) {
    flex-direction: column;
    align-items: flex-start;
    gap: 0.375rem;
  }
}

.title-section h1 {
  margin: 0;
  font-size: 1.25rem;
  font-weight: 700;
  color: var(--color-text-primary);
  white-space: nowrap;
}

.subtitle {
  margin: 0;
  color: var(--color-text-muted);
  font-size: 0.85rem;
  border-left: 0.0625rem solid var(--color-border);
  padding-left: 1rem;

  @media (max-width: 48rem) {
    border-left: none;
    padding-left: 0;
  }
}

.page-content {
  flex: 1;
  overflow-y: auto;
  padding: 2rem 0;
}

.content-container {
  max-width: 62.5rem;
  margin: 0 auto;
  padding: 0 1.5rem;
}

.mcp-view {
  display: flex;
  flex-direction: column;
}

.mcp-section {
  background: var(--color-card);
  border-radius: 12px;
  padding: 1.5rem;
  margin-bottom: 2rem;
  display: flex;
  flex-direction: column;
  gap: 1rem;
  border: 1px solid var(--color-border);
  box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06);
}

.section-label {
  font-weight: 600;
  font-size: 1.1rem;
}

.text-input, .json-input {
  background: var(--color-input);
  border: 1px solid var(--color-border);
  color: var(--color-text-primary);
  border-radius: 8px;
  padding: 0.75rem;
  font-family: inherit;
  font-size: 0.9rem;
  transition: border-color 0.2s;
}

.text-input:focus, .json-input:focus {
  outline: none;
  border-color: var(--accent-color);
}

.json-input {
  font-family: monospace;
  resize: vertical;
}

.help-text {
  font-size: 0.85rem;
  color: var(--color-text-secondary);
  margin-top: -0.5rem;
}

.primary-btn {
  background: var(--accent-color);
  color: var(--color-on-accent);
  border: none;
  padding: 0.75rem 1.5rem;
  border-radius: 8px;
  cursor: pointer;
  font-weight: 500;
  align-self: flex-start;
  transition: opacity 0.2s;
}

.primary-btn:hover:not(:disabled) {
  opacity: 0.9;
}

.primary-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.error-msg {
  color: var(--color-error);
  font-size: 0.9rem;
}

.mcp-list {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.mcp-item {
  background: var(--color-card);
  border: 1px solid var(--color-border);
  border-radius: 12px;
  padding: 1.25rem;
  display: flex;
  justify-content: space-between;
  align-items: center;
  transition: opacity 0.2s;
  box-shadow: 0 1px 3px rgba(0,0,0,0.05);
}

.mcp-item.is-disabled {
  opacity: 0.6;
}

.mcp-item-info {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.mcp-item-info h3 {
  margin: 0;
  font-size: 1.1rem;
  color: var(--color-text-primary);
}

.mcp-url {
  color: var(--color-text-secondary);
  font-size: 0.9rem;
  word-break: break-all;
}

.mcp-badge {
  background: rgba(var(--color-success-rgb), 0.1);
  color: var(--color-success);
  padding: 0.25rem 0.5rem;
  border-radius: 4px;
  font-size: 0.75rem;
  font-weight: 500;
}

.mcp-item-actions {
  display: flex;
  align-items: center;
  gap: 1rem;
}

.delete-btn, .edit-btn {
  background: transparent;
  color: var(--color-text-secondary);
  border: none;
  cursor: pointer;
  padding: 0.5rem;
  border-radius: 6px;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.2s;
}

.edit-btn:hover {
  background: rgba(var(--color-info-rgb), 0.1);
  color: var(--color-info);
}

.delete-btn {
  color: var(--color-error);
}

.delete-btn:hover {
  background: rgba(var(--color-error-rgb), 0.1);
}

.edit-form {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.form-group {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.form-group label {
  font-size: 0.9rem;
  font-weight: 500;
  color: var(--color-text-primary);
}

.empty-state {
  text-align: center;
  padding: 3rem;
  color: var(--color-text-secondary);
  background: var(--color-card);
  border-radius: 12px;
  border: 1px dashed var(--color-border);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1rem;
}

.empty-icon {
  opacity: 0.5;
}

/* Toggle Switch */
.toggle {
  position: relative;
  display: inline-block;
  width: 44px;
  height: 24px;
}

.toggle input {
  opacity: 0;
  width: 0;
  height: 0;
}

.slider {
  position: absolute;
  cursor: pointer;
  top: 0; left: 0; right: 0; bottom: 0;
  background-color: var(--color-border);
  transition: .4s;
  border-radius: 24px;
}

.slider:before {
  position: absolute;
  content: "";
  height: 18px;
  width: 18px;
  left: 3px;
  bottom: 3px;
  background-color: white;
  transition: .4s;
  border-radius: 50%;
}

input:checked + .slider {
  background-color: var(--color-success);
}

input:checked + .slider:before {
  transform: translateX(20px);
}
</style>