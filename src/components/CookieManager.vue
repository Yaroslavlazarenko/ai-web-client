<script setup lang="ts">
import { ref, watch, onMounted } from 'vue';
import { useAuthStore } from '../stores/auth';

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
  if (!confirm('Delete this account?')) return;
  try {
    await fetch(`${API_BASE}/cookies/${id}`, { method: 'DELETE', headers: getHeaders() });
    cookies.value = cookies.value.filter(c => c.id !== id);
  } catch (e: any) {
    errorMsg.value = 'Delete failed';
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
            <td class="status-col">
              <div class="status-indicator" :class="{ 'online': cookie.is_connected }" :title="cookie.is_connected ? 'Connected' : 'Offline'"></div>
            </td>

            <td class="name-col">{{ cookie.name }}</td>

            <!-- Переключатель Active -->
            <td>
              <button @click="toggleActive(cookie)" class="toggle-btn" :class="{ 'active': cookie.is_active }">
                {{ cookie.is_active ? 'Enabled' : 'Disabled' }}
              </button>
            </td>

            <!-- Статистика -->
            <td class="stats-col">
              <span class="stat-success">{{ cookie.stats?.success || 0 }}</span>
              <span class="stat-divider">/</span>
              <span class="stat-error">{{ cookie.stats?.error || 0 }}</span>
            </td>

            <td>
              <button class="delete-btn" @click="deleteCookie(cookie.id)">Delete</button>
            </td>
          </tr>
          </tbody>
        </table>
      </div>
    </div>
  </div>
</template>

<style scoped>
.manager-container { display: flex; flex-direction: column; gap: 20px; }
.card { background: #1e1e1e; border: 1px solid #333; border-radius: 12px; padding: 20px; }
.error-banner { background: rgba(255, 107, 107, 0.1); color: #ff6b6b; padding: 12px; border-radius: 8px; margin-bottom: 10px; border: 1px solid rgba(255, 107, 107, 0.2); }

/* Форма */
.form-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 15px; align-items: flex-end; }
.input-group label { display: block; font-size: 0.7rem; color: #666; margin-bottom: 5px; text-transform: uppercase; }
.input-group input:not([type="checkbox"]) { width: 100%; background: #252525; border: 1px solid #333; color: #fff; padding: 10px; border-radius: 8px; outline: none; }

.checkbox-group { padding-bottom: 10px; }
.switch-label { display: flex; align-items: center; gap: 10px; color: #aaa; font-size: 0.85rem; cursor: pointer; }

/* Таблица */
.cookie-table { width: 100%; border-collapse: collapse; margin-top: 10px; }
.cookie-table th { text-align: left; color: #444; font-size: 0.7rem; padding: 10px; border-bottom: 1px solid #333; }
.cookie-table td { padding: 12px 10px; border-bottom: 1px solid #222; font-size: 0.9rem; }

/* Статусы */
.status-indicator { width: 10px; height: 10px; border-radius: 50%; background: #444; }
.status-indicator.online { background: #4caf50; box-shadow: 0 0 8px #4caf50; }

.toggle-btn {
  background: #333; border: none; color: #777; padding: 4px 10px; border-radius: 6px;
  cursor: pointer; font-size: 0.75rem; transition: all 0.2s;
}
.toggle-btn.active { background: rgba(79, 172, 254, 0.15); color: #4facfe; }

/* Статистика */
.stats-col { font-family: monospace; }
.stat-success { color: #81c784; }
.stat-error { color: #ff8a80; }
.stat-divider { color: #444; margin: 0 4px; }

.save-btn { background: #4caf50; color: #fff; border: none; padding: 10px 20px; border-radius: 8px; cursor: pointer; font-weight: 600; }
.delete-btn { background: transparent; border: 1px solid #442222; color: #ff6b6b; padding: 4px 10px; border-radius: 6px; cursor: pointer; }
.delete-btn:hover { background: #442222; }

.refresh-btn { background: transparent; border: 1px solid #333; color: #888; padding: 4px 12px; border-radius: 6px; cursor: pointer; }
</style>