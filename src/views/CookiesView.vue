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

<style lang="scss" scoped>
// ==========================================
// --- LAYOUT ---
// ==========================================
.page-layout {
  display: flex;
  flex-direction: column;
  height: 100%;
  width: 100%;
  background-color: #121212;
  color: #fff;
  overflow: hidden;
}

// ==========================================
// --- HEADER ---
// ==========================================
.page-header {
  background-color: #171717;
  border-bottom: 1px solid #2a2a2a;
  padding: 16px 0;
  flex-shrink: 0;
}

.header-container {
  max-width: 1000px;
  margin: 0 auto;
  padding: 0 32px;
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 24px;

  @media (max-width: 768px) {
    flex-direction: column;
    align-items: flex-start;
    gap: 16px;
    padding: 0 20px;
  }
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

  &:hover {
    color: #fff;
    background: rgba(255, 255, 255, 0.1);
  }
}

.title-section {
  display: flex;
  align-items: center;
  gap: 16px;
  flex-wrap: wrap;

  @media (max-width: 768px) {
    flex-direction: column;
    align-items: flex-start;
    gap: 6px;
  }

  h1 {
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
    border-left: 1px solid #333;
    padding-left: 16px;

    @media (max-width: 768px) {
      border-left: none;
      padding-left: 0;
    }
  }
}

// ==========================================
// --- CONTENT AREA ---
// ==========================================
.page-content {
  flex: 1;
  overflow-y: auto;
  padding: 32px 0;

  // Кастомный скроллбар
  &::-webkit-scrollbar {
    width: 8px;
  }

  &::-webkit-scrollbar-track {
    background: transparent;
  }

  &::-webkit-scrollbar-thumb {
    background: #333;
    border-radius: 10px;

    &:hover {
      background: #444;
    }
  }
}

.content-container {
  max-width: 1000px;
  margin: 0 auto;
  padding: 0 32px;

  @media (max-width: 768px) {
    padding: 0 20px;
  }
}

// --- INFO ALERT ---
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

  p {
    margin: 0;
  }
}

// ==========================================
// --- EMPTY STATE ---
// ==========================================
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

  .empty-icon {
    font-size: 3rem;
    margin-bottom: 20px;
  }

  h2 {
    margin: 0 0 10px;
    color: #fff;
  }

  p {
    color: #666;
    max-width: 320px;
    margin-bottom: 24px;
  }
}

// --- PRIMARY BUTTON ---
.primary-btn {
  background: var(--accent-color);
  color: #fff;
  text-decoration: none;
  padding: 10px 24px;
  border-radius: 8px;
  font-weight: 600;
  transition: transform 0.2s;

  &:hover {
    transform: translateY(-2px);
  }
}
</style>