<script setup lang="ts">
import { useRouter, useRoute } from 'vue-router'; // 1. Импорт роутера
import { useChatStore } from '../../stores/chat';
import { useAuthStore } from '../../stores/auth';
import { useUIStore } from '../../stores/ui';
import {ref} from "vue";

const chat = useChatStore();
const auth = useAuthStore();
const ui = useUIStore();
const router = useRouter(); // 2. Инициализация
const route = useRoute();

const confirmingDeleteId = ref<string | null>(null);
let deleteTimeout: ReturnType<typeof setTimeout> | null = null;
/**
 * Создание нового чата с переходом на главную
 */
const handleNewChat = () => {
  chat.createNewChat();
  if (route.name !== 'chat') router.push({ name: 'chat' });
  // Опционально: закрывать меню после создания чата на мобильном
  if (window.innerWidth < 768) ui.closeAll();
};

/**
 * Клик по сессии: переключение + навигация
 */
const handleSessionClick = (sessionId: string) => {
  chat.switchSession(sessionId);
  if (route.name !== 'chat') router.push({ name: 'chat' });
  // Опционально: закрывать меню при выборе чата на мобильном (удобно)
  if (window.innerWidth < 768) ui.closeAll();
};

const handleDeleteClick = (e: Event, id: string) => {
  e.stopPropagation(); // Блокируем переход в чат

  if (confirmingDeleteId.value === id) {
    // ВТОРОЙ КЛИК: Удаляем
    chat.deleteSession(id);
    confirmingDeleteId.value = null;
    if (deleteTimeout) clearTimeout(deleteTimeout);
  } else {
    // ПЕРВЫЙ КЛИК: Ждем подтверждения 3 секунды
    confirmingDeleteId.value = id;
    if (deleteTimeout) clearTimeout(deleteTimeout);
    deleteTimeout = setTimeout(() => {
      confirmingDeleteId.value = null;
    }, 3000);
  }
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
          <img src="/favicon.svg" alt="Gemini AI logo">
          <span class="logo-text">Gemini AI</span>
        </div>
        <button
            class="new-chat-btn"
            @click="handleNewChat"
            title="New Chat (Alt + Q)"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
            <path d="M12 5v14M5 12h14"/>
          </svg>
        </button>

        <button
            class="mobile-close-btn"
            @click="ui.toggleLeft"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <line x1="18" y1="6" x2="6" y2="18"></line>
            <line x1="6" y1="6" x2="18" y2="18"></line>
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
              title="Switch with Alt+W / Alt+S"
              :class="{ 'is-active': chat.currentSessionId === session.id }"
              @click="handleSessionClick(session.id)"
          >
            <!-- ^^^ ЗАМЕНИЛИ chat.switchSession НА handleSessionClick ^^^ -->

            <div class="session-icon">
              <!-- Показываем спиннер, если генерация идет в этом чате (фоновая или активная) -->
              <svg v-if="chat.generatingSessionId === session.id" class="spinner-mini" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M21 12a9 9 0 1 1-6.219-8.56"/>
              </svg>
              <svg v-else width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
              </svg>
            </div>

            <div class="session-info">
              <span class="session-title">{{ session.title }}</span>
              <span class="session-meta">{{ session.messages.length }} messages</span>
            </div>

            <!-- Кнопка удаления -->
            <button
                class="delete-session-btn"
                :class="{ 'confirm-state': confirmingDeleteId === session.id }"
                @click="handleDeleteClick($event, session.id)"
                :title="confirmingDeleteId === session.id ? 'Click again to delete' : 'Delete chat'"
            >
              <!-- Иконка мусорки (Обычное состояние) -->
              <svg v-if="confirmingDeleteId !== session.id" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <polyline points="3 6 5 6 21 6"></polyline>
                <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
              </svg>
              <!-- Иконка галочки/подтверждения (Ждет второго клика) -->
              <svg v-else width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
                <path d="M20 6L9 17l-5-5"></path>
              </svg>
            </button>
          </div>
        </div>
      </nav>
    </div>
  </aside>
</template>

<style scoped>
/* ОСНОВНОЙ КОНТЕЙНЕР */
.sidebar-left {
  width: 100%; /* БЫЛО: 260px */
  height: 100%;
  background-color: #171717;
  border-right: 1px solid #2a2a2a;
  display: flex;
  flex-direction: column;
  height: 100vh; /* Строго на всю высоту окна */
  flex-shrink: 0;
  color: #ececec;
  overflow: hidden; /* Запрещаем скролл самого контейнера */
}

.delete-session-btn.confirm-state {
  opacity: 1; /* Кнопка не пропадает, даже если убрать мышку */
  color: #ff6b6b;
  background: rgba(255, 107, 107, 0.15);
  animation: shake 0.3s ease-in-out;
}

@keyframes shake {
  0%, 100% { transform: translateY(-50%) translateX(0); }
  25% { transform: translateY(-50%) translateX(-2px); }
  75% { transform: translateY(-50%) translateX(2px); }
}

/* ВЕРХНЯЯ СЕКЦИЯ (Лого + Навигация) */
/* flex: 1 заставляет этот блок занять всё место, кроме футера */
.top-section {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-height: 0; /* ВАЖНО: позволяет контенту сжиматься, иначе скролл не заработает */
}

/* ШАПКА */
.header-actions {
  /* Убедитесь, что тут flex */
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 16px;
  margin-bottom: 4px;
}

/* Стили кнопки закрытия */
.mobile-close-btn {
  display: none; /* На ПК скрыта */
  width: 34px;
  height: 34px;
  background: transparent;
  border: 1px solid #333;
  border-radius: 8px;
  color: #888;
  cursor: pointer;
  align-items: center;
  justify-content: center;
}

/* МЕДИА-ЗАПРОС ДЛЯ ТЕЛЕФОНОВ */
@media (max-width: 768px) {
  .mobile-close-btn {
    display: flex; /* Показываем на мобильном */
  }
}

.header-buttons-group {
  display: flex;
  align-items: center;
  gap: 8px; /* Расстояние между плюсом и крестиком */
}

.logo-wrapper {
  display: flex;
  align-items: center;
  gap: 10px;
}

.logo-wrapper img {
  width: 32px; /* Или 40px, 48px - выберите подходящий размер */
  height: 32px; /* Важно: задаем высоту такой же, чтобы сохранить пропорции для квадратного значка */
  /* Если изображение не квадратное, можно использовать height: auto; и задать только width */
  margin-right: 8px; /* Отступ между изображением и текстом */
  /* vertical-align: middle; /* Обычно не нужен при display: flex и align-items: center */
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
  border-color: var(--accent-color);
  color: var(--accent-color);
}

/* НАВИГАЦИЯ */
.sessions-nav {
  flex: 1; /* Занимает всё место внутри top-section */
  display: flex;
  flex-direction: column;
  min-height: 0; /* ВАЖНО для вложенного скролла */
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

/* ОБЛАСТЬ ПРОКРУТКИ */
.sessions-scroll-area {
  flex: 1;
  overflow-y: auto; /* Вертикальный скролл при переполнении */
  overflow-x: hidden; /* Скрываем горизонтальный скролл */
  padding: 0 10px;
  /* Кастомизация скроллбара (Firefox) */
  scrollbar-width: thin;
  scrollbar-color: #2a2a2a transparent;
}

/* ЭЛЕМЕНТ ЧАТА */
.session-item {
  position: relative;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 12px;
  border-radius: 10px;
  cursor: pointer;
  margin-bottom: 2px;
  transition: background 0.2s;
  border: 1px solid transparent; /* Резервируем место под рамку */
}

.session-item:hover {
  background: #212121;
}

.session-item.is-active {
  background: #252525;
  border-color: #333; /* Рамка активного элемента */
}

.session-icon {
  color: #555;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 20px;
}

.is-active .session-icon {
  color: var(--accent-color);
}

.session-info {
  flex: 1;
  min-width: 0; /* Позволяет тексту сокращаться троеточием */
  display: flex;
  flex-direction: column;
  padding-right: 28px; /* Отступ справа, чтобы текст не наезжал на кнопку удаления */
}

.session-title {
  font-size: 0.85rem;
  color: #ddd;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis; /* Троеточие, если текст длинный */
  font-weight: 500;
}

.session-meta {
  font-size: 0.7rem;
  color: #555;
}

/* КНОПКА УДАЛЕНИЯ */
.delete-session-btn {
  opacity: 0; /* Скрыта по умолчанию */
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
  background: transparent;
  border: none;
  color: #666;
  cursor: pointer;
  transition: all 0.2s ease;
  z-index: 10;
}

/* Показываем кнопку при наведении на строку чата */
.session-item:hover .delete-session-btn {
  opacity: 1;
}

.delete-session-btn:hover {
  color: #ff6b6b;
  background: rgba(255, 255, 255, 0.05);
}

/* ПУСТОЙ СПИСОК */
.empty-nav {
  padding: 20px;
  text-align: center;
  color: #444;
  font-size: 0.85rem;
  font-style: italic;
}

/* КАСТОМНЫЙ СКРОЛЛБАР (Webkit) */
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
  background: #444; /* Чуть ярче при наведении */
}
</style>