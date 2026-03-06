<!-- src/components/shared/CookieManager.vue -->
<script setup lang="ts">
import { ref, watch } from 'vue';
import { useAuthStore } from '../../stores/auth';

// --- БАЗОВЫЕ КОМПОНЕНТЫ ---
import BaseInput from '../ui/BaseInput.vue';
import BaseCheckbox from '../ui/BaseCheckbox.vue';
import BaseButton from '../ui/BaseButton.vue';
import BaseBadge from '../ui/BaseBadge.vue';

// --- ИКОНКИ ---
import {
  Plus, Bot, Clock, KeyRound, CircleX, Check, RefreshCw, Trash2
} from 'lucide-vue-next';

const API_BASE = import.meta.env.VITE_PROXY_API_BASE_URL;

interface WorkerStats {
  success: number;
  tech_error: number;
  rate_limit: number;
  auth_error: number;
  gemini_error: number;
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
  if (!API_BASE || !auth.apiKey) return;
  isLoading.value = true;
  errorMsg.value = '';

  try {
    const res = await fetch(`${API_BASE}/cookies/`, { method: 'GET', headers: getHeaders() });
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
    const payload =[{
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
    cookieDeleteTimeout = setTimeout(() => confirmingCookieId.value = null, 3000);
  }
}

watch(() => auth.apiKey, (val) => val ? fetchCookies() : cookies.value =[], { immediate: true });
</script>

<template>
  <div class="manager-container">
    <div v-if="errorMsg" class="error-banner">{{ errorMsg }}</div>

    <!-- ФОРМА ДОБАВЛЕНИЯ -->
    <div class="card form-card">
      <div class="card-header">
        <div class="icon-plus"><Plus :size="20" stroke-width="3" /></div>
        <h3>Add Proxy Account</h3>
      </div>

      <div class="form-grid">
        <BaseInput v-model="formName" label="Account Name" placeholder="e.g. account@gmail.com" />
        <BaseInput v-model="formPapisid" type="password" label="PAPISID" placeholder="Secure-1PAPISID" />
        <BaseInput v-model="formPsid" type="password" label="PSID" placeholder="Secure-1PSID" />

        <div class="input-group align-bottom pb-2">
          <BaseCheckbox v-model="formIsActive" label="Enabled by default" />
        </div>

        <div class="input-group align-bottom">
          <BaseButton
              variant="primary"
              size="lg"
              :loading="isSubmitting"
              :disabled="!formName || !formPapisid || !formPsid"
              @click="addCookie"
              style="width: 100%;"
          >
            Add Account
          </BaseButton>
        </div>
      </div>
    </div>

    <!-- СПИСОК АККАУНТОВ -->
    <div class="card list-card">
      <div class="card-header list-header">
        <h3>Managed Accounts ({{ cookies.length }})</h3>
        <BaseButton variant="secondary" size="sm" :disabled="isLoading" @click="fetchCookies">
          <RefreshCw :size="16" :class="{ 'spinning': isLoading }" /> Refresh
        </BaseButton>
      </div>

      <div class="table-container">
        <table class="data-table">
          <thead>
          <tr>
            <th class="col-name">Account Details</th>
            <th class="col-activity">Activity</th>
            <th class="col-stats">Statistics</th>
            <th class="col-actions">Actions</th>
          </tr>
          </thead>
          <tbody>
          <tr v-for="cookie in cookies" :key="cookie.id">

            <td class="col-name" data-label="Account Details">
              <div class="name-wrapper">
                <div class="status-dot" :class="{ 'online': cookie.is_connected }" :title="cookie.is_connected ? 'Connected' : 'Offline'"></div>
                <span class="account-name">{{ cookie.name }}</span>
              </div>
            </td>

            <td class="col-activity" data-label="Activity">
              <BaseButton
                  :variant="cookie.is_active ? 'accent' : 'secondary'"
                  size="sm"
                  @click="toggleActive(cookie)"
              >
                {{ cookie.is_active ? 'Enabled' : 'Disabled' }}
              </BaseButton>
            </td>

            <td class="col-stats" data-label="Statistics">
              <div class="stats-grid">
                <BaseBadge :variant="cookie.stats?.success ? 'success' : 'default'" size="sm" title="Success (200 OK)">
                  <template #icon><Check :size="14" /></template>
                  {{ cookie.stats?.success || 0 }}
                </BaseBadge>

                <BaseBadge :variant="cookie.stats?.rate_limit ? 'warning' : 'default'" size="sm" title="Rate Limit (429)">
                  <template #icon><Clock :size="14" /></template>
                  {{ cookie.stats?.rate_limit || 0 }}
                </BaseBadge>

                <BaseBadge :variant="cookie.stats?.gemini_error ? 'info' : 'default'" size="sm" title="Gemini Error (500/503)">
                  <template #icon><Bot :size="14" /></template>
                  {{ cookie.stats?.gemini_error || 0 }}
                </BaseBadge>

                <BaseBadge :variant="cookie.stats?.auth_error ? 'error' : 'default'" size="sm" title="Auth Error (401/403)">
                  <template #icon><KeyRound :size="14" /></template>
                  {{ cookie.stats?.auth_error || 0 }}
                </BaseBadge>

                <BaseBadge :variant="cookie.stats?.tech_error ? 'error' : 'default'" size="sm" title="Internal Error">
                  <template #icon><CircleX :size="14" /></template>
                  {{ cookie.stats?.tech_error || 0 }}
                </BaseBadge>
              </div>
            </td>

            <td class="col-actions" data-label="">
              <BaseButton
                  :variant="confirmingCookieId === cookie.id ? 'danger' : 'ghost'"
                  size="sm"
                  @click.prevent="deleteCookie(cookie.id)"
                  :style="confirmingCookieId === cookie.id ? 'font-weight: bold;' : ''"
              >
                <Trash2 v-if="confirmingCookieId !== cookie.id" :size="16" />
                <span v-else>Sure?</span>
              </BaseButton>
            </td>

          </tr>
          </tbody>
        </table>

        <div v-if="cookies.length === 0 && !isLoading" class="empty-list">
          No proxy accounts added yet.
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
@keyframes spin {
  to { transform: rotate(360deg); }
}

.spinning {
  animation: spin 1s linear infinite;
}

/* --- ОБЩАЯ СТРУКТУРА --- */
.manager-container {
  display: flex;
  flex-direction: column;
  gap: 24px;
  width: 100%;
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

.card {
  background: #1e1e1e;
  border: 1px solid #2a2a2a;
  border-radius: 16px;
  padding: 24px;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.2);

  @media (max-width: 768px) { padding: 16px; }
}

.card-header {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 24px;
  padding-bottom: 16px;
  border-bottom: 1px solid #2a2a2a;

  h3 { margin: 0; font-size: 1.1rem; font-weight: 600; color: #fff; }

  .icon-plus {
    color: var(--accent-color);
    background: rgba(var(--accent-rgb), 0.1);
    padding: 6px;
    border-radius: 8px;
    display: flex;
  }
}

.form-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 20px;

  @media (max-width: 768px) {
    grid-template-columns: 1fr;
    gap: 16px;
  }
}

.input-group {
  display: flex;
  flex-direction: column;
  gap: 8px;

  &.align-bottom { justify-content: flex-end; }
}
.pb-2 { padding-bottom: 8px; }

/* --- СПИСОК АККАУНТОВ --- */
.list-header {
  justify-content: space-between;
  position: sticky;
  top: -40px;
  background: rgba(30, 30, 30, 0.95);
  backdrop-filter: blur(10px);
  z-index: 20;
  margin: -24px -24px 24px -24px;
  padding: 24px 24px 16px 24px;
  border-radius: 16px 16px 0 0;

  @media (max-width: 768px) {
    margin: -16px -16px 16px -16px; padding: 16px;
  }
}

.table-container {
  width: 100%;
  overflow-x: auto;
}

.data-table {
  width: 100%;
  border-collapse: collapse;

  th {
    text-align: left; color: #777; font-size: 0.75rem; text-transform: uppercase;
    padding: 0 16px 16px 16px; border-bottom: 1px solid #333; font-weight: 600;
  }

  td { padding: 16px; border-bottom: 1px solid #252525; vertical-align: middle; }
  tr:last-child td { border-bottom: none; }

  .col-name { width: 35%; }
  .col-activity { width: 15%; }
  .col-stats { width: 35%; }
  .col-actions { width: 15%; text-align: right; }

  @media (max-width: 768px) {
    display: block; width: 100%;
    thead { display: none; }
    tbody { display: block; width: 100%; }

    tr {
      display: grid;
      grid-template-columns: 1fr 1fr;
      grid-template-areas: "name name" "activity stats" "actions actions";
      background: #252525; border: 1px solid #333; border-radius: 12px;
      padding: 16px; margin-bottom: 16px; gap: 16px;
    }

    td {
      display: flex; flex-direction: column; align-items: flex-start;
      padding: 0; border: none; width: 100% !important;

      &[data-label]::before {
        content: attr(data-label); font-size: 0.65rem; color: #888;
        text-transform: uppercase; font-weight: 600; margin-bottom: 8px;
      }
    }

    .col-name { grid-area: name; border-bottom: 1px solid #333; padding-bottom: 16px !important; &::before { display: none; } }
    .col-activity { grid-area: activity; }
    .col-stats { grid-area: stats; }
    .col-actions { grid-area: actions; margin-top: 8px; align-items: stretch !important; &::before { display: none; } }
  }
}

.name-wrapper {
  display: flex; align-items: flex-start; gap: 12px; width: 100%;

  .status-dot {
    width: 10px; height: 10px; border-radius: 50%; background: #444;
    flex-shrink: 0; margin-top: 5px; transition: all 0.3s;
    &.online { background: #4caf50; box-shadow: 0 0 8px rgba(76, 175, 80, 0.4); }
  }

  .account-name { flex: 1; min-width: 0; color: #fff; font-weight: 500; font-size: 0.95rem; word-break: break-all; }
}

.stats-grid { display: flex; flex-wrap: wrap; gap: 6px; }
.empty-list { text-align: center; padding: 40px; color: #666; font-style: italic; font-size: 0.9rem; }
</style>