<!-- src/components/chat/message/MessageActions.vue -->
<script setup lang="ts">
import { ref, computed, inject } from 'vue';
import { useChatStore } from '../../../stores/chat';
import { stripMarkdown } from '../../../utils/textUtils';
import { printSingleMessageAsPdf } from '../../../utils/printService';

import BaseButton from '../../ui/BaseButton.vue';
import ConfirmButton from '../../ui/ConfirmButton.vue';
import { NotebookPen, Check } from 'lucide-vue-next';

const chat = useChatStore();

const { messageId, isEditing, isTallEnough, startEdit } = inject<any>('messageContext');

const message = computed(() => chat.messages.find(m => m.id === messageId));
const isThisMessageGenerating = computed(() => chat.isGenerating && chat.messages.length > 0 && chat.messages[chat.messages.length - 1].id === messageId);

const copyState = ref<0 | 1 | 2 | 3>(0);
const notesState = ref(false);
let copyResetTimer: ReturnType<typeof setTimeout> | null = null;

const handleSmartCopy = async () => {
  if (!message.value) return;
  if (copyResetTimer) clearTimeout(copyResetTimer);
  try {
    if (copyState.value === 2) {
      copyState.value = 3;
      printSingleMessageAsPdf(message.value.html || `<p>${message.value.text}</p>`);
      copyResetTimer = setTimeout(() => { copyState.value = 0; }, 3000);
      return;
    }
    const textToCopy = (copyState.value === 0 || copyState.value === 3) ? stripMarkdown(message.value.text || '') : (message.value.text || '');
    await navigator.clipboard.writeText(textToCopy);
    copyState.value = copyState.value === 0 || copyState.value === 3 ? 1 : 2;
    copyResetTimer = setTimeout(() => { copyState.value = 0; }, 3000);
  } catch (err) {
    copyState.value = 0;
  }
};

const handleToNotes = () => {
  if (message.value) chat.copyToNotes(message.value);
  notesState.value = true;
  setTimeout(() => { notesState.value = false; }, 2000);
};
</script>

<template>
  <div v-if="!isEditing" class="action-buttons" :class="{ 'is-vertical': isTallEnough }">

    <BaseButton v-if="!chat.isNotesSession" class="action-btn" @click="handleToNotes" title="Save to Notes">
      <Check v-if="notesState" :size="14" style="color: var(--color-success);" />
      <NotebookPen v-else :size="14" />
    </BaseButton>

    <BaseButton class="action-btn copy-smart-btn" :class="{ 'copied-clean': copyState === 1, 'copied-raw': copyState === 2, 'copied-pdf': copyState === 3 }" @click="handleSmartCopy">
      <svg v-if="copyState === 0" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
        <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
      </svg>
      <div v-else class="state-icon">
        <span class="txt-label" v-if="copyState === 1">TXT</span>
        <span class="txt-label" v-else-if="copyState === 2">MD</span>
        <span class="txt-label" v-else-if="copyState === 3">PDF</span>
        <svg v-if="copyState === 1 || copyState === 2" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3">
          <polyline v-if="copyState === 1" points="20 6 9 17 4 12"></polyline>
          <path v-else d="M18 6L7 17l-5-5M22 10l-7.5 7.5L13 16"></path>
        </svg>
        <svg v-if="copyState === 3" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M6 14h12v8H6z"/>
        </svg>
      </div>
    </BaseButton>

    <BaseButton class="action-btn" @click="startEdit" :disabled="isThisMessageGenerating">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
      </svg>
    </BaseButton>

    <BaseButton v-if="!chat.isNotesSession" class="action-btn" @click="chat.branchChat(messageId)" title="Branch from here" :disabled="isThisMessageGenerating">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M6 3v12"></path><circle cx="18" cy="6" r="3"></circle><circle cx="6" cy="18" r="3"></circle><path d="M18 9a9 9 0 0 1-9 9"></path>
      </svg>
    </BaseButton>

    <BaseButton v-if="!chat.isNotesSession" class="action-btn" @click="chat.retry(messageId)" :disabled="chat.isGenerating">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M23 4v6h-6M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path>
      </svg>
    </BaseButton>

    <ConfirmButton
        class="action-btn delete-btn"
        :id="messageId"
        :disabled="isThisMessageGenerating"
        @confirm="chat.deleteMessage(messageId)"
    />
  </div>
</template>



<style lang="scss" scoped>
@keyframes popIn { from { transform: scale(0.6); opacity: 0; } to { transform: scale(1); opacity: 1; } }
@keyframes shake { 0%, 100% { transform: translateX(0); } 25% { transform: translateX(-0.125rem); } 75% { transform: translateX(0.125rem); } }

.action-buttons {
  display: flex; flex-direction: row; justify-content: flex-end; align-items: flex-start; gap: 0.375rem;
  position: sticky; top: 0; padding: 0; opacity: 0; pointer-events: auto; z-index: var(--z-header);
  transform: translateX(-2.75rem) translateY(-0.375rem); transition: all 0.35s cubic-bezier(0.34, 1.56, 0.64, 1);

  &.is-vertical {
    flex-direction: column; justify-content: flex-start; align-items: flex-end; transform: translateX(0) translateY(0.25rem);
    .base-button.action-btn {
      background: var(--color-card) !important; backdrop-filter: blur(0.5rem); box-shadow: 0 0.25rem 0.75rem rgba(0, 0, 0, 0.2); border-color: var(--color-border) !important;
      &:hover:not(:disabled) { background: var(--color-border-hover) !important; border-color: var(--color-text-muted) !important; }
    }
  }

  @media (max-width: 48rem) {
    &, &.is-vertical {
      position: static;
      opacity: 1 !important;
      transform: none !important;
      flex-direction: row !important;
      justify-content: flex-start;
      align-items: center;
      gap: 0.25rem;
      padding: 0;

      flex-wrap: nowrap !important;
      overflow-x: auto;
      scrollbar-width: none;
      &::-webkit-scrollbar { display: none; }
    }
  }
}

.base-button.action-btn {
  background: var(--color-border) !important; border: 0.0625rem solid var(--color-border) !important; color: var(--color-text-secondary) !important;
  min-width: 1.75rem !important; width: auto !important; height: 1.75rem !important; padding: 0 0.375rem !important;
  flex-shrink: 0; border-radius: var(--radius-md) !important;

  svg { width: 0.875rem; height: 0.875rem; stroke: currentColor; fill: none; display: block; }

  &:hover:not(:disabled) { color: var(--color-text-primary) !important; border-color: var(--color-text-muted) !important; background: var(--color-border) !important; }
  &:active:not(:disabled) { transform: scale(0.85); }

  /* Стиль для заблокированной кнопки */
  &:disabled { opacity: 0.3; cursor: not-allowed; }

  .state-icon { display: flex; align-items: center; gap: 0.25rem; font-size: 0.7rem; font-weight: 700; animation: popIn 0.25s cubic-bezier(0.175, 0.885, 0.32, 1.275); }
  .txt-label { font-family: 'Fira Code', monospace; font-size: 0.65rem; font-weight: 800; white-space: nowrap; }

  &.delete-btn {
    &:hover:not(:disabled) { color: var(--color-error) !important; border-color: var(--color-error) !important; }
    &.confirm-state:not(:disabled) { background: rgba(var(--accent-rgb), 0.2) !important; color: var(--color-error) !important; border-color: var(--color-error) !important; animation: shake 0.3s ease-in-out; }
  }

  @media (max-width: 48rem) {
    &, &.is-vertical {
      position: static;
      opacity: 1 !important;
      transform: none !important;
      flex-direction: row !important;
      align-items: center;
      gap: 0.25rem;
      padding: 0;

      flex-wrap: nowrap !important;
      overflow-x: auto;
      max-width: 100%;
      scrollbar-width: none;
      &::-webkit-scrollbar { display: none; }
    }
  }
}
</style>