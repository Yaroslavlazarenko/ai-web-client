<!-- src/components/modals/ChatFilesModal.vue -->
<script setup lang="ts">
/**
 * ChatFilesModal — browse, filter, sort and manage every attachment in the current chat.
 * Opened via the ui store's `isChatFilesModalOpen` flag. Aggregates attachments from all
 * chat messages, lets the user jump to a message, preview it (ui.viewMedia), or remove it
 * (rewriting the owning message via chat.editMessage). Size/token figures are estimated
 * locally when no API-provided value exists.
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
  FileVideo, FileAudio, FileArchive, Loader2
} from 'lucide-vue-next';
import type { Attachment, Message } from '../../types/chat';

const ui = useUIStore();
const chat = useChatStore();
const config = useConfigStore();

const activeTab = ref('all');
const sortBy = ref<'date' | 'size' | 'tokens'>('tokens');
const sortDesc = ref(true);

const tabs = [
  { id: 'all', label: 'All' },
  { id: 'image', label: 'Images' },
  { id: 'pdf', label: 'PDFs' },
  { id: 'text-file', label: 'Texts' },
  { id: 'link', label: 'Links' },
  { id: 'quote', label: 'Quotes' },
];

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

// Best-effort byte size: prefer stored sizeBytes, else estimate from content length
// (base64 payloads are ~0.75 of their string length).
const getAttachmentBytes = (att: Attachment) => {
  if (att.sizeBytes) return att.sizeBytes;
  const len = att.content?.length || 0;
  if (!len) return 0;
  return (att.type === 'image' || att.type === 'pdf') ? len * 0.75 : len;
};

// Estimate token cost for text files when no API token count is known, using a
// chars-per-token ratio tuned for tables/code vs prose and Cyrillic vs Latin text.
const getAttachmentTokens = (att: Attachment) => {
  if (att.tokenCount !== undefined) {
      return att.tokenCount;
  }

  // For non-text files, don't try to guess tokens without an API response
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

// Flatten all non-deleted attachments across every message, enriched with size/token/time
// metadata, then sort by the active criterion/direction.
const allAttachments = computed(() => {
  const result: { messageId: string; attachment: Attachment; bytes: number; tokens: number; timestamp: number }[] = [];
  chat.messages.forEach((msg: Message) => {
    if (msg.attachments) {
      msg.attachments.forEach((att: Attachment) => {
        if (!att.name.includes('[Deleted]')) {
             result.push({ 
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
  
  return result.sort((a, b) => {
    let diff = 0;
    if (sortBy.value === 'date') diff = a.timestamp - b.timestamp;
    else if (sortBy.value === 'size') diff = a.bytes - b.bytes;
    else if (sortBy.value === 'tokens') diff = a.tokens - b.tokens;
    return sortDesc.value ? -diff : diff;
  });
});

const filteredAttachments = computed(() => {
  if (activeTab.value === 'all') return allAttachments.value;
  return allAttachments.value.filter(item => item.attachment.type === activeTab.value);
});

// Format a byte count as a human-readable size string (or "Remote"/empty when unknown).
const formatSize = (bytes: number, att: Attachment) => {
  if (bytes === 0 && !att.sizeBytes && !att.content) return 'Remote';
  if (bytes === 0) return '';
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

// Close the modal and scroll the timeline to the message owning the attachment.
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
const handleDelete = async (messageId: string, attachmentId: string, attName: string) => {
  // Find the message in the DB and remove the attachment, adding a placeholder
  const msgIndex = chat.messages.findIndex(m => m.id === messageId);
  if (msgIndex !== -1) {
    const msg = chat.messages[msgIndex];
    if (!msg.attachments) return;
    
    const attIndex = msg.attachments.findIndex(a => a.id === attachmentId);
    if (attIndex !== -1) {
       const newAttachments = [...msg.attachments];
       newAttachments.splice(attIndex, 1);
       
       const newText = msg.text + `\n\n[System note: The attached file "${attName}" was removed by the user]`;
       
       await chat.editMessage(messageId, newText, newAttachments);
    }
  }
};
</script>

<template>
  <BaseModal
      :is-open="ui.isChatFilesModalOpen"
      title="Chat Files"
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

    <div class="files-list">
      <div v-if="filteredAttachments.length === 0" class="empty-state">
        No files found.
      </div>
      
      <div v-for="item in filteredAttachments" :key="item.attachment.id" class="file-item file-card">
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
               • ~{{ item.tokens }} tokens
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
              :id="item.attachment.id"
              @confirm="handleDelete(item.messageId, item.attachment.id, item.attachment.name)"
              title="Delete from chat"
              class="trash-icon-btn"
          />
        </div>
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

.files-list {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  max-height: 60vh;
  overflow-y: auto;
  
  /* Custom scrollbar */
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
  
  &:hover {
    background: var(--color-input);
    border-color: var(--color-border);
  }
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
    transition: color var(--transition-normal);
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
</style>
