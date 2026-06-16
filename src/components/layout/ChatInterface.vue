<!-- src/components/layout/ChatInterface.vue -->
<script setup lang="ts">
import ChatHeader from './header/ChatHeader.vue';
import ChatWindow from '../chat/ChatWindow.vue';
import ChatInput from '../chat/input/ChatInput.vue';

import MessageMediaViewer from '../modals/MessageMediaViewer.vue';
import FileEditorModal from '../modals/FileEditorModal.vue';
import ImageEditorModal from '../modals/ImageEditorModal.vue';
import AttachLinkModal from '../modals/AttachLinkModal.vue';
import ChatFilesModal from '../modals/ChatFilesModal.vue';
import SubwaySurfersOverlay from './SubwaySurfersOverlay.vue';
import { useUIStore } from '../../stores/ui';

const ui = useUIStore();
</script>

<template>
  <section class="chat-interface">
    <ChatHeader v-show="!ui.isReadMode" />



    <div class="messages-viewport">
      <ChatWindow />
    </div>

    <footer v-show="!ui.isReadMode" class="input-area">
      <div 
          class="input-wrapper" 
          :class="{ 'has-chat-bg': ui.currentSettings?.backgroundImage }"
          :style="{ '--bg-gradient-opacity': ui.currentSettings?.backgroundImage ? Math.max(0, 1 - (ui.currentSettings?.backgroundOpacity ?? 0.15)) : 1 }"
      >
        <ChatInput />
      </div>
    </footer>

    <!-- ГЛОБАЛЬНЫЕ МОДАЛКИ (Без проброса props и emits) -->
    <MessageMediaViewer />
    <FileEditorModal />
    <ImageEditorModal />
    <AttachLinkModal />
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
  /* Убрали огромный верхний отступ, вернули 0 */
  padding: 0 1.5rem 0.75rem 1.5rem;
  display: flex;
  justify-content: center;
  background: transparent;
  pointer-events: none;
  z-index: var(--z-input-area);

  @media (max-width: 48rem) { padding: 0 0.75rem 0.5rem 0.75rem; }
  @media (max-width: 37.5rem) { padding: 0 0.625rem 0.5rem 0.625rem; }
  @media print { display: none !important; }

  .input-wrapper {
    width: 100%;
    max-width: 50rem;
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    pointer-events: auto;
    position: relative;

    /* ФОН СТРОГО ПОД ИНПУТОМ И ВЛОЖЕНИЯМИ */
    &::before {
      content: '';
      position: absolute;
      /* Начинаем чуть выше инпута, чтобы сделать плавный градиентный переход к фону чата */
      top: -1.5rem;
      bottom: -0.75rem;
      left: -1.5rem;
      right: -1.5rem;
      z-index: -1;
      pointer-events: none;

      background: rgba(var(--color-background-rgb), var(--bg-gradient-opacity, 1));

      /* Делаем размытие и по бокам (чтобы не было квадратных углов), и сверху (для плавного перехода к сообщениям) */
      mask-image: linear-gradient(to bottom, transparent 0%, black 1.5rem), linear-gradient(to right, transparent 0%, black 1.5rem, black calc(100% - 1.5rem), transparent 100%);
      mask-composite: intersect;
      -webkit-mask-image: linear-gradient(to bottom, transparent 0%, black 1.5rem), linear-gradient(to right, transparent 0%, black 1.5rem, black calc(100% - 1.5rem), transparent 100%);
      -webkit-mask-composite: source-in;
    }

    @media (max-width: 48rem) {
      &::before {
        top: -1rem;
        bottom: -0.5rem;
        left: -0.75rem;
        right: -0.75rem;
        mask-image: linear-gradient(to bottom, transparent 0%, black 1rem);
        -webkit-mask-image: linear-gradient(to bottom, transparent 0%, black 1rem);
      }
    }
  }
}
</style>
