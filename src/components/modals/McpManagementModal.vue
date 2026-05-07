<!-- src/components/modals/McpManagementModal.vue -->
<script setup lang="ts">
import { ref } from 'vue';
import { useMcpStore } from '../../stores/mcp';
import BaseModal from '../ui/BaseModal.vue';
import BaseButton from '../ui/BaseButton.vue';
import { Edit2, ChevronDown, ChevronRight, Trash2, Settings2 } from 'lucide-vue-next';

const props = defineProps<{ isOpen: boolean }>();
const emit = defineEmits(['close']);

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
        if (typeof parsed !== 'object' || parsed === null) throw new Error('Expected a JSON object');

        for (const [name, config] of Object.entries(parsed)) {
            if (typeof config === 'object' && config !== null) {
                const conf = config as { url?: string; headers?: Record<string, string> };
                if (conf.url) {
                    mcpStore.addServer({ name, url: conf.url, headers: conf.headers || {}, enabled: true });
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
    editServerJson.value = JSON.stringify({ [server.name]: serverObj }, null, 2);
    editErrorMsg.value = '';
    isEditModalOpen.value = true;
}

function saveEdit() {
    try {
        const parsed = JSON.parse(editServerJson.value);
        if (typeof parsed !== 'object' || parsed === null) throw new Error('Expected a JSON object');
        
        const keys = Object.keys(parsed);
        if (keys.length !== 1) throw new Error('JSON must contain exactly one server config');
        
        const newName = keys[0];
        const config = parsed[newName];
        if (!config.url) throw new Error('Server URL is required');

        if (editingServerId.value) {
            mcpStore.updateServer(editingServerId.value, { name: newName, url: config.url, headers: config.headers || {} });
            isEditModalOpen.value = false;
        }
    } catch (e: any) {
        editErrorMsg.value = `Error: ${e.message}`;
    }
}
</script>

<template>
  <BaseModal :isOpen="isOpen" @close="emit('close')" title="MCP Management" customClass="mcp-modal" maxWidth="48rem">
    <div class="mcp-modal-content">
      <div class="mcp-section">
        <label class="section-label">MCP Proxy URL (baseUrl)</label>
        <input type="text" v-model="mcpStore.proxyUrl" class="text-input" :placeholder="mcpStore.defaultProxyUrl" />
        <p class="help-text">Requests will be routed through this proxy.</p>
      </div>

      <div class="mcp-section">
        <label class="section-label">Import MCP Config (JSON)</label>
        <textarea v-model="importJson" class="json-input" rows="4" placeholder='{"math_server": {"url": "https://math-mcp.fastmcp.app/mcp"}}'></textarea>
        <BaseButton variant="primary" @click="handleImport" :disabled="!importJson" style="align-self: flex-start;">Import Servers</BaseButton>
        <div v-if="errorMsg" class="error-msg">{{ errorMsg }}</div>
      </div>

      <div class="mcp-list">
        <div class="section-header">
          <h2>Servers</h2>
          <BaseButton variant="secondary" size="sm" @click="mcpStore.fetchTools()" :disabled="mcpStore.isFetchingTools" v-if="mcpStore.servers.length > 0">
            {{ mcpStore.isFetchingTools ? 'Refreshing...' : 'Refresh Tools' }}
          </BaseButton>
        </div>
        
        <div v-if="mcpStore.toolsError" class="error-msg" style="margin-bottom: 1rem;">
          Failed to fetch tools: {{ mcpStore.toolsError }}
        </div>

        <div v-for="server in mcpStore.servers" :key="server.id" class="mcp-item-container">
          <div class="mcp-item">
            <div class="mcp-item-info">
              <h3>{{ server.name }}</h3>
              <div class="mcp-url">{{ server.url }}</div>
              <div v-if="server.headers && Object.keys(server.headers).length" class="mcp-headers">
                <span class="mcp-badge">Has Headers (Auth)</span>
              </div>
            </div>
            <div class="mcp-item-actions">
              <button class="icon-btn" @click="toggleServerTools(server.id)" :title="expandedServers.has(server.id) ? 'Hide Tools' : 'Show Tools'">
                 <ChevronDown v-if="expandedServers.has(server.id)" :size="16" />
                 <ChevronRight v-else :size="16" />
              </button>
              <button class="icon-btn" @click="openEditModal(server)" title="Edit">
                <Edit2 :size="16" />
              </button>
              <button class="icon-btn delete-btn" @click="mcpStore.removeServer(server.id)" title="Delete">
                <Trash2 :size="16" />
              </button>
            </div>
          </div>
          
          <!-- Tools List -->
          <div v-if="expandedServers.has(server.id)" class="server-tools-list">
            <template v-if="mcpStore.availableTools.filter(t => t.serverName === server.name).length > 0">
              <div v-for="tool in mcpStore.availableTools.filter(t => t.serverName === server.name)" :key="tool.name" class="tool-wrapper">
                <div class="tool-header">
                  <div class="tool-info">
                    <h4>{{ tool.name }}</h4>
                    <span v-if="mcpStore.excludedTools.includes(tool.name)" class="badge-disabled">Disabled in Sidebar</span>
                    <div class="tool-desc">{{ tool.description || 'No description provided.' }}</div>
                  </div>
                  <button class="schema-btn" @click="toggleToolDetails(tool.name)">
                    {{ expandedTools.has(tool.name) ? 'Hide Schema' : 'View Schema' }}
                  </button>
                </div>
                <div v-if="expandedTools.has(tool.name)" class="tool-schema">
                  <div v-if="tool.parameters">
                    <strong>Parameters (JSON Schema):</strong>
                    <pre><code>{{ JSON.stringify(tool.parameters, null, 2) }}</code></pre>
                  </div>
                  <div v-else><em>Takes no parameters.</em></div>
                </div>
              </div>
            </template>
            <div v-else class="empty-tools">No tools exposed by this server.</div>
          </div>
        </div>

        <div v-if="mcpStore.servers.length === 0" class="empty-state">
          <Settings2 class="empty-icon" :size="32" />
          <p>No MCP servers added.</p>
        </div>
      </div>
    </div>

    <!-- Nested Edit Modal -->
    <BaseModal :isOpen="isEditModalOpen" @close="isEditModalOpen = false" title="Edit MCP Server">
      <div class="edit-form">
        <div class="form-group">
          <label>Server Configuration (JSON)</label>
          <textarea v-model="editServerJson" class="json-input" rows="8" placeholder="{}"></textarea>
          <p class="help-text" style="margin-top: 0.5rem;">Edit the JSON directly. The main key will be used as the server name.</p>
        </div>
        <div v-if="editErrorMsg" class="error-msg">{{ editErrorMsg }}</div>
      </div>
      <template #footer>
        <BaseButton variant="ghost" @click="isEditModalOpen = false">Cancel</BaseButton>
        <BaseButton variant="primary" @click="saveEdit">Save Changes</BaseButton>
      </template>
    </BaseModal>
  </BaseModal>
</template>

<style scoped>
.mcp-modal-content {
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
  padding: 0.5rem 0;
  max-width: 100%;
}

.mcp-section {
  background: var(--color-background-soft);
  border-radius: 8px;
  padding: 1rem;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  border: 1px solid var(--color-border);
}

.section-label {
  font-weight: 600;
  font-size: 0.95rem;
}

.text-input, .json-input {
  background: var(--color-input);
  border: 1px solid var(--color-border);
  color: var(--color-text-primary);
  border-radius: 6px;
  padding: 0.5rem;
  font-family: inherit;
  font-size: 0.85rem;
  width: 100%;
  box-sizing: border-box;
}

.json-input {
  font-family: 'Fira Code', monospace;
  resize: vertical;
}

.text-input:focus, .json-input:focus {
  outline: none;
  border-color: var(--accent-color);
}

.help-text {
  font-size: 0.75rem;
  color: var(--color-text-muted);
  margin: 0;
}

.error-msg {
  color: var(--color-error);
  font-size: 0.85rem;
}

.section-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 0.75rem;
}

.section-header h2 {
  font-size: 1.1rem;
  margin: 0;
}

.mcp-item-container {
  margin-bottom: 1rem;
  background: var(--color-background-soft);
  border: 1px solid var(--color-border);
  border-radius: 8px;
  overflow: hidden;
}

.mcp-item {
  padding: 1rem;
  display: flex;
  justify-content: space-between;
  align-items: center;
  background: var(--color-card);
}

.mcp-item-info h3 {
  margin: 0 0 0.25rem 0;
  font-size: 1rem;
}

.mcp-url {
  color: var(--color-text-muted);
  font-size: 0.8rem;
  word-break: break-all;
}

.mcp-badge {
  display: inline-block;
  margin-top: 0.25rem;
  background: rgba(var(--color-success-rgb), 0.1);
  color: var(--color-success);
  padding: 0.15rem 0.4rem;
  border-radius: 4px;
  font-size: 0.7rem;
}

.mcp-item-actions {
  display: flex;
  gap: 0.25rem;
}

.icon-btn {
  background: none;
  border: none;
  color: var(--color-text-muted);
  cursor: pointer;
  padding: 0.4rem;
  border-radius: 6px;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.2s;
}

.icon-btn:hover {
  background: rgba(var(--color-text-muted-rgb, 120, 120, 120), 0.1);
  color: var(--color-text-primary);
}

.delete-btn:hover {
  background: rgba(var(--color-error-rgb, 231, 76, 60), 0.1);
  color: var(--color-error);
}

.server-tools-list {
  border-top: 1px solid var(--color-border);
  background: rgba(var(--color-background-rgb), 0.5);
  padding: 0.75rem 1rem 0.75rem 2rem;
}

.tool-wrapper {
  background: var(--color-card);
  border: 1px solid var(--color-border);
  border-radius: 8px;
  margin-bottom: 0.5rem;
  overflow: hidden;
}
.tool-wrapper:last-child {
  margin-bottom: 0;
}

.tool-header {
  padding: 0.75rem 1rem;
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
}

.tool-info h4 {
  margin: 0;
  font-size: 0.9rem;
  display: inline-block;
  margin-right: 0.5rem;
}

.badge-disabled {
  background: rgba(var(--color-error-rgb, 231, 76, 60), 0.1);
  color: var(--color-error);
  font-size: 0.65rem;
  padding: 0.1rem 0.3rem;
  border-radius: 4px;
  vertical-align: middle;
}

.tool-desc {
  font-size: 0.75rem;
  color: var(--color-text-muted);
  margin-top: 0.25rem;
}

.schema-btn {
  background: var(--color-card);
  border: 1px solid var(--color-border);
  color: var(--color-text-primary);
  padding: 0.25rem 0.5rem;
  font-size: 0.75rem;
  border-radius: 4px;
  cursor: pointer;
  white-space: nowrap;
  margin-left: 0.5rem;
}
.schema-btn:hover {
  background: var(--color-background-soft);
}

.tool-schema {
  padding: 0.75rem 1rem;
  background: rgba(0, 0, 0, 0.1);
  font-size: 0.75rem;
  border-top: 1px dashed var(--color-border);
}

.tool-schema pre {
  background: var(--color-input);
  padding: 0.5rem;
  border-radius: 4px;
  overflow-x: auto;
  margin: 0.5rem 0 0 0;
  font-family: 'Fira Code', monospace;
}

.empty-tools {
  padding: 1rem;
  font-size: 0.8rem;
  color: var(--color-text-muted);
  text-align: center;
}

.empty-state {
  text-align: center;
  padding: 2rem;
  color: var(--color-text-muted);
  background: var(--color-background-soft);
  border-radius: 8px;
  border: 1px dashed var(--color-border);
}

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
</style>