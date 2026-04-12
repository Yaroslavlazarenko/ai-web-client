<script setup lang="ts">
import { useUIStore } from '../../stores/ui';
import ChatHeader from './header/ChatHeader.vue';
import ChatWindow from '../chat/ChatWindow.vue';
import ChatInput from '../chat/input/ChatInput.vue';

// Импортируем модалки сюда (ОДИН РАЗ НА ВСЕ ПРИЛОЖЕНИЕ)
import MessageMediaViewer from '../modals/MessageMediaViewer.vue';
import FileEditorModal from '../modals/FileEditorModal.vue';
import ImageEditorModal from '../modals/ImageEditorModal.vue';
import AttachLinkModal from '../modals/AttachLinkModal.vue';

const ui = useUIStore();
</script>

<template>
  <section class="chat-interface">
    <ChatHeader />

    <div class="messages-viewport">
      <ChatWindow />
    </div>

    <footer class="input-area">
      <div class="input-wrapper">
        <ChatInput />
      </div>
    </footer>

    <!-- ГЛОБАЛЬНЫЕ МОДАЛКИ (Без дублирования) -->
    <MessageMediaViewer
        :viewing-file="ui.viewingFile"
        :full-screen-image="ui.fullScreenImage"
        @close-file="ui.viewingFile = null"
        @close-image="ui.fullScreenImage = null"
    />

    <FileEditorModal
        v-if="ui.editingFile"
        :model-value="ui.editingFile.content"
        :title="ui.editingFile.name"
        :is-open="!!ui.editingFile"
        @update:model-value="(newVal) => ui.editingFile!.content = newVal"
        @close="ui.editingFile = null"
        @save="ui.onFileSave?.(ui.editingFile.content, false)"
        @save-regenerate="ui.onFileSave?.(ui.editingFile.content, true)"
    />

    <ImageEditorModal
        v-if="ui.editingImageFile"
        :is-open="!!ui.editingImageFile"
        :file="ui.editingImageFile"
        @close="ui.editingImageFile = null"
        @save="(file) => { ui.onImageSave?.(file.content); ui.editingImageFile = null; }"
    />

    <AttachLinkModal
        :is-open="ui.isLinkModalOpen"
        @close="ui.isLinkModalOpen = false"
        @attach-link="(data) => { ui.onLinkAttach?.({ ...data, isText: false }); ui.isLinkModalOpen = false; }"
        @attach-text="(data) => { ui.onLinkAttach?.({ ...data, isText: true }); ui.isLinkModalOpen = false; }"
    />
  </section>
</template>

<style scoped lang="scss">
.chat-interface {
  display: flex;
  flex-direction: column;
  height: 100%;
  width: 100%;
  background-color: #212121;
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
  padding: 0 24px 12px 24px;
  display: flex;
  justify-content: center;
  background: transparent;
  pointer-events: none;
  z-index: 20;

  @media (max-width: 768px) { padding: 0 12px 8px 12px; }
  @media (max-width: 600px) { padding: 0 10px 8px 10px; }
  @media print { display: none !important; }

  .input-wrapper {
    width: 100%;
    max-width: 800px;
    display: flex;
    flex-direction: column;
    gap: 12px;
    pointer-events: auto;
    position: relative;

    /* ФОН СТРОГО ПОД ИНПУТОМ И ВЛОЖЕНИЯМИ */
    &::before {
      content: '';
      position: absolute;
      /* Начинается ровно от верхнего края инпута (или вложений), ни пикселя выше! */
      top: 0;
      bottom: -12px;
      left: -24px;
      right: -24px;
      z-index: -1;
      pointer-events: none;

      /* Никаких градиентов сверху-вниз, просто сплошной цвет фона чата */
      background: #212121;

      /* Горизонтальное размытие по бокам оставляем, чтобы края не были квадратными */
      mask-image: linear-gradient(to right, transparent 0%, black 24px, black calc(100% - 24px), transparent 100%);
      -webkit-mask-image: linear-gradient(to right, transparent 0%, black 24px, black calc(100% - 24px), transparent 100%);
    }

    @media (max-width: 768px) {
      &::before {
        bottom: -8px;
        left: -12px;
        right: -12px;
        mask-image: none;
        -webkit-mask-image: none;
      }
    }
  }
}
</style>
