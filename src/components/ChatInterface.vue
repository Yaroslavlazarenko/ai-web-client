<script setup lang="ts">
import { ref } from 'vue';
import type { Message } from '../types/chat';
import { generateResponse } from '../api/gemini';
import ChatWindow from './ChatWindow.vue';
import ChatInput from './ChatInput.vue';

const props = defineProps<{
  apiKey: string;
  baseUrl: string;
  modelName: string;
}>();

const messages = ref<Message[]>([]);
const isLoading = ref(false);

const executeRequest = async () => {
  if (messages.value.length === 0) return;
  isLoading.value = true;
  try {
    const responseText = await generateResponse(
        props.apiKey,
        props.baseUrl,
        messages.value,
        props.modelName
    );
    messages.value.push({
      id: crypto.randomUUID(),
      role: 'model',
      text: responseText,
      timestamp: Date.now()
    });
  } catch (error) {
    messages.value.push({
      id: crypto.randomUUID(),
      role: 'error',
      text: 'Ошибка получения ответа.',
      timestamp: Date.now()
    });
  } finally {
    isLoading.value = false;
  }
};

const handleSend = async (userText: string) => {
  if (!props.apiKey || !props.modelName || !userText.trim()) return;
  messages.value.push({
    id: crypto.randomUUID(),
    role: 'user',
    text: userText,
    timestamp: Date.now()
  });
  await executeRequest();
};

const handleRetry = async (messageId: string) => {
  if (isLoading.value) return;
  const index = messages.value.findIndex(m => m.id === messageId);
  if (index === -1) return;

  const messageToRetry = messages.value[index];
  if (messageToRetry.role === 'user') {
    const textToRetry = messageToRetry.text;
    messages.value = messages.value.slice(0, index);
    await handleSend(textToRetry);
  } else {
    messages.value = messages.value.slice(0, index);
    await executeRequest();
  }
};

const handleEdit = async (messageId: string, newText: string) => {
  if (isLoading.value) return;
  const index = messages.value.findIndex(m => m.id === messageId);
  if (index === -1) return;
  messages.value[index].text = newText;
  messages.value = messages.value.slice(0, index + 1);
  await executeRequest();
};

// 1. Новая логика удаления
const handleDelete = (messageId: string) => {
  if (isLoading.value) return;

  const index = messages.value.findIndex(m => m.id === messageId);
  if (index === -1) return;

  const msgToDelete = messages.value[index];

  // Если удаляем сообщение пользователя, и за ним следует ответ модели - удаляем оба
  if (msgToDelete.role === 'user') {
    const nextMsg = messages.value[index + 1];
    if (nextMsg && (nextMsg.role === 'model' || nextMsg.role === 'error')) {
      messages.value.splice(index, 2);
    } else {
      messages.value.splice(index, 1);
    }
  } else {
    // Если удаляем ответ модели - удаляем только его
    messages.value.splice(index, 1);
  }
};
</script>

<template>
  <section class="chat-interface">
    <header class="chat-header">
      <div class="model-badge">
        <span class="dot" :class="{ pulse: isLoading }"></span>
        {{ modelName.replace('models/', '') || 'Select a model' }}
      </div>
    </header>

    <div class="messages-container">
      <!-- 2. Подключаем событие -->
      <ChatWindow
          :messages="messages"
          :is-loading="isLoading"
          @retry="handleRetry"
          @edit="handleEdit"
          @delete="handleDelete"
      />
    </div>

    <footer class="input-area">
      <div class="input-wrapper">
        <ChatInput @send="handleSend" :disabled="isLoading" />
        <p class="helper-text">Контекст сохраняется. Редактирование или удаление изменит историю.</p>
      </div>
    </footer>
  </section>
</template>

<style scoped>
.chat-interface { display: flex; flex-direction: column; height: 100vh; width: 100%; background: #212121; color: white; }
.chat-header { height: 56px; display: flex; align-items: center; padding: 0 24px; border-bottom: 1px solid #333; flex-shrink: 0; }
.model-badge { display: flex; align-items: center; gap: 8px; font-size: 0.85rem; color: #aaa; background: #2a2a2a; padding: 4px 12px; border-radius: 12px; }
.dot { width: 8px; height: 8px; background: #4caf50; border-radius: 50%; }
.dot.pulse { background: #fb1; box-shadow: 0 0 8px #fb1; animation: pulse 1.5s infinite; }
@keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.4; } }
.messages-container { flex: 1; overflow: hidden; display: flex; flex-direction: column; }
.input-area { padding: 20px; display: flex; flex-direction: column; align-items: center; background: #212121; flex-shrink: 0; }
.input-wrapper { width: 100%; max-width: 800px; }
.helper-text { text-align: center; font-size: 0.75rem; color: #666; margin-top: 12px; }
</style>