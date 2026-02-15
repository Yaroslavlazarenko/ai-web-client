<script setup lang="ts">
import { ref, watch, onMounted } from 'vue';
import { useAuthStore } from '../stores/auth';

/**
 * Константы и типы
 */
const API_BASE = import.meta.env.VITE_PROXY_API_BASE_URL;

// ОБНОВЛЕНО: Интерфейс ответа GET (secrets больше не приходят)
interface CookieItem {
  id: number;
  name: string;
}

/**
 * Инициализация хранилища и состояний
 */
const auth = useAuthStore();

const cookies = ref<CookieItem[]>([]);
const isLoading = ref(false);
const isSubmitting = ref(false);
const errorMsg = ref('');

// Состояние формы добавления
const formName = ref('');
const formPapisid = ref('');
const formPsid = ref('');

/**
 * Вспомогательный метод для получения заголовков напрямую из стора
 */
const getHeaders = () => ({
  'Authorization': `Bearer ${auth.apiKey}`,
  'Content-Type': 'application/json'
});

/**
 * Загрузка списка аккаунтов (Cookies)
 */
async function fetchCookies() {
  if (!auth.apiKey) return;

  isLoading.value = true;
  errorMsg.value = '';

  try {
    // Убираем слеш в конце, если он есть в API_BASE, чтобы избежать двойных слешей,
    // но по спецификации путь /cookies/
    const url = `${API_BASE}/cookies/`;

    const res = await fetch(url, {
      method: 'GET',
      headers: getHeaders()
    });

    // ОБНОВЛЕНО: Проверка на HTML ответ (fix "Unexpected token <")
    const contentType = res.headers.get("content-type");
    if (contentType && contentType.indexOf("application/json") === -1) {
      throw new Error("API returned HTML instead of JSON. Check VITE_PROXY_API_BASE_URL.");
    }

    if (!res.ok) {
      if (res.status === 401) throw new Error('Invalid API Key (Unauthorized)');
      throw new Error(`Server error: ${res.status}`);
    }

    cookies.value = await res.json();
  } catch (e: any) {
    errorMsg.value = e.message || 'Failed to load cookies.';
    console.error('Fetch error:', e);
  } finally {
    isLoading.value = false;
  }
}

/**
 * Добавление нового аккаунта
 */
async function addCookie() {
  if (!formName.value || !formPapisid.value || !formPsid.value) return;

  isSubmitting.value = true;
  errorMsg.value = '';

  try {
    // По спецификации отправляем массив CookieCreate
    const payload = [{
      name: formName.value.trim(),
      google_papisid: formPapisid.value.trim(),
      google_psid: formPsid.value.trim()
    }];

    const res = await fetch(`${API_BASE}/cookies/`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify(payload)
    });

    // Проверка на HTML ответ
    const contentType = res.headers.get("content-type");
    if (contentType && contentType.indexOf("application/json") === -1) {
      throw new Error("API returned HTML. Check API URL.");
    }

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.detail ? JSON.stringify(errData.detail) : 'Failed to add cookie account');
    }

    // Сброс формы
    formName.value = '';
    formPapisid.value = '';
    formPsid.value = '';

    // Обновляем список
    await fetchCookies();
  } catch (e: any) {
    errorMsg.value = e.message || 'Error adding account';
  } finally {
    isSubmitting.value = false;
  }
}

/**
 * Удаление аккаунта
 */
async function deleteCookie(id: number) {
  if (!confirm('Are you sure you want to delete this account?')) return;

  try {
    const res = await fetch(`${API_BASE}/cookies/${id}`, {
      method: 'DELETE',
      headers: getHeaders()
    });

    if (!res.ok) throw new Error('Failed to delete');

    // Локальное обновление списка для мгновенного фидбека
    cookies.value = cookies.value.filter(c => c.id !== id);
  } catch (e: any) {
    errorMsg.value = 'Delete failed: ' + e.message;
  }
}

/**
 * Следим за изменением ключа в сторе.
 */
watch(() => auth.apiKey, (newVal) => {
  if (newVal) fetchCookies();
  else cookies.value = [];
}, { immediate: true });

onMounted(() => {
  if (auth.apiKey) fetchCookies();
});
</script>

<template>
  <div class="manager-container">
    <!-- Баннер ошибки -->
    <Transition name="fade">
      <div v-if="errorMsg" class="error-banner">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
        </svg>
        {{ errorMsg }}
      </div>
    </Transition>

    <!-- Форма добавления -->
    <div class="card form-card">
      <div class="card-header">
        <div class="icon-plus">＋</div>
        <h3>Add New Cookie Account</h3>
      </div>

      <div class="form-row">
        <div class="input-group">
          <label>Account Name</label>
          <input v-model="formName" placeholder="e.g. Work Account" type="text" />
        </div>
        <div class="input-group">
          <label>__Secure-1PAPISID</label>
          <input v-model="formPapisid" type="password" placeholder="Paste value..." />
        </div>
        <div class="input-group">
          <label>__Secure-1PSID</label>
          <input v-model="formPsid" type="password" placeholder="Paste value..." />
        </div>
        <div class="input-group btn-group">
          <button
              class="save-btn"
              @click="addCookie"
              :disabled="isSubmitting || !formName || !formPapisid || !formPsid"
          >
            <span v-if="!isSubmitting">Add Account</span>
            <span v-else class="btn-loader"></span>
          </button>
        </div>
      </div>
    </div>

    <!-- Список аккаунтов -->
    <div class="card list-card">
      <div class="list-header">
        <div class="title-with-badge">
          <h3>Managed Accounts</h3>
          <span class="badge" v-if="!isLoading">{{ cookies.length }}</span>
        </div>
        <button class="refresh-btn" @click="fetchCookies" :disabled="isLoading">
          <svg :class="{ rotating: isLoading }" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M23 4v6h-6M1 20v-6h6M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>
          </svg>
          Refresh
        </button>
      </div>

      <div v-if="isLoading && cookies.length === 0" class="loading-state">
        <div class="spinner"></div>
        <p>Fetching your accounts...</p>
      </div>

      <div v-else-if="cookies.length === 0" class="empty-state">
        <div class="empty-icon">📂</div>
        <p>No cookies configured yet. Add your first account above to enable proxy features.</p>
      </div>

      <div v-else class="table-container">
        <table class="cookie-table">
          <thead>
          <tr>
            <th width="60">ID</th>
            <th>Account Name</th>
            <!-- Убран столбец Cookie Status, так как данных больше нет -->
            <th width="100">Action</th>
          </tr>
          </thead>
          <tbody>
          <tr v-for="cookie in cookies" :key="cookie.id">
            <td class="id-col">#{{ cookie.id }}</td>
            <td class="name-col">{{ cookie.name }}</td>
            <!-- Убрана визуализация статусов PAPISID/PSID -->
            <td class="action-col">
              <button class="delete-btn" @click="deleteCookie(cookie.id)" title="Delete Account">
                Delete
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
.manager-container {
  display: flex;
  flex-direction: column;
  gap: 24px;
  max-width: 1000px;
  margin: 0 auto;
  width: 100%;
}

.card {
  background: #1e1e1e;
  border: 1px solid #2a2a2a;
  border-radius: 16px;
  padding: 24px;
  box-shadow: 0 4px 20px rgba(0,0,0,0.2);
}

.card-header {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 20px;
}

.icon-plus {
  background: rgba(76, 175, 80, 0.1);
  color: #4caf50;
  width: 28px;
  height: 28px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 8px;
  font-weight: bold;
}

h3 {
  margin: 0;
  font-size: 1.1rem;
  color: #eee;
  font-weight: 600;
}

/* Стили формы */
.form-row {
  display: flex;
  gap: 16px;
  align-items: flex-end;
  flex-wrap: wrap;
}

.input-group {
  display: flex;
  flex-direction: column;
  gap: 8px;
  flex: 1;
  min-width: 220px;
}

label {
  font-size: 0.75rem;
  color: #888;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.5px;
}

input {
  background: #252525;
  border: 1px solid #333;
  color: #fff;
  padding: 12px 14px;
  border-radius: 10px;
  font-size: 0.9rem;
  outline: none;
  transition: all 0.2s;
}

input:focus {
  border-color: #4facfe;
  background: #1a1a1a;
}

.save-btn {
  background: #4caf50;
  color: #fff;
  border: none;
  padding: 0 24px;
  height: 42px;
  border-radius: 10px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s;
  display: flex;
  align-items: center;
  justify-content: center;
}

.save-btn:hover:not(:disabled) {
  background: #45a049;
  transform: translateY(-1px);
}

.save-btn:disabled {
  background: #2f3a2f;
  color: #555;
  cursor: not-allowed;
}

/* Список */
.list-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 24px;
}

.title-with-badge {
  display: flex;
  align-items: center;
  gap: 12px;
}

.badge {
  background: #333;
  padding: 2px 10px;
  border-radius: 12px;
  font-size: 0.8rem;
  color: #4facfe;
  font-weight: 700;
}

.refresh-btn {
  background: transparent;
  border: 1px solid #333;
  color: #888;
  padding: 8px 16px;
  border-radius: 8px;
  cursor: pointer;
  font-size: 0.8rem;
  display: flex;
  align-items: center;
  gap: 8px;
  transition: all 0.2s;
}

.refresh-btn:hover:not(:disabled) {
  border-color: #555;
  color: #fff;
}

.rotating {
  animation: spin 1s linear infinite;
}

/* Таблица */
.table-container {
  overflow-x: auto;
}

.cookie-table {
  width: 100%;
  border-collapse: separate;
  border-spacing: 0 8px;
}

.cookie-table th {
  text-align: left;
  font-size: 0.75rem;
  color: #555;
  padding: 0 12px 8px;
  text-transform: uppercase;
}

.cookie-table td {
  padding: 16px 12px;
  background: #252525;
  font-size: 0.9rem;
  color: #ccc;
  vertical-align: middle;
}

.cookie-table tr td:first-child { border-radius: 12px 0 0 12px; }
.cookie-table tr td:last-child { border-radius: 0 12px 12px 0; }

.id-col { color: #555; font-family: monospace; font-size: 0.8rem; }
.name-col { font-weight: 600; color: #fff; }

.delete-btn {
  background: transparent;
  color: #ff6b6b;
  border: 1px solid rgba(255, 107, 107, 0.2);
  padding: 6px 12px;
  border-radius: 6px;
  cursor: pointer;
  font-size: 0.75rem;
  transition: all 0.2s;
}

.delete-btn:hover {
  background: #ff6b6b;
  color: #fff;
}

/* Состояния */
.error-banner {
  background: rgba(255, 87, 87, 0.1);
  border: 1px solid rgba(255, 87, 87, 0.2);
  color: #ff8888;
  padding: 14px 20px;
  border-radius: 12px;
  font-size: 0.9rem;
  display: flex;
  align-items: center;
  gap: 10px;
}

.loading-state, .empty-state {
  text-align: center;
  padding: 60px 20px;
  color: #555;
}

.spinner {
  width: 30px;
  height: 30px;
  border: 3px solid #333;
  border-top-color: #4facfe;
  border-radius: 50%;
  animation: spin 1s linear infinite;
  margin: 0 auto 16px;
}

.empty-icon { font-size: 2.5rem; margin-bottom: 16px; opacity: 0.3; }

@keyframes spin { to { transform: rotate(360deg); } }

/* Анимации */
.fade-enter-active, .fade-leave-active { transition: opacity 0.3s; }
.fade-enter-from, .fade-leave-to { opacity: 0; }
</style>