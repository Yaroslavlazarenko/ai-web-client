<!-- src/views/MetricsView.vue -->
<script setup lang="ts">
import { ref, onMounted, computed, watch } from 'vue';
import { useRouter, useRoute } from 'vue-router';
import { useAuthStore } from '../stores/auth';
import { useInfluxMetrics } from '../composables/useInfluxMetrics';
import { useCookieManager } from '../composables/useCookieManager';

import BaseButton from '../components/ui/BaseButton.vue';
import BaseBadge from '../components/ui/BaseBadge.vue';
import BaseDropdown from '../components/ui/BaseDropdown.vue';
import BaseModal from '../components/ui/BaseModal.vue';
import BaseSpinner from '../components/ui/BaseSpinner.vue';
import { ArrowLeft, Activity, AlertTriangle, RefreshCw, LockKeyhole, Clock, X, ArrowDown, ArrowUp, Eye, EyeOff } from 'lucide-vue-next';

const router = useRouter();
const route = useRoute();
const auth = useAuthStore();

const {
  metrics, isLoading, errorMsg, fetchMetrics,
  errorLogs, isLogsLoading, fetchErrorDetails
} = useInfluxMetrics();

// Загружаем список аккаунтов для сопоставления ID -> Email
const { accounts, fetchAccounts } = useCookieManager();

const selectedTimeRange = ref("interval '24 hours'");
const timeRanges = [
  { value: "interval '1 hour'", label: 'Last 1 Hour' },
  { value: "interval '24 hours'", label: 'Last 24 Hours' },
  { value: "interval '7 days'", label: 'Last 7 Days' },
];

const activeAccountFilter = computed(() => route.query.account as string | undefined);

const handleRefresh = () => {
  if (auth.apiKey) {
    fetchMetrics(selectedTimeRange.value, activeAccountFilter.value);
  }
};

watch(() => route.query.account, () => {
  handleRefresh();
});

const clearFilter = () => {
  router.replace({ name: 'metrics' });
};

// --- СКРЫТИЕ ПОЧТЫ И СОПОСТАВЛЕНИЕ ---
const isEmailVisible = ref(localStorage.getItem('gemini_email_visible') === 'true');
watch(isEmailVisible, (val) => localStorage.setItem('gemini_email_visible', String(val)));

const getAccountLabel = (id: string | number) => {
  const acc = accounts.value.find(a => String(a.id) === String(id));
  if (!acc) return `Account #${id}`;

  if (isEmailVisible.value) return acc.email;

  const parts = acc.email.split('@');
  if (parts.length === 2) {
    return `${parts[0][0]}••••••@${parts[1]}`;
  }
  return '••••••••••••';
};

// --- ЛОГИКА СОРТИРОВКИ ---
type SortKey = 'requests' | 'time';
type SortOrder = 'asc' | 'desc';

const sortKey = ref<SortKey>('time'); // По умолчанию сортируем по времени
const sortOrder = ref<SortOrder>('desc');

const toggleSort = (key: SortKey) => {
  if (sortKey.value === key) {
    sortOrder.value = sortOrder.value === 'asc' ? 'desc' : 'asc';
  } else {
    sortKey.value = key;
    sortOrder.value = 'desc';
  }
};

const sortedMetrics = computed(() => {
  return [...metrics.value].sort((a, b) => {
    if (sortKey.value === 'requests') {
      return sortOrder.value === 'asc' ? a.total - b.total : b.total - a.total;
    } else { // time
      const timeA = a.lastRequestTime ? new Date(a.lastRequestTime).getTime() : 0;
      const timeB = b.lastRequestTime ? new Date(b.lastRequestTime).getTime() : 0;
      return sortOrder.value === 'asc' ? timeA - timeB : timeB - timeA;
    }
  });
});

// --- ЛОГИКА МОДАЛКИ С ЛОГАМИ И ФИЛЬТРАЦИИ ---
const isLogModalOpen = ref(false);
const activeLogAccountId = ref('');
const activeErrorType = ref<string>('All'); // Выбранный тип ошибки

// Вычисляем уникальные типы ошибок для кнопок-фильтров
const uniqueErrorTypes = computed(() => {
  const types = new Set(errorLogs.value.map(log => log.errorType));
  return ['All', ...Array.from(types).sort()];
});

// Фильтруем логи на основе выбранной кнопки
const filteredErrorLogs = computed(() => {
  if (activeErrorType.value === 'All') return errorLogs.value;
  return errorLogs.value.filter(log => log.errorType === activeErrorType.value);
});

// Функция открытия модалки теперь принимает тип ошибки
const openErrorLogs = (accountId: string, clickedType?: string) => {
  activeLogAccountId.value = accountId;
  activeErrorType.value = clickedType || 'All'; // Сразу ставим нужный фильтр
  isLogModalOpen.value = true;
  fetchErrorDetails(accountId, selectedTimeRange.value);
};

const formatDate = (influxTimeString: string) => {
  if (!influxTimeString) return 'Unknown time';
  let safeString = influxTimeString;
  if (safeString.includes(' ') && !safeString.includes('T')) {
    safeString = safeString.replace(' ', 'T');
  }
  if (!safeString.endsWith('Z') && !safeString.match(/[+-]\d{2}:?\d{2}$/)) {
    safeString += 'Z';
  }
  const date = new Date(safeString);
  return date.toLocaleString(undefined, {
    month: 'short', day: 'numeric',
    hour: '2-digit', minute: '2-digit', second: '2-digit'
  });
};

onMounted(() => {
  if (auth.apiKey) {
    fetchAccounts(); // Загружаем список почт из БД
  }
  handleRefresh();
});
</script>

<template>
  <div class="page-layout">
    <header class="page-header">
      <div class="header-container">

        <!-- ОБЕРТКА HEADER-LEFT ДЛЯ ПРАВИЛЬНОГО ВЫРАВНИВАНИЯ -->
        <div class="header-left">
          <BaseButton variant="ghost" class="back-link" @click="router.push('/cookies')">
            <ArrowLeft :size="16" />
            <span>Back to Accounts</span>
          </BaseButton>

          <div class="title-section">
            <h1>Proxy Metrics</h1>
            <p class="subtitle">System Telemetry Dashboard</p>
          </div>
        </div>

      </div>
    </header>

    <main class="page-content">
      <div class="content-container">

        <template v-if="auth.apiKey">
          <div class="controls-row">
            <div class="time-filter">
              <BaseDropdown
                  v-model="selectedTimeRange"
                  :options="timeRanges"
                  @update:modelValue="handleRefresh"
              />
            </div>

            <Transition name="fade">
              <div v-if="activeAccountFilter" class="active-filter-badge">
                <span class="filter-label">Filtering by Account:</span>
                <span class="filter-value">{{ getAccountLabel(activeAccountFilter) }}</span>
                <button class="filter-clear-btn" @click="clearFilter" title="Clear filter">
                  <X :size="14" />
                </button>
              </div>
            </Transition>
          </div>

          <div v-if="errorMsg" class="error-banner">
            <AlertTriangle :size="18" />
            <span>{{ errorMsg }}</span>
          </div>

          <div class="card list-card">
            <div class="card-header">
              <div style="display: flex; align-items: center; gap: 0.75rem;">
                <h3 style="margin: 0;">Account Usage Metrics</h3>
                <button class="visibility-btn" @click="isEmailVisible = !isEmailVisible" title="Toggle email visibility">
                  <Eye v-if="!isEmailVisible" :size="16" />
                  <EyeOff v-else :size="16" />
                </button>
              </div>
              <BaseButton variant="secondary" size="sm" :disabled="isLoading" @click="handleRefresh">
                <RefreshCw :size="16" :class="{ 'spinning': isLoading }" /> Refresh
              </BaseButton>
            </div>

            <div class="table-container">
              <table class="data-table">
                <thead>
                <tr>
                  <th>Account</th>

                  <th class="sortable-th" @click="toggleSort('time')" title="Sort by Time">
                    <div class="th-content">
                      Last Request
                      <ArrowUp v-if="sortKey === 'time' && sortOrder === 'asc'" :size="14" class="sort-icon"/>
                      <ArrowDown v-else-if="sortKey === 'time' && sortOrder === 'desc'" :size="14" class="sort-icon"/>
                      <ArrowDown v-else :size="14" class="sort-icon inactive"/>
                    </div>
                  </th>

                  <th class="sortable-th" @click="toggleSort('requests')" title="Sort by Total Requests">
                    <div class="th-content">
                      Total Requests
                      <ArrowUp v-if="sortKey === 'requests' && sortOrder === 'asc'" :size="14" class="sort-icon"/>
                      <ArrowDown v-else-if="sortKey === 'requests' && sortOrder === 'desc'" :size="14" class="sort-icon"/>
                      <ArrowDown v-else :size="14" class="sort-icon inactive"/>
                    </div>
                  </th>

                  <th>Success Rate</th>
                  <th>Errors</th>
                  <th>Error Details</th>
                </tr>
                </thead>
                <tbody>

                <tr v-for="metric in sortedMetrics" :key="metric.accountId">
                  <!-- ПОЧТА С МАСКИРОВКОЙ -->
                  <td class="font-bold">{{ getAccountLabel(metric.accountId) }}</td>

                  <td>
                    <div class="time-cell" v-if="metric.lastRequestTime">
                      <Clock :size="14" class="text-dim" />
                      <span>{{ formatDate(metric.lastRequestTime) }}</span>
                    </div>
                    <span v-else class="text-dim">-</span>
                  </td>

                  <td class="font-mono">{{ metric.total }}</td>

                  <td>
                    <div class="success-rate">
                        <span class="rate-text" :class="{'text-green': metric.success > 0}">
                          {{ metric.total > 0 ? ((metric.success / metric.total) * 100).toFixed(1) : 0 }}%
                        </span>
                      <div class="mini-progress">
                        <div class="mini-fill" :style="{ width: `${metric.total > 0 ? (metric.success / metric.total) * 100 : 0}%` }"></div>
                      </div>
                    </div>
                  </td>
                  <td class="font-mono text-red">{{ metric.errors > 0 ? metric.errors : '-' }}</td>
                  <td>
                    <div class="badges-row">
                      <!-- ПЕРЕДАЕМ String(type) ПРИ КЛИКЕ -->
                      <div
                          v-for="(count, type) in metric.errorTypes"
                          :key="type"
                          class="clickable-badge-wrapper"
                          @click="openErrorLogs(metric.accountId, String(type))"
                          title="Click to view error history"
                      >
                        <BaseBadge variant="error" size="sm" class="hover-badge">
                          {{ type }}: {{ count }}
                        </BaseBadge>
                      </div>
                      <span v-if="Object.keys(metric.errorTypes).length === 0" class="text-dim">None</span>
                    </div>
                  </td>
                </tr>
                </tbody>
              </table>

              <div v-if="metrics.length === 0 && !isLoading" class="empty-list">
                <Activity :size="40" style="color: #444; margin-bottom: 0.625rem;" />
                <p v-if="activeAccountFilter">No telemetry data found for {{ getAccountLabel(activeAccountFilter) }} in this time range.</p>
                <p v-else>No telemetry data found for this time range.</p>
              </div>
            </div>
          </div>
        </template>

        <div v-else class="empty-state">
          <LockKeyhole class="empty-icon" :size="48" />
          <h2>Authentication Required</h2>
          <p>Please configure your API Key in the main chat settings to view metrics.</p>
          <BaseButton variant="primary" size="lg" @click="router.push('/')">Go to Chat</BaseButton>
        </div>

      </div>
    </main>

    <!-- МОДАЛЬНОЕ ОКНО ОШИБОК -->
    <BaseModal :is-open="isLogModalOpen" max-width="40.625rem" @close="isLogModalOpen = false">
      <template #header>
        <h3 style="margin: 0; color: #fff;">Error History ({{ getAccountLabel(activeLogAccountId) }})</h3>
      </template>

      <template #default>
        <div style="display: flex; flex-direction: column; gap: 1rem; max-height: 65vh;">

          <!-- ПАНЕЛЬ КНОПОК ДЛЯ ФИЛЬТРАЦИИ -->
          <div v-if="!isLogsLoading && errorLogs.length > 0" class="error-filters" style="display: flex; gap: 0.5rem; flex-wrap: wrap; padding-bottom: 0.5rem; border-bottom: 0.0625rem solid #333;">
            <BaseButton
                v-for="errType in uniqueErrorTypes"
                :key="errType"
                :variant="activeErrorType === errType ? 'primary' : 'secondary'"
                size="sm"
                @click="activeErrorType = errType"
            >
              {{ errType }}
              <span v-if="errType !== 'All'" style="opacity: 0.6; margin-left: 0.375rem; font-size: 0.9em;">
                ({{ errorLogs.filter(l => l.errorType === errType).length }})
              </span>
            </BaseButton>
          </div>

          <!-- СПИСОК ОШИБОК -->
          <div class="logs-scroll-area" style="overflow-y: auto; padding-right: 0.25rem;">
            <div v-if="isLogsLoading" class="logs-loading">
              <BaseSpinner size="md" color="var(--accent-color)" />
              <span>Fetching error timeline...</span>
            </div>

            <div v-else-if="errorLogs.length === 0" class="logs-empty">
              No detailed errors found for the selected time range.
            </div>

            <div v-else-if="filteredErrorLogs.length === 0" class="logs-empty">
              No errors of type "{{ activeErrorType }}" found.
            </div>

            <div v-else class="logs-timeline">
              <!-- ИСПОЛЬЗУЕМ filteredErrorLogs ВМЕСТО errorLogs -->
              <div v-for="(log, idx) in filteredErrorLogs" :key="idx" class="log-item">
                <div class="log-time">
                  <Clock :size="14" class="time-icon" />
                  <span>{{ formatDate(log.time) }}</span>
                </div>
                <div class="log-content">
                  <div class="log-header">
                    <BaseBadge variant="error" size="sm">{{ log.errorType }}</BaseBadge>
                    <span class="status-code">HTTP {{ log.statusCode }}</span>
                  </div>
                  <div v-if="log.errorMessage" class="log-message">
                    {{ log.errorMessage }}
                  </div>
                </div>
              </div>
            </div>
          </div>

        </div>
      </template>

      <template #footer>
        <BaseButton variant="secondary" @click="isLogModalOpen = false">Close</BaseButton>
      </template>
    </BaseModal>

  </div>
</template>

<style scoped lang="scss">
@keyframes spin { to { transform: rotate(360deg); } }
.spinning { animation: spin 1.5s linear infinite; }

.page-layout { display: flex; flex-direction: column; height: 100%; width: 100%; background-color: #121212; color: #fff; overflow: hidden; }

/* ИСПРАВЛЕННЫЕ СТИЛИ ЗАГОЛОВКА */
.page-header { background-color: #171717; border-bottom: 0.0625rem solid #2a2a2a; padding: 1rem 0; flex-shrink: 0; }

.header-container {
  max-width: 68.75rem; margin: 0 auto; padding: 0 2rem;
  display: flex; flex-direction: row; align-items: center; justify-content: flex-start; gap: 1.5rem;
  @media (max-width: 48rem) { flex-direction: column; align-items: flex-start; gap: 1rem; padding: 0 1.25rem; }
}

.header-left {
  display: flex; align-items: center; gap: 1.5rem;
  @media (max-width: 48rem) { flex-direction: column; align-items: flex-start; gap: 1rem; }
}

.back-link { color: #888; padding: 0.5rem 1rem 0.5rem 0.75rem; border-radius: 0.5rem; white-space: nowrap; &:hover { color: #fff; background: rgba(255, 255, 255, 0.1); } }

.title-section {
  display: flex; align-items: center; gap: 1rem; flex-wrap: wrap;
  @media (max-width: 48rem) { flex-direction: column; align-items: flex-start; gap: 0.375rem; }
  h1 { margin: 0; font-size: 1.25rem; font-weight: 700; color: #fff; white-space: nowrap; }
  .subtitle {
    margin: 0; color: #666; font-size: 0.85rem; border-left: 0.0625rem solid #333; padding-left: 1rem;
    @media (max-width: 48rem) { border-left: none; padding-left: 0; }
  }
}

.page-content { flex: 1; overflow-y: auto; padding: 2rem 0; }
.content-container { max-width: 68.75rem; margin: 0 auto; padding: 0 2rem; display: flex; flex-direction: column; gap: 1.5rem; }

.controls-row { display: flex; align-items: center; .time-filter { width: 15.625rem; } }

.active-filter-badge {
  display: flex; align-items: center; background: rgba(var(--accent-rgb), 0.1); border: 0.0625rem solid rgba(var(--accent-rgb), 0.3); padding: 0.375rem 0.75rem; border-radius: 0.5rem; gap: 0.5rem; margin-left: 1rem;
  .filter-label { font-size: 0.75rem; color: #aaa; text-transform: uppercase; font-weight: 600; }
  .filter-value { font-size: 0.85rem; color: var(--accent-color); font-weight: 700; font-family: 'Fira Code', monospace; }
  .filter-clear-btn { display: flex; align-items: center; justify-content: center; background: rgba(255, 107, 107, 0.1); color: #ff6b6b; border: none; border-radius: var(--radius-sm); padding: 0.25rem; margin-left: 0.25rem; cursor: pointer; transition: all var(--transition-normal); &:hover { background: rgba(255, 107, 107, 0.3); color: #fff; } }
}
.fade-enter-active, .fade-leave-active { transition: opacity var(--transition-normal); } .fade-enter-from, .fade-leave-to { opacity: 0; }

.card { background: #1e1e1e; border: 0.0625rem solid #2a2a2a; border-radius: 1rem; padding: 1.5rem; box-shadow: 0 0.5rem 1.5rem rgba(0,0,0,0.2); }
.error-banner { background: rgba(255, 107, 107, 0.1); color: #ff6b6b; padding: 0.875rem 1.25rem; border-radius: var(--radius-xl); border: 0.0625rem solid rgba(255, 107, 107, 0.2); display: flex; align-items: center; gap: 0.75rem; }

.card-header { display: flex; justify-content: space-between; align-items: center; border-bottom: 0.0625rem solid #2a2a2a; padding-bottom: 1rem; margin-bottom: 1rem; h3 { margin: 0; color: #fff; } }

/* КНОПКА СКРЫТИЯ ПОЧТЫ */
.visibility-btn {
  background: none; border: none; padding: 0.25rem; cursor: pointer; color: #888;
  display: flex; align-items: center; justify-content: center; border-radius: var(--radius-sm); transition: all var(--transition-normal);
  &:hover { color: #fff; background: rgba(255, 255, 255, 0.1); }
}

.table-container { overflow-x: auto; }
.data-table {
  width: 100%; border-collapse: collapse;
  th { text-align: left; padding: 0.75rem 1rem; color: #777; font-size: 0.75rem; text-transform: uppercase; border-bottom: 0.0625rem solid #333; }
  td { padding: 1rem; border-bottom: 0.0625rem solid #252525; }
  tr:hover td { background: rgba(255,255,255,0.02); }
}

/* СТИЛИ ДЛЯ СОРТИРОВКИ */
.sortable-th {
  cursor: pointer; user-select: none; transition: background var(--transition-normal), color 0.2s; border-radius: var(--radius-md) 0.375rem 0 0;
  &:hover { background: rgba(255, 255, 255, 0.05); color: #ccc; .sort-icon.inactive { opacity: 0.5; } }
  .th-content { display: flex; align-items: center; gap: 0.375rem; }
  .sort-icon { color: var(--accent-color); &.inactive { color: #555; opacity: 0; transition: opacity var(--transition-normal); } }
}

/* СТИЛЬ ВРЕМЕНИ В ЯЧЕЙКЕ */
.time-cell { display: flex; align-items: center; gap: 0.5rem; font-family: 'Fira Code', monospace; font-size: 0.85rem; color: #ccc; }

.font-bold { font-weight: bold; color: #ececec; }
.font-mono { font-family: 'Fira Code', monospace; font-size: 0.9rem; }
.text-red { color: #ff6b6b; }
.text-green { color: #4caf50; }
.text-dim { color: #666; }

.success-rate {
  display: flex; flex-direction: column; gap: 0.375rem; width: 7.5rem;
  .rate-text { font-size: 0.85rem; font-weight: 600; color: #888; }
  .mini-progress { height: 0.25rem; background: #333; border-radius: 0.125rem; overflow: hidden; }
  .mini-fill { height: 100%; background: #4caf50; transition: width 0.3s ease; }
}

.badges-row { display: flex; flex-wrap: wrap; gap: 0.375rem; }
.clickable-badge-wrapper {
  cursor: pointer;
  .hover-badge { transition: all var(--transition-normal) ease; &:hover { background: rgba(255, 107, 107, 0.25); border-color: rgba(255, 107, 107, 0.6); transform: translateY(-0.0625rem); } }
}

.empty-state { display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; padding: 5rem 1.25rem; background: #1a1a1a; border-radius: 1.25rem; border: 0.0625rem dashed #333; .empty-icon { color: #444; margin-bottom: 1.25rem; } h2 { margin: 0 0 0.625rem; color: #fff; } p { color: #666; max-width: 20rem; margin-bottom: 1.5rem; } }
.empty-list { text-align: center; padding: 3.75rem 1.25rem; color: #666; display: flex; flex-direction: column; align-items: center; }

/* СКРОЛЛ ДЛЯ ИСТОРИИ ОШИБОК */
.logs-scroll-area { max-height: 60vh; overflow-y: auto; padding-right: 0.5rem; margin-right: -0.5rem; &::-webkit-scrollbar { width: 0.375rem; } &::-webkit-scrollbar-thumb { background: #444; border-radius: var(--radius-lg); &:hover { background: #666; } } }
.logs-loading { display: flex; flex-direction: column; align-items: center; gap: 0.75rem; padding: 2.5rem; color: #888; }
.logs-empty { text-align: center; padding: 1.875rem; color: #666; font-style: italic; }

.logs-timeline {
  display: flex; flex-direction: column; gap: 1rem; padding: 0.625rem 0;
  .log-item { background: rgba(255, 255, 255, 0.03); border-left: 0.1875rem solid #ff6b6b; border-radius: var(--radius-sm) 0.5rem 0.5rem 0.25rem; padding: 0.75rem 1rem; display: flex; flex-direction: column; gap: 0.5rem; }
  .log-time { display: flex; align-items: center; gap: 0.375rem; font-size: 0.8rem; color: #888; font-family: 'Fira Code', monospace; .time-icon { color: #666; } }
  .log-content { display: flex; flex-direction: column; gap: 0.5rem; }
  .log-header { display: flex; align-items: center; gap: 0.75rem; .status-code { font-size: 0.8rem; font-weight: 600; color: #ffc107; background: rgba(255, 193, 7, 0.1); padding: 0.125rem 0.375rem; border-radius: var(--radius-sm); font-family: 'Fira Code', monospace; } }
  .log-message { font-size: 0.85rem; color: #ccc; background: #171717; padding: 0.5rem 0.75rem; border-radius: var(--radius-md); border: 0.0625rem solid #333; font-family: 'Fira Code', monospace; white-space: pre-wrap; word-break: break-all; }
}
</style>