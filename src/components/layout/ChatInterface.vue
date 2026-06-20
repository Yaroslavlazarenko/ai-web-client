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
    <div
        v-if="ui.currentSettings?.backgroundImage"
        class="custom-chat-background"
        :style="{
            backgroundImage: `url(${ui.currentSettings.backgroundImage})`,
            opacity: ui.currentSettings.backgroundOpacity ?? 0.15,
            filter: `blur(${ui.currentSettings.backgroundBlur ?? 0}px)`,
            backgroundSize: ui.currentSettings.backgroundSize ?? 'cover'
        }"
    ></div>

    <ChatHeader :class="{ 'read-mode-header': ui.isReadMode }" />

    <div class="messages-viewport">
      <ChatWindow />
    </div>

    <footer 
        class="input-area"
        :class="{ 
          'no-transition': ui.isDraggingLeft || ui.isDraggingRight,
          'read-mode-input': ui.isReadMode
        }"
    >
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

  .custom-chat-background {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    bottom: 0;
    background-position: center;
    background-repeat: no-repeat;
    pointer-events: none;
    z-index: 0;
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
  /* Убрали огромный верхний отступ, вернули 0 */
  padding: 0 1.5rem 0.75rem 1.5rem;
  display: flex;
  justify-content: center;
  background: transparent;
  pointer-events: none;
  z-index: var(--z-input-area);
  transition: 
    left 0.3s cubic-bezier(0.25, 0.8, 0.25, 1), 
    right 0.3s cubic-bezier(0.25, 0.8, 0.25, 1),
    transform 0.3s cubic-bezier(0.25, 0.8, 0.25, 1),
    opacity 0.3s ease;
  will-change: left, right, transform, opacity;

  &.read-mode-input {
    transform: translateY(100%) !important;
    opacity: 0 !important;
    pointer-events: none !important;
  }

  &.no-transition {
    transition: none !important;
  }

  @media (max-width: 48rem) {
    left: 0 !important;
    right: 0 !important;
    padding: 0 0.75rem 0.5rem 0.75rem;
  }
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

    /* ФОН СТРОГО ПОД ИНПУТОМ И ВЛОЖЕНИЯМИ - Убрано, чтобы стекло инпута работало прозрачно */
  }
}
</style>
