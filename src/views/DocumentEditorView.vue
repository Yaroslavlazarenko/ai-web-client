<!-- src/views/DocumentEditorView.vue -->
<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, watch } from 'vue';
import { useRoute } from 'vue-router';
import { useUIStore } from '../stores/ui';
import BaseButton from '../components/ui/BaseButton.vue';
import { 
  FileText, Save, Copy, X, Check, Loader2, 
  Type, AlignLeft, Info, Moon, Sun, Minimize2
} from 'lucide-vue-next';

const route = useRoute();
const uiStore = useUIStore();

// --- STATE ---
const fileId = ref('');
const fileName = ref('document.docx');
const fileContent = ref('');
const isLoaded = ref(false);
const saveStatus = ref<'idle' | 'saving' | 'saved' | 'error'>('idle');
const isCopied = ref(false);

// Formatting preferences (stored locally)
const fontFamily = ref<'sans' | 'serif' | 'mono'>('sans');
const fontSize = ref<number>(16);
const paperTheme = ref<'light' | 'dark' | 'sepia'>('light');

// Word / Character counters
const charCount = computed(() => fileContent.value.length);
const wordCount = computed(() => {
  const text = fileContent.value.trim();
  if (!text) return 0;
  return text.split(/\s+/).length;
});

// Broadcast channel for tab communication
let bc: BroadcastChannel | null = null;

// Initialize
onMounted(() => {
  const id = route.query.id as string;
  if (id) {
    fileId.value = id;
    
    // Attempt to load from localStorage
    const savedData = localStorage.getItem(`doc-${id}`);
    if (savedData) {
      try {
        const file = JSON.parse(savedData);
        fileName.value = file.name || 'document.docx';
        fileContent.value = file.content || '';
        isLoaded.value = true;
      } catch (e) {
        console.error('Failed to parse document data', e);
      }
    }
  }

  // Load formatting preferences from localStorage if they exist
  const savedFont = localStorage.getItem('doc-editor-font');
  if (savedFont) fontFamily.value = savedFont as any;
  const savedSize = localStorage.getItem('doc-editor-size');
  if (savedSize) fontSize.value = parseInt(savedSize, 10);
  const savedPaperTheme = localStorage.getItem('doc-editor-paper-theme');
  if (savedPaperTheme) {
    paperTheme.value = savedPaperTheme as any;
  } else {
    // Default paper theme matching global dark mode
    paperTheme.value = uiStore.isDark ? 'dark' : 'light';
  }

  // Initialize Broadcast Channel
  bc = new BroadcastChannel('doc-editor-channel');

  // Add global keyboard listener for Ctrl+S
  window.addEventListener('keydown', handleGlobalKeydown);
});

onUnmounted(() => {
  if (bc) bc.close();
  window.removeEventListener('keydown', handleGlobalKeydown);
});

// Watch settings and save them to localStorage
watch(fontFamily, (newVal) => localStorage.setItem('doc-editor-font', newVal));
watch(fontSize, (newVal) => localStorage.setItem('doc-editor-size', newVal.toString()));
watch(paperTheme, (newVal) => localStorage.setItem('doc-editor-paper-theme', newVal));

// Keyboard listeners
const handleGlobalKeydown = (e: KeyboardEvent) => {
  if ((e.ctrlKey || e.metaKey) && e.key === 's') {
    e.preventDefault();
    saveDocument();
  }
};

// ACTIONS
const saveDocument = () => {
  if (!fileId.value) return;

  saveStatus.value = 'saving';

  try {
    // 1. Update localStorage cache
    const activeFile = {
      id: fileId.value,
      name: fileName.value,
      content: fileContent.value
    };
    localStorage.setItem(`doc-${fileId.value}`, JSON.stringify(activeFile));

    // 2. Notify parent window via BroadcastChannel
    if (bc) {
      bc.postMessage({
        type: 'save',
        id: fileId.value,
        content: fileContent.value
      });
    }

    saveStatus.value = 'saved';
    setTimeout(() => {
      if (saveStatus.value === 'saved') saveStatus.value = 'idle';
    }, 2500);
  } catch (error) {
    console.error('Failed to save document:', error);
    saveStatus.value = 'error';
  }
};

// Auto-save debouncing
let autoSaveTimeout: any = null;
const handleContentInput = () => {
  saveStatus.value = 'idle'; // Reset saved status on type
  if (autoSaveTimeout) clearTimeout(autoSaveTimeout);
  autoSaveTimeout = setTimeout(() => {
    saveDocument();
  }, 1500); // Auto-save 1.5 seconds after typing stops
};

const copyToClipboard = async () => {
  try {
    await navigator.clipboard.writeText(fileContent.value);
    isCopied.value = true;
    setTimeout(() => {
      isCopied.value = false;
    }, 2000);
  } catch (err) {
    console.error('Failed to copy text:', err);
  }
};

const closeTab = () => {
  // Confirm if there are unsaved changes
  if (saveStatus.value === 'idle' && autoSaveTimeout) {
    if (confirm('You have unsaved changes. Are you sure you want to close?')) {
      window.close();
    }
  } else {
    window.close();
  }
};
</script>

<template>
  <div class="document-editor-layout" :class="{ 'app-dark-mode': uiStore.isDark }">
    <!-- Top toolbar/Header -->
    <header class="editor-header">
      <div class="header-left">
        <div class="doc-icon-box">
          <FileText :size="20" class="doc-icon" />
        </div>
        <div class="doc-info">
          <h1 class="doc-title" :title="fileName">{{ fileName }}</h1>
          <span class="save-indicator" :class="saveStatus">
            <template v-if="saveStatus === 'saving'">
              <Loader2 :size="12" class="spin" />
              Saving...
            </template>
            <template v-else-if="saveStatus === 'saved'">
              <Check :size="12" />
              Saved to main chat
            </template>
            <template v-else-if="saveStatus === 'error'">
              Error saving
            </template>
            <template v-else>
              Saved
            </template>
          </span>
        </div>
      </div>

      <!-- Quick formatting toolbar -->
      <div class="header-center">
        <!-- Font Selection -->
        <div class="toolbar-group">
          <button 
            class="tb-btn font-btn" 
            :class="{ active: fontFamily === 'sans' }" 
            @click="fontFamily = 'sans'"
            title="Sans-Serif Font"
          >
            Aa
          </button>
          <button 
            class="tb-btn font-btn serif" 
            :class="{ active: fontFamily === 'serif' }" 
            @click="fontFamily = 'serif'"
            title="Serif Font"
          >
            Aa
          </button>
          <button 
            class="tb-btn font-btn mono" 
            :class="{ active: fontFamily === 'mono' }" 
            @click="fontFamily = 'mono'"
            title="Monospace Font"
          >
            Aa
          </button>
        </div>

        <div class="toolbar-divider"></div>

        <!-- Font Size -->
        <div class="toolbar-group size-group">
          <button class="tb-btn size-btn" @click="fontSize = Math.max(12, fontSize - 1)" title="Decrease Font Size">-</button>
          <span class="size-display">{{ fontSize }}px</span>
          <button class="tb-btn size-btn" @click="fontSize = Math.min(28, fontSize + 1)" title="Increase Font Size">+</button>
        </div>

        <div class="toolbar-divider"></div>

        <!-- Paper Theme Toggle -->
        <div class="toolbar-group theme-group">
          <button 
            class="tb-btn theme-btn light" 
            :class="{ active: paperTheme === 'light' }" 
            @click="paperTheme = 'light'"
            title="Light Paper"
          >
            <Sun :size="14" />
          </button>
          <button 
            class="tb-btn theme-btn sepia" 
            :class="{ active: paperTheme === 'sepia' }" 
            @click="paperTheme = 'sepia'"
            title="Sepia Paper"
          >
            <span class="sepia-dot"></span>
          </button>
          <button 
            class="tb-btn theme-btn dark" 
            :class="{ active: paperTheme === 'dark' }" 
            @click="paperTheme = 'dark'"
            title="Dark Paper"
          >
            <Moon :size="14" />
          </button>
        </div>
      </div>

      <!-- Actions -->
      <div class="header-right">
        <!-- Counters (Desktop only) -->
        <div class="doc-counters">
          <span class="counter-item"><strong>{{ wordCount }}</strong> words</span>
          <span class="counter-item"><strong>{{ charCount }}</strong> chars</span>
        </div>

        <div class="toolbar-divider"></div>

        <!-- Copy Button -->
        <BaseButton 
          variant="ghost" 
          class="copy-btn" 
          :class="{ copied: isCopied }" 
          @click="copyToClipboard"
          title="Copy to clipboard"
        >
          <Check v-if="isCopied" :size="16" class="icon-success" />
          <Copy v-else :size="16" />
          <span>{{ isCopied ? 'Copied' : 'Copy' }}</span>
        </BaseButton>

        <!-- Save Button -->
        <BaseButton 
          variant="primary" 
          class="save-btn" 
          @click="saveDocument"
          title="Save changes (Ctrl+S)"
        >
          <Save :size="16" />
          <span>Save</span>
        </BaseButton>

        <div class="toolbar-divider"></div>

        <!-- Close Button -->
        <BaseButton 
          variant="ghost" 
          size="icon" 
          class="close-btn" 
          @click="closeTab"
          title="Close Editor"
        >
          <X :size="18" />
        </BaseButton>
      </div>
    </header>

    <!-- Editor Workspace -->
    <main class="editor-workspace">
      <div v-if="!isLoaded" class="loading-state">
        <Loader2 :size="32" class="spin loading-spinner" />
        <p>Loading document...</p>
      </div>
      
      <div v-else class="paper-container">
        <!-- Paper Sheet Mock -->
        <div 
          class="paper-sheet" 
          :class="[paperTheme, fontFamily]"
          :style="{ fontSize: `${fontSize}px` }"
        >
          <!-- Inside the sheet we have a full size textarea without borders -->
          <textarea
            v-model="fileContent"
            @input="handleContentInput"
            class="document-textarea"
            placeholder="Type your document content here..."
            spellcheck="true"
          ></textarea>
        </div>
      </div>
    </main>

    <!-- Footer Counter for mobile/small screens -->
    <footer class="editor-footer">
      <div class="footer-counters">
        <span>Words: <strong>{{ wordCount }}</strong></span>
        <span class="divider">•</span>
        <span>Characters: <strong>{{ charCount }}</strong></span>
      </div>
      <div class="footer-hint">
        <Info :size="12" />
        <span>Changes auto-save instantly to the main chat</span>
      </div>
    </footer>
  </div>
</template>

<style scoped lang="scss">
.document-editor-layout {
  display: flex;
  flex-direction: column;
  height: 100vh;
  width: 100vw;
  background: #f1f3f4; /* Google Docs gray background */
  color: #1a1a1a;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  overflow: hidden;
  transition: background-color var(--transition-normal), color var(--transition-normal);

  &.app-dark-mode {
    background: #1e1f20; /* Dark canvas */
    color: #e3e3e3;

    .editor-header {
      background: #2b2c2e;
      border-bottom: 0.0625rem solid #3c3d3f;
    }

    .toolbar-divider {
      background: #3c3d3f;
    }

    .tb-btn {
      color: #c4c7c5;
      &:hover {
        background: #3c3d3f;
      }
      &.active {
        background: #47484a;
        color: #fff;
      }
    }

    .size-display {
      color: #e3e3e3;
    }

    .doc-title {
      color: #fff;
    }

    .doc-counters {
      color: #c4c7c5;
    }

    .editor-footer {
      background: #2b2c2e;
      border-top: 0.0625rem solid #3c3d3f;
      color: #c4c7c5;
    }
  }
}

/* HEADER */
.editor-header {
  height: var(--header-height, 3.75rem);
  background: #ffffff;
  border-bottom: 0.0625rem solid #dadce0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 1rem;
  z-index: 10;
  box-shadow: 0 0.0625rem 0.1875rem rgba(0, 0, 0, 0.05);
  flex-shrink: 0;
}

.header-left {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  min-width: 0;
  flex: 1;
}

.doc-icon-box {
  width: 2.25rem;
  height: 2.25rem;
  background: rgba(26, 115, 232, 0.1);
  color: #1a73e8;
  border-radius: var(--radius-md, 0.375rem);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.doc-info {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.doc-title {
  font-size: 0.95rem;
  font-weight: 600;
  margin: 0;
  color: #202124;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 15rem;
}

.save-indicator {
  font-size: 0.75rem;
  color: #5f6368;
  display: flex;
  align-items: center;
  gap: 0.25rem;
  margin-top: 0.125rem;

  &.saving {
    color: #1a73e8;
  }
  &.saved {
    color: var(--color-success, #0f9d58);
  }
  &.error {
    color: var(--color-error, #d93025);
  }
}

/* TOOLBAR CENTER */
.header-center {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  background: rgba(0,0,0,0.02);
  padding: 0.25rem 0.5rem;
  border-radius: var(--radius-lg, 0.5rem);
}

.toolbar-group {
  display: flex;
  align-items: center;
  gap: 0.125rem;
}

.toolbar-divider {
  width: 0.0625rem;
  height: 1.25rem;
  background: #dadce0;
  margin: 0 0.25rem;
}

.tb-btn {
  background: transparent;
  border: none;
  border-radius: var(--radius-sm, 0.25rem);
  padding: 0.375rem 0.5rem;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #5f6368;
  transition: all var(--transition-fast) ease;

  &:hover {
    background: #f1f3f4;
    color: #202124;
  }

  &.active {
    background: #e8f0fe;
    color: #1a73e8;
    font-weight: 600;
  }
}

.font-btn {
  font-weight: 500;
  font-size: 0.85rem;

  &.serif {
    font-family: Georgia, serif;
  }
  &.mono {
    font-family: Courier New, monospace;
  }
}

.size-group {
  gap: 0.375rem;
}

.size-btn {
  width: 1.5rem;
  height: 1.5rem;
  padding: 0;
  font-weight: bold;
}

.size-display {
  font-size: 0.8rem;
  font-weight: 600;
  color: #202124;
  min-width: 2rem;
  text-align: center;
}

.theme-group {
  gap: 0.25rem;
}

.theme-btn {
  width: 1.5rem;
  height: 1.5rem;
  padding: 0;
  border-radius: 50%;

  &.light {
    color: #f2994a;
  }

  &.sepia {
    background: #f4ecd8;
    border: 0.0625rem solid #e4d7ba;
    .sepia-dot {
      width: 0.5rem;
      height: 0.5rem;
      border-radius: 50%;
      background: #5f4b32;
    }
  }

  &.dark {
    color: #9b51e0;
  }

  &.active {
    outline: 0.125rem solid #1a73e8;
    outline-offset: 0.0625rem;
  }
}

/* HEADER RIGHT */
.header-right {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  justify-content: flex-end;
  flex: 1;
}

.doc-counters {
  font-size: 0.8rem;
  color: #5f6368;
  display: flex;
  gap: 0.75rem;
  white-space: nowrap;
}

.copy-btn {
  gap: 0.375rem !important;
  font-size: 0.85rem !important;
  padding: 0.375rem 0.75rem !important;
  border: 0.0625rem solid #dadce0 !important;
  border-radius: var(--radius-md) !important;
  color: #5f6368 !important;
  background: transparent !important;

  &:hover {
    background: #f8f9fa !important;
    border-color: #c0c0c0 !important;
    color: #202124 !important;
  }

  &.copied {
    border-color: var(--color-success, #0f9d58) !important;
    color: var(--color-success, #0f9d58) !important;
  }
}

.save-btn {
  gap: 0.375rem !important;
  font-size: 0.85rem !important;
  padding: 0.375rem 0.875rem !important;
  font-weight: 600 !important;
  background: #1a73e8 !important;
  color: #ffffff !important;
  border: none !important;

  &:hover {
    background: #1557b0 !important;
  }
}

.close-btn {
  color: #5f6368 !important;
  &:hover {
    color: #202124 !important;
    background: #f1f3f4 !important;
  }
}

/* WORKSPACE */
.editor-workspace {
  flex: 1;
  overflow-y: auto;
  padding: 2rem 1rem;
  display: flex;
  justify-content: center;
  min-height: 0;
  box-sizing: border-box;
}

.loading-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  color: #5f6368;
  gap: 0.75rem;
}

.loading-spinner {
  color: #1a73e8;
}

.paper-container {
  width: 100%;
  max-width: 53rem; /* A4-ish proportional width */
  display: flex;
  justify-content: center;
}

.paper-sheet {
  width: 100%;
  min-height: 70vh;
  box-shadow: 0 0.25rem 0.75rem rgba(0, 0, 0, 0.15), 0 0.0625rem 0.1875rem rgba(0, 0, 0, 0.1);
  border-radius: 0.125rem;
  padding: 3rem 4rem;
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  transition: background-color var(--transition-normal), box-shadow var(--transition-normal);

  /* Font Families */
  &.sans {
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
    .document-textarea { font-family: inherit; }
  }
  &.serif {
    font-family: Georgia, Cambria, "Times New Roman", Times, serif;
    .document-textarea { font-family: inherit; }
  }
  &.mono {
    font-family: "SFMono-Regular", Consolas, "Liberation Mono", Menlo, Courier, monospace;
    .document-textarea { font-family: inherit; }
  }

  /* Paper Themes */
  &.light {
    background: #ffffff;
    color: #202124;
    .document-textarea {
      background: transparent;
      color: #202124;
    }
  }

  &.sepia {
    background: #fdf6e3;
    color: #5b4636;
    box-shadow: 0 0.25rem 0.75rem rgba(91, 70, 54, 0.15), 0 0.0625rem 0.1875rem rgba(91, 70, 54, 0.1);
    .document-textarea {
      background: transparent;
      color: #5b4636;
    }
  }

  &.dark {
    background: #2b2c2e;
    color: #e3e3e3;
    box-shadow: 0 0.25rem 0.75rem rgba(0, 0, 0, 0.3), 0 0.0625rem 0.1875rem rgba(0, 0, 0, 0.2);
    .document-textarea {
      background: transparent;
      color: #e3e3e3;
    }
  }
}

.document-textarea {
  width: 100%;
  height: 100%;
  flex: 1;
  border: none;
  outline: none;
  resize: none;
  font-size: inherit;
  line-height: 1.6;
  padding: 0;
  margin: 0;

  &::placeholder {
    color: #9ca3af;
  }
}

/* FOOTER */
.editor-footer {
  height: 2.25rem;
  background: #ffffff;
  border-top: 0.0625rem solid #dadce0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 1.5rem;
  font-size: 0.75rem;
  color: #5f6368;
  flex-shrink: 0;
}

.footer-counters {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  
  .divider {
    color: #dadce0;
  }
}

.footer-hint {
  display: flex;
  align-items: center;
  gap: 0.375rem;
}

/* Utility Animations */
.spin {
  animation: spin 1s linear infinite;
}

@keyframes spin {
  100% { transform: rotate(360deg); }
}

/* Responsive Styles */
@media (max-width: 48rem) {
  .header-center {
    display: none; /* Hide quick format toolbar on small screens */
  }

  .doc-counters {
    display: none; /* Hide counters in header on small screens */
  }

  .copy-btn span, .save-btn span {
    display: none; /* Hide text, keep only icons for compact layout */
  }

  .copy-btn, .save-btn {
    padding: 0.375rem !important;
  }

  .paper-sheet {
    padding: 1.5rem 2rem; /* Reduce paper margins on mobile */
  }
}
</style>
