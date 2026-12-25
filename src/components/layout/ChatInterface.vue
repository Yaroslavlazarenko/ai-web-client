<!-- src/components/layout/ChatInterface.vue -->
<script setup lang="ts">
/**
 * ChatInterface — the main chat pane: header, scrollable message window, and input area.
 * Renders the optional custom background, the pending-send queue UI, and registers the
 * global (prop-less) modals. Reads UI/chat state from the `ui` and `chat` stores.
 */
import { ref, computed, reactive, watch, onMounted, onUnmounted } from 'vue';
import { ChevronUp, ChevronDown, CornerDownLeft } from 'lucide-vue-next';
import ChatHeader from './header/ChatHeader.vue';
import ChatWindow from '../chat/ChatWindow.vue';
import ChatInput from '../chat/input/ChatInput.vue';

import { lazyOverlay } from '../../utils/lazyOverlay';
import { useUIStore } from '../../stores/ui';
import { useChatStore } from '../../stores/chat';

const ui = useUIStore();
const chat = useChatStore();

// Loaded and mounted on first use
const MessageMediaViewer = lazyOverlay(() => import('../modals/MessageMediaViewer.vue'), () => !!ui.viewingFile || !!ui.fullScreenImage);
const FileEditorModal = lazyOverlay(() => import('../modals/FileEditorModal.vue'), () => !!ui.editingFile);
const ImageEditorModal = lazyOverlay(() => import('../modals/ImageEditorModal.vue'), () => !!ui.editingImageFile);
const AttachLinkModal = lazyOverlay(() => import('../modals/AttachLinkModal.vue'), () => ui.isLinkModalOpen);
const CameraModal = lazyOverlay(() => import('../modals/CameraModal.vue'), () => ui.isCameraModalOpen);
const ChatFilesModal = lazyOverlay(() => import('../modals/ChatFilesModal.vue'), () => ui.isChatFilesModalOpen);

// Apart from the opacity and blur, so that moving their sliders does not make the browser
// read the picture (up to megabytes of text) again
const backgroundPicture = computed(() => ({
  backgroundImage: `url(${ui.currentSettings.backgroundImage})`,
  backgroundSize: ui.currentSettings.backgroundSize ?? 'cover'
}));

// --- QUEUE EXPAND / COLLAPSE STATE ---
const isQueueExpanded = ref(true);

const toggleQueue = () => {
  isQueueExpanded.value = !isQueueExpanded.value;
};

// When user scrolls up reading chat history, auto-collapse queue unless user is editing
const handleScrollUp = () => {
  const isAnyEditing = chat.pendingQueue?.some(i => i.isEditing);
  if (isQueueExpanded.value && !isAnyEditing) {
    isQueueExpanded.value = false;
  }
};

// When new items are added to queue, expand it so user sees immediate feedback
watch(() => chat.pendingQueue?.length || 0, (newLen, oldLen) => {
  if (newLen > (oldLen || 0)) {
    isQueueExpanded.value = true;
  }
});

onMounted(() => {
  window.addEventListener('chat-scrolled-up', handleScrollUp);
});

onUnmounted(() => {
  window.removeEventListener('chat-scrolled-up', handleScrollUp);
});

// --- MANAGING EDITING OF QUEUED MESSAGES ---
// Local draft text per queued item, keyed by item id while it is being edited.
const editTexts = reactive<Record<string, string>>({});

// Begin editing a queued item: seed the draft and flag it as editing in the store.
const startEdit = (id: string, initialText: string) => {
  editTexts[id] = initialText;
  chat.startEditQueuedItem(id);
};

// Persist the edited text back to the queued item and drop the local draft.
const saveEdit = (id: string) => {
  const text = editTexts[id];
  if (text !== undefined) {
    chat.saveEditQueuedItem(id, text);
    delete editTexts[id];
  }
};

// Abort editing without saving and discard the local draft.
const cancelEdit = (id: string) => {
  chat.cancelEditQueuedItem(id);
  delete editTexts[id];
};
</script>

<template>
  <section class="chat-interface">
    <div
        v-if="ui.currentSettings?.backgroundImage"
        class="custom-chat-background"
        :class="{ 'is-cover': (ui.currentSettings.backgroundSize ?? 'cover') === 'cover' }"
        data-slide="center"
        :style="{
            opacity: ui.currentSettings.backgroundOpacity ?? 0.15,
            filter: ui.currentSettings.backgroundBlur ? `blur(${ui.currentSettings.backgroundBlur}px)` : undefined
        }"
    >
      <div v-memo="[backgroundPicture]" class="background-picture" :style="backgroundPicture"></div>
    </div>

    <ChatHeader :class="{ 'read-mode-header': ui.isReadMode }" />

    <div class="messages-viewport">
      <ChatWindow />
    </div>

    <footer 
        class="input-area"
        :class="{ 'read-mode-input': ui.isReadMode }"
    >
      <div class="input-wrapper" data-slide="center" data-slide-fit>
        <!-- MESSAGE SEND QUEUE -->
        <div 
          v-if="chat.pendingQueue && chat.pendingQueue.length > 0" 
          class="pending-queue-container"
          :class="{ 'is-collapsed': !isQueueExpanded }"
        >
          <div class="queue-header" @click="toggleQueue">
            <div class="queue-title">
              <button 
                class="queue-toggle-btn" 
                :title="isQueueExpanded ? 'Collapse queue' : 'Expand queue'" 
                @click.stop="toggleQueue"
                type="button"
              >
                <ChevronDown v-if="isQueueExpanded" :size="14" />
                <ChevronUp v-else :size="14" />
              </button>
              <span class="pulse-dot"></span>
              <span v-if="chat.isSteering">
                {{ chat.isWaitingForTool ? 'Finishing tool, then sending…' : 'Stopping to send…' }}
              </span>
              <span v-else>Messages in Queue: {{ chat.pendingQueue.length }}</span>
            </div>
            <button v-if="isQueueExpanded" class="clear-queue-btn" @click.stop="chat.stopGeneration()" title="Stop and clear queue">
              Clear All
            </button>
          </div>

          <Transition name="queue-expand">
            <div v-if="isQueueExpanded" class="queue-items-list">
              <div
                v-for="(item, index) in chat.pendingQueue"
                :key="item.id"
                class="queue-item"
                :class="{ 'is-editing': item.isEditing, 'is-steer': item.isSteer }"
              >
                <div v-if="!item.isEditing" class="queue-item-content">
                  <span class="queue-badge" :class="{ 'steer-badge': item.isSteer }">
                    {{ item.isSteer ? 'NEXT' : `#${index + 1}` }}
                  </span>
                  <div class="queue-text">
                    {{ item.text || '(Attachments only)' }}
                    <span v-if="item.attachments && item.attachments.length > 0" class="queue-files-badge">
                      📎 {{ item.attachments.length }} file(s)
                    </span>
                  </div>
                  <div class="queue-item-actions">
                    <button
                      v-if="!item.isSteer"
                      class="queue-action-btn steer"
                      @click.stop="chat.promoteQueuedItemToSteer(item.id)"
                      title="Stop at safe boundary and send next"
                    >
                      <CornerDownLeft :size="12" :stroke-width="2.5" />
                    </button>
                    <button class="queue-action-btn edit" @click.stop="startEdit(item.id, item.text)" title="Edit">
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
                        <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
                        <path d="M18.5 2.5a2.121 2.121 0 1 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
                      </svg>
                    </button>
                    <button class="queue-action-btn delete" @click.stop="chat.deleteQueuedItem(item.id)" title="Delete">
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
                        <polyline points="3 6 5 3 21 3 21 6"></polyline>
                        <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                      </svg>
                    </button>
                  </div>
                </div>
                
                <div v-else class="queue-item-edit-form" @click.stop>
                  <textarea 
                    v-model="editTexts[item.id]" 
                    class="queue-edit-textarea" 
                    rows="2"
                    @keydown.enter.exact.prevent="saveEdit(item.id)"
                    @keydown.esc.prevent="cancelEdit(item.id)"
                  ></textarea>
                  <div class="queue-edit-actions">
                    <button class="queue-edit-btn cancel" @click.stop="cancelEdit(item.id)">
                      Cancel (Esc)
                    </button>
                    <button class="queue-edit-btn save" @click.stop="saveEdit(item.id)">
                      Save (Enter)
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </Transition>
        </div>

        <ChatInput />
      </div>
    </footer>

    <!-- GLOBAL MODALS (without passing props and emits) -->
    <MessageMediaViewer />
    <FileEditorModal />
    <ImageEditorModal />
    <AttachLinkModal />
    <CameraModal />
    <ChatFilesModal />
  </section>
</template>

<style scoped lang="scss">
.chat-interface {
  display: flex;
  flex-direction: column;
  height: 100%;
  width: 100%;
  background-color: var(--color-background);
  overflow: hidden;
  position: relative;

  .custom-chat-background {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    bottom: 0;
    pointer-events: none;
    z-index: 0;

    .background-picture {
      width: 100%;
      height: 100%;
      background-position: center;
      background-repeat: no-repeat;
    }

    /* As wide as the window, so that the picture keeps its scale when a panel opens */
    &.is-cover {
      left: calc(50% - 50vw);
      right: calc(50% - 50vw);
    }
  }

  @media print {
    display: block !important;
    height: auto !important;
    overflow: visible !important;
    position: static !important;
    background-color: transparent !important;
  }
}

.messages-viewport {
  flex-grow: 1;
  position: relative;
  overflow: hidden;
  height: 100%;

  @media print {
    display: block !important;
    height: auto !important;
    overflow: visible !important;
    position: static !important;
    background-color: transparent !important;
  }
}

.input-area {
  position: absolute;
  bottom: 0;
  left: 0;
  right: 0;
  /* Removed the huge top padding, reset back to 0 */
  padding: 0 1.5rem 0.75rem 1.5rem;
  display: flex;
  justify-content: center;
  background: transparent;
  pointer-events: none;
  z-index: var(--z-input-area);
  transition: transform 0.24s var(--ease-out), opacity 0.24s ease-out;

  &.read-mode-input {
    transform: translateY(100%) !important;
    opacity: 0 !important;
    pointer-events: none !important;
  }

  @media (max-width: 48rem) {
    padding: 0 0.75rem 0.5rem 0.75rem;
  }
  @media (max-width: 37.5rem) { padding: 0 0.625rem 0.5rem 0.625rem; }
  @media print { display: none !important; }

  .input-wrapper {
    width: 100%;
    --slide-max: 50rem;
    max-width: min(50rem, var(--slide-room, 100%));
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    pointer-events: auto;
    position: relative;

    /* BACKGROUND STRICTLY BELOW THE INPUT AND ATTACHMENTS - Removed so the input's glass effect stays transparent */
  }
}

/* --- STYLES FOR THE NICE INTERACTIVE PREVIEW QUEUE --- */
.pending-queue-container {
  background: color-mix(in srgb, var(--color-card) 60%, transparent);
  backdrop-filter: blur(20px) saturate(180%);
  -webkit-backdrop-filter: blur(20px) saturate(180%);
  border: 0.0625rem solid rgba(var(--color-text-muted-rgb, 120, 120, 120), 0.25);
  border-radius: var(--radius-xl);
  padding: 0.75rem;
  box-shadow: 0 0.5rem 1.875rem rgba(0, 0, 0, 0.25);
  display: flex;
  flex-direction: column;
  gap: 0.625rem;
  animation: slide-up-queue 0.24s var(--ease-out) var(--motion-lead);
  overflow: hidden;
  transition: var(--transition-ui);

  &.is-collapsed {
    padding: 0.4rem 0.75rem;
    gap: 0;

    .queue-header {
      border-bottom: none;
      padding-bottom: 0;
    }
  }

  .queue-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    border-bottom: 0.0625rem solid rgba(var(--color-text-muted-rgb, 120, 120, 120), 0.15);
    padding-bottom: 0.375rem;
    cursor: pointer;
    user-select: none;

    .queue-title {
      font-size: 0.75rem;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.05rem;
      color: var(--accent-color);
      display: flex;
      align-items: center;
      gap: 0.5rem;

      .queue-toggle-btn {
        background: rgba(var(--accent-rgb), 0.15);
        color: var(--accent-color);
        border: none;
        border-radius: var(--radius-sm);
        width: 1.25rem;
        height: 1.25rem;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        padding: 0;
        transition: var(--transition-ui);

        &:hover {
          background: var(--accent-color);
          color: var(--color-on-accent, #fff);
          transform: scale(1.08);
        }
      }

      .pulse-dot {
        width: 0.375rem;
        height: 0.375rem;
        background-color: var(--accent-color);
        border-radius: 50%;
        animation: queue-dot-ping 1.5s cubic-bezier(0, 0, 0.2, 1) infinite;
      }
    }

    .clear-queue-btn {
      background: transparent;
      border: none;
      color: var(--color-error, #d93025);
      font-size: 0.7rem;
      font-weight: 700;
      cursor: pointer;
      padding: 0.25rem 0.5rem;
      border-radius: var(--radius-md);
      transition: background-color 0.2s ease;

      &:hover {
        background-color: rgba(var(--color-error-rgb, 217, 48, 37), 0.1);
      }
    }
  }

  .queue-expand-enter-active { animation: motion-rise-in var(--motion-in) var(--ease-out) var(--motion-lead) both; }
  .queue-expand-leave-active { animation: motion-fade-out var(--motion-out) ease-out var(--motion-lead) both; }


  .queue-items-list {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    max-height: 12rem;
    overflow-y: auto;
    padding-right: 0.25rem;
    scrollbar-width: thin;
    scrollbar-color: rgba(var(--color-text-muted-rgb, 120, 120, 120), 0.3) transparent;

    &::-webkit-scrollbar {
      width: 0.25rem;
    }
    &::-webkit-scrollbar-thumb {
      background: rgba(var(--color-text-muted-rgb, 120, 120, 120), 0.3);
      border-radius: var(--radius-md);
    }
  }

  .queue-item {
    background: rgba(var(--color-background-soft-rgb, 30, 30, 30), 0.4);
    border: 0.0625rem solid rgba(var(--color-text-muted-rgb, 120, 120, 120), 0.15);
    border-radius: var(--radius-lg);
    padding: 0.5rem 0.625rem;
    transition: var(--transition-ui);

    &:hover {
      border-color: rgba(var(--accent-rgb), 0.3);
      background: rgba(var(--color-background-soft-rgb, 30, 30, 30), 0.6);
    }

    &.is-editing {
      border-color: var(--accent-color);
      background: rgba(var(--color-card-rgb, 255, 255, 255), 0.2);
    }

    &.is-steer {
      border-color: rgba(var(--accent-rgb), 0.55);
      background: rgba(var(--accent-rgb), 0.08);
    }

    .queue-item-content {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem;

      .queue-badge {
        font-family: 'Fira Code', monospace;
        font-size: 0.65rem;
        font-weight: 800;
        background: rgba(var(--accent-rgb), 0.15);
        color: var(--accent-color);
        padding: 0.125rem 0.375rem;
        border-radius: var(--radius-sm);
        flex-shrink: 0;

        &.steer-badge {
          background: var(--accent-color);
          color: var(--color-on-accent, #fff);
        }
      }

      .queue-text {
        font-size: 0.8rem;
        color: var(--color-text-primary);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        flex-grow: 1;
        text-align: left;

        .queue-files-badge {
          font-size: 0.7rem;
          color: var(--accent-color);
          background: rgba(var(--accent-rgb), 0.1);
          padding: 0.05rem 0.25rem;
          border-radius: var(--radius-sm);
          margin-left: 0.375rem;
          font-weight: 700;
        }
      }

      .queue-item-actions {
        display: flex;
        gap: 0.375rem;
        flex-shrink: 0;

        .queue-action-btn {
          background: transparent;
          border: none;
          color: var(--color-text-muted);
          width: 1.5rem;
          height: 1.5rem;
          border-radius: var(--radius-md);
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          transition: var(--transition-ui);

          &:hover {
            color: var(--color-text-primary);
            background: rgba(var(--color-text-muted-rgb, 120, 120, 120), 0.15);
          }

          &.delete:hover {
            color: var(--color-error, #d93025);
            background: rgba(var(--color-error-rgb, 217, 48, 37), 0.15);
          }
          &.edit:hover,
          &.steer:hover {
            color: var(--accent-color);
            background: rgba(var(--accent-rgb), 0.15);
          }
        }
      }
    }

    .queue-item-edit-form {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;

      .queue-edit-textarea {
        width: 100%;
        background: rgba(0, 0, 0, 0.2);
        border: 0.0625rem solid var(--color-border-hover);
        border-radius: var(--radius-md);
        color: var(--color-text-primary);
        font-size: 0.8rem;
        padding: 0.375rem;
        resize: vertical;
        outline: none;
        font-family: inherit;

        &:focus {
          border-color: var(--accent-color);
        }
      }

      .queue-edit-actions {
        display: flex;
        justify-content: flex-end;
        gap: 0.5rem;

        .queue-edit-btn {
          border: none;
          font-size: 0.7rem;
          font-weight: 700;
          padding: 0.25rem 0.625rem;
          border-radius: var(--radius-md);
          cursor: pointer;
          transition: background-color 0.2s ease;

          &.cancel {
            background: rgba(var(--color-text-muted-rgb, 120, 120, 120), 0.15);
            color: var(--color-text-secondary);
            &:hover { background: rgba(var(--color-text-muted-rgb, 120, 120, 120), 0.25); }
          }

          &.save {
            background: var(--accent-color);
            color: var(--color-on-accent, #fff);
            &:hover { background: color-mix(in srgb, var(--accent-color) 85%, #000); }
          }
        }
      }
    }
  }
}

@keyframes slide-up-queue {
  from { opacity: 0; transform: translateY(0.75rem); }
  to { opacity: 1; transform: translateY(0); }
}

@keyframes queue-dot-ping {
  0% { transform: scale(1); opacity: 1; }
  75%, 100% { transform: scale(2.2); opacity: 0; }
}
</style>
