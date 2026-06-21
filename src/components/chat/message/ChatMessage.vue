<!-- src/components/chat/message/ChatMessage.vue -->
<script setup lang="ts">
import { ref, provide, onMounted, onUnmounted, computed } from 'vue';
import { useChatStore } from '../../../stores/chat';
import { useUIStore } from '../../../stores/ui';
import type { Attachment, Message } from '../../../types/chat';

import { useAttachmentActions } from '../../../composables/input/useAttachmentActions';

import MessageAvatar from './MessageAvatar.vue';
import MessageActions from './MessageActions.vue';
import MarkdownContent from './MarkdownContent.vue';
import MessageEditForm from './MessageEditForm.vue';
import MessageHeader from './parts/MessageHeader.vue';
import MessageSources from './parts/MessageSources.vue';
import MessageBranches from './parts/MessageBranches.vue';
import MessageAttachments from './parts/MessageAttachments.vue';
import MobileMessageMenu from './MobileMessageMenu.vue';

const props = defineProps<{ message: Message; dataMessageId: string }>();
const chat = useChatStore();
const ui = useUIStore();

const isEditing = ref(false);
const isTallEnough = ref(false);
const isMobileMenuOpen = ref(false);
const currentEditText = ref('');
const currentEditAttachments = ref<Attachment[]>([]);

// ИСПОЛЬЗУЕМ НАШ НОВЫЙ COMPOSABLE ДЛЯ РЕДАКТИРОВАНИЯ И ПРОСМОТРА
const { handleEdit, handleView } = useAttachmentActions();

provide('attachmentContext', {
  remove: (id: string) => chat.deleteAttachment(props.message.id, id),
  expand: undefined,
  view: handleView,
  edit: (file: Attachment) => handleEdit(file, (newContent, regenerate) => {
    chat.updateAttachment(props.message.id, file.id, newContent);
    if (regenerate) chat.retry(props.message.id);
  })
});

const handleStartEdit = () => {
  if (ui.isReadMode) {
    ui.isReadMode = false;
  }
  currentEditText.value = props.message.text || '';
  currentEditAttachments.value = props.message.attachments ? JSON.parse(JSON.stringify(props.message.attachments)) : [];
  isEditing.value = true;
};

// --- КОНТРОЛЬ ПОКАЗА КНОПКИ ДЕЙСТВИЙ С ЗАДЕРЖКОЙ (FOCUS MODE) НА ПК ---
const showActions = ref(false);
const lastClientX = ref(-1);
const lastClientY = ref(-1);
let stillnessTimer: ReturnType<typeof setTimeout> | null = null;

const isTouchOrTablet = computed(() => {
  // На тач-устройствах (планшеты, мобильные) или экранах менее 1024px ховер не работает — показываем кнопки всегда
  return window.innerWidth < 1024 || window.matchMedia('(hover: none)').matches;
});

const handleMouseMove = (e: MouseEvent) => {
  if (isTouchOrTablet.value) {
    showActions.value = true;
    return;
  }

  if (e.clientX === lastClientX.value && e.clientY === lastClientY.value) {
    return; // Игнорируем авто-движение мышки при скролле (листании страницы)
  }

  lastClientX.value = e.clientX;
  lastClientY.value = e.clientY;
  showActions.value = true;

  if (stillnessTimer) clearTimeout(stillnessTimer);
  stillnessTimer = setTimeout(() => {
    showActions.value = false; // Плавный фейд-аут при покое мыши в 2 секунды
  }, 2000);
};

const handleMouseLeave = () => {
  if (isTouchOrTablet.value) return;

  showActions.value = false;
  if (stillnessTimer) {
    clearTimeout(stillnessTimer);
    stillnessTimer = null;
  }
  lastClientX.value = -1;
  lastClientY.value = -1;
};

provide('messageContext', {
  messageId: props.message.id,
  isEditing,
  isTallEnough,
  startEdit: handleStartEdit,
  showActions
});

const handleResize = () => {
  const el = document.querySelector(`[data-message-id="${props.message.id}"]`);
  if (el) isTallEnough.value = (el as HTMLElement).offsetHeight > 200;
};

const handleSaveMessage = (newText: string, newAttachments: Attachment[]) => {
  chat.editMessage(props.message.id, newText, newAttachments);
  isEditing.value = false;
};

const handleSaveAndRegenerate = (newText: string, newAttachments: Attachment[]) => {
  chat.editMessage(props.message.id, newText, newAttachments);
  chat.retry(props.message.id);
  isEditing.value = false;
};

const handleEditEvent = (e: Event) => {
  const detail = (e as CustomEvent).detail;
  if (detail === props.message.id) {
    handleStartEdit();
  }
};

const handleMessageClick = (e: Event) => {
  if (ui.isReadMode) {
    ui.isReadMode = false;
    e.stopPropagation();
    return;
  }

  if (window.innerWidth <= 768 && window.matchMedia('(hover: none)').matches && !isEditing.value) {
    // Only open if the click is not on a link, button, input, or inside an attachment
    const target = e.target as HTMLElement;
    if (
      target.closest('a') || 
      target.closest('button') || 
      target.closest('input') || 
      target.closest('textarea') ||
      target.closest('.file-card') ||
      target.closest('.thought-block')
    ) {
      return;
    }
    isMobileMenuOpen.value = true;
  }
};

onMounted(() => {
  window.addEventListener('edit-message', handleEditEvent);
  if (isTouchOrTablet.value) {
    showActions.value = true;
  }
});

onUnmounted(() => {
  window.removeEventListener('edit-message', handleEditEvent);
  if (stillnessTimer) {
    clearTimeout(stillnessTimer);
  }
});
</script>

<template>
  <div class="message-wrapper" v-resize="handleResize" :class="[message.role, { 'is-editing': isEditing }]" :data-message-id="dataMessageId" @mousemove="handleMouseMove" @mouseleave="handleMouseLeave">
    <div class="message-content" @click="handleMessageClick">
      <MessageAvatar :role="message.role" class="desktop-avatar" />

      <div class="text-block">
        <div class="mobile-top-row">
          <MessageHeader :role="message.role" :generation-time="message.generationTime" />
          <div class="sticky-actions-container desktop-only-actions" @click.stop>
            <MessageActions />
          </div>
        </div>

        <MessageEditForm
            v-if="isEditing"
            :initial-text="currentEditText"
            :initial-attachments="currentEditAttachments"
            @save="handleSaveMessage"
            @save-regenerate="handleSaveAndRegenerate"
            @cancel="isEditing = false"
        />

        <div v-else class="bubble-content">
          <MarkdownContent
              :message-id="message.id"
              :role="message.role"
              :text="message.text || ''"
              :html="message.html"
              :thought="message.thought"
              :thought-html="message.thoughtHtml"
          />

          <MessageSources v-if="message.sources" :sources="message.sources" />

          <MessageAttachments
              v-if="message.attachments"
              :message-id="message.id"
              :attachments="message.attachments"
          />

          <MessageBranches :message-id="message.id" :branched-to="message.branchedTo" />
        </div>
      </div>
    </div>
    
    <MobileMessageMenu :is-open="isMobileMenuOpen" @close="isMobileMenuOpen = false" />
  </div>
</template>



<style lang="scss" scoped>
@keyframes blink {
  0%, 100% { opacity: 1; }
  50% { opacity: 0; }
}

.desktop-avatar {
  display: flex;
}

@media (max-width: 48rem) {
  .desktop-avatar { display: none; }
}

.message-wrapper {
  width: 100%;
  display: flex;
  justify-content: center;
  padding: 1.5rem 0;
  border-bottom: 0.0625rem solid var(--color-border);
  scroll-margin-top: 3.75rem;
  transition: background 0.3s;

  &.user { background: var(--color-background-soft); }

  /* Кнопки теперь показываются динамически через класс .visible в MessageActions */
  :deep(.action-buttons.visible) {
    opacity: 1 !important;
    pointer-events: auto !important;
    transform: translateX(0) translateY(-0.375rem) !important;
  }

  /* Мигающий курсор (Typewriter effect) для генерируемого сообщения */
  &:last-child:not(:has(.generation-time)) :deep(.markdown-body > *:last-child::after) {
    content: '▋';
    display: inline-block;
    margin-left: 0.25rem;
    color: var(--accent-color);
    animation: blink 1s step-end infinite;
    vertical-align: baseline;
  }

  .message-content {
    width: 100%;
    max-width: 52.5rem;
    display: flex;
    gap: 1.25rem;
    padding: 0 0.25rem 0 1.25rem;
    position: relative;
  }

  .text-block {
    flex: 1;
    min-width: 0;
    position: relative;
    padding-right: 2.75rem; /* Место под фиксированные кнопки (на десктопе) */
  }

  .sticky-actions-container {
    position: absolute;
    top: 0;
    right: 0;
    height: 100%;
    pointer-events: none;
    z-index: 5;
  }

  /* --- АДАПТИВ (МОБИЛКА) --- */
  @media (max-width: 48rem) {
    padding: 0.5rem 0;
    background: transparent !important;
    border-bottom: none;

    .message-content {
      padding: 0 0.75rem;
      gap: 0;
      flex-direction: column;
    }

    .text-block {
      padding-right: 0;
      display: flex;
      flex-direction: column;
      max-width: 100%;
      width: 100%;
    }

    .mobile-top-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      width: 100%;
      margin-bottom: 0.375rem;
      gap: 0.5rem;
    }

    @media (hover: none) {
      .desktop-only-actions {
        display: none !important;
      }
    }

    .sticky-actions-container {
      position: relative;
      height: auto;
      pointer-events: auto;
      flex: 1;
      min-width: 0;
      display: flex;
    }

    /* Базовый стиль пузыря (используется только для юзера) */
    .bubble-content {
      padding: 0.75rem 1rem;
      border-radius: 1.125rem;
      width: fit-content;
      max-width: 100%;
      overflow-x: auto;
    }

    /* --- СООБЩЕНИЕ ПОЛЬЗОВАТЕЛЯ --- */
    &.user {
      .message-content, .text-block { align-items: flex-end; }

      /* Оставляем розовый пузырь */
      .bubble-content {
        background: rgba(var(--accent-rgb), 0.15);
        border: 0.0625rem solid rgba(var(--accent-rgb), 0.3);
        border-top-right-radius: 0.25rem;
      }

      .mobile-top-row { flex-direction: row-reverse; }
      .sticky-actions-container { justify-content: flex-end; }
    }

    /* --- СООБЩЕНИЕ МОДЕЛИ (GEMINI) --- */
    &.model {
      .message-content, .text-block { align-items: flex-start; }

      /* Убираем пузырь, делаем на всю ширину */
      .bubble-content {
        padding: 0.75rem 1rem;
        border-radius: 1.125rem;
        width: fit-content;
        max-width: 100%;
        min-width: 0; /* ДОБАВИТЬ: Критически важно, чтобы контейнер мог сжиматься */
        overflow-wrap: break-word; /* ДОБАВИТЬ: чтобы длинные ссылки переносились */
        overflow-x: clip; /* ИЗМЕНИТЬ: скроллиться должна только таблица или код, а не весь пузырь */
      }

      .mobile-top-row { flex-direction: row; }
      .sticky-actions-container { justify-content: flex-end; }
    }
  }

  /* --- СТИЛИ ДЛЯ ПЕЧАТИ (ПДФ) --- */
  @media print {
    page-break-inside: auto !important;
    break-inside: auto !important;
    padding: 1rem 0 !important;
    border-bottom: 0.0625rem solid var(--color-border) !important;

    .message-content { padding: 0 1.25rem !important; max-width: 100% !important; }
    .text-block { padding-right: 0 !important; }
    .sticky-actions-container { display: none !important; }
  }
}
</style>