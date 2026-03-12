<!-- src/components/chat/window/SearchPreviewOverlay.vue -->
<script setup lang="ts">
import { ref, watch } from 'vue';
import { useChatStore } from '../../../stores/chat';
import { getMessagesBySession } from '../../../utils/db';
import type { Message } from '../../../types/chat';
import ChatMessage from '../message/ChatMessage.vue';

const chat = useChatStore();
const contextMessages = ref<Message[]>([]);
const isLoading = ref(false);

watch([() => chat.searchPreviewSessionId, () => chat.searchPreviewMessageId], async ([sId, mId]) => {
  if (!sId || !mId) {
    contextMessages.value =[];
    return;
  }

  isLoading.value = true;
  // Загружаем сессию из БД
  const allMsgs = await getMessagesBySession(sId);
  const targetIdx = allMsgs.findIndex(m => m.id === mId);

  if (targetIdx !== -1) {
    // Берем 1 сообщение до, само сообщение, и 1 после для контекста
    const start = Math.max(0, targetIdx - 1);
    const end = Math.min(allMsgs.length, targetIdx + 2);
    contextMessages.value = allMsgs.slice(start, end);
  }
  isLoading.value = false;
});
</script>

<template>
  <transition name="preview-fade">
    <div v-if="chat.searchPreviewMessageId" class="global-preview-overlay">
      <div class="preview-backdrop"></div>
      <div class="preview-container">
        <div class="preview-header">Preview Mode</div>
        <div class="preview-messages">
          <ChatMessage
              v-for="msg in contextMessages"
              :key="'prev-'+msg.id"
              :message="msg"
              :data-message-id="'prev-'+msg.id"
              :class="{ 'is-target': msg.id === chat.searchPreviewMessageId }"
          />
        </div>
      </div>
    </div>
  </transition>
</template>

<style scoped lang="scss">
.preview-fade-enter-active, .preview-fade-leave-active { transition: opacity 0.2s ease; }
.preview-fade-enter-from, .preview-fade-leave-to { opacity: 0; }

.global-preview-overlay {
  position: absolute;
  inset: 0;
  z-index: 100;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 40px;
}

.preview-backdrop {
  position: absolute;
  inset: 0;
  background: rgba(18, 18, 18, 0.85);
  backdrop-filter: blur(4px);
}

.preview-container {
  position: relative;
  width: 100%;
  max-width: 840px;
  max-height: 80vh;
  background: #212121;
  border: 1px solid #333;
  border-radius: 16px;
  box-shadow: 0 20px 50px rgba(0,0,0,0.5);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.preview-header {
  text-align: center;
  padding: 10px;
  background: rgba(var(--accent-rgb), 0.15);
  color: var(--accent-color);
  font-size: 0.75rem;
  text-transform: uppercase;
  letter-spacing: 2px;
  font-weight: 700;
  border-bottom: 1px solid rgba(var(--accent-rgb), 0.3);
  z-index: 10;
}

.preview-messages {
  overflow-y: auto;
  padding: 20px 0;
  flex: 1;

  &::-webkit-scrollbar { width: 6px; }
  &::-webkit-scrollbar-thumb { background-color: #555; border-radius: 10px; }

  // Подсвечиваем искомое сообщение
  .is-target {
    position: relative;
    &::before {
      content: '';
      position: absolute;
      inset: 0;
      background: rgba(var(--accent-rgb), 0.05);
      border-left: 3px solid var(--accent-color);
      pointer-events: none;
    }
  }

  // Отключаем действия в превью
  :deep(.action-buttons) { display: none !important; }
}
</style>