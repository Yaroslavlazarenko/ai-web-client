<!-- src/components/chat/BtwChatWindow.vue -->
<script setup lang="ts">
/**
 * BtwChatWindow — floating "by the way" side chat. Opened from the text-selection toolbar
 * (`open-btw` window event) with the selected text as a quote: it creates a hidden,
 * in-memory session seeded with a copy of the current chat's history, so the model sees
 * the whole conversation plus the quote. Generation runs through the regular chat engine
 * (`sendMessage` with an explicit session id), so reasoning, tools and custom providers
 * work as usual. Nothing is saved; closing the window deletes the side chat. While open,
 * another "Btw" adds the new selection as one more quote. Draggable by its header and
 * resizable on desktop; a bottom sheet on phones.
 *
 * Keyboard (while focus is inside the window — handled here and kept from the main chat):
 * Cmd/Ctrl+Enter send · +Shift send with the alternative model · Enter newline ·
 * ArrowUp on an empty input edits the last question · Esc stops generation / cancels an
 * edit · Alt+R regenerates the last answer · Alt+Shift+R with the alternative model.
 */
import { ref, computed, watch, nextTick, onMounted, onUnmounted } from 'vue';
import { useBtwChat } from '../../composables/chat/useBtwChat';
import { useEscapeKey } from '../../composables/useEscapeKey';
import { formatModelDisplayName } from '../../utils/modelUtils';
import type { Attachment, Message, QuoteSource } from '../../types/chat';
import MarkdownContent from './message/MarkdownContent.vue';
import { MessageCircleQuestion, X, Quote, ArrowUp, Square, Copy, Check, RotateCw, Pencil } from 'lucide-vue-next';

const btw = useBtwChat();
const { sessionId, historyCount, isGenerating, liveMessage, visibleMessages, isWaitingForFirstToken } = btw;

const pendingQuotes = ref<Attachment[]>([]);
const input = ref('');
const isOpening = ref(false);
const editingMessageId = ref<string | null>(null); // own question being edited (ArrowUp)
const copiedMessageId = ref<string | null>(null);
const hasFocusWithin = ref(false);

const textareaRef = ref<HTMLTextAreaElement | null>(null);
const listRef = ref<HTMLElement | null>(null);

const modelLabel = computed(() => formatModelDisplayName(btw.modelId.value));

const quotePreview = (text: string) => {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > 30 ? `${flat.slice(0, 30)}...` : flat;
};
const makeQuote = (text: string, source: QuoteSource | null): Attachment => ({
  id: crypto.randomUUID(),
  name: `"${quotePreview(text)}"`,
  content: text,
  type: 'quote',
  quoteSource: source || undefined
});

// --- Scrolling ---

const isNearBottom = () => {
  const el = listRef.value;
  return !el || el.scrollHeight - el.scrollTop - el.clientHeight < 80;
};
const scrollToBottom = () => nextTick(() => {
  if (listRef.value) listRef.value.scrollTop = listRef.value.scrollHeight;
});

// Follow new messages and the stream while the user is at the bottom
watch(() => visibleMessages.value.length, () => {
  if (isNearBottom()) scrollToBottom();
});
watch(() => (liveMessage.value?.text.length || 0) + (liveMessage.value?.thought?.length || 0), () => {
  if (isNearBottom()) scrollToBottom();
});

// --- Open / send / close ---

const focusInput = () => nextTick(() => textareaRef.value?.focus());

const resetComposer = () => {
  pendingQuotes.value = [];
  input.value = '';
  editingMessageId.value = null;
};

// The side chat vanished (closed, or removed from outside) → clear the composer too
watch(sessionId, (id) => {
  if (!id) resetComposer();
});

const open = async (detail: { text: string; source: QuoteSource | null }) => {
  if (!detail?.text) return;
  const quote = makeQuote(detail.text, detail.source);

  // Already open: just add another quote to the next question
  if (sessionId.value) {
    pendingQuotes.value = [...pendingQuotes.value, quote];
    focusInput();
    return;
  }
  if (isOpening.value) return;
  isOpening.value = true;
  try {
    await btw.start();
    resetComposer();
    pendingQuotes.value = [quote];
    resetPosition();
    focusInput();
  } finally {
    isOpening.value = false;
  }
};

const send = async (useAltModel: boolean = false) => {
  if (!sessionId.value || isGenerating.value) return;
  const text = input.value.trim();
  const attachments = pendingQuotes.value;
  const replacing = editingMessageId.value;
  if (!text && attachments.length === 0 && !replacing) return;

  resetComposer();
  await btw.send(text, attachments, useAltModel, replacing);
  scrollToBottom();
};

const regenerate = async (messageId: string, useAltModel: boolean = false) => {
  await btw.regenerate(messageId, useAltModel);
  scrollToBottom();
};

/** Put the last own question back into the input for editing. */
const editLastQuestion = (): boolean => {
  const last = btw.lastQuestion();
  if (!last) return false;
  editingMessageId.value = last.id;
  input.value = last.text || '';
  pendingQuotes.value = (last.attachments || []).filter(a => a.type === 'quote').map(a => ({ ...a }));
  focusInput();
  return true;
};

const cancelEdit = () => resetComposer();

const copyMessage = async (msg: Message) => {
  try {
    await navigator.clipboard.writeText(msg.text || '');
    copiedMessageId.value = msg.id;
    setTimeout(() => { if (copiedMessageId.value === msg.id) copiedMessageId.value = null; }, 1500);
  } catch (e) {
    console.warn('Copy failed', e);
  }
};

const stop = () => btw.stop();
const close = () => btw.close();

const removePendingQuote = (id: string) => {
  pendingQuotes.value = pendingQuotes.value.filter(q => q.id !== id);
};

// A quote shown in the window jumps back to its source in the main chat
const jumpToQuote = (att: Attachment) => {
  window.dispatchEvent(new CustomEvent('jump-to-quote', { detail: att }));
};

// Esc goes through the shared Escape stack, but only while focus is inside this window
// and there is something to stop/cancel — so Esc elsewhere keeps acting on the main chat.
useEscapeKey(
  () => {
    if (isGenerating.value) stop();
    else if (editingMessageId.value) cancelEdit();
  },
  () => hasFocusWithin.value && (isGenerating.value || !!editingMessageId.value)
);

const isMac = /Mac|iPod|iPhone|iPad/.test(navigator.platform) || /Mac OS X/.test(navigator.userAgent);

// Mobile layout (same breakpoint as the bottom-sheet CSS): keyboard-shortcut hints are
// hidden there, since phones send with the button and have no Ctrl/⌘.
const mobileQuery = window.matchMedia('(max-width: 48rem)');
const isMobile = ref(mobileQuery.matches);
const onMobileQueryChange = (e: MediaQueryListEvent) => { isMobile.value = e.matches; };
const inputPlaceholder = computed(() =>
  isMobile.value ? 'Ask by the way...' : `Ask by the way... (${isMac ? '⌘' : 'Ctrl'}+Enter to send)`
);

// Same shortcuts as the main chat, scoped to this window. Handled keys stop propagating
// so the global handlers (main composer, App shortcuts) don't also act on the main chat.
const handleWindowKeydown = (e: KeyboardEvent) => {
  if (e.isComposing) return;
  const inInput = e.target === textareaRef.value;
  const handled = () => { e.preventDefault(); e.stopPropagation(); };
  const sendModifier = isMac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey;

  if (e.key === 'Enter' && sendModifier) {
    handled();
    send(e.shiftKey);
    return;
  }
  if (e.key === 'Escape') {
    // Stop/cancel is handled by useEscapeKey; with nothing to do here, still keep
    // the keypress from stopping the main chat's generation.
    e.stopPropagation();
    return;
  }
  if (e.code === 'KeyR' && e.altKey && !e.ctrlKey && !e.metaKey) {
    handled();
    btw.regenerateLast(e.shiftKey).then(scrollToBottom);
    return;
  }
  if (e.key === 'ArrowUp' && inInput && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
    if (!input.value && pendingQuotes.value.length === 0 && !isGenerating.value && editLastQuestion()) handled();
    return;
  }
  // Typing while the window (not its input) has focus goes to this input, not the main one
  if (!inInput && (e.key.length === 1 || e.key === 'Backspace') && !e.ctrlKey && !e.metaKey && !e.altKey) {
    e.stopPropagation();
    textareaRef.value?.focus();
  }
};

// Auto-grow the textarea up to a cap
watch(input, () => nextTick(() => {
  const el = textareaRef.value;
  if (!el) return;
  el.style.height = 'auto';
  el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
}));

// --- Dragging (desktop) ---

const pos = ref({ x: 0, y: 0 });
const DEFAULT_W = 440;
const DEFAULT_H = 560;

const resetPosition = () => {
  pos.value = {
    x: Math.max(16, window.innerWidth - DEFAULT_W - 32),
    y: Math.max(16, window.innerHeight - DEFAULT_H - 120)
  };
};

let dragStart: { x: number; y: number; px: number; py: number } | null = null;
const onDragMove = (e: PointerEvent) => {
  if (!dragStart) return;
  const x = dragStart.px + (e.clientX - dragStart.x);
  const y = dragStart.py + (e.clientY - dragStart.y);
  pos.value = {
    x: Math.min(Math.max(0, x), window.innerWidth - 120),
    y: Math.min(Math.max(0, y), window.innerHeight - 48)
  };
};
const onDragEnd = () => {
  dragStart = null;
  window.removeEventListener('pointermove', onDragMove);
  window.removeEventListener('pointerup', onDragEnd);
};
const startDrag = (e: PointerEvent) => {
  if (window.innerWidth < 768 || (e.target as HTMLElement).closest('button')) return;
  dragStart = { x: e.clientX, y: e.clientY, px: pos.value.x, py: pos.value.y };
  window.addEventListener('pointermove', onDragMove);
  window.addEventListener('pointerup', onDragEnd);
};

const onOpenRequest = (e: Event) => open((e as CustomEvent).detail);

// The event that made this component load (see App.vue)
const props = defineProps<{ initialRequest?: { text: string; source: QuoteSource | null } }>();

onMounted(() => {
  if (props.initialRequest) open(props.initialRequest);
  window.addEventListener('open-btw', onOpenRequest);
  mobileQuery.addEventListener('change', onMobileQueryChange);
});
onUnmounted(() => {
  window.removeEventListener('open-btw', onOpenRequest);
  mobileQuery.removeEventListener('change', onMobileQueryChange);
  onDragEnd();
  close();
});
</script>

<template>
  <Transition name="btw-pop">
    <section
        v-if="sessionId"
        class="btw-window"
        tabindex="-1"
        :style="{ left: `${pos.x}px`, top: `${pos.y}px` }"
        aria-label="By the way chat"
        @keydown="handleWindowKeydown"
        @focusin="hasFocusWithin = true"
        @focusout="(e: FocusEvent) => { hasFocusWithin = !!(e.relatedTarget && (e.currentTarget as HTMLElement).contains(e.relatedTarget as Node)); }"
    >
      <header class="btw-header" @pointerdown="startDrag">
        <div class="btw-title">
          <MessageCircleQuestion :size="16" class="btw-title-icon" />
          <span>Btw</span>
          <span class="btw-subtitle" :title="`Answers with ${modelLabel}. Not saved — closing removes it.`">
            {{ modelLabel }} · not saved
          </span>
        </div>
        <button class="btw-icon-btn" @click="close" title="Close (the side chat is discarded)">
          <X :size="16" />
        </button>
      </header>

      <div ref="listRef" class="btw-messages">
        <div v-if="visibleMessages.length === 0" class="btw-empty">
          Ask anything about the quote. The model sees this whole chat
          ({{ historyCount }} message{{ historyCount === 1 ? '' : 's' }}) plus the quote.
        </div>

        <div
            v-for="msg in visibleMessages"
            :key="msg.id"
            class="btw-message"
            :class="msg.role"
        >
          <template v-if="msg.role === 'user'">
            <button
                v-for="att in (msg.attachments || []).filter(a => a.type === 'quote')"
                :key="att.id"
                class="btw-quote"
                title="Jump to the quoted text"
                @click="jumpToQuote(att)"
            >
              <Quote :size="12" class="btw-quote-icon" />
              <span>{{ att.content }}</span>
            </button>
            <div v-if="msg.text" class="btw-user-text">{{ msg.text }}</div>
          </template>

          <div v-else-if="msg.role === 'error'" class="btw-error">{{ msg.text }}</div>

          <MarkdownContent
              v-else
              :message-id="msg.id"
              role="model"
              :text="msg.text || ''"
              :html="msg.html"
              :thought="msg.thought"
              :thought-html="msg.thoughtHtml"
          />

          <!-- Actions for finished answers (not the one still streaming) -->
          <div v-if="msg.role !== 'user' && msg.id !== liveMessage?.id" class="btw-msg-actions">
            <button v-if="msg.role === 'model'" class="btw-icon-btn small" @click="copyMessage(msg)" title="Copy">
              <Check v-if="copiedMessageId === msg.id" :size="13" />
              <Copy v-else :size="13" />
            </button>
            <button class="btw-icon-btn small" :disabled="isGenerating" @click="regenerate(msg.id)" title="Regenerate (Alt+R)">
              <RotateCw :size="13" />
            </button>
            <button class="btw-icon-btn small btw-alt-btn" :disabled="isGenerating" @click="regenerate(msg.id, true)" title="Regenerate with the alternative model (Alt+Shift+R)">
              ALT
            </button>
          </div>
        </div>

        <div v-if="isWaitingForFirstToken" class="btw-typing">
          <span></span><span></span><span></span>
        </div>
      </div>

      <footer class="btw-composer">
        <div v-if="editingMessageId" class="btw-editing">
          <Pencil :size="12" />
          <span>Editing your question — sending replaces it and the answers after it</span>
          <button class="btw-icon-btn small" @click="cancelEdit" title="Cancel edit (Esc)">
            <X :size="12" />
          </button>
        </div>

        <div v-if="pendingQuotes.length" class="btw-pending">
          <div v-for="q in pendingQuotes" :key="q.id" class="btw-pending-quote">
            <Quote :size="12" class="btw-quote-icon" />
            <span class="btw-pending-text" @click="jumpToQuote(q)" title="Jump to the quoted text">{{ q.content }}</span>
            <button class="btw-icon-btn small" @click="removePendingQuote(q.id)" title="Remove quote">
              <X :size="12" />
            </button>
          </div>
        </div>

        <div class="btw-input-row">
          <textarea
              ref="textareaRef"
              v-model="input"
              rows="1"
              class="btw-input"
              :placeholder="inputPlaceholder"
          ></textarea>
          <button
              v-if="isGenerating"
              class="btw-send-btn"
              @click="stop"
              title="Stop"
          >
            <Square :size="14" />
          </button>
          <button
              v-else
              class="btw-send-btn"
              :disabled="!input.trim() && pendingQuotes.length === 0 && !editingMessageId"
              @click="send()"
              :title="`Send (${isMac ? '⌘' : 'Ctrl'}+Enter, +Shift for the alternative model)`"
          >
            <ArrowUp :size="16" />
          </button>
        </div>
      </footer>
    </section>
  </Transition>
</template>

<style scoped lang="scss">
.btw-window {
  position: fixed;
  z-index: 9000; /* above the chat UI, below modals (10000+) */
  width: 27.5rem;
  height: 35rem;
  min-width: 18rem;
  min-height: 16rem;
  max-width: calc(100vw - 1rem);
  max-height: calc(100vh - 1rem);
  resize: both;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  background: var(--color-card);
  border: 0.0625rem solid var(--color-border);
  border-radius: var(--radius-xl);
  box-shadow: 0 1.5rem 3rem rgba(0, 0, 0, 0.35);

  @media (max-width: 48rem) {
    left: 0 !important;
    right: 0;
    top: auto !important;
    bottom: 0;
    width: 100% !important;
    max-width: 100%;
    height: 70vh !important;
    resize: none;
    border-radius: var(--radius-xl) var(--radius-xl) 0 0;
  }
}

.btw-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  padding: 0.625rem 0.75rem 0.625rem 1rem;
  border-bottom: 0.0625rem solid var(--color-border);
  cursor: grab;
  user-select: none;
  touch-action: none;

  &:active { cursor: grabbing; }

  @media (max-width: 48rem) { cursor: default; }
}

.btw-title {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-width: 0;
  font-size: 0.9rem;
  font-weight: 600;
  color: var(--color-text-primary);
}

.btw-title-icon { color: var(--accent-color); flex-shrink: 0; }

.btw-subtitle {
  font-size: 0.7rem;
  font-weight: 400;
  color: var(--color-text-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.btw-icon-btn {
  background: none;
  border: none;
  color: var(--color-text-muted);
  cursor: pointer;
  padding: 0.25rem;
  border-radius: var(--radius-sm);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  transition: var(--transition-ui);

  &:hover {
    color: var(--color-text-primary);
    background: var(--color-background-soft);
  }

  &.small { padding: 0.125rem; }
}

.btw-messages {
  flex: 1;
  overflow-y: auto;
  padding: 0.75rem 1rem;
  display: flex;
  flex-direction: column;
  gap: 0.875rem;
  font-size: 0.875rem;
}

.btw-empty {
  margin: auto 0;
  text-align: center;
  font-size: 0.8rem;
  color: var(--color-text-muted);
  padding: 1rem;
}

.btw-message {
  min-width: 0;

  &.user {
    align-self: flex-end;
    max-width: 88%;
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 0.375rem;
  }
}

.btw-user-text {
  background: var(--color-background-soft);
  border: 0.0625rem solid var(--color-border);
  border-radius: var(--radius-lg);
  padding: 0.5rem 0.75rem;
  white-space: pre-wrap;
  word-break: break-word;
  color: var(--color-text-primary);
}

.btw-quote {
  display: flex;
  align-items: flex-start;
  gap: 0.375rem;
  max-width: 100%;
  text-align: left;
  font: inherit;
  font-size: 0.78rem;
  color: var(--color-text-secondary);
  background: transparent;
  border: none;
  border-left: 0.1875rem solid var(--accent-color);
  padding: 0.125rem 0.5rem;
  cursor: pointer;

  span {
    display: -webkit-box;
    -webkit-line-clamp: 3;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  &:hover { color: var(--color-text-primary); }
}

.btw-quote-icon { color: var(--accent-color); flex-shrink: 0; margin-top: 0.125rem; }

.btw-error {
  color: var(--color-error);
  font-size: 0.8rem;
}

.btw-typing {
  display: flex;
  gap: 0.25rem;
  padding: 0.25rem 0;

  span {
    width: 0.375rem;
    height: 0.375rem;
    border-radius: 50%;
    background: var(--color-text-muted);
    animation: btw-bounce 1.2s infinite ease-in-out;
    &:nth-child(2) { animation-delay: 0.15s; }
    &:nth-child(3) { animation-delay: 0.3s; }
  }
}

@keyframes btw-bounce {
  0%, 80%, 100% { opacity: 0.3; transform: translateY(0); }
  40% { opacity: 1; transform: translateY(-0.1875rem); }
}

.btw-composer {
  border-top: 0.0625rem solid var(--color-border);
  padding: 0.625rem 0.75rem;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.btw-pending {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  max-height: 6rem;
  overflow-y: auto;
}

.btw-pending-quote {
  display: flex;
  align-items: flex-start;
  gap: 0.375rem;
  font-size: 0.78rem;
  color: var(--color-text-secondary);
  border-left: 0.1875rem solid var(--accent-color);
  background: var(--color-background-soft);
  border-radius: 0 var(--radius-sm) var(--radius-sm) 0;
  padding: 0.25rem 0.375rem 0.25rem 0.5rem;
}

.btw-pending-text {
  flex: 1;
  min-width: 0;
  cursor: pointer;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;

  &:hover { color: var(--color-text-primary); }
}

.btw-input-row {
  display: flex;
  align-items: flex-end;
  gap: 0.5rem;
}

.btw-input {
  flex: 1;
  resize: none;
  background: var(--color-input);
  border: 0.0625rem solid rgba(var(--color-text-muted-rgb, 120, 120, 120), 0.3);
  border-radius: var(--radius-lg);
  color: var(--color-text-primary);
  font: inherit;
  font-size: 0.875rem;
  line-height: 1.4;
  padding: 0.5rem 0.75rem;
  max-height: 8.75rem;
  outline: none;

  &:focus { border-color: var(--accent-color); }
}

.btw-send-btn {
  width: 2.25rem;
  height: 2.25rem;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  border: none;
  border-radius: var(--radius-lg);
  background: var(--accent-color);
  color: var(--color-on-accent);
  cursor: pointer;
  transition: opacity 0.2s ease;

  &:disabled { opacity: 0.4; cursor: default; }
}

.btw-window:focus { outline: none; }

.btw-msg-actions {
  display: flex;
  gap: 0.125rem;
  margin-top: 0.25rem;
  opacity: 0.6;
  transition: opacity 0.2s ease;

  .btw-message:hover &, &:focus-within { opacity: 1; }

  .btw-icon-btn:disabled { opacity: 0.4; cursor: default; }
}

.btw-alt-btn {
  font-family: 'Fira Code', monospace;
  font-size: 0.6rem;
  font-weight: 800;
}

.btw-editing {
  display: flex;
  align-items: center;
  gap: 0.375rem;
  font-size: 0.75rem;
  color: var(--accent-color);

  span { flex: 1; min-width: 0; }
}

.btw-pop-enter-active { animation: motion-rise-in var(--motion-in) var(--ease-out) var(--motion-lead) both; }
.btw-pop-leave-active { animation: motion-rise-out var(--motion-out) ease-out var(--motion-lead) both; }
</style>
