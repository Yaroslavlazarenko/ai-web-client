<script setup lang="ts">
import { ref } from 'vue';

const emit = defineEmits<{
  (e: 'save', key: string, baseUrl: string): void
}>();

const inputKey = ref('');
const inputBaseUrl = ref(''); // По умолчанию пусто (будет использоваться стандартный)
const error = ref('');

const saveSettings = () => {
  const key = inputKey.value.trim();
  let baseUrl = inputBaseUrl.value.trim();

  if (!key) {
    error.value = 'API Key is required';
    return;
  }

  // Если пользователь ничего не ввел, используем стандартный Google URL
  if (!baseUrl) {
    baseUrl = 'https://generativelanguage.googleapis.com';
  }

  // Убираем слеш в конце, если есть, для чистоты
  baseUrl = baseUrl.replace(/\/$/, '');

  error.value = '';
  emit('save', key, baseUrl);
};
</script>

<template>
  <div class="modal-overlay">
    <div class="modal-content">
      <h2>Gemini Settings</h2>

      <div class="input-group">
        <label>API Key</label>
        <input
            v-model="inputKey"
            type="password"
            placeholder="Paste API Key here..."
        />
      </div>

      <div class="input-group">
        <label>Base URL (Optional)</label>
        <input
            v-model="inputBaseUrl"
            type="text"
            placeholder="https://generativelanguage.googleapis.com"
        />
        <small>Example: http://localhost:8000 (for local proxy)</small>
      </div>

      <div v-if="error" class="error-text">{{ error }}</div>

      <button @click="saveSettings">Save & Start</button>
    </div>
  </div>
</template>

<style scoped>
.modal-overlay {
  position: fixed;
  top: 0; left: 0; right: 0; bottom: 0;
  background: rgba(0, 0, 0, 0.9);
  display: flex;
  justify-content: center;
  align-items: center;
  z-index: 1000;
}
.modal-content {
  background: #2b2b2b;
  padding: 30px;
  border-radius: 12px;
  width: 400px;
  border: 1px solid #444;
  text-align: left;
}
h2 { margin-top: 0; color: white; text-align: center; margin-bottom: 20px; }
.input-group { margin-bottom: 15px; }
label { display: block; color: #ccc; margin-bottom: 5px; font-size: 0.9rem; }
input {
  width: 100%;
  padding: 10px;
  border-radius: 6px;
  border: 1px solid #555;
  background: #1e1e1e;
  color: white;
  box-sizing: border-box; /* Важно чтобы padding не ломал ширину */
}
small { color: #666; font-size: 0.75rem; display: block; margin-top: 4px; }
button {
  width: 100%;
  padding: 12px;
  background: #365880;
  color: white;
  border: none;
  border-radius: 6px;
  cursor: pointer;
  font-weight: bold;
  margin-top: 10px;
}
.error-text { color: #ff6b6b; margin-bottom: 10px; text-align: center; }
</style>