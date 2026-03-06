<script setup lang="ts">
import ChatHeader from './header/ChatHeader.vue';
import ChatWindow from '../chat/ChatWindow.vue';
import ChatInput from '../chat/input/ChatInput.vue';
</script>

<template>
  <section class="chat-interface">
    <!-- Шапка (Вынесена в отдельный компонент) -->
    <ChatHeader />

    <!-- Зона сообщений -->
    <div class="messages-viewport">
      <ChatWindow />
    </div>

    <!-- Зона ввода -->
    <footer class="input-area">
      <div class="input-wrapper">
        <ChatInput />
      </div>
    </footer>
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

  @media print {
    display: block !important;
    height: auto !important;
    overflow: visible !important;
    position: static !important;
    background-color: transparent !important;
  }
}

.input-area {
  padding: 0 24px 6px 24px;
  display: flex;
  justify-content: center;
  background: linear-gradient(to top, #212121 80%, transparent);

  @media (max-width: 768px) { padding: 12px; }
  @media (max-width: 600px) { padding: 0 10px 10px; }
  @media print { display: none !important; }

  .input-wrapper {
    width: 100%;
    max-width: 800px;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
}
</style>