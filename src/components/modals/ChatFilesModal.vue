<!-- src/components/modals/ChatFilesModal.vue -->
<script setup lang="ts">
/**
 * ChatFilesModal — browse, filter, sort and manage every attachment and tool invocation in the current chat.
 * Opened via the ui store's `isChatFilesModalOpen` flag. Aggregates attachments and tool calls/responses
 * across all chat messages, lets the user inspect payloads, jump to messages, delete individual items,
 * or purge all tool outputs from history to save context and tokens.
 */
import { ref, computed } from 'vue';
import { useUIStore } from '../../stores/ui';
import { useChatStore } from '../../stores/chat';
import { useConfigStore } from '../../stores/config';
import BaseModal from '../ui/BaseModal.vue';
import BaseButton from '../ui/BaseButton.vue';
import ConfirmButton from '../ui/ConfirmButton.vue';
import { Trash2, ArrowRightCircle, ArrowUpDown, Eye,
  FileText, FileCode, FileSpreadsheet, FileCheck,
  Presentation, BookOpen, FileBox, Link, Quote, 
  FileVideo, FileAudio, FileArchive, Loader2,
  Wrench, Terminal, Cpu, Sparkles, CheckCheck, ChevronDown, ChevronUp, Copy
} from 'lucide-vue-next';
import type { Attachment, Message } from '../../types/chat';

export interface ToolHistoryItem {
  id: string;
  itemType: 'tool';
  messageId: string;
  toolName: string;
  args?: any;
  argsStr: string;
  result?: any;
  resultStr: string;
  bytes: number;
  tokens: number;
  timestamp: number;
  rawPartIndices?: number[];
  status?: string;
}

export interface AttachmentHistoryItem {
  id: string;
  itemType: 'attachment';
  messageId: string;
  attachment: Attachment;
  bytes: number;
  tokens: number;
  timestamp: number;
}

export type HistoryItem = AttachmentHistoryItem | ToolHistoryItem;

const ui = useUIStore();
const chat = useChatStore();
const config = useConfigStore();

const activeTab = ref('all');
const sortBy = ref<'date' | 'size' | 'tokens'>('tokens');
const sortDesc = ref(true);
const expandedToolId = ref<string | null>(null);

// Human-readable type label derived from the attachment's type, MIME and filename extension.
const getFileLabel = (att: Attachment) => {
  if (att.type === 'quote') return 'Quoted Text';
  if (att.type === 'link') return 'Cloud Link';
  if (att.type === 'image') return 'Image';
  if (att.type === 'pdf') return 'PDF Document';
  const mime = att.mimeType || '';
  if (mime.startsWith('video/')) return 'Video File';
  if (mime.startsWith('audio/')) return 'Audio File';
  if (mime === 'application/zip' || mime === 'application/x-rar-compressed') return 'Archive';
  const name = att.name.toLowerCase();
  if (name.endsWith('.csv')) return 'CSV Table';
  if (/\.(xlsx|xlsm|xlsb|xls|ods)$/.test(name)) return 'Spreadsheet';
  if (name.endsWith('.pptx')) return 'Presentation';
  if (name.endsWith('.epub')) return 'E-Book';
  if (name.endsWith('.docx')) return 'Word Document';
  return 'Text File';
};

// Pick a lucide icon component matching the attachment kind.
const getFileIcon = (att: Attachment) => {
  if (att.type === 'quote') return Quote;
  if (att.type === 'link') return Link;
  if (att.type === 'pdf') return FileText;
  const mime = att.mimeType || '';
  if (mime.startsWith('video/')) return FileVideo;
  if (mime.startsWith('audio/')) return FileAudio;
  if (mime === 'application/zip' || mime === 'application/x-rar-compressed') return FileArchive;
  const name = att.name.toLowerCase();
  if (name.endsWith('.csv') || /\.(xlsx|xlsm|xlsb|xls|ods)$/.test(name)) return FileSpreadsheet;
  if (name.endsWith('.pptx')) return Presentation;
  if (name.endsWith('.epub')) return BookOpen;
  if (name.match(/\.(ts|js|json|html|css|scss|py|go|rs|java|cpp|c|h|md)$/)) return FileCode;
  return FileText;
};

// Best-effort byte size: prefer stored sizeBytes, else estimate from content length.
const getAttachmentBytes = (att: Attachment) => {
  if (att.sizeBytes) return att.sizeBytes;
  const len = att.content?.length || 0;
  if (!len) return 0;
  return (att.type === 'image' || att.type === 'pdf') ? len * 0.75 : len;
};

// Estimate token cost for text files when no API token count is known.
const getAttachmentTokens = (att: Attachment) => {
  if (att.tokenCount !== undefined) {
    return att.tokenCount;
  }

  if (att.type !== 'text-file' || !att.content) return 0;
  
  const customSessionMultiplier = chat.currentSession?.charsPerToken;
  if (customSessionMultiplier) {
    return Math.ceil(att.content.length / customSessionMultiplier);
  }
  
  let charsPerToken = 4.0;
  const name = att.name.toLowerCase();
  const isTableOrCode = /\.(xlsx|xlsm|csv|json|md|html|xml|yaml|yml|js|ts|py|go|rs|java|cpp|c|h|css|scss)$/i.test(name);
  
  if (isTableOrCode) {
    if (/[а-яА-Я]/.test(att.content.slice(0, 1000))) {
      charsPerToken = 2.95;
    } else {
      charsPerToken = 3.2;
    }
  } else if (/[а-яА-Я]/.test(att.content.slice(0, 1000))) {
    charsPerToken = 4.85;
  }
  
  return Math.ceil(att.content.length / charsPerToken);
};

// Flatten all non-deleted attachments across every message.
const allAttachments = computed<AttachmentHistoryItem[]>(() => {
  const result: AttachmentHistoryItem[] = [];
  chat.messages.forEach((msg: Message) => {
    if (msg.attachments) {
      msg.attachments.forEach((att: Attachment) => {
        if (!att.name.includes('[Deleted]')) {
          result.push({ 
            id: att.id,
            itemType: 'attachment',
            messageId: msg.id, 
            attachment: att,
            bytes: getAttachmentBytes(att),
            tokens: getAttachmentTokens(att),
            timestamp: msg.timestamp || 0
          });
        }
      });
    }
  });
  
  return result;
});

// Extract all tool calls and responses from chat messages.
const allTools = computed<ToolHistoryItem[]>(() => {
  const result: ToolHistoryItem[] = [];

  chat.messages.forEach((msg: Message) => {
    const rawParts = msg.rawParts;
    const handledRawIndices = new Set<number>();

    // 1. Scan rawParts
    if (rawParts && Array.isArray(rawParts) && rawParts.length > 0) {
      for (let i = 0; i < rawParts.length; i++) {
        const part = rawParts[i];

        if (part.functionCall) {
          handledRawIndices.add(i);
          const toolName = part.functionCall.name || 'tool';
          const args = part.functionCall.args;
          let argsStr = '';
          try {
            argsStr = typeof args === 'string' ? args : JSON.stringify(args, null, 2);
          } catch (e) {
            argsStr = String(args || '');
          }

          let resultObj: any = undefined;
          let resultStr = '';
          const partIndices = [i];

          for (let j = i + 1; j < rawParts.length; j++) {
            const nextPart = rawParts[j];
            if (nextPart.functionResponse && nextPart.functionResponse.name === toolName && !handledRawIndices.has(j)) {
              handledRawIndices.add(j);
              partIndices.push(j);
              resultObj = nextPart.functionResponse.response;
              try {
                resultStr = typeof resultObj === 'string' ? resultObj : JSON.stringify(resultObj, null, 2);
              } catch (e) {
                resultStr = String(resultObj || '');
              }
              break;
            }
          }

          const bytes = (argsStr?.length || 0) + (resultStr?.length || 0) + toolName.length + 32;
          const tokens = Math.max(1, Math.ceil(bytes / 3.5));

          result.push({
            id: `${msg.id}_fc_${i}`,
            itemType: 'tool',
            messageId: msg.id,
            toolName,
            args,
            argsStr,
            result: resultObj,
            resultStr,
            bytes,
            tokens,
            timestamp: msg.timestamp || 0,
            rawPartIndices: partIndices,
            status: resultStr ? 'Call & Result' : 'Call'
          });
        } else if (part.executableCode) {
          handledRawIndices.add(i);
          const toolName = `Code Execution (${part.executableCode.language || 'Python'})`;
          const argsStr = part.executableCode.code || '';
          let resultStr = '';
          const partIndices = [i];

          for (let j = i + 1; j < rawParts.length; j++) {
            const nextPart = rawParts[j];
            if (nextPart.codeExecutionResult && !handledRawIndices.has(j)) {
              handledRawIndices.add(j);
              partIndices.push(j);
              resultStr = nextPart.codeExecutionResult.output || '';
              break;
            }
          }

          const bytes = argsStr.length + resultStr.length + 32;
          const tokens = Math.max(1, Math.ceil(bytes / 3.5));

          result.push({
            id: `${msg.id}_code_${i}`,
            itemType: 'tool',
            messageId: msg.id,
            toolName,
            argsStr,
            resultStr,
            bytes,
            tokens,
            timestamp: msg.timestamp || 0,
            rawPartIndices: partIndices,
            status: resultStr ? 'Code & Output' : 'Code Run'
          });
        }
      }
    }

    // 2. Scan thought HTML if not already extracted from rawParts
    if (result.filter(r => r.messageId === msg.id).length === 0 && msg.thought) {
      const thoughtText = msg.thought;
      const toolMatches = Array.from(thoughtText.matchAll(/<details class="(?:tool-call|tool-completed|tool-running)" data-tool="(.*?)">([\s\S]*?)<\/details>/gi));
      const seenToolsInMsg = new Set<string>();

      toolMatches.forEach((m, idx) => {
        const toolName = m[1] || 'tool';
        const innerContent = m[2] || '';
        if (seenToolsInMsg.has(toolName)) return;
        seenToolsInMsg.add(toolName);

        const bytes = innerContent.length;
        const tokens = Math.max(1, Math.ceil(bytes / 3.5));

        result.push({
          id: `${msg.id}_th_${idx}`,
          itemType: 'tool',
          messageId: msg.id,
          toolName,
          argsStr: innerContent,
          resultStr: '',
          bytes,
          tokens,
          timestamp: msg.timestamp || 0,
          status: 'Tool Output'
        });
      });
    }
  });

  return result;
});

const totalToolTokens = computed(() => allTools.value.reduce((acc, t) => acc + t.tokens, 0));
const totalToolBytes = computed(() => allTools.value.reduce((acc, t) => acc + t.bytes, 0));

const tabs = computed(() => [
  { id: 'all', label: 'All' },
  { id: 'tools', label: allTools.value.length > 0 ? `Tools (${allTools.value.length})` : 'Tools' },
  { id: 'image', label: 'Images' },
  { id: 'pdf', label: 'PDFs' },
  { id: 'text-file', label: 'Texts' },
  { id: 'link', label: 'Links' },
  { id: 'quote', label: 'Quotes' },
]);

const filteredItems = computed<HistoryItem[]>(() => {
  let list: HistoryItem[] = [];

  if (activeTab.value === 'tools') {
    list = [...allTools.value];
  } else if (activeTab.value === 'all') {
    list = [...allAttachments.value, ...allTools.value];
  } else {
    list = allAttachments.value.filter(item => item.attachment.type === activeTab.value);
  }

  return list.sort((a, b) => {
    let diff = 0;
    if (sortBy.value === 'date') diff = a.timestamp - b.timestamp;
    else if (sortBy.value === 'size') diff = a.bytes - b.bytes;
    else if (sortBy.value === 'tokens') diff = a.tokens - b.tokens;
    return sortDesc.value ? -diff : diff;
  });
});

// Format a byte count as a human-readable size string.
const formatSize = (bytes: number, att?: Attachment) => {
  if (att && bytes === 0 && !att.sizeBytes && !att.content) return 'Remote';
  if (bytes === 0) return '0 B';
  if (bytes < 1024) return bytes.toFixed(0) + ' B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
};

// Switch the sort column, or flip direction when the same column is clicked again.
const toggleSort = (type: 'date' | 'size' | 'tokens') => {
  if (sortBy.value === type) sortDesc.value = !sortDesc.value;
  else {
    sortBy.value = type;
    sortDesc.value = true;
  }
};

const toggleToolExpand = (id: string) => {
  expandedToolId.value = expandedToolId.value === id ? null : id;
};

// Close the modal and scroll the timeline to the message owning the item.
const handleJump = (messageId: string) => {
  ui.isChatFilesModalOpen = false;
  setTimeout(() => {
    chat.triggerScrollToMessage(messageId);
  }, 100);
};

// Open the attachment in the media viewer / lightbox.
const handleView = (att: Attachment) => {
  ui.viewMedia(att);
};

// Remove an attachment from its message and append a system note recording the removal.
const handleDeleteAttachment = async (messageId: string, attachmentId: string, attName: string) => {
  const msgIndex = chat.messages.findIndex(m => m.id === messageId);
  if (msgIndex !== -1) {
    const msg = chat.messages[msgIndex];
    if (!msg.attachments) return;
    
    const attIndex = msg.attachments.findIndex(a => a.id === attachmentId);
    if (attIndex !== -1) {
      const newAttachments = [...msg.attachments];
      newAttachments.splice(attIndex, 1);
      const newText = msg.text + `

[System note: The attached file "${attName}" was removed by the user]`;
      await chat.editMessage(messageId, newText, newAttachments);
    }
  }
};

// Remove a specific tool call & response from message history.
const handleDeleteTool = async (toolItem: ToolHistoryItem) => {
  await chat.deleteToolCall(toolItem.messageId, {
    toolName: toolItem.toolName,
    rawPartIndices: toolItem.rawPartIndices
  });
};

// Remove all tool calls & responses across the whole chat session.
const handleClearAllTools = async () => {
  await chat.clearAllTools();
};

const copyPayloadText = async (text: string, e: MouseEvent) => {
  try {
    await navigator.clipboard.writeText(text);
    const target = e.currentTarget as HTMLElement;
    if (target) {
      const original = target.innerText;
      target.innerText = 'Copied!';
      setTimeout(() => target.innerText = original, 1500);
    }
  } catch (err) {
    console.error('Failed to copy payload:', err);
  }
};
</script>

<template>
  <BaseModal
      :is-open="ui.isChatFilesModalOpen"
      title="Chat Files & Tools"
      @close="ui.isChatFilesModalOpen = false"
      size="lg"
      style="z-index: 10001;"
  >
    <div class="modal-controls">
      <div class="tabs-container">
        <button
            v-for="tab in tabs"
            :key="tab.id"
            class="tab-btn"
            :class="{ active: activeTab === tab.id }"
            @click="activeTab = tab.id"
        >
          {{ tab.label }}
        </button>
      </div>
      
      <div class="sort-controls">
        <button class="sort-btn" :class="{ active: sortBy === 'date' }" @click="toggleSort('date')">
          Date <ArrowUpDown :size="14" class="sort-icon" :style="{ transform: sortBy === 'date' && !sortDesc ? 'scaleY(-1)' : 'none' }" />
        </button>
        <button class="sort-btn" :class="{ active: sortBy === 'size' }" @click="toggleSort('size')">
          Size <ArrowUpDown :size="14" class="sort-icon" :style="{ transform: sortBy === 'size' && !sortDesc ? 'scaleY(-1)' : 'none' }" />
        </button>
        <button class="sort-btn" :class="{ active: sortBy === 'tokens' }" @click="toggleSort('tokens')">
          Tokens <ArrowUpDown :size="14" class="sort-icon" :style="{ transform: sortBy === 'tokens' && !sortDesc ? 'scaleY(-1)' : 'none' }" />
        </button>
      </div>
    </div>

    <!-- Tools Summary & Purge Bar -->
    <div v-if="activeTab === 'tools' && allTools.length > 0" class="tools-summary-bar">
      <div class="tools-summary-info">
        <Wrench :size="15" class="summary-icon" />
        <span>{{ allTools.length }} tool calls • ~{{ totalToolTokens.toLocaleString() }} tokens ({{ formatSize(totalToolBytes) }})</span>
      </div>
      <ConfirmButton
        variant="danger"
        size="sm"
        id="clear-all-tools-btn"
        @confirm="handleClearAllTools"
        title="Remove all tool calls and responses from chat history"
        text="Clear All Tools"
      />
    </div>

    <div class="files-list">
      <div v-if="filteredItems.length === 0" class="empty-state">
        {{ activeTab === 'tools' ? 'No tool calls found in this chat.' : 'No files found.' }}
      </div>
      
      <div v-for="item in filteredItems" :key="item.id" class="file-item file-card" :class="{ 'tool-card': item.itemType === 'tool', 'is-expanded': item.itemType === 'tool' && expandedToolId === item.id }">
        
        <!-- ATTACHMENT ROW -->
        <template v-if="item.itemType === 'attachment'">
          <div class="icon-box" :class="{ 'clickable': item.attachment.type !== 'quote' && item.attachment.type !== 'link' }" @click="item.attachment.type !== 'quote' && item.attachment.type !== 'link' ? handleView(item.attachment) : null">
            <img v-if="item.attachment.type === 'image'" :src="item.attachment.url || `data:${item.attachment.mimeType || 'image/jpeg'};base64,${item.attachment.content}`" class="preview-img" alt="preview" />
            <component v-else :is="getFileIcon(item.attachment)" :size="20" :stroke-width="1.5" />
          </div>

          <div class="file-info" :class="{ 'clickable-info': item.attachment.type !== 'quote' && item.attachment.type !== 'link' }" @click="item.attachment.type !== 'quote' && item.attachment.type !== 'link' ? handleView(item.attachment) : null">
            <div class="file-name" :title="item.attachment.name">{{ item.attachment.name }}</div>
            <div class="file-meta">
              {{ getFileLabel(item.attachment) }}
              <span v-if="item.attachment.type !== 'quote' && item.attachment.type !== 'link'">
                 • {{ formatSize(item.bytes, item.attachment) }}
              </span>
              <span class="token-badge">
                 • ~{{ item.tokens.toLocaleString() }} tokens
              </span>
            </div>
          </div>
          
          <div class="file-actions">
            <BaseButton variant="ghost" size="icon" @click="handleJump(item.messageId)" title="Jump to message">
              <ArrowRightCircle :size="18" />
            </BaseButton>
            <ConfirmButton
                variant="ghost"
                size="icon"
                :id="item.id"
                @confirm="handleDeleteAttachment(item.messageId, item.attachment.id, item.attachment.name)"
                title="Delete from chat"
                class="trash-icon-btn"
            />
          </div>
        </template>

        <!-- TOOL INVOCATION ROW -->
        <template v-else-if="item.itemType === 'tool'">
          <div class="tool-main-content">
            <div class="tool-top-row">
              <div class="icon-box tool-icon-box" @click="toggleToolExpand(item.id)">
                <Wrench :size="18" :stroke-width="1.75" />
              </div>

              <div class="file-info clickable-info" @click="toggleToolExpand(item.id)">
                <div class="file-name" :title="item.toolName">
                  <span class="tool-name-highlight">{{ item.toolName }}</span>
                  <span class="tool-status-pill">{{ item.status }}</span>
                </div>
                <div class="file-meta">
                  <span class="tool-preview-snippet" :title="item.argsStr">
                    {{ item.argsStr ? (item.argsStr.length > 70 ? item.argsStr.slice(0, 70).replace(/\s+/g, ' ') + '...' : item.argsStr.replace(/\s+/g, ' ')) : 'Tool Invocation' }}
                  </span>
                  <span>• {{ formatSize(item.bytes) }}</span>
                  <span class="token-badge">• ~{{ item.tokens.toLocaleString() }} tokens</span>
                </div>
              </div>

              <div class="file-actions">
                <BaseButton variant="ghost" size="icon" @click="toggleToolExpand(item.id)" :title="expandedToolId === item.id ? 'Hide payload' : 'View payload'">
                  <component :is="expandedToolId === item.id ? ChevronUp : ChevronDown" :size="18" />
                </BaseButton>
                <BaseButton variant="ghost" size="icon" @click="handleJump(item.messageId)" title="Jump to message">
                  <ArrowRightCircle :size="18" />
                </BaseButton>
                <ConfirmButton
                    variant="ghost"
                    size="icon"
                    :id="item.id"
                    @confirm="handleDeleteTool(item)"
                    title="Delete tool call and response from history"
                    class="trash-icon-btn"
                />
              </div>
            </div>

            <!-- Expanded Tool Payload Accordion -->
            <div v-if="expandedToolId === item.id" class="tool-payload-drawer">
              <div v-if="item.argsStr" class="payload-box">
                <div class="payload-title-bar">
                  <span class="payload-title">Parameters (Call Input)</span>
                  <button class="payload-copy-btn" @click="copyPayloadText(item.argsStr, $event)">Copy</button>
                </div>
                <pre class="payload-code-view"><code>{{ item.argsStr }}</code></pre>
              </div>

              <div v-if="item.resultStr" class="payload-box mt-2">
                <div class="payload-title-bar">
                  <span class="payload-title">Response (Tool Output)</span>
                  <button class="payload-copy-btn" @click="copyPayloadText(item.resultStr, $event)">Copy</button>
                </div>
                <pre class="payload-code-view"><code>{{ item.resultStr }}</code></pre>
              </div>
            </div>
          </div>
        </template>

      </div>
    </div>
  </BaseModal>
</template>

<style scoped lang="scss">
.modal-controls {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  margin-bottom: 1rem;
}

.tabs-container {
  display: flex;
  gap: 0.5rem;
  overflow-x: auto;
  padding-bottom: 0.25rem;
  
  &::-webkit-scrollbar {
    height: 0.25rem;
  }
}

.sort-controls {
  display: flex;
  gap: 0.5rem;
  padding-bottom: 0.5rem;
  border-bottom: 0.0625rem solid var(--color-border);
}

.sort-btn {
  background: transparent;
  border: none;
  color: var(--color-text-muted);
  font-size: 0.8rem;
  display: flex;
  align-items: center;
  gap: 0.25rem;
  cursor: pointer;
  padding: 0.25rem 0.5rem;
  border-radius: var(--radius-md);
  transition: all var(--transition-normal);
  
  &:hover {
    background: var(--color-background-soft);
    color: var(--color-text-secondary);
  }
  
  &.active {
    color: var(--accent-color);
    background: rgba(var(--accent-rgb), 0.1);
  }
  
  .sort-icon {
    opacity: 0.5;
  }
  &.active .sort-icon {
    opacity: 1;
  }
}

.tab-btn {
  background: transparent;
  border: 0.0625rem solid var(--color-border);
  color: var(--color-text-muted);
  padding: 0.375rem 0.75rem;
  border-radius: 1.25rem;
  font-size: 0.85rem;
  cursor: pointer;
  white-space: nowrap;
  transition: all var(--transition-normal);
  
  &:hover {
    border-color: var(--color-text-muted);
    color: var(--color-text-secondary);
  }
  
  &.active {
    background: var(--color-border);
    border-color: var(--color-text-muted);
    color: var(--color-text-primary);
  }
}

.tools-summary-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.625rem 0.875rem;
  margin-bottom: 0.75rem;
  background: rgba(var(--accent-rgb), 0.06);
  border: 0.0625rem solid rgba(var(--accent-rgb), 0.2);
  border-radius: var(--radius-lg);
  font-size: 0.8rem;

  .tools-summary-info {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    color: var(--color-text-primary);
    font-weight: 500;

    .summary-icon {
      color: var(--accent-color);
    }
  }
}

.files-list {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  max-height: 60vh;
  overflow-y: auto;
  
  &::-webkit-scrollbar { width: 0.375rem; }
  &::-webkit-scrollbar-track { background: transparent; }
  &::-webkit-scrollbar-thumb { background: var(--color-border-hover); border-radius: var(--radius-sm); }
  &::-webkit-scrollbar-thumb:hover { background: var(--color-text-muted); }
}

.empty-state {
  text-align: center;
  color: var(--color-text-muted);
  padding: 2rem 0;
  font-style: italic;
}

.file-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.75rem;
  background: var(--color-card);
  border: 0.0625rem solid var(--color-border);
  border-radius: 0.5rem;
  gap: 0.75rem;
  transition: background-color var(--transition-fast) ease, border-color var(--transition-fast) ease;
  
  &:hover {
    background: var(--color-input);
    border-color: var(--color-border);
  }

  &.tool-card {
    flex-direction: column;
    align-items: stretch;
  }
}

.tool-main-content {
  display: flex;
  flex-direction: column;
  width: 100%;
}

.tool-top-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  width: 100%;
}

.icon-box {
  width: 2.5rem;
  height: 2.5rem;
  border-radius: 0.5rem;
  background: var(--color-border);
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--color-text-muted);
  flex-shrink: 0;
  overflow: hidden;
  
  &.clickable {
    cursor: pointer;
    &:hover { filter: brightness(1.2); }
  }

  &.tool-icon-box {
    background: rgba(var(--accent-rgb), 0.12);
    color: var(--accent-color);
    cursor: pointer;
  }
  
  .preview-img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
}

.file-info {
  display: flex;
  flex-direction: column;
  overflow: hidden;
  flex: 1;
  min-width: 0;
  
  &.clickable-info {
    cursor: pointer;
    &:hover .file-name { color: var(--accent-color); }
  }
  
  .file-name {
    color: var(--color-text-primary);
    font-size: 0.9rem;
    font-weight: 500;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    margin-bottom: 0.25rem;
    display: flex;
    align-items: center;
    gap: 0.5rem;
    transition: color var(--transition-normal);

    .tool-name-highlight {
      font-family: 'Fira Code', monospace;
      font-weight: 600;
      color: var(--accent-color);
    }

    .tool-status-pill {
      font-size: 0.65rem;
      font-weight: 600;
      text-transform: uppercase;
      padding: 0.1rem 0.35rem;
      border-radius: var(--radius-sm);
      background: rgba(var(--color-text-muted-rgb, 120, 120, 120), 0.15);
      color: var(--color-text-muted);
      letter-spacing: 0.02rem;
    }
  }
  
  .file-meta {
    color: var(--color-text-muted);
    font-size: 0.75rem;
    text-transform: capitalize;
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.25rem;
    
    .token-badge {
      color: var(--color-info);
      background: rgba(var(--color-info-rgb), 0.1);
      padding: 0 0.25rem;
      border-radius: var(--radius-sm);
    }

    .tool-preview-snippet {
      max-width: 16rem;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-family: monospace;
      font-size: 0.72rem;
      opacity: 0.85;
    }
  }
}

.file-actions {
  display: flex;
  gap: 0.25rem;
  flex-shrink: 0;
  
  :deep(.trash-icon-btn) {
    color: var(--color-error);
    &:hover {
      background: rgba(var(--accent-rgb), 0.1);
    }
  }
}

.tool-payload-drawer {
  margin-top: 0.75rem;
  padding-top: 0.75rem;
  border-top: 0.0625rem dashed var(--color-border);
  display: flex;
  flex-direction: column;
  gap: 0.5rem;

  .payload-box {
    background: var(--color-background);
    border: 0.0625rem solid var(--color-border);
    border-radius: var(--radius-md);
    overflow: hidden;

    .payload-title-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 0.35rem 0.625rem;
      background: rgba(var(--color-text-muted-rgb, 120, 120, 120), 0.08);
      border-bottom: 0.0625rem solid var(--color-border);
      font-size: 0.7rem;
      font-weight: 600;
      color: var(--color-text-muted);
      text-transform: uppercase;
      letter-spacing: 0.03rem;

      .payload-copy-btn {
        background: transparent;
        border: none;
        color: var(--color-text-muted);
        font-size: 0.7rem;
        cursor: pointer;
        padding: 0.1rem 0.3rem;
        border-radius: var(--radius-sm);

        &:hover {
          color: var(--accent-color);
          background: rgba(var(--accent-rgb), 0.1);
        }
      }
    }

    .payload-code-view {
      margin: 0;
      padding: 0.625rem;
      font-family: 'Fira Code', 'Cascadia Code', monospace;
      font-size: 0.75rem;
      line-height: 1.4;
      color: var(--color-text-primary);
      max-height: 12rem;
      overflow-y: auto;
      white-space: pre-wrap;
      word-break: break-all;

      &::-webkit-scrollbar { width: 0.25rem; }
      &::-webkit-scrollbar-thumb { background: var(--color-border-hover); border-radius: var(--radius-sm); }
    }
  }
}
</style>
