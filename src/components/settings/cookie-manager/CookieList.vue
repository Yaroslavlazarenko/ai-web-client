<script setup lang="ts">
import { ref, computed } from 'vue';
import type { CookieItem } from '../../../composables/useCookieManager';

import BaseButton from '../../ui/BaseButton.vue';
import BaseBadge from '../../ui/BaseBadge.vue';
import { Bot, Clock, KeyRound, CircleX, Check, RefreshCw, Trash2, ChevronUp, ChevronDown } from 'lucide-vue-next';

const props = defineProps<{
  cookies: CookieItem[];
  isLoading: boolean;
}>();

const emit = defineEmits<{
  (e: 'refresh'): void;
  (e: 'toggle', cookie: CookieItem): void;
  (e: 'delete', id: number): void;
}>();

// --- ЛОГИКА УДАЛЕНИЯ ---
const confirmingCookieId = ref<number | null>(null);
let cookieDeleteTimeout: ReturnType<typeof setTimeout> | null = null;

const handleDelete = (id: number) => {
  if (confirmingCookieId.value === id) {
    emit('delete', id);
    confirmingCookieId.value = null;
    if (cookieDeleteTimeout) clearTimeout(cookieDeleteTimeout);
  } else {
    confirmingCookieId.value = id;
    if (cookieDeleteTimeout) clearTimeout(cookieDeleteTimeout);
    cookieDeleteTimeout = setTimeout(() => confirmingCookieId.value = null, 3000);
  }
};

// --- ЛОГИКА СОРТИРОВКИ ---
const sortDirection = ref<'asc' | 'desc'>('asc');

const toggleSort = () => {
  sortDirection.value = sortDirection.value === 'asc' ? 'desc' : 'asc';
};

const sortedCookies = computed(() => {
  // Создаем копию массива, чтобы не мутировать исходный пропс
  return [...props.cookies].sort((a, b) => {
    // Используем localeCompare для корректной сортировки строк независимо от регистра
    const comparison = a.name.localeCompare(b.name);
    return sortDirection.value === 'asc' ? comparison : -comparison;
  });
});
</script>

<template>
  <div class="card list-card">
    <div class="card-header list-header">
      <h3>Managed Accounts ({{ cookies.length }})</h3>
      <BaseButton variant="secondary" size="sm" :disabled="isLoading" @click="emit('refresh')">
        <RefreshCw :size="16" :class="{ 'spinning': isLoading }" /> Refresh
      </BaseButton>
    </div>

    <div class="table-container">
      <table class="data-table">
        <thead>
        <tr>
          <th class="col-index">#</th>

          <!-- Сортируемый заголовок -->
          <th class="col-name sortable" @click="toggleSort" title="Sort by Email">
            <div class="th-content">
              Account Details
              <span class="sort-icon">
                <ChevronUp v-if="sortDirection === 'asc'" :size="14" />
                <ChevronDown v-else :size="14" />
              </span>
            </div>
          </th>

          <th class="col-activity">Activity</th>
          <th class="col-stats">Statistics</th>
          <th class="col-actions"></th>
        </tr>
        </thead>
        <tbody>
        <!-- Используем отсортированный массив -->
        <tr v-for="(cookie, index) in sortedCookies" :key="cookie.id">

          <td class="col-index" data-label="#">
            {{ index + 1 }}
          </td>

          <td class="col-name" data-label="Account Details">
            <div class="name-wrapper">
              <div class="status-dot" :class="{ 'online': cookie.is_connected }" :title="cookie.is_connected ? 'Connected' : 'Offline'"></div>
              <span class="account-name">{{ cookie.name }}</span>
            </div>
          </td>

          <td class="col-activity" data-label="Activity">
            <BaseButton
                :variant="cookie.is_active ? 'secondary' : 'ghost'"
                size="sm"
                class="status-toggle-btn"
                :class="{ 'is-active': cookie.is_active }"
                @click="emit('toggle', cookie)"
            >
              {{ cookie.is_active ? 'Enabled' : 'Disabled' }}
            </BaseButton>
          </td>

          <td class="col-stats" data-label="Statistics">
            <div class="stats-grid">
              <BaseBadge :variant="cookie.stats?.success ? 'success' : 'default'" size="md" title="Success (200 OK)">
                <template #icon><Check :size="16" /></template>
                {{ cookie.stats?.success || 0 }}
              </BaseBadge>
              <BaseBadge :variant="cookie.stats?.rate_limit ? 'warning' : 'default'" size="md" title="Rate Limit (429)">
                <template #icon><Clock :size="16" /></template>
                {{ cookie.stats?.rate_limit || 0 }}
              </BaseBadge>
              <BaseBadge :variant="cookie.stats?.gemini_error ? 'info' : 'default'" size="md" title="Gemini Error (500/503)">
                <template #icon><Bot :size="16" /></template>
                {{ cookie.stats?.gemini_error || 0 }}
              </BaseBadge>
              <BaseBadge :variant="cookie.stats?.auth_error ? 'error' : 'default'" size="md" title="Auth Error (401/403)">
                <template #icon><KeyRound :size="16" /></template>
                {{ cookie.stats?.auth_error || 0 }}
              </BaseBadge>
              <BaseBadge :variant="cookie.stats?.tech_error ? 'error' : 'default'" size="md" title="Internal Error">
                <template #icon><CircleX :size="16" /></template>
                {{ cookie.stats?.tech_error || 0 }}
              </BaseBadge>
            </div>
          </td>

          <td class="col-actions" data-label="">
            <BaseButton
                :variant="confirmingCookieId === cookie.id ? 'danger' : 'ghost'"
                size="sm"
                @click.prevent="handleDelete(cookie.id)"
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
</template>

<style scoped lang="scss">
@keyframes spin { to { transform: rotate(360deg); } }
.spinning { animation: spin 1s linear infinite; }

.card {
  background: #1e1e1e; border: 1px solid #2a2a2a; border-radius: 16px; padding: 24px; box-shadow: 0 8px 24px rgba(0, 0, 0, 0.2);
  @media (max-width: 768px) { padding: 16px; }
}

.list-header {
  display: flex; align-items: center; border-bottom: 1px solid #2a2a2a;
  justify-content: space-between; position: sticky; top: -40px; background: rgba(30, 30, 30, 0.95); backdrop-filter: blur(10px);
  z-index: 20; margin: -24px -24px 24px -24px; padding: 24px 24px 16px 24px; border-radius: 16px 16px 0 0;
  h3 { margin: 0; font-size: 1.1rem; font-weight: 600; color: #fff; }
  @media (max-width: 768px) { margin: -16px -16px 16px -16px; padding: 16px; }
}

.table-container { width: 100%; overflow-x: auto; }

.data-table {
  width: 100%;
  border-collapse: collapse;
  table-layout: fixed;

  th {
    text-align: left; color: #777; font-size: 0.75rem; text-transform: uppercase;
    padding: 0 16px 16px 16px; border-bottom: 1px solid #333; font-weight: 600;
  }

  /* СТИЛИ ДЛЯ СОРТИРОВКИ */
  th.sortable {
    cursor: pointer;
    transition: color 0.2s;
    user-select: none;

    .th-content {
      display: flex;
      align-items: center;
      gap: 6px;
    }

    .sort-icon {
      display: flex;
      color: #555;
      transition: color 0.2s, transform 0.2s;
    }

    &:hover {
      color: #fff;
      .sort-icon {
        color: var(--accent-color);
      }
    }
  }

  td { padding: 16px; border-bottom: 1px solid #252525; vertical-align: middle; }
  tr:last-child td { border-bottom: none; }

  .col-index { width: 45px; text-align: center; color: #666; font-family: 'Fira Code', monospace; }
  .col-name { width: 30%; }
  .col-activity { width: 120px; }
  .col-stats { width: auto; }
  .col-actions { width: 80px; text-align: right; }

  @media (max-width: 768px) {
    display: block; width: 100%; thead { display: none; } tbody { display: block; width: 100%; }
    tr { display: grid; grid-template-columns: 1fr 1fr; grid-template-areas: "name name" "activity stats" "actions actions"; background: #252525; border: 1px solid #333; border-radius: 12px; padding: 16px; margin-bottom: 16px; gap: 16px; }
    td { display: flex; flex-direction: column; align-items: flex-start; padding: 0; border: none; width: 100% !important; &[data-label]::before { content: attr(data-label); font-size: 0.65rem; color: #888; text-transform: uppercase; font-weight: 600; margin-bottom: 8px; } }

    .col-index { display: none !important; }
    .col-name { grid-area: name; border-bottom: 1px solid #333; padding-bottom: 16px !important; &::before { display: none; } }
    .col-activity { grid-area: activity; } .col-stats { grid-area: stats; }
    .col-actions { grid-area: actions; margin-top: 8px; align-items: stretch !important; &::before { display: none; } }
  }
}

.name-wrapper { display: flex; align-items: flex-start; gap: 12px; width: 100%; .status-dot { width: 10px; height: 10px; border-radius: 50%; background: #444; flex-shrink: 0; margin-top: 5px; transition: all 0.3s; &.online { background: #4caf50; box-shadow: 0 0 8px rgba(76, 175, 80, 0.4); } } .account-name { flex: 1; min-width: 0; color: #fff; font-weight: 500; font-size: 0.95rem; word-break: break-all; } }

.status-toggle-btn {
  width: 84px;
  &.is-active {
    color: var(--accent-color) !important;
    border-color: rgba(var(--accent-rgb), 0.3) !important;
    background: rgba(var(--accent-rgb), 0.1) !important;

    &:hover {
      background: rgba(var(--accent-rgb), 0.15) !important;
      border-color: rgba(var(--accent-rgb), 0.5) !important;
    }
  }
}

.stats-grid { display: flex; flex-wrap: wrap; gap: 8px; }
.empty-list { text-align: center; padding: 40px; color: #666; font-style: italic; font-size: 0.9rem; }
</style>