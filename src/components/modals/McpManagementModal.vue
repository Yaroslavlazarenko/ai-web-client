<!-- src/components/modals/McpManagementModal.vue -->
<script setup lang="ts">
/**
 * McpManagementModal — manage MCP (Model Context Protocol) servers: configure the proxy
 * URL, add/edit/remove HTTP/SSE servers (with custom auth headers), refresh and inspect
 * their exposed tools and JSON schemas. Open/close is controlled by the parent via the
 * `isOpen` prop + `close` event; all server state lives in the mcp store.
 */
import { ref } from 'vue';
import { useMcpStore, type McpServerConfig } from '../../stores/mcp';
import McpServerFormModal from './McpServerFormModal.vue';
import McpToolIcon from '../shared/McpToolIcon.vue';
import BaseModal from '../ui/BaseModal.vue';
import BaseButton from '../ui/BaseButton.vue';
import { Edit2, ChevronDown, ChevronRight, Trash2, Settings2, Plus } from 'lucide-vue-next';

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

// Server form (add when `editingServer` is null, edit otherwise)
const isServerModalOpen = ref(false);
const editingServer = ref<McpServerConfig | null>(null);

// Open the form modal in "add" mode.
function openAddModal() {
    editingServer.value = null;
    isServerModalOpen.value = true;
}

// Open the form modal pre-filled with an existing server.
function openEditModal(server: McpServerConfig) {
    editingServer.value = server;
    isServerModalOpen.value = true;
}
</script>

<template>
  <BaseModal :isOpen="isOpen" @close="emit('close')" title="MCP Management" customClass="mcp-modal" maxWidth="48rem">
    <div class="mcp-modal-content">
      <!-- MCP Relay Section -->
      <div class="relay-section">
        <div class="relay-header">
          <h3>MCP Relay Proxy</h3>
          <span class="relay-desc">Optional relay to discover tools and forward MCP requests. Leave blank to use active API proxy.</span>
        </div>
        <div class="relay-fields">
          <div class="field-col">
            <label class="field-label">Relay Base URL</label>
            <input
              type="text"
              v-model="mcpStore.relayUrl"
              class="text-input"
              placeholder="e.g. http://localhost:8000 or https://relay.example.com"
              @change="mcpStore.fetchTools()"
            />
          </div>
          <div class="field-col">
            <label class="field-label">Relay API Key</label>
            <input
              type="password"
              v-model="mcpStore.relayApiKey"
              class="text-input"
              placeholder="e.g. secret-relay-key"
              autocomplete="off"
              @change="mcpStore.fetchTools()"
            />
          </div>
        </div>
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
            <div class="mcp-item-leading">
              <McpToolIcon :src="mcpStore.resolveServerIcon(server.name)" :alt="mcpStore.resolveServerDisplayName(server)" :size="36" fallback="server" />
              <div class="mcp-item-info">
                <h3>{{ mcpStore.resolveServerDisplayName(server) }}</h3>
                <div class="mcp-url">{{ server.url }}</div>
                <div class="mcp-badges">
                  <span class="mcp-badge type-badge">{{ server.type === 'sse' ? 'SSE' : 'HTTP' }}</span>
                  <span v-if="server.headers && Object.keys(server.headers).length" class="mcp-badge">Has Headers (Auth)</span>
                </div>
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
                    <div class="tool-title-row">
                      <McpToolIcon :src="mcpStore.resolveToolIcon(tool.name)" :alt="tool.name" :size="20" fallback="wrench" />
                      <h4>{{ tool.name }}</h4>
                      <span v-if="mcpStore.excludedTools.includes(tool.name)" class="badge-disabled">Disabled in Sidebar</span>
                    </div>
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
    <McpServerFormModal :isOpen="isServerModalOpen" :server="editingServer" @close="isServerModalOpen = false" />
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

.relay-section {
  background: var(--color-background-soft);
  border: 1px solid var(--color-border);
  border-radius: 8px;
  padding: 1rem;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.relay-header h3 {
  margin: 0 0 0.25rem 0;
  font-size: 0.95rem;
  font-weight: 600;
  color: var(--color-text-primary);
}

.relay-desc {
  font-size: 0.75rem;
  color: var(--color-text-muted);
}

.relay-fields {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.75rem;
}

@media (max-width: 640px) {
  .relay-fields {
    grid-template-columns: 1fr;
  }
}

.field-col {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.field-label {
  font-size: 0.75rem;
  font-weight: 500;
  color: var(--color-text-secondary);
}

.text-input {
  background: var(--color-input);
  border: 1px solid var(--color-border);
  color: var(--color-text-primary);
  border-radius: 6px;
  padding: 0.5rem 0.75rem;
  font-family: inherit;
  font-size: 0.85rem;
  width: 100%;
  box-sizing: border-box;
}

.text-input:focus {
  outline: none;
  border-color: var(--accent-color);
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
  gap: 0.75rem;
  background: var(--color-card);
}

.mcp-item-leading {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  min-width: 0;
  flex: 1;
}

.mcp-item-info {
  min-width: 0;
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

.provider-badge {
  background: rgba(59, 130, 246, 0.15);
  color: #3b82f6;
  border: 1px solid rgba(59, 130, 246, 0.3);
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
  transition: var(--transition-ui);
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

.tool-title-row {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  flex-wrap: wrap;
}

.tool-info h4 {
  margin: 0;
  font-size: 0.9rem;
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

</style>