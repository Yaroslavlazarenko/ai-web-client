<!-- src/components/modals/McpManagementModal.vue -->
<script setup lang="ts">
/**
 * McpManagementModal — manage MCP (Model Context Protocol) servers: configure the proxy
 * URL, add/edit/remove HTTP/SSE servers (with custom auth headers), refresh and inspect
 * their exposed tools and JSON schemas. Open/close is controlled by the parent via the
 * `isOpen` prop + `close` event; all server state lives in the mcp store.
 */
import { ref } from 'vue';
import { useMcpStore } from '../../stores/mcp';
import BaseModal from '../ui/BaseModal.vue';
import BaseButton from '../ui/BaseButton.vue';
import BaseDropdown from '../ui/BaseDropdown.vue';
import { Edit2, ChevronDown, ChevronRight, Trash2, Settings2, Plus, X } from 'lucide-vue-next';

const props = defineProps<{
  isOpen: boolean; // Whether the management modal is visible.
}>();
const emit = defineEmits([
  'close', // Request the parent to close the modal.
]);

const mcpStore = useMcpStore();

// Collapse/Expand state
const expandedServers = ref<Set<string>>(new Set());
// Toggle the expanded/collapsed state of a server's tool list.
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
// Toggle the JSON-schema details panel for a single tool.
function toggleToolDetails(toolName: string) {
    const newSet = new Set(expandedTools.value);
    if (newSet.has(toolName)) {
        newSet.delete(toolName);
    } else {
        newSet.add(toolName);
    }
    expandedTools.value = newSet;
}

// Server Form State
const isServerModalOpen = ref(false);
const serverFormMode = ref<'add' | 'edit'>('add');
const editingServerId = ref<string | null>(null);

const serverFormName = ref('');
const serverFormType = ref<'http' | 'sse'>('sse');
const serverFormUrl = ref('');
const serverFormHeaders = ref<{ key: string; value: string }[]>([]);
const serverFormError = ref('');

// Reset the server form to blank "add" state and open the nested form modal.
function openAddModal() {
    serverFormMode.value = 'add';
    editingServerId.value = null;
    serverFormName.value = '';
    serverFormType.value = 'sse';
    serverFormUrl.value = '';
    serverFormHeaders.value = [];
    serverFormError.value = '';
    isServerModalOpen.value = true;
}

// Populate the server form from an existing server and open it in "edit" mode.
function openEditModal(server: any) {
    serverFormMode.value = 'edit';
    editingServerId.value = server.id;
    serverFormName.value = server.name;
    serverFormType.value = (server.type as 'http' | 'sse') || 'http';
    serverFormUrl.value = server.url;
    
    serverFormHeaders.value = [];
    if (server.headers) {
        for (const [key, value] of Object.entries(server.headers)) {
            serverFormHeaders.value.push({ key, value: value as string });
        }
    }
    serverFormError.value = '';
    isServerModalOpen.value = true;
}

// Append an empty custom-header row to the form.
function addHeader() {
    serverFormHeaders.value.push({ key: '', value: '' });
}

// Remove the custom-header row at the given index.
function removeHeader(index: number) {
    serverFormHeaders.value.splice(index, 1);
}

// Validate the form, build the headers map, and add or update the server (rejecting
// missing fields and duplicate names) before closing the form modal.
function saveServer() {
    serverFormError.value = '';
    
    if (!serverFormName.value.trim()) {
        serverFormError.value = 'Server name is required.';
        return;
    }
    
    if (!serverFormUrl.value.trim()) {
        serverFormError.value = 'Server URL is required.';
        return;
    }

    const headersObj: Record<string, string> = {};
    for (const h of serverFormHeaders.value) {
        const k = h.key.trim();
        const v = h.value.trim();
        if (k) {
            headersObj[k] = v;
        }
    }

    if (serverFormMode.value === 'add') {
        if (mcpStore.servers.some(s => s.name === serverFormName.value.trim())) {
             serverFormError.value = 'A server with this name already exists.';
             return;
        }

        mcpStore.addServer({
            name: serverFormName.value.trim(),
            url: serverFormUrl.value.trim(),
            type: serverFormType.value,
            headers: headersObj,
            enabled: true
        });
    } else if (serverFormMode.value === 'edit' && editingServerId.value) {
        if (mcpStore.servers.some(s => s.name === serverFormName.value.trim() && s.id !== editingServerId.value)) {
             serverFormError.value = 'A server with this name already exists.';
             return;
        }

        mcpStore.updateServer(editingServerId.value, {
            name: serverFormName.value.trim(),
            url: serverFormUrl.value.trim(),
            type: serverFormType.value,
            headers: headersObj
        });
    }

    isServerModalOpen.value = false;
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

      <div class="mcp-list">
        <div class="section-header">
          <h2>Servers</h2>
          <div class="header-actions">
            <BaseButton variant="secondary" size="sm" @click="mcpStore.fetchTools()" :disabled="mcpStore.isFetchingTools" v-if="mcpStore.servers.length > 0">
              {{ mcpStore.isFetchingTools ? 'Refreshing...' : 'Refresh Tools' }}
            </BaseButton>
            <BaseButton variant="primary" size="sm" @click="openAddModal">
              <Plus :size="16" style="margin-right: 0.25rem;" /> Add Server
            </BaseButton>
          </div>
        </div>
        
        <div v-if="mcpStore.toolsError" class="error-msg" style="margin-bottom: 1rem;">
          Failed to fetch tools: {{ mcpStore.toolsError }}
        </div>

        <div v-for="server in mcpStore.servers" :key="server.id" class="mcp-item-container">
          <div class="mcp-item">
            <div class="mcp-item-info">
              <h3>{{ server.name }}</h3>
              <div class="mcp-url">{{ server.url }}</div>
              <div class="mcp-badges">
                <span class="mcp-badge type-badge">{{ server.type === 'sse' ? 'SSE' : 'HTTP' }}</span>
                <span v-if="server.headers && Object.keys(server.headers).length" class="mcp-badge">Has Headers (Auth)</span>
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

    <!-- Server Form Modal -->
    <BaseModal :isOpen="isServerModalOpen" @close="isServerModalOpen = false" :title="serverFormMode === 'add' ? 'Add MCP Server' : 'Edit MCP Server'" customClass="server-form-modal">
      <div class="edit-form">
        <div class="form-group">
          <label>Server Name <span class="required">*</span></label>
          <input type="text" v-model="serverFormName" class="text-input" placeholder="e.g. Math MCP Server" />
        </div>
        
        <div class="form-row">
            <div class="form-group" style="flex: 2;">
              <label>URL <span class="required">*</span></label>
              <input type="text" v-model="serverFormUrl" class="text-input" placeholder="e.g. https://mathematics.fastmcp.app/mcp" />
            </div>
            
            <div class="form-group" style="flex: 1;">
              <label>Type <span class="required">*</span></label>
              <BaseDropdown
                v-model="serverFormType"
                :options="[{ value: 'sse', label: 'SSE' }, { value: 'http', label: 'HTTP' }]"
              />
            </div>
        </div>

        <div class="form-group">
          <div class="headers-header">
              <label>Custom Headers (Optional)</label>
              <BaseButton variant="secondary" size="sm" @click="addHeader">
                  <Plus :size="14" style="margin-right: 0.25rem;" /> Add Header
              </BaseButton>
          </div>
          
          <div v-if="serverFormHeaders.length > 0" class="headers-list">
              <div v-for="(header, index) in serverFormHeaders" :key="index" class="header-row">
                  <input type="text" v-model="header.key" class="text-input" placeholder="Header-Name" style="flex: 1;" />
                  <input type="text" v-model="header.value" class="text-input" placeholder="Value" style="flex: 2;" />
                  <button class="icon-btn delete-btn" @click="removeHeader(index)" title="Remove Header">
                      <X :size="16" />
                  </button>
              </div>
          </div>
          <div v-else class="empty-headers">
              No custom headers configured.
          </div>
        </div>

        <div v-if="serverFormError" class="error-msg">{{ serverFormError }}</div>
      </div>
      <template #footer>
        <BaseButton variant="ghost" @click="isServerModalOpen = false">Cancel</BaseButton>
        <BaseButton variant="primary" @click="saveServer">{{ serverFormMode === 'add' ? 'Add Server' : 'Save Changes' }}</BaseButton>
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

.text-input {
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

.text-input:focus {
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

.header-actions {
  display: flex;
  gap: 0.5rem;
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

.mcp-badges {
  display: flex;
  gap: 0.5rem;
  margin-top: 0.25rem;
}

.mcp-badge {
  display: inline-block;
  background: rgba(var(--color-success-rgb), 0.1);
  color: var(--color-success);
  padding: 0.15rem 0.4rem;
  border-radius: 4px;
  font-size: 0.7rem;
}

.type-badge {
  background: rgba(var(--color-text-muted-rgb, 120, 120, 120), 0.1);
  color: var(--color-text-primary);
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

/* Edit Form Styles */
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
}
.headers-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 0.5rem;
}
.headers-header label {
    margin-bottom: 0;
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
    border-radius: 6px;
    text-align: center;
}
</style>