<script setup lang="ts">
/**
 * Главный компонент приложения
 * Использует useSettings для управления всей бизнес-логикой
 */
import { useSettings } from './composables/useSettings';
import SidebarLeft from './components/SidebarLeft.vue';
import SidebarRight from './components/SidebarRight.vue';
import ApiKeyModal from './components/ApiKeyModal.vue';
import ChatInterface from './components/ChatInterface.vue';

// Деструктурируем всё необходимое из нашей логики (composable)
const {
  apiKey,
  baseUrl,
  availableModels,
  currentModel,
  isModelsLoading,
  showAuthModal,
  saveSettings,
  resetAll
} = useSettings();
</script>

<template>
  <div class="app-container">
    <!-- Модальное окно настроек (поверх всего) -->
    <ApiKeyModal
        v-if="showAuthModal"
        @save="saveSettings"
    />

    <!-- Левая панель навигации -->
    <SidebarLeft @reset="resetAll" />

    <!-- Основная рабочая область -->
    <main class="main-content">
      <!-- Показываем интерфейс чата только если ключ введен -->
      <ChatInterface
          v-if="!showAuthModal"
          :api-key="apiKey"
          :base-url="baseUrl"
          :model-name="currentModel"
      />

      <!-- Экран загрузки при инициализации -->
      <div v-else class="loading-screen">
        <div class="loader-content">
          <div class="spinner"></div>
          <p>Initializing Environment...</p>
        </div>
      </div>
    </main>

    <!-- Правая панель конфигурации -->
    <SidebarRight
        v-model:selectedModel="currentModel"
        :models="availableModels"
        :is-loading="isModelsLoading"
        :base-url="baseUrl"
        :api-key="apiKey"
    />
  </div>
</template>

<style scoped>
/* Главный контейнер на весь экран ПК */
.app-container {
  display: flex;
  height: 100vh;
  width: 100vw;
  background: #171717;
  overflow: hidden; /* Запрещаем общий скролл страницы */
}

/* Центральная часть с чатом */
.main-content {
  flex: 1;
  background: #212121;
  display: flex;
  flex-direction: column;
  position: relative;
  overflow: hidden;
}

.loading-screen {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #444;
}

.loader-content {
  text-align: center;
}

.loader-content p {
  margin-top: 16px;
  font-size: 0.9rem;
  letter-spacing: 1px;
}

/* Анимация загрузки */
.spinner {
  width: 40px;
  height: 40px;
  border: 3px solid #2a2a2a;
  border-top-color: #4facfe;
  border-radius: 50%;
  animation: spin 1s linear infinite;
  margin: 0 auto;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}
</style>