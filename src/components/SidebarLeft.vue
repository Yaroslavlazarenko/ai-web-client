<script setup lang="ts">
import { useChatStore } from '../stores/chat';
import { useAuthStore } from '../stores/auth';

const chat = useChatStore();
const auth = useAuthStore();

/**
 * Создание нового чата
 */
const handleNewChat = () => {
  chat.createNewChat();
};

/**
 * Удаление конкретного чата
 * @param e - событие для остановки всплытия (чтобы не переключиться на чат при клике на корзину)
 * @param id - ID сессии
 */
const confirmDelete = (e: Event, id: string) => {
  // Останавливаем всплытие, чтобы клик по корзине не открывал чат
  e.stopPropagation();

  // Удаляем сразу (так как системный confirm у вас блокируется)
  chat.deleteSession(id);
};

/**
 * Выход из системы
 */
const handleLogout = () => {
  if (confirm('Sign out and reset all settings?')) {
    auth.logout();
  }
};
</script>

<template>
  <aside class="sidebar-left">
    <!-- ВЕРХНЯЯ ЧАСТЬ -->
    <div class="top-section">
      <!-- Логотип и кнопка Плюс -->
      <div class="header-actions">
        <div class="logo-wrapper">
          <div class="logo-icon">G</div>
          <span class="logo-text">Gemini AI</span>
        </div>
        <button
            class="new-chat-btn"
            @click="handleNewChat"
            title="Create new chat"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
            <path d="M12 5v14M5 12h14"/>
          </svg>
        </button>
      </div>

      <!-- СПИСОК ЧАТОВ -->
      <nav class="sessions-nav">
        <div class="nav-label">Recent Conversations</div>

        <div class="sessions-scroll-area">
          <!-- Если чатов еще нет -->
          <div v-if="!chat.sessions || chat.sessions.length === 0" class="empty-nav">
            No chats yet
          </div>

          <!-- Рендер списка сессий -->
          <div
              v-for="session in chat.sessions"
              :key="session.id"
              class="session-item"
              :class="{ 'is-active': chat.currentSessionId === session.id }"
              @click="chat.switchSession(session.id)"
          >
            <div class="session-icon">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
              </svg>
            </div>

            <div class="session-info">
              <span class="session-title">{{ session.title }}</span>
              <span class="session-meta">{{ session.messages.length }} messages</span>
            </div>

            <!-- Кнопка удаления (появляется при наведении) -->
            <button
                class="delete-session-btn"
                @click.stop="confirmDelete($event, session.id)"
                title="Delete chat"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <polyline points="3 6 5 6 21 6"></polyline>
                <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
              </svg>
            </button>
          </div>
        </div>
      </nav>
    </div>

    <!-- НИЖНЯЯ ЧАСТЬ (ФУТЕР) -->
    <div class="sidebar-footer">
      <div class="user-card">
        <div class="user-avatar">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
            <circle cx="12" cy="7" r="4"></circle>
          </svg>
        </div>
        <div class="user-meta">
          <span class="username">Guest User</span>
          <span class="status-online">Online</span>
        </div>
      </div>

      <button class="logout-btn" @click="handleLogout">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path>
          <polyline points="16 17 21 12 16 7"></polyline>
          <line x1="21" y1="12" x2="9" y2="12"></line>
        </svg>
        Sign Out / Reset
      </button>
    </div>
  </aside>
</template>

<style scoped>
.sidebar-left {
  width: 260px;
  background-color: #171717;
  border-right: 1px solid #2a2a2a;
  display: flex;
  flex-direction: column;
  height: 100vh;
  flex-shrink: 0;
  color: #ececec;
}

/* HEADER */
.header-actions {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 16px;
  margin-bottom: 10px;
}

.logo-wrapper {
  display: flex;
  align-items: center;
  gap: 10px;
}

.logo-icon {
  width: 32px;
  height: 32px;
  background: linear-gradient(135deg, #4facfe 0%, #00f2fe 100%);
  border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  font-weight: 900;
  font-size: 1.1rem;
}

.logo-text {
  font-weight: 700;
  font-size: 1rem;
  letter-spacing: -0.2px;
}

.new-chat-btn {
  width: 34px;
  height: 34px;
  border-radius: 8px;
  background: #252525;
  border: 1px solid #333;
  color: #fff;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.2s;
}

.new-chat-btn:hover {
  background: #333;
  border-color: #4facfe;
  color: #4facfe;
}

/* NAV<style scoped>
/* ОСНОВНОЙ КОНТЕЙНЕР САЙДБАРА */
.sidebar-left {
  width: 260px;
  background-color: #171717;
  border-right: 1px solid #2a2a2a;
  display: flex;
  flex-direction: column;
  height: 100vh; /* Сайдбар строго на всю высоту экрана */
  flex-shrink: 0;
  color: #ececec;
  overflow: hidden; /* Запрещаем общий скролл сайдбара */
}

/* ВЕРХНЯЯ ЧАСТЬ (Логотип и Список чатов) */
.top-section {
  flex: 1; /* Занимает всё доступное место, выталкивая футер вниз */
  display: flex;
  flex-direction: column;
  min-height: 0; /* ВАЖНО: позволяет внутреннему списку сжиматься и скроллиться */
}

/* ШАПКА: Лого и кнопка "Плюс" */
.header-actions {
  flex-shrink: 0;
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 16px;
  margin-bottom: 4px;
}

.logo-wrapper {
  display: flex;
  align-items: center;
  gap: 10px;
}

.logo-icon {
  width: 32px;
  height: 32px;
  background: linear-gradient(135deg, #4facfe 0%, #00f2fe 100%);
  border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  font-weight: 900;
  font-size: 1.1rem;
}

.logo-text {
  font-weight: 700;
  font-size: 1rem;
  letter-spacing: -0.2px;
}

.new-chat-btn {
  width: 34px;
  height: 34px;
  border-radius: 8px;
  background: #252525;
  border: 1px solid #333;
  color: #fff;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.2s;
}

.new-chat-btn:hover {
  background: #333;
  border-color: #4facfe;
  color: #4facfe;
}

/* КОНТЕЙНЕР НАВИГАЦИИ ПО ЧАТАМ */
.sessions-nav {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-height: 0; /* Обязательно для работы скролла */
}

.nav-label {
  flex-shrink: 0;
  font-size: 0.7rem;
  text-transform: uppercase;
  color: #555;
  font-weight: 800;
  letter-spacing: 0.8px;
  padding: 0 16px 10px;
}

/* ОБЛАСТЬ СКРОЛЛА СПИСКА ЧАТОВ */
.sessions-scroll-area {
  flex: 1;
  overflow-y: auto; /* Включает прокрутку при избытке чатов */
  padding: 0 10px;
  scroll-behavior: smooth;
}

/* ЭЛЕМЕНТ СПИСКА (ЧАТ) */
.session-item {
  position: relative; /* Чтобы кнопка удаления позиционировалась внутри */
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 12px;
  border-radius: 10px;
  cursor: pointer;
  margin-bottom: 2px;
  transition: background 0.2s;
}

.session-item:hover {
  background: #212121;
}

.session-item.is-active {
  background: #252525;
}

.session-icon {
  color: #555;
  flex-shrink: 0;
  display: flex;
}

.is-active .session-icon {
  color: #4facfe;
}

.session-info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  padding-right: 24px; /* Место, чтобы текст не залез под кнопку удаления */
}

.session-title {
  font-size: 0.85rem;
  color: #ddd;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  font-weight: 500;
}

.session-meta {
  font-size: 0.7rem;
  color: #555;
}

/* КНОПКА УДАЛЕНИЯ ЧАТА */
.delete-session-btn {
  /* Скрываем по умолчанию */
  opacity: 0;
  visibility: hidden;

  position: absolute;
  right: 8px;
  top: 50%;
  transform: translateY(-50%);

  width: 28px;
  height: 28px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 6px;
  background: #212121; /* Фон в цвет ховера строки */
  border: none;
  color: #666;
  cursor: pointer;
  transition: all 0.2s ease;
  z-index: 10;
}

/* Показываем кнопку только при наведении на session-item */
.session-item:hover .delete-session-btn {
  opacity: 1;
  visibility: visible;
}

.delete-session-btn:hover {
  color: #ff6b6b;
  background: #2a2a2a;
}

/* ФУТЕР (Нижняя панель) */
.sidebar-footer {
  flex-shrink: 0; /* Запрещаем футеру сжиматься */
  padding: 16px;
  border-top: 1px solid #2a2a2a;
  background: #171717;
}

.user-card {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 16px;
  padding: 4px;
}

.user-avatar {
  width: 36px;
  height: 36px;
  background: #2a2a2a;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #888;
}

.user-meta {
  display: flex;
  flex-direction: column;
}

.username {
  font-size: 0.85rem;
  font-weight: 600;
  color: #fff;
}

.status-online {
  font-size: 0.7rem;
  color: #4caf50;
}

.logout-btn {
  width: 100%;
  background: transparent;
  border: 1px solid #333;
  color: #666;
  padding: 10px;
  border-radius: 8px;
  font-size: 0.8rem;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  transition: all 0.2s;
}

.logout-btn:hover {
  background: rgba(255, 107, 107, 0.05);
  color: #ff6b6b;
  border-color: rgba(255, 107, 107, 0.2);
}

/* КАСТОМИЗАЦИЯ СКРОЛЛБАРА СПИСКА */
.sessions-scroll-area::-webkit-scrollbar {
  width: 4px;
}
.sessions-scroll-area::-webkit-scrollbar-track {
  background: transparent;
}
.sessions-scroll-area::-webkit-scrollbar-thumb {
  background: #2a2a2a;
  border-radius: 10px;
}
.sessions-scroll-area:hover::-webkit-scrollbar-thumb {
  background: #333;
}

/* СОСТОЯНИЕ "ПУСТО" */
.empty-nav {
  padding: 20px;
  text-align: center;
  color: #444;
  font-size: 0.85rem;
  font-style: italic;
}
</style>