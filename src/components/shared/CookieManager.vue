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

async function toggleActive(cookie: CookieItem) {
  const originalState = cookie.is_active;
  cookie.is_active = !originalState;

  try {
    const res = await fetch(`${API_BASE}/cookies/${cookie.id}`, {
      method: 'PUT',
      headers: getHeaders(),
      body: JSON.stringify({ is_active: cookie.is_active })
    });

    if (!res.ok) throw new Error();
  } catch (e) {
    cookie.is_active = originalState;
    errorMsg.value = 'Failed to update status';
  }
}

// Состояние для подтверждения удаления
const confirmingCookieId = ref<number | null>(null);
let cookieDeleteTimeout: ReturnType<typeof setTimeout> | null = null;

async function deleteCookie(id: number) {
  if (confirmingCookieId.value === id) {
    try {
      await fetch(`${API_BASE}/cookies/${id}`, { method: 'DELETE', headers: getHeaders() });
      cookies.value = cookies.value.filter(c => c.id !== id);
    } catch (e: any) {
      errorMsg.value = 'Delete failed';
    }
    confirmingCookieId.value = null;
    if (cookieDeleteTimeout) clearTimeout(cookieDeleteTimeout);
  } else {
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

    <!-- ФОРМА ДОБАВЛЕНИЯ -->
    <div class="card form-card">
      <div class="card-header">
        <div class="icon-plus">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3">
            <line x1="12" y1="5" x2="12" y2="19"></line>
            <line x1="5" y1="12" x2="19" y2="12"></line>
          </svg>
        </div>
        <h3>Add Proxy Account</h3>
      </div>

      <div class="form-grid">
        <div class="input-group">
          <label>Account Name</label>
          <input v-model="formName" placeholder="e.g. main-proxy-1" />
        </div>
        <div class="input-group">
          <label>PAPISID</label>
          <input v-model="formPapisid" type="password" placeholder="Secure-1PAPISID" />
        </div>
        <div class="input-group">
          <label>PSID</label>
          <input v-model="formPsid" type="password" placeholder="Secure-1PSID" />
        </div>

        <div class="input-group align-bottom">
          <label class="checkbox-label">
            <input type="checkbox" v-model="formIsActive">
            <span class="custom-checkbox"></span>
            Enabled by default
          </label>
        </div>

        <div class="input-group align-bottom">
          <button class="save-btn" @click="addCookie" :disabled="isSubmitting || !formName">
            {{ isSubmitting ? 'Adding...' : 'Add Account' }}
          </button>
        </div>
      </div>
    </div>

    <!-- СПИСОК АККАУНТОВ -->
    <div class="card list-card">
      <div class="card-header list-header">
        <h3>Managed Accounts ({{ cookies.length }})</h3>
        <button class="refresh-btn" @click="fetchCookies" :disabled="isLoading">
          <svg :class="{'spinning': isLoading}" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M23 4v6h-6M1 20v-6h6M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"></path>
          </svg>
          Refresh
        </button>
      </div>

      <div class="table-container">
        <table class="data-table">
          <thead>
          <tr>
            <th class="col-name">Account Details</th>
            <th class="col-activity">Activity</th>
            <th class="col-stats">Requests (S/E)</th>
            <th class="col-actions">Actions</th>
          </tr>
          </thead>
          <tbody>
          <tr v-for="cookie in cookies" :key="cookie.id">

            <!-- Имя и Статус (Сгруппированы) -->
            <td class="col-name" data-label="Account Details">
              <div class="name-wrapper">
                <div class="status-dot" :class="{ 'online': cookie.is_connected }" :title="cookie.is_connected ? 'Connected' : 'Offline'"></div>
                <span class="account-name">{{ cookie.name }}</span>
              </div>
            </td>

            <!-- Переключатель активности -->
            <td class="col-activity" data-label="Activity">
              <button
                  class="toggle-btn"
                  :class="{ 'is-active': cookie.is_active }"
                  @click="toggleActive(cookie)"
              >
                {{ cookie.is_active ? 'Enabled' : 'Disabled' }}
              </button>
            </td>

            <!-- Статистика (В один ряд) -->
            <td class="col-stats" data-label="Requests (S/E)">
              <div class="stats-row">
                <span class="stat-success">{{ cookie.stats?.success || 0 }}</span>
                <span class="stat-divider">/</span>
                <span class="stat-error">{{ cookie.stats?.error || 0 }}</span>
              </div>
            </td>

            <!-- Действия -->
            <td class="col-actions" data-label="">
              <button
                  class="delete-btn"
                  :class="{ 'confirm-state': confirmingCookieId === cookie.id }"
                  @click.prevent
                  @dblclick="deleteCookie(cookie.id)"
                  :title="confirmingCookieId === cookie.id ? 'Double-click to confirm' : 'Delete'"
              >
                <svg v-if="confirmingCookieId !== cookie.id" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <polyline points="3 6 5 6 21 6"></polyline>
                  <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                </svg>
                <span>{{ confirmingCookieId === cookie.id ? 'Sure?' : 'Delete' }}</span>
              </button>
            </td>

          </tr>
          </tbody>
        </table>

        <!-- Пустое состояние -->
        <div v-if="cookies.length === 0 && !isLoading" class="empty-list">
          No proxy accounts added yet.
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* =========================================
   ОБЩАЯ СТРУКТУРА И КАРТОЧКИ
========================================= */
.manager-container {
  display: flex;
  flex-direction: column;
  gap: 24px;
  width: 100%;
  color: #ccc;
  font-family: system-ui, -apple-system, sans-serif;
}

.card {
  background: #1e1e1e;
  border: 1px solid #2a2a2a;
  border-radius: 16px;
  padding: 24px;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.2);
}

.card-header {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 24px;
  padding-bottom: 16px;
  border-bottom: 1px solid #2a2a2a;
}

.card-header h3 {
  margin: 0;
  font-size: 1.1rem;
  font-weight: 600;
  color: #fff;
  letter-spacing: 0.3px;
}

.icon-plus {
  color: var(--accent-color);
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(var(--accent-rgb), 0.1);
  padding: 6px;
  border-radius: 8px;
}

.error-banner {
  background: rgba(255, 107, 107, 0.1);
  color: #ff6b6b;
  padding: 14px 20px;
  border-radius: 12px;
  border: 1px solid rgba(255, 107, 107, 0.2);
  font-size: 0.9rem;
  font-weight: 500;
}

/* =========================================
   ФОРМА (GRID)
========================================= */
.form-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 20px;
}

.input-group {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.input-group.align-bottom {
  justify-content: flex-end;
}

.input-group label {
  font-size: 0.75rem;
  color: #888;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.5px;
}

.input-group input:not([type="checkbox"]) {
  width: 100%;
  background: #252525;
  border: 1px solid #333;
  color: #fff;
  padding: 12px 14px;
  border-radius: 10px;
  font-size: 0.9rem;
  outline: none;
  transition: all 0.2s;
  box-sizing: border-box;
}

.input-group input:focus {
  border-color: var(--accent-color);
  background: #1a1a1a;
  box-shadow: 0 0 0 2px rgba(var(--accent-rgb), 0.15);
}

.checkbox-label {
  display: flex;
  align-items: center;
  gap: 10px;
  height: 44px; /* Align with inputs */
  color: #aaa;
  font-size: 0.9rem;
  cursor: pointer;
  user-select: none;
  margin: 0;
  text-transform: none !important;
  letter-spacing: normal !important;
}

.checkbox-label input[type="checkbox"] {
  accent-color: var(--accent-color);
  width: 18px;
  height: 18px;
  cursor: pointer;
}

/* Кнопка сохранения */
.save-btn {
  width: 100%;
  height: 44px;
  background: var(--accent-color);
  color: #fff;
  border: none;
  border-radius: 10px;
  font-weight: 600;
  font-size: 0.9rem;
  cursor: pointer;
  transition: all 0.2s;
}

.save-btn:hover:not(:disabled) {
  filter: brightness(1.1);
  transform: translateY(-1px);
}

.save-btn:disabled {
  background: #333;
  color: #666;
  cursor: not-allowed;
}

/* =========================================
   ТАБЛИЦА (DESKTOP)
========================================= */
.list-header {
  justify-content: space-between;
}

.refresh-btn {
  display: flex;
  align-items: center;
  gap: 8px;
  background: #252525;
  border: 1px solid #333;
  color: #ccc;
  padding: 8px 14px;
  border-radius: 8px;
  cursor: pointer;
  font-size: 0.85rem;
  font-weight: 500;
  transition: all 0.2s;
}

.refresh-btn:hover:not(:disabled) {
  background: #2a2a2a;
  border-color: #555;
  color: #fff;
}

.spinning {
  animation: spin 1s linear infinite;
}

@keyframes spin { to { transform: rotate(360deg); } }

.table-container {
  width: 100%;
  overflow-x: auto;
}

.data-table {
  width: 100%;
  border-collapse: collapse;
}

.data-table th {
  text-align: left;
  color: #777;
  font-size: 0.75rem;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  padding: 0 16px 16px 16px;
  border-bottom: 1px solid #333;
  font-weight: 600;
}

.data-table td {
  padding: 16px;
  border-bottom: 1px solid #252525;
  vertical-align: middle;
}

.data-table tr:last-child td {
  border-bottom: none;
}

.empty-list {
  text-align: center;
  padding: 40px;
  color: #666;
  font-style: italic;
  font-size: 0.9rem;
}

/* Ячейка: Имя и Статус */
.col-name { width: 45%; }

.status-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: #444;
  flex-shrink: 0;
  margin-top: 5px; /* Идеальное центрирование относительно первой строки текста */
  transition: all 0.3s;
}

.status-dot.online {
  background: #4caf50;
  box-shadow: 0 0 8px rgba(76, 175, 80, 0.4);
}

.name-wrapper {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  width: 100%; /* Заставляем обертку занять всю ширину ячейки */
}

.account-name {
  flex: 1; /* Заставляет текст занять всё место справа от зеленой точки */
  min-width: 0; /* Обязательный хак CSS, чтобы длинный текст не распирал флекс-контейнер */
  color: #fff;
  font-weight: 500;
  font-size: 0.95rem;
  line-height: 1.4;
  word-break: break-all; /* Разрешаем рубить длинный email по буквам */
}

/* Ячейка: Переключатель активности */
.col-activity { width: 20%; }

.toggle-btn {
  background: #252525;
  border: 1px solid #333;
  color: #888;
  padding: 6px 16px;
  border-radius: 8px;
  cursor: pointer;
  font-size: 0.8rem;
  font-weight: 600;
  transition: all 0.2s;
}

.toggle-btn.is-active {
  background: rgba(var(--accent-rgb), 0.1);
  color: var(--accent-color);
  border-color: rgba(var(--accent-rgb), 0.3);
}

/* Ячейка: Статистика */
.col-stats { width: 20%; }

.stats-row {
  display: flex;
  align-items: center;
  gap: 6px;
  font-family: 'Fira Code', 'Consolas', monospace;
  font-size: 0.9rem;
  font-weight: 600;
}

.stat-success { color: #81c784; }
.stat-error { color: #ff8a80; }
.stat-divider { color: #555; font-weight: normal; }

/* Ячейка: Действия (Кнопка удаления) */
.col-actions { width: 15%; text-align: right; }

.delete-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  background: transparent;
  border: 1px solid transparent;
  color: #ff6b6b;
  padding: 8px 16px;
  border-radius: 8px;
  cursor: pointer;
  font-size: 0.85rem;
  font-weight: 500;
  transition: all 0.2s;
}

.delete-btn:hover {
  background: rgba(255, 107, 107, 0.1);
  border-color: rgba(255, 107, 107, 0.2);
}

.delete-btn.confirm-state {
  background: rgba(255, 107, 107, 0.2);
  border-color: #ff6b6b;
  color: #ff6b6b;
  font-weight: 700;
}

/* =========================================
   АДАПТИВНОСТЬ (MOBILE GRID LAYOUT)
========================================= */
@media (max-width: 768px) {
  .manager-container {
    gap: 16px;
  }

  .card {
    padding: 16px;
  }

  .form-grid {
    grid-template-columns: 1fr;
    gap: 16px;
  }

  .input-group.align-bottom {
    margin-top: 8px;
  }

  /* Превращаем таблицу в карточки с помощью Grid Areas */
  .data-table, .data-table tbody {
    display: block;
    width: 100%;
  }

  .data-table thead {
    display: none; /* Прячем десктопную шапку */
  }

  .data-table tr {
    display: grid;
    grid-template-columns: 1fr 1fr;
    grid-template-areas:
      "name name"
      "activity stats"
      "actions actions";
    background: #252525;
    border: 1px solid #333;
    border-radius: 12px;
    padding: 16px;
    margin-bottom: 16px;
    gap: 16px;
  }

  .data-table td {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    padding: 0;
    border: none;
    text-align: left;
    width: 100% !important; /* ВАЖНО: убиваем 45% из ПК версии */
  }

  /* Добавляем мобильные лейблы перед значениями */
  .data-table td[data-label]::before {
    content: attr(data-label);
    font-size: 0.65rem;
    color: #888;
    text-transform: uppercase;
    font-weight: 600;
    letter-spacing: 0.5px;
    margin-bottom: 8px;
  }

  /* Распределение по областям Grid */
  .col-name {
    grid-area: name;
    border-bottom: 1px solid #333;
    padding-bottom: 16px !important;
  }

  .col-name::before {
    display: none; /* Лейбл для имени не нужен */
  }

  .account-name {
    color: #fff;
    font-weight: 500;
    font-size: 0.95rem;
    line-height: 1.4;
    word-break: break-all; /* Жесткий перенос символов для длинных email */
  }

  .col-activity {
    grid-area: activity;
  }

  .col-stats {
    grid-area: stats;
  }

  .col-actions {
    grid-area: actions;
    margin-top: 8px;
    align-items: stretch !important; /* ВАЖНО: растягивает кнопку на все 100% ширины */
  }

  .col-actions::before {
    display: none;
  }

  .delete-btn {
    width: 100%;
    padding: 12px;
    border: 1px solid #333;
    background: #1e1e1e;
    box-sizing: border-box; /* Чтобы паддинги не ломали ширину */
  }
}
</style>