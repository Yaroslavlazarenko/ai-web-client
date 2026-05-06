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
</script>

<template>
  <section class="chat-interface">
    <ChatHeader />

    <SubwaySurfersOverlay />

    <div class="messages-viewport">
      <ChatWindow />
    </div>

    <footer class="input-area">
      <div class="input-wrapper">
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
  z-index: 20;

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
      /* Начинается ровно от верхнего края инпута (или вложений), ни пикселя выше! */
      top: 0;
      bottom: -0.75rem;
      left: -1.5rem;
      right: -1.5rem;
      z-index: -1;
      pointer-events: none;

      /* Никаких градиентов сверху-вниз, просто сплошной цвет фона чата */
      background: var(--color-background);

      /* Горизонтальное размытие по бокам оставляем, чтобы края не были квадратными */
      mask-image: linear-gradient(to right, transparent 0%, black 1.5rem, black calc(100% - 1.5rem), transparent 100%);
      -webkit-mask-image: linear-gradient(to right, transparent 0%, black 1.5rem, black calc(100% - 1.5rem), transparent 100%);
    }

    @media (max-width: 48rem) {
      &::before {
        bottom: -0.5rem;
        left: -0.75rem;
        right: -0.75rem;
        mask-image: none;
        -webkit-mask-image: none;
      }
    }
  }
}
</style>
