<!-- src/components/layout/sidebar-right/PanelMcpServers.vue -->
<script setup lang="ts">
/**
 * PanelMcpServers — right-sidebar panel listing configured MCP servers. Each card toggles
 * the server on/off and can expand to show/exclude individual tools. Opens the standalone
 * add-server form, or the management modal for editing/removing servers. Server/tool
 * state comes from the mcp store.
 */
import { computed, ref } from 'vue';
import { useConfigStore } from '../../../stores/config';
import { useMcpStore } from '../../../stores/mcp';
import BaseSwitch from '../../ui/BaseSwitch.vue';
import BaseDropdown from '../../ui/BaseDropdown.vue';
import { Search, Settings, Plus, Edit2, Share2 } from 'lucide-vue-next';
import McpManagementModal from '../../modals/McpManagementModal.vue';
import McpServerFormModal from '../../modals/McpServerFormModal.vue';
import McpToolIcon from '../../shared/McpToolIcon.vue';
import { useUIStore } from '../../../stores/ui';

const ui = useUIStore();

const config = useConfigStore();
const mcpStore = useMcpStore();


const expandedServers = ref<string[]>([]);
const isMcpModalOpen = ref(false);
const isAddServerOpen = ref(false);

// Spawn a material-style ripple into the card's ripple container at the pointer position.
const createRipple = (e: MouseEvent | TouchEvent) => {
  const target = e.currentTarget as HTMLElement;

  const circle = document.createElement('span');
  const diameter = Math.max(target.clientWidth, target.clientHeight);
  const radius = diameter / 2;

  let clientX = 0, clientY = 0;

  if ('touches' in e && (e as TouchEvent).touches.length > 0) {
    clientX = (e as TouchEvent).touches[0].clientX;
    clientY = (e as TouchEvent).touches[0].clientY;
  } else {
    clientX = (e as MouseEvent).clientX;
    clientY = (e as MouseEvent).clientY;
  }

  const rect = target.getBoundingClientRect();

  circle.style.width = circle.style.height = `${diameter}px`;
  circle.style.left = `${clientX - rect.left - radius}px`;
  circle.style.top = `${clientY - rect.top - radius}px`;
  circle.classList.add('ripple');

  const container = target.querySelector('.ripple-container');
  if (container) {
    container.appendChild(circle);
  }

  setTimeout(() => {
    circle.remove();
  }, 600);
};

// Expand/collapse the per-server tools list.
const toggleSettings = (e: MouseEvent | TouchEvent, serverId: string) => {
  e.stopPropagation();
  const index = expandedServers.value.indexOf(serverId);
  if (index === -1) {
    expandedServers.value.push(serverId);
  } else {
    expandedServers.value.splice(index, 1);
  }
};

// Enable/disable a server on card click (ignoring clicks on the switch, tools, or settings button).
const toggleServer = (e: MouseEvent | TouchEvent, serverId: string) => {
  if ((e.target as HTMLElement).closest('.base-switch')) return;
  if ((e.target as HTMLElement).closest('.tools-pill-container')) return;
  if ((e.target as HTMLElement).closest('.settings-btn')) return;
  
  createRipple(e);
  mcpStore.toggleServer(serverId);
};

// All discovered tools belonging to a given server.
const getServerTools = (serverName: string) => {
  return mcpStore.availableTools.filter(t => t.serverName === serverName);
};
</script>

<template>
  <div class="settings-group">
    <div class="group-header">
      <label class="group-label">MCP Servers</label>
      <div class="header-actions">
        <button class="edit-mcp-btn" @click="ui.openConfigShareModal()" title="Transfer & Share Configuration">
          <Share2 :size="14" />
        </button>
        <button v-if="mcpStore.servers.length > 0" class="edit-mcp-btn" @click="isMcpModalOpen = true" title="Manage MCP">
          <Edit2 :size="14" />
        </button>
        <button class="edit-mcp-btn" @click="isAddServerOpen = true" title="Add MCP Server">
          <Plus :size="14" />
        </button>
      </div>
    </div>
    
    <div class="tools-list">
      <!-- MCP Servers -->
      <div 
        v-for="server in mcpStore.servers" 
        :key="server.id"
        class="card-box interactive-card" 
        @click="(e) => toggleServer(e, server.id)"
      >
        <div class="ripple-container"></div>

        <div class="row-between">
          <div class="tool-info">
            <McpToolIcon
              :src="mcpStore.resolveServerIcon(server.name)"
              :alt="mcpStore.resolveServerDisplayName(server)"
              :size="20"
              fallback="server"
              :boxed="false"
            />
            <div class="tool-text">
              <span class="tool-title">{{ mcpStore.resolveServerDisplayName(server) }}</span>
              <span class="tool-desc">{{ server.provider ? `MCP (${server.provider})` : 'MCP Server' }}</span>
            </div>
          </div>
          <div class="actions-group">
            <button 
              class="settings-btn" 
              :class="{ 'is-active': expandedServers.includes(server.id) }"
              @click="(e) => toggleSettings(e, server.id)" 
              title="Configure Tools"
            >
              <Settings :size="18" />
            </button>
            <BaseSwitch :modelValue="server.enabled" @update:modelValue="mcpStore.toggleServer(server.id)" size="md" />
          </div>
        </div>

        <!-- MCP Tools List -->
        <div v-if="expandedServers.includes(server.id)" class="tools-pill-container" @click.stop>
          <div v-if="mcpStore.isFetchingTools && getServerTools(server.name).length === 0" class="loading-tools">Loading tools...</div>
          <div v-else-if="getServerTools(server.name).length === 0" class="loading-tools">No tools found</div>
          <template v-else>
            <button 
              v-for="tool in getServerTools(server.name)" 
              :key="tool.name" 
              class="tool-pill" 
              :class="{ 
                'is-disabled': mcpStore.excludedTools.includes(tool.name) && server.enabled,
                'is-offline': !server.enabled
              }"
              @click="server.enabled ? mcpStore.toggleToolExclusion(tool.name, server.name) : null"
              :title="!server.enabled ? 'Turn on server to configure tools' : tool.description"
            >
              {{ tool.name }}
            </button>
          </template>
        </div>
      </div>

      <button v-if="mcpStore.servers.length === 0" class="empty-card" @click="isAddServerOpen = true">
        <Plus :size="14" /> Add an MCP server
      </button>
    </div>
    
    <McpManagementModal :isOpen="isMcpModalOpen" @close="isMcpModalOpen = false" />
    <McpServerFormModal :isOpen="isAddServerOpen" @close="isAddServerOpen = false" />
  </div>
</template>

<style scoped lang="scss">
.settings-group {
  display: flex;
  flex-direction: column;
  position: relative;
  z-index: var(--z-header);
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

.header-actions {
  display: flex;
  align-items: center;
  gap: 0.25rem;
}

.edit-mcp-btn {
  background: none;
  border: none;
  color: var(--color-text-muted);
  cursor: pointer;
  padding: 0.2rem;
  border-radius: var(--radius-sm);
  display: flex;
  align-items: center;
  justify-content: center;
  transition: var(--transition-ui);

  &:hover {
    color: var(--color-text-primary);
    background: var(--color-background-soft);
  }
}

.tools-list {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.card-box {
  background: var(--color-card);
  border: 0.0625rem solid rgba(var(--color-text-muted-rgb, 120, 120, 120), 0.3);
  padding: 1rem;
  border-radius: var(--radius-xl);
  
  &.is-disabled {
    opacity: 0.5;
    pointer-events: none;
    filter: grayscale(1);
  }
}

.row-between {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.tool-info {
  display: flex;
  align-items: center;
  gap: 0.75rem;
}

.tool-icon {
  color: var(--accent-color, #3498db);
  flex-shrink: 0;
  
  &.server-icon {
    color: var(--color-text-primary);
  }
}

.tool-text {
  display: flex;
  flex-direction: column;
}

.tool-title {
  font-size: 0.85rem;
  color: var(--color-text-primary);
  font-weight: 500;
}

.tool-desc {
  font-size: 0.7rem;
  color: var(--color-text-muted);
  margin: 0;
}

.actions-group {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.settings-btn {
  background: none;
  border: none;
  padding: 0.25rem;
  color: var(--color-text-muted);
  cursor: pointer;
  border-radius: var(--radius-sm);
  display: flex;
  align-items: center;
  justify-content: center;
  transition: var(--transition-ui);

  &:hover {
    color: var(--color-text-primary);
    background: var(--color-background-soft);
  }

  &.is-active {
    color: var(--accent-color, #3498db);
    background: rgba(var(--accent-rgb, 52, 152, 219), 0.1);
  }
}

.sub-label {
  display: block;
  font-size: 0.75rem;
  color: var(--color-text-muted);
  margin-bottom: 0.5rem;
}

/* Placeholder card shown while no servers are configured */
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
  transition: var(--transition-ui);

  &:hover {
    color: var(--color-text-primary);
    border-color: var(--accent-color);
    background: var(--color-background-soft);
  }
}

/* MCP Tools Styles */
.tools-pill-container {
  display: flex;
  flex-wrap: wrap;
  gap: 0.375rem;
  margin-top: 1rem;
  padding-top: 1rem;
  border-top: 0.0625rem solid rgba(var(--color-text-muted-rgb, 120, 120, 120), 0.2);
  animation: slideDownFade var(--motion-in) var(--ease-out) var(--motion-lead) both;
}

.tool-pill {
  background: rgba(46, 204, 113, 0.15);
  color: #2ecc71;
  border: 0.0625rem solid rgba(46, 204, 113, 0.3);
  padding: 0.25rem 0.5rem;
  border-radius: var(--radius-md);
  font-size: 0.65rem;
  font-weight: 600;
  cursor: pointer;
  transition: var(--transition-ui);
  font-family: 'Fira Code', monospace;
  
  &:hover:not(.is-offline) {
    background: rgba(46, 204, 113, 0.25);
  }
  
  &.is-disabled {
    background: rgba(231, 76, 60, 0.15);
    color: #e74c3c;
    border-color: rgba(231, 76, 60, 0.3);
    
    &:hover:not(.is-offline) {
      background: rgba(231, 76, 60, 0.25);
    }
  }

  &.is-offline {
    background: rgba(149, 165, 166, 0.1);
    color: var(--color-text-muted);
    border-color: rgba(149, 165, 166, 0.2);
    cursor: default;
  }
}

.loading-tools {
  font-size: 0.75rem;
  color: var(--color-text-muted);
  width: 100%;
  text-align: center;
  padding: 0.5rem 0;
  animation: pulse 2s infinite ease-in-out;
}

@keyframes pulse {
  0% { opacity: 0.6; }
  50% { opacity: 1; }
  100% { opacity: 0.6; }
}

/* Smooth appearance of the list when the toggle is enabled */
@keyframes slideDownFade {
  from {
    opacity: 0;
    transform: translateY(-0.5rem);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

/* Interactive card */
.interactive-card {
  cursor: pointer;
  position: relative;
  user-select: none;
  -webkit-user-select: none;
  transition: background var(--transition-normal);

  &:hover {
    background: var(--color-background);
  }
}

/* Ripple effect */
@keyframes ripple-effect {
  to {
    transform: scale(4);
    opacity: 0;
  }
}

.ripple-container {
  position: absolute;
  inset: 0;
  overflow: hidden;
  border-radius: inherit;
  pointer-events: none;
  z-index: 1;
}

:deep(.ripple) {
  position: absolute;
  border-radius: var(--radius-round);
  transform: scale(0);
  animation: ripple-effect 0.6s linear;
  background: rgba(var(--accent-rgb), 0.1);
  pointer-events: none;
}

/* Raise the content above the ripple */
.row-between, .tools-pill-container {
  position: relative;
  z-index: 2;
}
</style>