<!-- src/components/chat/message/MessageActions.vue -->
<script setup lang="ts">
import { ref, computed } from 'vue';
import { useChatStore } from '../../../stores/chat';
import { stripMarkdown } from '../../../utils/textUtils';
import { printSingleMessageAsPdf } from '../../../utils/printService';
import BaseButton from '../../ui/BaseButton.vue';
import { NotebookPen, Check } from 'lucide-vue-next';

const props = defineProps<{
  messageId: string;
  text: string;
  html?: string;
  isEditing: boolean;
  isGenerating: boolean;
  isVertical?: boolean;
  isNotes?: boolean; // <--- ДОБАВЛЕНО
}>();

const emit = defineEmits(['edit', 'branch', 'to-notes']);
const chat = useChatStore();

// ВЫЧИСЛЯЕМ: является ли ИМЕННО ЭТО сообщение тем, которое сейчас генерируется
const isThisMessageGenerating = computed(() => {
  return props.isGenerating && chat.messages.length > 0 && chat.messages[chat.messages.length - 1].id === props.messageId;
});

const copyState = ref<0 | 1 | 2 | 3>(0);
const notesState = ref(false);
let copyResetTimer: ReturnType<typeof setTimeout> | null = null;
const showDeleteConfirm = ref(false);
let deleteTimeout: ReturnType<typeof setTimeout> | null = null;

const handleSmartCopy = async () => {
  if (copyResetTimer) clearTimeout(copyResetTimer);
  try {
    if (copyState.value === 2) {
      copyState.value = 3;
      printSingleMessageAsPdf(props.html || `<p>${props.text}</p>`);
      copyResetTimer = setTimeout(() => { copyState.value = 0; }, 3000);
      return;
    }
    const textToCopy = (copyState.value === 0 || copyState.value === 3) ? stripMarkdown(props.text) : props.text;
    await navigator.clipboard.writeText(textToCopy);
    copyState.value = copyState.value === 0 || copyState.value === 3 ? 1 : 2;
    copyResetTimer = setTimeout(() => { copyState.value = 0; }, 3000);
  } catch (err) {
    copyState.value = 0;
  }
};

const handleToNotes = () => {
  emit('to-notes');
  notesState.value = true;
  setTimeout(() => { notesState.value = false; }, 2000);
};

const handleDelete = () => {
  // Защита: нельзя удалить то, что сейчас генерируется
  if (isThisMessageGenerating.value) return;

  if (!showDeleteConfirm.value) {
    showDeleteConfirm.value = true;
    if (deleteTimeout) clearTimeout(deleteTimeout);
    deleteTimeout = setTimeout(() => { showDeleteConfirm.value = false; }, 3000);
  } else {
    chat.deleteMessage(props.messageId);
    showDeleteConfirm.value = false;
  }
};
</script>

<template>
  <div v-if="!isEditing" class="action-buttons" :class="{ 'is-vertical': isVertical }">
    <BaseButton v-if="!isNotes" class="action-btn" @click="handleToNotes" title="Save to Notes">
      <Check v-if="notesState" :size="14" style="color: #4caf50;" />
      <NotebookPen v-else :size="14" />
    </BaseButton>
    <!-- Copy Button (Доступна всегда) -->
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

    <!-- Edit Button (Блокируем ТОЛЬКО у генерируемого) -->
    <BaseButton class="action-btn" @click="emit('edit')" :disabled="isThisMessageGenerating">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
      </svg>
    </BaseButton>

    <!-- Branch Button (Блокируем ТОЛЬКО у генерируемого) -->
    <BaseButton v-if="!isNotes" class="action-btn" @click="emit('branch')" title="Branch from here" :disabled="isThisMessageGenerating">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M6 3v12"></path><circle cx="18" cy="6" r="3"></circle><circle cx="6" cy="18" r="3"></circle><path d="M18 9a9 9 0 0 1-9 9"></path>
      </svg>
    </BaseButton>

    <!-- Retry Button (Блокируем ВЕЗДЕ, так как ретрай ломает текущую генерацию) -->
    <BaseButton v-if="!isNotes" class="action-btn" @click="chat.retry(messageId)" :disabled="isGenerating">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M23 4v6h-6M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path>
      </svg>
    </BaseButton>

    <!-- Delete Button (Блокируем ТОЛЬКО у генерируемого) -->
    <BaseButton class="action-btn delete-btn" :class="{ 'confirm-state': showDeleteConfirm }" @click="handleDelete" :disabled="isThisMessageGenerating">
      <svg v-if="!showDeleteConfirm" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
      </svg>
      <svg v-else width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M20 6L9 17l-5-5"></path>
      </svg>
    </BaseButton>
  </div>
</template>

<style lang="scss" scoped>
@keyframes popIn { from { transform: scale(0.6); opacity: 0; } to { transform: scale(1); opacity: 1; } }
@keyframes shake { 0%, 100% { transform: translateX(0); } 25% { transform: translateX(-2px); } 75% { transform: translateX(2px); } }

.action-buttons {
  display: flex; flex-direction: row; justify-content: flex-end; align-items: flex-start; gap: 6px;
  position: sticky; top: 0; padding: 0; opacity: 0; pointer-events: auto; z-index: 10;
  transform: translateX(-44px) translateY(-6px); transition: all 0.35s cubic-bezier(0.34, 1.56, 0.64, 1);

  &.is-vertical {
    flex-direction: column; justify-content: flex-start; align-items: flex-end; transform: translateX(0) translateY(4px);
    .base-button.action-btn {
      background: rgba(35, 35, 35, 0.85) !important; backdrop-filter: blur(8px); box-shadow: 0 4px 12px rgba(0, 0, 0, 0.2); border-color: rgba(255, 255, 255, 0.08) !important;
      &:hover:not(:disabled) { background: rgba(70, 70, 70, 0.95) !important; border-color: #888 !important; }
    }
  }

  @media (max-width: 768px) {
    &, &.is-vertical {
      position: static;
      opacity: 1 !important;
      transform: none !important;
      flex-direction: row !important;
      justify-content: flex-start;
      align-items: center;
      gap: 4px;
      padding: 0;

      flex-wrap: nowrap !important;
      overflow-x: auto;
      scrollbar-width: none;
      &::-webkit-scrollbar { display: none; }
    }
  }
}

.base-button.action-btn {
  background: #2a2a2a !important; border: 1px solid #444 !important; color: #aaa !important;
  min-width: 28px !important; width: auto !important; height: 28px !important; padding: 0 6px !important;
  flex-shrink: 0; border-radius: 6px !important;

  svg { width: 14px; height: 14px; stroke: currentColor; fill: none; display: block; }

  &:hover:not(:disabled) { color: #fff !important; border-color: #666 !important; background: #333 !important; }
  &:active:not(:disabled) { transform: scale(0.85); }

  /* Стиль для заблокированной кнопки */
  &:disabled { opacity: 0.3; cursor: not-allowed; }

  .state-icon { display: flex; align-items: center; gap: 4px; font-size: 0.7rem; font-weight: 700; animation: popIn 0.25s cubic-bezier(0.175, 0.885, 0.32, 1.275); }
  .txt-label { font-family: 'Fira Code', monospace; font-size: 0.65rem; font-weight: 800; white-space: nowrap; }

  &.delete-btn {
    &:hover:not(:disabled) { color: #ff6b6b !important; border-color: #ff6b6b !important; }
    &.confirm-state:not(:disabled) { background: #442222 !important; color: #ff6b6b !important; border-color: #ff6b6b !important; animation: shake 0.3s ease-in-out; }
  }

  @media (max-width: 768px) {
    &, &.is-vertical {
      position: static;
      opacity: 1 !important;
      transform: none !important;
      flex-direction: row !important;
      align-items: center;
      gap: 4px;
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