<!-- src/components/settings/cookie-manager/CookieList.vue -->
<script setup lang="ts">
import { ref } from 'vue';
import type { CookieItem } from '../../../composables/useCookieManager';

import BaseButton from '../../ui/BaseButton.vue';
import BaseBadge from '../../ui/BaseBadge.vue';
import { Bot, Clock, KeyRound, CircleX, Check, RefreshCw, Trash2 } from 'lucide-vue-next';

defineProps<{
  cookies: CookieItem[];
  isLoading: boolean;
}>();

const emit = defineEmits<{
  (e: 'refresh'): void;
  (e: 'toggle', cookie: CookieItem): void;
  (e: 'delete', id: number): void;
}>();

// Локальное состояние для кнопки удаления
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
            <BaseButton :variant="cookie.is_active ? 'accent' : 'secondary'" size="sm" @click="emit('toggle', cookie)">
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
  width: 100%; border-collapse: collapse;
  th { text-align: left; color: #777; font-size: 0.75rem; text-transform: uppercase; padding: 0 16px 16px 16px; border-bottom: 1px solid #333; font-weight: 600; }
  td { padding: 16px; border-bottom: 1px solid #252525; vertical-align: middle; }
  tr:last-child td { border-bottom: none; }
  .col-name { width: 35%; } .col-activity { width: 15%; } .col-stats { width: 35%; } .col-actions { width: 15%; text-align: right; }

  @media (max-width: 768px) {
    display: block; width: 100%; thead { display: none; } tbody { display: block; width: 100%; }
    tr { display: grid; grid-template-columns: 1fr 1fr; grid-template-areas: "name name" "activity stats" "actions actions"; background: #252525; border: 1px solid #333; border-radius: 12px; padding: 16px; margin-bottom: 16px; gap: 16px; }
    td { display: flex; flex-direction: column; align-items: flex-start; padding: 0; border: none; width: 100% !important; &[data-label]::before { content: attr(data-label); font-size: 0.65rem; color: #888; text-transform: uppercase; font-weight: 600; margin-bottom: 8px; } }
    .col-name { grid-area: name; border-bottom: 1px solid #333; padding-bottom: 16px !important; &::before { display: none; } }
    .col-activity { grid-area: activity; } .col-stats { grid-area: stats; }
    .col-actions { grid-area: actions; margin-top: 8px; align-items: stretch !important; &::before { display: none; } }
  }
}

.name-wrapper { display: flex; align-items: flex-start; gap: 12px; width: 100%; .status-dot { width: 10px; height: 10px; border-radius: 50%; background: #444; flex-shrink: 0; margin-top: 5px; transition: all 0.3s; &.online { background: #4caf50; box-shadow: 0 0 8px rgba(76, 175, 80, 0.4); } } .account-name { flex: 1; min-width: 0; color: #fff; font-weight: 500; font-size: 0.95rem; word-break: break-all; } }
.stats-grid { display: flex; flex-wrap: wrap; gap: 6px; }
.empty-list { text-align: center; padding: 40px; color: #666; font-style: italic; font-size: 0.9rem; }
</style>