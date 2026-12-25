<!-- src/components/chat/window/ChatLocalSearch.vue -->
<script setup lang="ts">
/**
 * ChatLocalSearch — the in-conversation "find in chat" bar (opened via Ctrl/Cmd+F).
 * Bound to the search store for the query, match count, and prev/next navigation;
 * auto-focuses on open and emits `jump-to` so ChatWindow scrolls to the active match.
 */
import { ref, watch, nextTick } from 'vue';
import { useSearchStore } from '../../../stores/search';
import { useChatStore } from '../../../stores/chat';
import BaseInput from '../../ui/BaseInput.vue';
import BaseButton from '../../ui/BaseButton.vue';
import { Search, ChevronUp, ChevronDown, X } from 'lucide-vue-next';

const searchStore = useSearchStore();
const chatStore = useChatStore();
const inputRef = ref<InstanceType<typeof BaseInput> | null>(null);

const emit = defineEmits<{
  (e: 'jump-to', messageId: string): void // Fired when the active match changes; ask the window to scroll to it
}>();

// Esc closes the bar; Enter goes to the next match, Shift+Enter to the previous one
const handleKeydown = (e: KeyboardEvent) => {
  if (e.key === 'Escape') {
    searchStore.closeSearch();
  } else if (e.key === 'Enter') {
    if (e.shiftKey) {
      searchStore.prevMatch();
    } else {
      searchStore.nextMatch();
    }
  }
};

const handleNext = () => searchStore.nextMatch();
const handlePrev = () => searchStore.prevMatch();
const handleClose = () => searchStore.closeSearch();

watch(() => searchStore.isActive, (newVal) => {
  if (newVal) {
    nextTick(() => {
      const el = inputRef.value?.$el.querySelector('input');
      if (el) el.focus();
    });
  }
});

watch(() => searchStore.activeMessageId, (newId) => {
  if (newId && searchStore.isActive) {
    emit('jump-to', newId);
  }
});
</script>

<template>
  <Transition name="search-bar">
    <div v-if="searchStore.isActive" class="chat-local-search" data-slide="end">
      <div class="search-inner">
        <BaseInput
            ref="inputRef"
            v-model="searchStore.query"
            placeholder="Find in chat..."
            class="search-input"
            @keydown="handleKeydown"
        >
          <template #prefix>
            <Search :size="16" class="search-icon" />
          </template>
        </BaseInput>
        
        <span class="match-count" :class="{ 'no-matches': searchStore.totalMatches === 0 && searchStore.query }">
          <template v-if="searchStore.query">
            {{ searchStore.totalMatches > 0 ? searchStore.activeMatchIndex + 1 : 0 }} / {{ searchStore.totalMatches }}
          </template>
        </span>
        
        <div class="actions">
          <BaseButton variant="ghost" size="icon" @click="handlePrev" :disabled="searchStore.totalMatches === 0">
            <ChevronUp :size="16" />
          </BaseButton>
          <BaseButton variant="ghost" size="icon" @click="handleNext" :disabled="searchStore.totalMatches === 0">
            <ChevronDown :size="16" />
          </BaseButton>
          <div class="divider"></div>
          <BaseButton variant="ghost" size="icon" @click="handleClose">
            <X :size="16" />
          </BaseButton>
        </div>
      </div>
    </div>
  </Transition>
</template>

<style scoped lang="scss">
.chat-local-search {
  position: absolute;
  top: 1rem;
  right: 1.5rem;
  z-index: 60;
  background: var(--color-background-soft);
  backdrop-filter: blur(0.75rem);
  border: 0.0625rem solid var(--color-border);
  border-radius: var(--radius-md);
  padding: 0.375rem;
  box-shadow: 0 0.5rem 1.5rem rgba(0, 0, 0, 0.2);
  width: 22rem;
  max-width: calc(100vw - 3rem);
}

.search-inner {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.search-input {
  flex: 1;
  margin-bottom: 0 !important;
  
  :deep(input) {
    height: 2rem !important;
    padding-left: 0.375rem !important;
    background: transparent !important;
    border: none !important;
    box-shadow: none !important;
    font-size: 0.9rem;
    
    &:focus {
      box-shadow: none !important;
    }
  }
}

.search-icon {
  color: var(--color-text-muted);
  margin-left: 0.75rem;
}

.match-count {
  font-size: 0.8rem;
  color: var(--color-text-muted);
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
  
  &.no-matches {
    color: var(--color-error);
  }
}

.actions {
  display: flex;
  align-items: center;
  gap: 0.125rem;
  
  .base-button {
    width: 2rem;
    height: 2rem;
    padding: 0;
    color: var(--color-text-secondary);
    
    &:hover:not(:disabled) {
      background: var(--color-background-mute);
      color: var(--color-text-primary);
    }
  }
  
  .divider {
    width: 0.0625rem;
    height: 1.25rem;
    background: var(--color-border);
    margin: 0 0.25rem;
  }
}

.search-bar-enter-active { animation: motion-drop-in var(--motion-in) var(--ease-out) var(--motion-lead) both; }
.search-bar-leave-active { animation: motion-drop-out var(--motion-out) ease-out var(--motion-lead) both; }
</style>