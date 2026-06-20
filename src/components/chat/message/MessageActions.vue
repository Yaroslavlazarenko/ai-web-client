<!-- src/components/chat/message/MessageActions.vue -->
<script setup lang="ts">
import { ref, computed, inject, onMounted, onUnmounted } from 'vue';
import { useChatStore } from '../../../stores/chat';
import { stripMarkdown } from '../../../utils/textUtils';
import { printSingleMessageAsPdf } from '../../../utils/printService';

import BaseButton from '../../ui/BaseButton.vue';
import ConfirmButton from '../../ui/ConfirmButton.vue';
import { NotebookPen, Check, Link, FileText } from 'lucide-vue-next';

const chat = useChatStore();

const context = inject<any>('messageContext') || {};
const messageId = context.messageId;
const isEditing = context.isEditing ?? ref(false);
const isTallEnough = context.isTallEnough ?? ref(false);
const startEdit = context.startEdit;
const showActions = context.showActions ?? ref(true);

const message = computed(() => chat.messages.find(m => m.id === messageId));
const isThisMessageGenerating = computed(() => chat.isGenerating && chat.messages.length > 0 && chat.messages[chat.messages.length - 1].id === messageId);
const isVerticalLayout = computed(() => {
  if (isTallEnough === undefined) return false;
  return typeof isTallEnough === 'object' && 'value' in isTallEnough ? isTallEnough.value : isTallEnough;
});

const copyState = ref<0 | 1 | 2 | 3>(0); // 0 = default, 1 = TXT, 2 = MD, 3 = PDF
const notesState = ref(false);
const isHovered = ref(false);
const isRetryHovered = ref(false);
let copyResetTimer: ReturnType<typeof setTimeout> | null = null;

const handleCopyText = async () => {
  if (!message.value) return;
  if (copyResetTimer) clearTimeout(copyResetTimer);
  try {
    const textToCopy = stripMarkdown(message.value.text || '');
    await navigator.clipboard.writeText(textToCopy);
    copyState.value = 1; // TXT Copied
    copyResetTimer = setTimeout(() => { copyState.value = 0; }, 2000);
  } catch (err) {
    copyState.value = 0;
  }
};

const handleCopyMarkdown = async () => {
  if (!message.value) return;
  if (copyResetTimer) clearTimeout(copyResetTimer);
  try {
    await navigator.clipboard.writeText(message.value.text || '');
    copyState.value = 2; // MD Copied
    copyResetTimer = setTimeout(() => { copyState.value = 0; }, 2000);
  } catch (err) {
    copyState.value = 0;
  }
};

const handleExportPdf = () => {
  if (!message.value) return;
  if (copyResetTimer) clearTimeout(copyResetTimer);
  try {
    printSingleMessageAsPdf(message.value.html || `<p>${message.value.text}</p>`);
    copyState.value = 3; // PDF Exported
    copyResetTimer = setTimeout(() => { copyState.value = 0; }, 2000);
  } catch (err) {
    copyState.value = 0;
  }
};

const handleToNotes = () => {
  if (message.value) chat.copyToNotes(message.value);
  notesState.value = true;
  setTimeout(() => { notesState.value = false; }, 2000);
};

// --- ПОДДЕРЖКА КАСАНИЙ И УДЕРЖАНИЙ (LONG PRESS) ДЛЯ ПЛАНШЕТОВ ---
const isTouchDevice = ref(false);
let copyHoldTimer: ReturnType<typeof setTimeout> | null = null;
let retryHoldTimer: ReturnType<typeof setTimeout> | null = null;

const handleCopyTouchStart = (e: TouchEvent) => {
  isTouchDevice.value = true;
  if (copyHoldTimer) clearTimeout(copyHoldTimer);

  copyHoldTimer = setTimeout(() => {
    if (navigator.vibrate) navigator.vibrate(30);
    isHovered.value = true; // Раскрываем суб-кнопки копирования (MD, PDF)
    copyHoldTimer = null;
  }, 400);
};

const handleCopyTouchEnd = (e: TouchEvent) => {
  if (copyHoldTimer) {
    clearTimeout(copyHoldTimer);
    copyHoldTimer = null;
    
    // Обычный быстрый тап
    if (!isHovered.value) {
      handleCopyText();
    }
  }
};

const handleCopyTouchCancel = () => {
  if (copyHoldTimer) {
    clearTimeout(copyHoldTimer);
    copyHoldTimer = null;
  }
};

const handleRetryTouchStart = (e: TouchEvent) => {
  isTouchDevice.value = true;
  if (retryHoldTimer) clearTimeout(retryHoldTimer);

  retryHoldTimer = setTimeout(() => {
    if (navigator.vibrate) navigator.vibrate(30);
    isRetryHovered.value = true; // Раскрываем опцию альтернативной перегенерации
    retryHoldTimer = null;
  }, 400);
};

const handleRetryTouchEnd = (e: TouchEvent) => {
  if (retryHoldTimer) {
    clearTimeout(retryHoldTimer);
    retryHoldTimer = null;
    
    // Обычный быстрый тап
    if (!isRetryHovered.value) {
      chat.retry(messageId, false);
    }
  }
};

const handleRetryTouchCancel = () => {
  if (retryHoldTimer) {
    clearTimeout(retryHoldTimer);
    retryHoldTimer = null;
  }
};

const isMobileLayout = computed(() => window.innerWidth < 768);

// Сворачиваем раскрытые меню при тапе в любое другое место
const closeAllTouchMenus = (e: TouchEvent) => {
  const target = e.target as HTMLElement;
  if (!target.closest('.copy-button-group') && !target.closest('.retry-button-group')) {
    isHovered.value = false;
    isRetryHovered.value = false;
  }
};

onMounted(() => {
  document.addEventListener('touchstart', closeAllTouchMenus);
});

onUnmounted(() => {
  document.removeEventListener('touchstart', closeAllTouchMenus);
});
</script>

<template>
  <div v-if="!isEditing" class="action-buttons" :class="{ 'is-vertical': isTallEnough, 'visible': showActions }">

    <BaseButton v-if="!chat.isNotesSession" class="action-btn" @click="handleToNotes" title="Save to Notes">
      <Check v-if="notesState" :size="14" style="color: var(--color-success);" />
      <NotebookPen v-else :size="14" />
    </BaseButton>

    <!-- СВЕРХЛЕГКАЯ ГРУППА КНОПОК ДЛЯ УДОБНОГО КОПИРОВАНИЯ И ЭКСПОРТА -->
    <div 
      class="copy-button-group" 
      @mouseenter="isHovered = true" 
      @mouseleave="isHovered = false"
      @touchstart="handleCopyTouchStart"
      @touchend="handleCopyTouchEnd"
      @touchcancel="handleCopyTouchCancel"
    >
      <Transition :name="isVerticalLayout ? 'slide-left' : 'slide-down'">
        <div v-if="isHovered" class="sub-actions-container">
          <!-- Копировать как Markdown -->
          <BaseButton 
            class="action-btn sub-btn copy-md-btn" 
            @click="handleCopyMarkdown" 
            title="Copy as Markdown"
          >
            <svg v-if="copyState === 2" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" style="color: var(--color-success) !important; animation: popIn 0.15s ease;">
              <polyline points="20 6 9 17 4 12"></polyline>
            </svg>
            <span v-else class="sub-label">MD</span>
          </BaseButton>

          <!-- Экспорт в PDF / Печать -->
          <BaseButton 
            class="action-btn sub-btn copy-pdf-btn" 
            @click="handleExportPdf" 
            title="Print / PDF"
          >
            <svg v-if="copyState === 3" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" style="color: var(--color-success) !important; animation: popIn 0.15s ease;">
              <polyline points="20 6 9 17 4 12"></polyline>
            </svg>
            <span v-else class="sub-label">PDF</span>
          </BaseButton>
        </div>
      </Transition>

      <BaseButton 
        class="action-btn main-copy-btn" 
        :class="{ 'copied-clean': copyState === 1 }" 
        @click="isTouchDevice ? undefined : handleCopyText()"
        title="Copy Clean Text"
      >
        <!-- Если идет показ статуса успешного копирования TXT -->
        <div v-if="copyState === 1" class="state-icon">
          <span class="txt-label">TXT</span>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" style="color: var(--color-success) !important;">
            <polyline points="20 6 9 17 4 12"></polyline>
          </svg>
        </div>

        <!-- Если статус в покое, но мы НАВЕЛИСЬ мышкой (показываем TXT) -->
        <span v-else-if="isHovered" class="txt-label default-txt-label" style="font-size: 0.65rem; font-weight: 800; font-family: 'Fira Code', monospace; animation: popIn 0.15s ease;">TXT</span>

        <!-- Дефолтное состояние без наведения (показываем иконку) -->
        <svg v-else width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
          <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
        </svg>
      </BaseButton>
    </div>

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

    <div 
      v-if="!chat.isNotesSession" 
      class="retry-button-group" 
      @mouseenter="isRetryHovered = true" 
      @mouseleave="isRetryHovered = false"
    >
      <Transition :name="isVerticalLayout ? 'slide-left' : 'slide-down'">
        <!-- Контейнер для кнопки альтернативной перегенерации -->
        <div v-if="isRetryHovered" class="retry-sub-container">
          <BaseButton 
            class="action-btn sub-btn retry-alt-btn" 
            @click="chat.retry(messageId, true)" 
            title="Regenerate with Alternative Model"
          >
            <span class="sub-label">ALT</span>
          </BaseButton>
        </div>
      </Transition>

      <BaseButton 
        class="action-btn main-retry-btn" 
        @click="chat.isGenerating ? undefined : (isMobileLayout ? undefined : chat.retry(messageId, false))"
        @touchstart="handleRetryTouchStart"
        @touchend="handleRetryTouchEnd"
        @touchcancel="handleRetryTouchCancel"
        :disabled="chat.isGenerating"
        title="Regenerate Response"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M23 4v6h-6M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path>
        </svg>
      </BaseButton>
    </div>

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

/* СТИЛИ ГРУППЫ КОПИРОВАНИЯ И ПЕРЕГЕНЕРАЦИИ */
.copy-button-group, .retry-button-group {
  display: flex;
  align-items: center;
  position: relative;
  width: 1.75rem;
  height: 1.75rem;
}

/* --- ГОРИЗОНТАЛЬНАЯ РАСКЛАДКА КНОПОК ПО УМОЛЧАНИЮ (выпадают вниз) --- */
.sub-actions-container, .retry-sub-container {
  position: absolute;
  top: calc(100% + 0.375rem);
  left: 0;
  display: flex;
  align-items: center;
  gap: 0.375rem;
  z-index: 10;

  /* Невидимый hover-мост для предотвращения mouseleave при переходе зазора */
  &::before {
    content: '';
    position: absolute;
    top: -0.625rem; /* Перекрывает зазор сверху до основной кнопки */
    left: -0.25rem;
    right: -0.25rem;
    bottom: -0.25rem;
    background: transparent;
    z-index: -1;
  }
}

.retry-alt-btn {
  /* ALT в горизонтальном меню имеет стандартный размер внутри retry-sub-container */
}

/* --- ВЕРТИКАЛЬНАЯ РАСКЛАДКА (.is-vertical) --- */
.is-vertical {
  .sub-actions-container, .retry-sub-container {
    top: 0;
    left: auto;
    right: calc(100% + 0.375rem);

    /* Меняем перекрытие hover-моста для слайда влево */
    &::before {
      top: -0.25rem;
      bottom: -0.25rem;
      left: -0.25rem;
      right: -0.625rem; /* Перекрывает зазор справа до основной кнопки */
    }
  }
}

/* Плавная анимация скольжения влево */
.slide-left-enter-active, .slide-left-leave-active {
  transition: all 0.25s cubic-bezier(0.25, 0.8, 0.25, 1);
}
.slide-left-enter-from, .slide-left-leave-to {
  opacity: 0;
  transform: translateX(1rem) scale(0.9);
}

/* Плавная анимация скольжения вниз */
.slide-down-enter-active, .slide-down-leave-active {
  transition: all 0.25s cubic-bezier(0.25, 0.8, 0.25, 1);
}
.slide-down-enter-from, .slide-down-leave-to {
  opacity: 0;
  transform: translateY(-1rem) scale(0.9);
}

.base-button.action-btn {
  background: var(--color-card) !important; border: 0.0625rem solid var(--color-border) !important; color: var(--color-text-secondary) !important;
  min-width: 1.75rem !important; width: auto !important; height: 1.75rem !important; padding: 0 0.375rem !important;
  flex-shrink: 0; border-radius: var(--radius-md) !important;
  backdrop-filter: blur(0.5rem); box-shadow: 0 0.25rem 0.75rem rgba(0, 0, 0, 0.15);

  svg { width: 0.875rem; height: 0.875rem; stroke: currentColor; fill: none; display: block; }

  &:hover:not(:disabled) { color: var(--color-text-primary) !important; border-color: var(--color-text-muted) !important; background: var(--color-border-hover) !important; }
  &:active:not(:disabled) { transform: scale(0.85); }

  /* Стиль для заблокированной кнопки */
  &:disabled { opacity: 0.3; cursor: not-allowed; }

  .state-icon { display: flex; align-items: center; gap: 0.25rem; font-size: 0.7rem; font-weight: 700; animation: popIn 0.25s cubic-bezier(0.175, 0.885, 0.32, 1.275); }
  .txt-label { font-family: 'Fira Code', monospace; font-size: 0.625rem; font-weight: 800; white-space: nowrap; margin-right: 0.125rem; }

  &.sub-btn {
    padding: 0 0.375rem !important;
    font-size: 0.65rem;
    font-weight: 800;
    font-family: 'Fira Code', monospace;
    animation: popIn 0.2s cubic-bezier(0.175, 0.885, 0.32, 1.275);
    background: color-mix(in srgb, var(--color-background) 70%, transparent) !important;

    .sub-label {
      font-size: 0.625rem;
      font-weight: 900;
    }
  }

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
