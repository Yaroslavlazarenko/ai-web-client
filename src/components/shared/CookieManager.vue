<script setup lang="ts">
import { ref, watch } from 'vue';
import { useAuthStore } from '../../stores/auth';

const API_BASE = import.meta.env.VITE_PROXY_API_BASE_URL;

if (!API_BASE) {
  console.error("Критическая ошибка: VITE_PROXY_API_BASE_URL не определена!");
}

interface WorkerStats {
  success: number;
  error: number;
}

interface CookieItem {
  id: number;
  name: string;
  is_active: boolean;
  is_connected: boolean;
  stats?: WorkerStats;
}

const auth = useAuthStore();
const cookies = ref<CookieItem[]>([]);
const isLoading = ref(false);
const isSubmitting = ref(false);
const errorMsg = ref('');

// Поля формы
const formName = ref('');
const formPapisid = ref('');
const formPsid = ref('');
const formIsActive = ref(true);

const confirmingCookieId = ref<number | null>(null);
let cookieDeleteTimeout: ReturnType<typeof setTimeout> | null = null;

const getHeaders = () => ({
  'Authorization': `Bearer ${auth.apiKey}`,
  'Content-Type': 'application/json'
});

async function fetchCookies() {
  if (!API_BASE || API_BASE.includes('undefined')) {
    console.error("Критическая ошибка: API_BASE не настроен. Проверьте сборку Docker.");
    errorMsg.value = "Ошибка конфигурации API (URL не задан).";
    return;
  }
  if (!auth.apiKey) return;
  isLoading.value = true;
  errorMsg.value = '';

  try {
    const res = await fetch(`${API_BASE}/cookies/`, {
      method: 'GET',
      headers: getHeaders()
    });

    if (res.headers.get("content-type")?.indexOf("application/json") === -1) {
      throw new Error("API returned HTML. Check VITE_PROXY_API_BASE_URL in .env");
    }

    if (!res.ok) throw new Error(`Status: ${res.status}`);
    cookies.value = await res.json();
  } catch (e: any) {
    errorMsg.value = 'Fetch failed: ' + e.message;
  } finally {
    isLoading.value = false;
  }
}

async function addCookie() {
  if (!formName.value || !formPapisid.value || !formPsid.value) return;
  isSubmitting.value = true;

  try {
    const payload = [{
      name: formName.value.trim(),
      google_papisid: formPapisid.value.trim(),
      google_psid: formPsid.value.trim(),
      is_active: formIsActive.value
    }];

    const res = await fetch(`${API_BASE}/cookies/`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify(payload)
    });

    if (!res.ok) throw new Error('Failed to add account');

    formName.value = ''; formPapisid.value = ''; formPsid.value = '';
    await fetchCookies();
  } catch (e: any) {
    errorMsg.value = e.message;
  } finally {
    isSubmitting.value = false;
  }
}

// Новый метод: Переключение статуса Active/Inactive
async function toggleActive(cookie: CookieItem) {
  const originalState = cookie.is_active;
  cookie.is_active = !originalState; // Оптимистичное обновление

  try {
    const res = await fetch(`${API_BASE}/cookies/${cookie.id}`, {
      method: 'PUT',
      headers: getHeaders(),
      body: JSON.stringify({ is_active: cookie.is_active })
    });

    if (!res.ok) throw new Error();
  } catch (e) {
    cookie.is_active = originalState; // Откат при ошибке
    errorMsg.value = 'Failed to update status';
  }
}

async function deleteCookie(id: number) {
  if (confirmingCookieId.value === id) {
    // ВТОРОЙ КЛИК: Удаляем
    try {
      await fetch(`${API_BASE}/cookies/${id}`, { method: 'DELETE', headers: getHeaders() });
      cookies.value = cookies.value.filter(c => c.id !== id);
    } catch (e: any) {
      errorMsg.value = 'Delete failed';
    }
    confirmingCookieId.value = null;
    if (cookieDeleteTimeout) clearTimeout(cookieDeleteTimeout);
  } else {
    // ПЕРВЫЙ КЛИК: Включаем ожидание
    confirmingCookieId.value = id;
    if (cookieDeleteTimeout) clearTimeout(cookieDeleteTimeout);
    cookieDeleteTimeout = setTimeout(() => {
      confirmingCookieId.value = null;
    }, 3000);
  }
}

watch(() => auth.apiKey, (val) => val ? fetchCookies() : cookies.value = [], { immediate: true });
</script>

<template>
  <div class="manager-container">
    <div v-if="errorMsg" class="error-banner">{{ errorMsg }}</div>

    <!-- Форма добавления -->
    <div class="card form-card">
      <div class="card-header">
        <div class="icon-plus">＋</div>
        <h3>Add Proxy Account</h3>
      </div>
      <div class="form-grid">
        <div class="input-group">
          <label>Name</label>
          <input v-model="formName" placeholder="Account label" />
        </div>
        <div class="input-group">
          <label>PAPISID</label>
          <input v-model="formPapisid" type="password" placeholder="Secure-1PAPISID" />
        </div>
        <div class="input-group">
          <label>PSID</label>
          <input v-model="formPsid" type="password" placeholder="Secure-1PSID" />
        </div>
        <div class="input-group checkbox-group">
          <label class="switch-label">
            <input type="checkbox" v-model="formIsActive">
            <span class="custom-checkbox"></span>
            Enabled by default
          </label>
        </div>
        <div class="btn-group">
          <button class="save-btn" @click="addCookie" :disabled="isSubmitting || !formName">
            {{ isSubmitting ? '...' : 'Add Account' }}
          </button>
        </div>
      </div>
    </div>

    <!-- Список -->
    <div class="card list-card">
      <div class="list-header">
        <h3>Managed Accounts ({{ cookies.length }})</h3>
        <button class="refresh-btn" @click="fetchCookies" :disabled="isLoading">Refresh</button>
      </div>

      <div class="table-container">
        <table class="cookie-table">
          <thead>
          <tr>
            <th>Status</th>
            <th>Name</th>
            <th>Activity</th>
            <th>Requests (S/E)</th>
            <th>Action</th>
          </tr>
          </thead>
          <tbody>
          <tr v-for="cookie in cookies" :key="cookie.id">
            <!-- Индикатор подключения -->
            <td class="status-col" data-label="Status">
              <div class="status-indicator" :class="{ 'online': cookie.is_connected }" :title="cookie.is_connected ? 'Connected' : 'Offline'"></div>
            </td>

            <td class="name-col" data-label="Name">{{ cookie.name }}</td>

            <!-- Переключатель Active -->
            <td data-label="Active">
              <button @click="toggleActive(cookie)" class="toggle-btn" :class="{ 'active': cookie.is_active }">
                {{ cookie.is_active ? 'Enabled' : 'Disabled' }}
              </button>
            </td>

            <!-- Статистика -->
            <td class="stats-col" data-label="Requests">
              <span class="stat-success">{{ cookie.stats?.success || 0 }}</span>
              <span class="stat-divider">/</span>
              <span class="stat-error">{{ cookie.stats?.error || 0 }}</span>
            </td>

            <td data-label="Actions">
              <button
                  class="delete-btn"
                  :class="{ 'confirm-state': confirmingCookieId === cookie.id }"
                  @click="deleteCookie(cookie.id)"
              >
                {{ confirmingCookieId === cookie.id ? 'Sure?' : 'Delete' }}
              </button>
            </td>

          </tr>
          </tbody>
        </table>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* --- ОБЩИЙ КОНТЕЙНЕР --- */
.manager-container {
  display: flex;
  flex-direction: column;
  gap: 24px;
  max-width: 1200px;
  margin: 0 auto;
  width: 100%;
  color: #ccc;
  font-family: sans-serif;
}

.delete-btn.confirm-state {
  background: rgba(255, 107, 107, 0.2);
  border-color: #ff6b6b;
  color: #ff6b6b;
  font-weight: bold;
}
/* --- КАРТОЧКИ (Стиль как env-card в сайдбаре) --- */
.card {
  background: #1e1e1e;
  border: 1px solid #2a2a2a;
  border-radius: 14px;
  padding: 20px;
  box-shadow: 0 4px 6px rgba(0, 0, 0, 0.2);
}

.card-header, .list-header {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 20px;
  border-bottom: 1px solid #2a2a2a;
  padding-bottom: 15px;
}

.card-header h3, .list-header h3 {
  margin: 0;
  font-size: 1rem;
  font-weight: 600;
  color: #fff;
  letter-spacing: 0.5px;
}

.icon-plus {
  color: #4caf50;
  font-weight: bold;
  font-size: 1.2rem;
}

/* --- СООБЩЕНИЯ ОБ ОШИБКАХ --- */
.error-banner {
  background: rgba(255, 107, 107, 0.1);
  color: #ff6b6b;
  padding: 12px 16px;
  border-radius: 10px;
  border: 1px solid rgba(255, 107, 107, 0.2);
  font-size: 0.9rem;
}

/* --- ФОРМА (Сетка) --- */
.form-grid {
  display: grid;
  /* Адаптивная сетка: минимум 200px, иначе растягивается */
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 16px;
  align-items: end;
}

.input-group {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.input-group label {
  font-size: 0.75rem;
  color: #888;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.5px;
}

/* Стилизация инпутов как .system-input в сайдбаре */
.input-group input:not([type="checkbox"]) {
  background: #252525;
  border: 1px solid #333;
  color: #fff;
  padding: 12px;
  border-radius: 10px;
  font-size: 0.9rem;
  outline: none;
  transition: border-color 0.2s, box-shadow 0.2s;
  width: 100%;
  box-sizing: border-box; /* Важно для мобильных */
}

.input-group input:focus {
  border-color: var(--accent-color);
  box-shadow: 0 0 0 2px rgba(var(--accent-rgb), 0.1);
}

/* Чекбокс */
.checkbox-group {
  display: flex;
  align-items: center;
  height: 46px; /* Выравнивание с инпутами */
}

.switch-label {
  display: flex;
  align-items: center;
  gap: 10px;
  color: #aaa;
  font-size: 0.9rem;
  cursor: pointer;
  user-select: none;
}

.switch-label input {
  accent-color: var(--accent-color);
  width: 16px;
  height: 16px;
}

/* --- КНОПКИ --- */
.btn-group {
  display: flex;
}

.save-btn {
  width: 100%;
  background: #4caf50; /* Green accent */
  color: #fff;
  border: none;
  padding: 12px;
  border-radius: 10px;
  cursor: pointer;
  font-weight: 600;
  font-size: 0.9rem;
  transition: background 0.2s;
  height: 42px; /* Фикс высоты */
}

.save-btn:hover:not(:disabled) {
  background: #43a047;
}

.save-btn:disabled {
  background: #333;
  color: #666;
  cursor: not-allowed;
}

.refresh-btn {
  margin-left: auto;
  background: transparent;
  border: 1px solid #333;
  color: #888;
  padding: 6px 14px;
  border-radius: 8px;
  cursor: pointer;
  font-size: 0.8rem;
  transition: all 0.2s;
}

.refresh-btn:hover {
  color: #fff;
  border-color: #666;
}

/* --- ТАБЛИЦА --- */
.table-container {
  overflow-x: auto; /* Горизонтальный скролл если нужно */
}

.cookie-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.9rem;
}

.cookie-table th {
  text-align: left;
  color: #666;
  font-size: 0.75rem;
  text-transform: uppercase;
  padding: 12px 16px;
  border-bottom: 1px solid #333;
  font-weight: 600;
}

.cookie-table td {
  padding: 16px;
  border-bottom: 1px solid #252525;
  color: #ddd;
  vertical-align: middle;
}

.cookie-table tr:last-child td {
  border-bottom: none;
}

/* Статус (точка) */
.status-col { width: 40px; text-align: center; }
.status-indicator {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: #333;
  margin: 0 auto;
  transition: all 0.3s;
}
.status-indicator.online {
  background: #4caf50;
  box-shadow: 0 0 8px rgba(76, 175, 80, 0.4);
}

/* Имя */
.name-col { font-weight: 500; color: #fff; }

/* Кнопка переключения статуса */
.toggle-btn {
  background: #252525;
  border: 1px solid #333;
  color: #777;
  padding: 6px 12px;
  border-radius: 6px;
  cursor: pointer;
  font-size: 0.8rem;
  transition: all 0.2s;
  min-width: 80px;
}

.toggle-btn.active {
  background: rgba(var(--accent-rgb), 0.1);
  color: var(--accent-color);
  border-color: rgba(var(--accent-rgb), 0.3);
}

/* Статистика */
.stats-col { font-family: 'SF Mono', 'Monaco', monospace; letter-spacing: -0.5px; }
.stat-success { color: #81c784; }
.stat-error { color: #ff8a80; }
.stat-divider { color: #444; margin: 0 4px; }

/* Кнопка удаления */
.delete-btn {
  background: transparent;
  border: 1px solid transparent;
  color: #ff6b6b;
  padding: 6px 12px;
  border-radius: 6px;
  cursor: pointer;
  font-size: 0.8rem;
  transition: all 0.2s;
}

.delete-btn:hover {
  background: rgba(255, 107, 107, 0.1);
  border-color: rgba(255, 107, 107, 0.2);
}

/* --- АДАПТИВНОСТЬ (MOBILE) --- */
@media (max-width: 768px) {
  .manager-container {
    padding: 10px;
    gap: 16px;
  }

  /* Форма в одну колонку на совсем узких экранах */
  .form-grid {
    grid-template-columns: 1fr;
  }

  .btn-group {
    margin-top: 10px;
  }

  /* Превращение таблицы в карточки */
  .cookie-table, .cookie-table tbody, .cookie-table tr, .cookie-table td {
    display: block;
    width: 100%;
  }

  .cookie-table thead {
    display: none; /* Скрываем заголовки таблицы */
  }

  .cookie-table tr {
    background: #252525; /* Более темный фон для "строки" */
    margin-bottom: 12px;
    border-radius: 10px;
    border: 1px solid #333;
    padding: 12px;
    position: relative;
  }

  .cookie-table td {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 8px 0;
    border-bottom: 1px solid #333;
    text-align: right;
  }

  .cookie-table td:last-child {
    border-bottom: none;
    padding-top: 12px;
    justify-content: flex-end;
  }

  /* Добавляем лейблы через CSS для контекста на мобилках */
  .cookie-table td::before {
    content: attr(data-label);
    color: #888;
    font-size: 0.75rem;
    text-transform: uppercase;
    font-weight: 600;
    text-align: left;
  }

  /* Специфические стили для мобильных ячеек */
  .status-col {
    width: 100%;
    text-align: left;
    display: flex;
    justify-content: flex-start;
  }

  .status-indicator {
    margin: 0; /* Убираем центрирование */
  }

  .name-col {
    font-size: 1.1rem;
    color: #fff;
    padding-bottom: 10px !important;
  }

  .delete-btn {
    width: 100%;
    text-align: center;
    border-color: #333;
  }
}
</style>