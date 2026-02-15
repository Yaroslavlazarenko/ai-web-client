<script setup lang="ts">
import { onMounted } from 'vue';
import { useAuthStore } from './stores/auth';
import { useConfigStore } from './stores/config';
import SidebarLeft from './components/SidebarLeft.vue';
import ApiKeyModal from './components/ApiKeyModal.vue';

/**
 * Инициализация сторов
 */
const auth = useAuthStore();
const config = useConfigStore();

/**
 * При загрузке: если ключ есть, обновляем список моделей.
 * Теперь используем обновленный метод refreshModels без аргументов (он сам проверит кэш).
 */
onMounted(() => {
  if (auth.apiKey) {
    config.refreshModels();
  }
});
</script>

<template>
  <div class="app-container">
    <!--
      Модалка теперь управляется только через auth.showAuthModal.
      Она перекрывает экран, но не удаляет элементы из DOM.
    -->
    <ApiKeyModal v-if="auth.showAuthModal" />

    <!-- Левая панель (Всегда должна быть здесь) -->
    <SidebarLeft />

    <!-- Основная область (Чат или Куки) -->
    <main class="main-content">
      <RouterView />
    </main>
  </div>
</template>


<style scoped>
/**
 * СЕТКА ПРИЛОЖЕНИЯ
 */
.app-container {
  display: flex;         /* Сайдбар и контент в ряд */
  width: 100vw;
  height: 100vh;
  overflow: hidden;
}

.main-content {
  flex: 1;               /* Занимать всё оставшееся место */
  min-width: 0;          /* ВАЖНО: не дает контенту распирать флекс-контейнер */
  display: flex;
  flex-direction: column;
}

/**
 * Лоадер на случай ожидания конфигурации (опционально)
 */
.loading-screen {
  position: fixed;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  background: #171717;
  z-index: 999;
  gap: 20px;
}

.spinner {
  width: 40px;
  height: 40px;
  border: 3px solid #333;
  border-top-color: #4facfe;
  border-radius: 50%;
  animation: spin 1s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}
</style>