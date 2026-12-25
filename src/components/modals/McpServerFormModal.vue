<!-- src/components/modals/McpServerFormModal.vue -->
<script setup lang="ts">
/**
 * McpServerFormModal — standalone add/edit form for a single MCP server (name, URL,
 * SSE/HTTP type, custom headers). Pass `server` to edit an existing one, or omit it to
 * add a new one. Validates required fields and duplicate names, then writes to the mcp
 * store and emits `close`. Used by both the sidebar panel and McpManagementModal.
 */
import { ref, computed, watch } from 'vue';
import { useMcpStore, deriveServerKeyFromUrl, getHostnameFromUrl, type McpServerConfig } from '../../stores/mcp';
import BaseModal from '../ui/BaseModal.vue';
import BaseButton from '../ui/BaseButton.vue';
import BaseDropdown from '../ui/BaseDropdown.vue';
import McpToolIcon from '../shared/McpToolIcon.vue';
import { resizeIconFile, isValidIconSource } from '../../utils/iconUtils';
import { Plus, X, Upload, RotateCcw } from 'lucide-vue-next';

const props = defineProps<{
  isOpen: boolean; // Whether the form modal is visible.
  server?: McpServerConfig | null; // Server to edit; empty/null means "add" mode.
}>();
const emit = defineEmits([
  'close', // Request the parent to close the modal.
]);

const mcpStore = useMcpStore();

const formName = ref('');
const formType = ref<'http' | 'sse'>('http');
const formApiKey = ref('');
const formUrl = ref('');
const formIcon = ref('');
const formHeaders = ref<{ key: string; value: string }[]>([]);
const formError = ref('');
const iconInputRef = ref<HTMLInputElement | null>(null);

const autoDetectedName = computed(() => {
  if (!props.server) return undefined;
  return mcpStore.getDiscoveredServerName(props.server.name);
});

const namePlaceholder = computed(() => {
  if (autoDetectedName.value) {
    return `Auto: ${autoDetectedName.value}`;
  }
  const host = getHostnameFromUrl(formUrl.value);
  if (host) {
    return `Optional — auto-detected (${host})`;
  }
  return 'Optional — auto-detected from server';
});

// Reset the form from the `server` prop every time the modal opens.
watch(() => props.isOpen, (open) => {
  if (!open) return;
  const s = props.server;
  formName.value = s && s.customName !== false ? (s.name || '') : '';
  formType.value = (s?.type as 'http' | 'sse') || (s ? 'http' : 'sse');
  formApiKey.value = s?.apiKey || (s?.headers?.['X-API-Key'] || s?.headers?.['x-api-key'] || '');
  formUrl.value = s?.url || '';
  formIcon.value = s?.icon || '';
  formHeaders.value = s?.headers
    ? Object.entries(s.headers).map(([key, value]) => ({ key, value: String(value) }))
    : [];
  formError.value = '';
}, { immediate: true });

async function handleIconFileChange(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0];
  if (!file) return;
  try {
    formIcon.value = await resizeIconFile(file);
    formError.value = '';
  } catch (err: any) {
    formError.value = err?.message || 'Could not process icon image.';
  } finally {
    if (iconInputRef.value) iconInputRef.value.value = '';
  }
}

function clearIcon() {
  formIcon.value = '';
}

// Append an empty custom-header row to the form.
function addHeader() {
  formHeaders.value.push({ key: '', value: '' });
}

// Remove the custom-header row at the given index.
function removeHeader(index: number) {
  formHeaders.value.splice(index, 1);
}

// Validate the form, build the headers map, and add or update the server (rejecting
// missing URL and duplicate custom names) before closing.
function saveServer() {
  formError.value = '';
  const customNameInput = formName.value.trim();
  const url = formUrl.value.trim();

  if (!url) {
    formError.value = 'Server URL is required.';
    return;
  }

  const editingId = props.server?.id;
  if (customNameInput && mcpStore.servers.some(s => s.name === customNameInput && s.id !== editingId)) {
    formError.value = 'A server with this name already exists.';
    return;
  }

  const headers: Record<string, string> = {};
  for (const h of formHeaders.value) {
    const k = h.key.trim();
    if (k) headers[k] = h.value.trim();
  }

  const apiKey = formApiKey.value.trim() || undefined;

  if (apiKey) {
    if (!headers['X-API-Key'] && !headers['x-api-key']) {
      headers['X-API-Key'] = apiKey;
    }
  }

  const trimmedIcon = formIcon.value.trim();
  if (trimmedIcon && !isValidIconSource(trimmedIcon)) {
    formError.value = 'Icon URL must start with https://, http://, or be an uploaded image.';
    return;
  }
  const icon = trimmedIcon || undefined;

  if (editingId && props.server) {
    const hasCustomName = Boolean(customNameInput);
    const name = hasCustomName ? customNameInput : props.server.name;
    mcpStore.updateServer(editingId, {
      name,
      customName: hasCustomName,
      url,
      type: formType.value,
      apiKey,
      headers,
      icon
    });
  } else {
    const hasCustomName = Boolean(customNameInput);
    const existingKeys = mcpStore.servers.map(s => s.name);
    const name = hasCustomName ? customNameInput : deriveServerKeyFromUrl(url, existingKeys);
    mcpStore.addServer({
      name,
      customName: hasCustomName,
      url,
      type: formType.value,
      apiKey,
      headers,
      icon,
      enabled: true
    });
  }

  emit('close');
}
</script>

<template>
  <BaseModal :isOpen="isOpen" @close="emit('close')" :title="server ? 'Edit MCP Server' : 'Add MCP Server'">
    <form class="edit-form" @submit.prevent="saveServer">
      <div class="form-group">
        <label>Server Name <span class="optional-hint">(Optional)</span></label>
        <input type="text" v-model="formName" class="text-input" :placeholder="namePlaceholder" />
        <div class="field-hint">Leave empty to automatically use the name reported by the server.</div>
      </div>

      <div class="form-group">
        <label>Server Icon <span class="optional-hint">(Optional)</span></label>
        <div class="icon-picker-row">
          <McpToolIcon :src="formIcon || (server ? mcpStore.resolveServerIcon(server.name) : undefined)" :alt="formName || (server ? mcpStore.resolveServerDisplayName(server) : 'Server icon')" :size="38" fallback="server" />
          <input
            type="text"
            v-model="formIcon"
            class="text-input icon-url-input"
            placeholder="Paste image URL (https://...) or upload"
          />
          <input
            ref="iconInputRef"
            type="file"
            accept="image/*"
            style="display: none;"
            @change="handleIconFileChange"
          />
          <BaseButton type="button" variant="secondary" size="sm" @click="iconInputRef?.click()" title="Upload icon image">
            <Upload :size="14" style="margin-right: 0.25rem;" /> Upload
          </BaseButton>
          <button
            v-if="formIcon"
            type="button"
            class="icon-btn delete-btn"
            @click="clearIcon"
            title="Remove Local Icon"
          >
            <RotateCcw :size="15" />
          </button>
        </div>
        <div class="field-hint">Shown in tool-call pills &amp; rows. Local icon overrides any icon provided by the MCP server.</div>
      </div>

      <div class="form-row">
        <div class="form-group url-group">
          <label>URL <span class="required">*</span></label>
          <input type="text" v-model="formUrl" class="text-input" placeholder="e.g. https://mathematics.fastmcp.app/mcp" />
        </div>

        <div class="form-group type-group">
          <label>Type <span class="required">*</span></label>
          <BaseDropdown
            v-model="formType"
            :options="[{ value: 'sse', label: 'SSE' }, { value: 'http', label: 'HTTP' }]"
          />
        </div>
      </div>

      <div class="form-group">
        <label>Server / Relay API Key <span class="optional-hint">(Optional)</span></label>
        <input 
          type="password" 
          v-model="formApiKey" 
          class="text-input" 
          :placeholder="mcpStore.customApiKey ? 'Default: using common MCP Relay key' : 'Default: using active key'" 
        />
        <div class="field-hint">Your API key for this server, or leave empty to inherit the common relay key.</div>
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

      <!-- Hidden submit so Enter in any field saves the form -->
      <button type="submit" hidden></button>
    </form>
    <template #footer>
      <BaseButton variant="ghost" @click="emit('close')">Cancel</BaseButton>
      <BaseButton variant="primary" @click="saveServer">{{ server ? 'Save Changes' : 'Add Server' }}</BaseButton>
    </template>
  </BaseModal>
</template>

<style scoped>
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

.optional-hint {
  font-size: 0.75rem;
  color: var(--color-text-secondary);
  font-weight: normal;
}

.field-hint {
  font-size: 0.75rem;
  color: var(--color-text-secondary);
  margin-top: 0.35rem;
  opacity: 0.85;
}

.form-row {
  display: flex;
  gap: 1rem;
}
.url-group { flex: 2; min-width: 0; }
.type-group { flex: 1; min-width: 0; }

@media (max-width: 30rem) {
  .form-row { flex-direction: column; }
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

.delete-btn:hover {
  background: rgba(var(--color-error-rgb, 231, 76, 60), 0.1);
  color: var(--color-error);
}

.error-msg {
  color: var(--color-error);
  font-size: 0.85rem;
}

.icon-picker-row {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.icon-url-input {
  flex: 1;
  min-width: 10rem;
}
</style>
