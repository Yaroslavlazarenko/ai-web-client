<script setup lang="ts">
import { useAuthStore } from '../stores/auth';
import CookieManager from '../components/shared/CookieManager.vue';

/**
 * Используем глобальный стор авторизации.
 * CookiesView не нуждается в собственной сложной логике,
 * так как CookieManager сам умеет работать с API.
 */
const auth = useAuthStore();
</script>

<template>
  <!-- Обертка всегда должна быть ОДНА (корневой элемент) для работы Transition в App.vue -->
  <div class="page-layout">

    <!-- Фиксированный заголовок страницы -->
    <header class="page-header">
      <div class="header-container">
        <router-link to="/" class="back-link">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M19 12H5M12 19l-7-7 7-7"/>
          </svg>
          <span>Back to Chat</span>
        </router-link>

        <div class="title-section">
          <h1>Proxy Configuration</h1>
          <p class="subtitle">Manage Gemini Cookie Accounts for specialized requests</p>
        </div>
      </div>
    </header>

    <!-- Область контента со своим скроллбаром -->
    <main class="page-content">
      <div class="content-container">

        <!-- Проверка наличия ключа -->
        <template v-if="auth.apiKey">
          <div class="info-alert">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/>
            </svg>
            <p>These accounts are used by the proxy bridge to bypass standard API limitations.</p>
          </div>

          <!-- Основной компонент менеджера -->
          <CookieManager :api-key="auth.apiKey" />
        </template>

        <!-- Если ключ не настроен -->
        <div v-else class="empty-state">
          <div class="empty-icon">🔐</div>
          <h2>Authentication Required</h2>
          <p>Please configure your API Key in the main chat settings before managing proxy cookies.</p>
          <router-link to="/" class="primary-btn">Go to Chat</router-link>
        </div>

      </div>
    </main>
  </div>
</template>

<style scoped>
/**
 * LAYOUT
 * Занимает 100% высоты и ширины родительского .main-content
 */
.page-layout {
  display: flex;
  flex-direction: column;
  height: 100%;
  width: 100%;
  background-color: #121212;
  color: #fff;
  overflow: hidden;
}

/**
 * HEADER (Теперь горизонтальный)
 */
.page-header {
  background-color: #171717;
  border-bottom: 1px solid #2a2a2a;
  /* Уменьшили вертикальные отступы */
  padding: 16px 0;
  flex-shrink: 0;
}

.header-container {
  max-width: 1000px;
  margin: 0 auto;
  padding: 0 32px;
  /* Выстраиваем элементы в ряд */
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 24px;
}

.back-link {
  display: flex;
  align-items: center;
  gap: 8px;
  color: #888;
  text-decoration: none;
  font-size: 0.9rem;
  font-weight: 500;
  transition: all 0.2s;
  background: rgba(255, 255, 255, 0.05);
  padding: 8px 16px 8px 12px;
  border-radius: 8px;
  white-space: nowrap;
}

.back-link:hover {
  color: #fff;
  background: rgba(255, 255, 255, 0.1);
}

.title-section {
  display: flex;
  align-items: center;
  gap: 16px;
  flex-wrap: wrap; /* Если экран узкий, текст перенесется */
}

.title-section h1 {
  margin: 0;
  font-size: 1.25rem;
  font-weight: 700;
  color: #fff;
  white-space: nowrap;
}

.subtitle {
  margin: 0;
  color: #666;
  font-size: 0.85rem;
  /* Вертикальная линия-разделитель между заголовком и описанием */
  border-left: 1px solid #333;
  padding-left: 16px;
}

/**
 * CONTENT AREA
 */
.page-content {
  flex: 1;
  overflow-y: auto;
  padding: 32px 0;
}

.content-container {
  max-width: 1000px;
  margin: 0 auto;
  padding: 0 32px;
}

.info-alert {
  display: flex;
  align-items: center;
  gap: 12px;
  background: rgba(var(--accent-rgb), 0.05);
  border: 1px solid rgba(var(--accent-rgb), 0.2);
  padding: 14px 20px;
  border-radius: 12px;
  margin-bottom: 24px;
  color: var(--accent-color);
  font-size: 0.85rem;
}

.info-alert p {
  margin: 0;
}

/**
 * EMPTY STATE
 */
.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  padding: 80px 20px;
  background: #1a1a1a;
  border-radius: 20px;
  border: 1px dashed #333;
}

.empty-icon {
  font-size: 3rem;
  margin-bottom: 20px;
}

.empty-state h2 {
  margin: 0 0 10px;
  color: #fff;
}

.empty-state p {
  color: #666;
  max-width: 320px;
  margin-bottom: 24px;
}

.primary-btn {
  background: var(--accent-color);
  color: #fff;
  text-decoration: none;
  padding: 10px 24px;
  border-radius: 8px;
  font-weight: 600;
  transition: transform 0.2s;
}

.primary-btn:hover {
  transform: translateY(-2px);
}

/**
 * CUSTOM SCROLLBAR
 */
.page-content::-webkit-scrollbar { width: 8px; }
.page-content::-webkit-scrollbar-track { background: transparent; }
.page-content::-webkit-scrollbar-thumb { background: #333; border-radius: 10px; }
.page-content::-webkit-scrollbar-thumb:hover { background: #444; }

/**
 * MOBILE АДАПТИВНОСТЬ
 */
@media (max-width: 768px) {
  .header-container {
    flex-direction: column;
    align-items: flex-start;
    gap: 16px;
    padding: 0 20px;
  }
  .title-section {
    flex-direction: column;
    align-items: flex-start;
    gap: 6px;
  }
  .subtitle {
    border-left: none;
    padding-left: 0;
  }
  .content-container {
    padding: 0 20px;
  }
}
</style>