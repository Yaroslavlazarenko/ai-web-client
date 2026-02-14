<script setup lang="ts">
import { ref, watch, nextTick } from 'vue';
import type { Message } from '../types/chat';
import ChatMessage from './ChatMessage.vue';

const props = defineProps<{ messages: Message[]; isLoading: boolean; }>();
const emit = defineEmits<{
  (e: 'retry', id: string): void;
  (e: 'edit', id: string, text: string): void;
  (e: 'delete', id: string): void; // Новое
}>();

const containerRef = ref<HTMLDivElement | null>(null);

watch(() => props.messages.length, async () => {
  await nextTick();
  if (containerRef.value) containerRef.value.scrollTop = containerRef.value.scrollHeight;
});
</script>

<template>
  <div class="chat-window" ref="containerRef">
    <div v-if="messages.length === 0" class="empty">✨ Начните диалог</div>

    <ChatMessage
        v-for="msg in messages"
        :key="msg.id"
        :message="msg"
        :disabled="isLoading"
        @retry="emit('retry', $event)"
        @edit="(id, text) => emit('edit', id, text)"
        @delete="emit('delete', $event)"
    />

    <div v-if="isLoading" class="loading-bar">
      <div class="dot"></div><div class="dot"></div><div class="dot"></div>
    </div>
  </div>
</template>

<style scoped>
.chat-window { flex: 1; overflow-y: auto; display: flex; flex-direction: column; }
.empty { margin: auto; color: #444; font-size: 1.2rem; }
.loading-bar { display: flex; gap: 4px; padding: 20px 20px 20px 72px; }
.dot { width: 6px; height: 6px; background: #444; border-radius: 50%; animation: pulse 1.5s infinite; }
@keyframes pulse { 0%, 100% { opacity: 0.3; } 50% { opacity: 1; } }
</style>