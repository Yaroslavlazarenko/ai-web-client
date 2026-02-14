<script setup lang="ts">
import { ref } from 'vue';
import type { Message } from '../types/chat';
import { generateResponse } from '../api/gemini';
import ChatWindow from './ChatWindow.vue';
import ChatInput from './ChatInput.vue';

const props = defineProps<{ apiKey: string; baseUrl: string; modelName: string; }>();

const messages = ref<Message[]>([]);
const isLoading = ref(false);

const executeRequest = async () => {
  if (messages.value.length === 0) return;
  isLoading.value = true;
  try {
    const responseText = await generateResponse(props.apiKey, props.baseUrl, messages.value, props.modelName);
    messages.value.push({ id: crypto.randomUUID(), role: 'model', text: responseText, timestamp: Date.now() });
  } catch (error) {
    messages.value.push({ id: crypto.randomUUID(), role: 'error', text: 'Ошибка API.', timestamp: Date.now() });
  } finally {
    isLoading.value = false;
  }
};

const handleSend = async (userText: string) => {
  if (!userText.trim() || isLoading.value) return;
  messages.value.push({ id: crypto.randomUUID(), role: 'user', text: userText, timestamp: Date.now() });
  await executeRequest();
};

const handleRetry = async (messageId: string) => {
  if (isLoading.value) return;
  const index = messages.value.findIndex(m => m.id === messageId);
  if (index === -1) return;

  const msg = messages.value[index];
  // Обрезаем всё, что ПОСЛЕ этого сообщения
  messages.value = messages.value.slice(0, index);

  if (msg.role === 'user') {
    await handleSend(msg.text);
  } else {
    // Если нажали retry на ответе модели, просто вызываем генерацию еще раз для прошлого контекста
    await executeRequest();
  }
};

const handleEdit = async (messageId: string, newText: string) => {
  if (isLoading.value) return;
  const index = messages.value.findIndex(m => m.id === messageId);
  if (index === -1) return;

  // Обновляем текст и обрезаем историю после него
  messages.value[index].text = newText;
  messages.value = messages.value.slice(0, index + 1);

  // Если отредактировали сообщение пользователя — просим модель ответить заново
  if (messages.value[index].role === 'user') {
    await executeRequest();
  }
};
</script>

<template>
  <section class="chat-interface">
    <header class="chat-header">
      <div class="model-badge">
        <span class="dot" :class="{ pulse: isLoading }"></span>
        {{ modelName.replace('models/', '') || 'Select model' }}
      </div>
    </header>

    <div class="messages-container">
      <ChatWindow
          :messages="messages"
          :is-loading="isLoading"
          @retry="handleRetry"
          @edit="handleEdit"
      />
    </div>

    <footer class="input-area">
      <div class="input-wrapper">
        <ChatInput @send="handleSend" :disabled="isLoading" />
        <p class="helper-text">Редактирование или повтор удалят последующую историю.</p>
      </div>
    </footer>
  </section>
</template>

<style scoped>
/* Стили из твоего App.vue / ChatInterface.vue */
.chat-interface { display: flex; flex-direction: column; height: 100vh; width: 100%; background: #212121; }
.chat-header { height: 56px; display: flex; align-items: center; padding: 0 24px; border-bottom: 1px solid #333; }
.model-badge { display: flex; align-items: center; gap: 8px; font-size: 0.85rem; color: #aaa; background: #2a2a2a; padding: 4px 12px; border-radius: 12px; }
.dot { width: 8px; height: 8px; background: #4caf50; border-radius: 50%; }
.dot.pulse { background: #fb1; animation: pulse 1.5s infinite; }
@keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.4; } }
.messages-container { flex: 1; overflow: hidden; display: flex; flex-direction: column; }
.input-area { padding: 20px; display: flex; flex-direction: column; align-items: center; }
.input-wrapper { width: 100%; max-width: 800px; }
.helper-text { font-size: 0.75rem; color: #666; margin-top: 10px; }
</style>