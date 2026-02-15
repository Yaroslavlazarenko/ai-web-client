<script setup lang="ts">
import { useChatStore } from '../stores/chat';
import { useAuthStore } from '../stores/auth';

const chat = useChatStore();
const auth = useAuthStore();

/**
 * Очистка текущего диалога.
 * Вызывает метод из chatStore, который обнуляет массив сообщений.
 */
const createNewChat = () => {
  if (chat.messages.length === 0) return;

  if (confirm('Are you sure you want to clear the current chat history?')) {
    chat.clearChat();
  }
};

/**
 * Выход из аккаунта.
 * Метод logout в authStore очищает ключи и перезагружает состояние.
 */
const handleLogout = () => {
  if (confirm('Sign out and reset all settings?')) {
    auth.logout();
  }
};
</script>

<template>
  <aside class="sidebar-left">
    <div class="top-section">
      <!-- Логотип и кнопка создания чата -->
      <div class="logo-section">
        <div class="logo-wrapper">
          <div class="logo-icon">G</div>
          <span class="logo-text">Gemini AI</span>
        </div>
        <button
            class="new-chat-btn"
            @click="createNewChat"
            title="New Chat"
            :disabled="chat.messages.length === 0"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M12 5v14M5 12h14"/>
          </svg>
        </button>
      </div>

      <!-- Список навигации (История сессии) -->
      <nav class="nav-menu">
        <div class="nav-label">Current Session</div>
        <div
            class="session-item"
            :class="{ 'is-active': chat.messages.length > 0 }"
        >
          <div class="session-icon">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
            </svg>
          </div>
          <div class="session-info">
            <span class="session-name">Current Chat</span>
            <span class="session-count" v-if="chat.messages.length > 0">
              {{ chat.messages.length }} messages
            </span>
            <span class="session-count" v-else>Empty</span>
          </div>
        </div>
      </nav>
    </div>

    <!-- Футер сайдбара с кнопкой выхода -->
    <div class="sidebar-footer">
      <div class="user-profile">
        <div class="user-avatar">?</div>
        <div class="user-details">
          <span class="user-name">Guest User</span>
          <span class="user-status">Authorized</span>
        </div>
      </div>

      <button @click="handleLogout" class="logout-link">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>
        </svg>
        Sign Out / Reset
      </button>
    </div>
  </aside>
</template>

<style scoped>
.sidebar-left {
  width: 260px;
  background: #171717; /* Чуть темнее основного фона */
  border-right: 1px solid #2a2a2a;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  padding: 16px;
  flex-shrink: 0;
  height: 100vh;
}

/* Логотип */
.logo-section {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 32px;
  padding: 4px;
}

.logo-wrapper {
  display: flex;
  align-items: center;
  gap: 12px;
}

.logo-icon {
  width: 32px;
  height: 32px;
  background: linear-gradient(135deg, #4facfe 0%, #00f2fe 100%);
  border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: white;
  font-weight: 800;
  font-size: 1.2rem;
}

.logo-text {
  font-weight: 700;
  font-size: 1.1rem;
  color: #fff;
  letter-spacing: -0.5px;
}

.new-chat-btn {
  background: #252525;
  border: 1px solid #333;
  color: #fff;
  width: 36px;
  height: 36px;
  border-radius: 10px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.2s;
}

.new-chat-btn:hover:not(:disabled) {
  background: #333;
  border-color: #4facfe;
  color: #4facfe;
}

.new-chat-btn:disabled {
  opacity: 0.3;
  cursor: not-allowed;
}

/* Меню */
.nav-menu {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.nav-label {
  font-size: 0.7rem;
  color: #555;
  text-transform: uppercase;
  font-weight: 700;
  letter-spacing: 1px;
  margin-bottom: 8px;
  padding-left: 8px;
}

.session-item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px;
  border-radius: 12px;
  cursor: pointer;
  transition: background 0.2s;
  border: 1px solid transparent;
}

.session-item:hover {
  background: #212121;
}

.session-item.is-active {
  background: #212121;
  border-color: #2a2a2a;
}

.session-icon {
  color: #555;
}

.is-active .session-icon {
  color: #4facfe;
}

.session-info {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.session-name {
  font-size: 0.9rem;
  color: #ccc;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.session-count {
  font-size: 0.75rem;
  color: #555;
}

/* Футер */
.sidebar-footer {
  padding-top: 20px;
  border-top: 1px solid #2a2a2a;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.user-profile {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 0 8px;
}

.user-avatar {
  width: 36px;
  height: 36px;
  background: #2a2a2a;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #666;
  font-weight: bold;
}

.user-details {
  display: flex;
  flex-direction: column;
}

.user-name {
  font-size: 0.85rem;
  font-weight: 600;
  color: #ddd;
}

.user-status {
  font-size: 0.7rem;
  color: #4caf50;
}

.logout-link {
  background: transparent;
  border: none;
  color: #555;
  font-size: 0.8rem;
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px;
  border-radius: 8px;
  transition: all 0.2s;
}

.logout-link:hover {
  background: rgba(255, 107, 107, 0.05);
  color: #ff6b6b;
}

.logout-link svg {
  transition: transform 0.2s;
}

.logout-link:hover svg {
  transform: translateX(2px);
}
</style>