<script setup lang="ts">
import { ref } from 'vue';
import { useAuthStore } from '../../stores/auth';
import { useConfigStore } from '../../stores/config';

const auth = useAuthStore();
const config = useConfigStore();

const defaultUrl = import.meta.env.VITE_GEMINI_API_BASE_URL;

// Локальное состояние для полей ввода
const inputKey = ref(auth.apiKey);
const inputBaseUrl = ref(auth.baseUrl);
const localError = ref('');

/**
 * Процесс сохранения:
 * 1. Валидация пустых полей
 * 2. Сохранение в AuthStore (обновляет localStorage)
 * 3. Попытка загрузить модели через ConfigStore для проверки валидности ключа
 */
const handleSave = async () => {
  const key = inputKey.value.trim();
  const url = inputBaseUrl.value.trim();

  if (!key) {
    localError.value = 'API Key is required to continue';
    return;
  }

  localError.value = '';

  try {
    // 1. Временно сохраняем данные, чтобы config.refreshModels мог их использовать
    auth.setCredentials(key, url);

    // 2. Проверяем ключ, пытаясь получить список моделей
    await config.refreshModels();

    // 3. Если загрузка моделей прошла успешно, стор сам закроет модалку
    // (так как auth.apiKey станет не пустым, а логика в App.vue или AuthStore это отследит)
    // Но для надежности убедимся, что при успехе мы скрываем ошибки
    if (config.models.length === 0) {
      throw new Error('No models available for this key');
    }

  } catch (err: any) {
    localError.value = 'Invalid API Key or Base URL. Please check your settings.';
    console.error('Validation failed:', err);
  }
};
</script>

<template>
  <div class="modal-overlay">
    <div class="modal-content" @keydown.enter="handleSave">
      <div class="modal-header">
        <div class="icon-circle">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2zm0 18a8 8 0 1 1 8-8 8 8 0 0 1-8 8z"/>
            <path d="M12 7v5l3 3"/>
          </svg>
        </div>
        <h2>Gemini Configuration</h2>
        <p>Enter your Google AI Studio credentials to start chatting.</p>
      </div>

      <div class="form-body">
        <div class="input-group">
          <label>API Key</label>
          <div class="input-wrapper">
            <input
                v-model="inputKey"
                type="password"
                placeholder="AIzaSy..."
                autocomplete="off"
            />
          </div>
          <a href="https://aistudio.google.com/app/apikey" target="_blank" class="helper-link">
            Get a free key from Google AI Studio →
          </a>
        </div>

        <div class="input-group">
          <label>Base URL (Optional)</label>
          <div class="input-wrapper">
            <input
                v-model="inputBaseUrl"
                type="text"
                placeholder="https://generativelanguage.googleapis.com"
            />
          </div>
          <small>Change this only if you use a proxy or a local bridge.</small>
        </div>

        <div v-if="localError" class="error-msg">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
          </svg>
          {{ localError }}
        </div>
      </div>

      <div class="modal-footer">
        <button
            @click="handleSave"
            class="submit-btn"
            :disabled="config.isLoading"
        >
          <span v-if="!config.isLoading">Save & Continue</span>
          <div v-else class="loader"></div>
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
@keyframes modalIn {
  from { opacity: 0; transform: translateY(20px); }
  to { opacity: 1; transform: translateY(0); }
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

.modal-overlay {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(0, 0, 0, 0.85);
  backdrop-filter: blur(8px);
  display: flex;
  justify-content: center;
  align-items: center;
  z-index: 9999;
  padding: 20px;
}

.modal-content {
  background: #1e1e1e;
  width: 100%;
  max-width: 440px;
  border-radius: 20px;
  border: 1px solid #333;
  box-shadow: 0 20px 50px rgba(0, 0, 0, 0.5);
  overflow: hidden;
  animation: modalIn 0.3s ease-out;
}

.modal-header {
  padding: 32px 32px 20px;
  text-align: center;

  h2 {
    margin: 0 0 8px;
    color: #fff;
    font-size: 1.5rem;
    font-weight: 600;
  }

  p {
    color: #888;
    font-size: 0.9rem;
    line-height: 1.4;
    margin: 0;
  }
}

.icon-circle {
  width: 50px;
  height: 50px;
  background: rgba(var(--accent-rgb), 0.1);
  color: var(--accent-color);
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  margin: 0 auto 16px;
}

.form-body {
  padding: 0 32px 24px;
}

.input-group {
  margin-bottom: 20px;

  label {
    display: block;
    color: #ccc;
    font-size: 0.8rem;
    font-weight: 500;
    margin-bottom: 8px;
    text-transform: uppercase;
    letter-spacing: 0.5px;
  }
}

.input-wrapper {
  input {
    width: 100%;
    background: #252525;
    border: 1px solid #333;
    border-radius: 10px;
    padding: 12px 14px;
    color: #fff;
    font-size: 0.95rem;
    transition: all 0.2s;
    outline: none;

    &:focus {
      border-color: var(--accent-color);
      background: #1a1a1a;
      box-shadow: 0 0 0 3px rgba(var(--accent-rgb), 0.15);
    }
  }
}

.helper-link {
  display: inline-block;
  margin-top: 8px;
  color: var(--accent-color);
  font-size: 0.75rem;
  text-decoration: none;

  &:hover {
    text-decoration: underline;
  }
}

small {
  display: block;
  margin-top: 6px;
  color: #555;
  font-size: 0.75rem;
}

.error-msg {
  background: rgba(255, 107, 107, 0.1);
  color: #ff6b6b;
  padding: 10px 14px;
  border-radius: 8px;
  font-size: 0.8rem;
  display: flex;
  align-items: center;
  gap: 8px;
  border: 1px solid rgba(255, 107, 107, 0.2);
}

.modal-footer {
  padding: 0 32px 32px;
}

.submit-btn {
  width: 100%;
  background: #fff;
  color: #000;
  border: none;
  padding: 14px;
  border-radius: 12px;
  font-weight: 600;
  font-size: 1rem;
  cursor: pointer;
  transition: all 0.2s;
  display: flex;
  justify-content: center;
  align-items: center;

  &:hover {
    background: #e0e0e0;
    transform: translateY(-1px);
  }

  &:disabled {
    background: #333;
    color: #666;
    cursor: not-allowed;
    transform: none;
  }
}

.loader {
  width: 20px;
  height: 20px;
  border: 3px solid #555;
  border-top-color: #fff;
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}
</style>