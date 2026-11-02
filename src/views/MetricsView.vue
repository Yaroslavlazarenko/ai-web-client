<!-- src/views/MetricsView.vue -->
<script setup lang="ts">
// DEPRECATED / CANDIDATE FOR REMOVAL: Hidden from sidebar; may be removed in future cleanups.
// MetricsView — the /metrics route: a proxy health & telemetry dashboard backed by
// useInfluxMetrics. Offers time-range and status/error-type filters, a
// success-vs-error line chart, a sortable per-account table with email masking, and a
// per-account error-log modal.
import { ref, onMounted, computed, watch } from 'vue';
import { useRouter, useRoute } from 'vue-router';
import { useAuthStore } from '../stores/auth';
import { useUIStore } from '../stores/ui';
import { useInfluxMetrics } from '../composables/useInfluxMetrics';
import { useCookieManager, BuildStatus } from '../composables/useCookieManager';
import BaseDropdownWithCustomContent from '../components/ui/BaseDropdownWithCustomContent.vue';
import BaseRadio from '../components/ui/BaseRadio.vue';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
  Filler
} from 'chart.js';
import { Line } from 'vue-chartjs';

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
  Filler
);

import BaseButton from '../components/ui/BaseButton.vue';
import BaseBadge from '../components/ui/BaseBadge.vue';
import BaseDropdown from '../components/ui/BaseDropdown.vue';
import BaseModal from '../components/ui/BaseModal.vue';
import BaseSpinner from '../components/ui/BaseSpinner.vue';
import { ArrowLeft, Activity, AlertTriangle, RefreshCw, LockKeyhole, Clock, X, ArrowDown, ArrowUp, Eye, EyeOff } from 'lucide-vue-next';

const router = useRouter();
const route = useRoute();
const auth = useAuthStore();
const ui = useUIStore();

const {
  metrics, isLoading, errorMsg, fetchMetrics,
  errorLogs, isLogsLoading, fetchErrorDetails,
  timeSeries, isTimeSeriesLoading, fetchTimeSeries
} = useInfluxMetrics();

// Load the list of accounts for mapping ID -> Email
const { accounts, fetchAccounts } = useCookieManager();

const selectedTimeRange = ref("interval '1 hour'");
const timeRanges = [
  { value: "interval '1 hour'", label: 'Last 1 Hour' },
  { value: "interval '24 hours'", label: 'Last 24 Hours' },
  { value: "interval '7 days'", label: 'Last 7 Days' },
  { value: "reset", label: 'Since Limit Reset' },
];

const activeAccountFilter = computed(() => route.query.account as string | undefined);

const handleRefresh = () => {
  if (auth.apiKey) {
    fetchMetrics(selectedTimeRange.value, activeAccountFilter.value);
    fetchTimeSeries(selectedTimeRange.value, activeAccountFilter.value);
  }
};

const chartData = computed(() => {
  const labels = timeSeries.value.map(pt => {
    const d = new Date(pt.time);
    if (selectedTimeRange.value.includes('1 hour')) {
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }
    return d.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  });

  return {
    labels,
    datasets: [
      {
        label: 'Success',
        data: timeSeries.value.map(pt => pt.successCount),
        borderColor: '#4ade80',
        backgroundColor: 'rgba(74, 222, 128, 0.1)',
        tension: 0.3,
        fill: true,
        pointRadius: 2
      },
      {
        label: 'Errors',
        data: timeSeries.value.map(pt => pt.errorCount),
        borderColor: '#f87171',
        backgroundColor: 'rgba(248, 113, 113, 0.1)',
        tension: 0.3,
        fill: true,
        pointRadius: 2
      }
    ]
  };
});

const chartOptions = computed(() => {
  const isDark = ui.isDark;
  
  const textColor = isDark ? '#e2e8f0' : '#334155';
  const textMuted = isDark ? '#94a3b8' : '#64748b';
  const gridColor = isDark ? '#334155' : '#e2e8f0';
  const tooltipBg = isDark ? '#1e293b' : '#ffffff';

  return {
    responsive: true,
    maintainAspectRatio: false,
    interaction: {
      mode: 'index',
      intersect: false,
    },
    plugins: {
      legend: {
        labels: { color: textColor }
      },
      tooltip: {
        backgroundColor: tooltipBg,
        titleColor: textColor,
        bodyColor: textMuted,
        borderColor: gridColor,
        borderWidth: 1,
        callbacks: {
          afterLabel: function(context: any) {
            if (context.dataset.label === 'Errors') {
              const pt = timeSeries.value[context.dataIndex];
              if (pt && pt.errorCount > 0 && Object.keys(pt.errorTypes).length > 0) {
                const lines = [];
                for (const [type, count] of Object.entries(pt.errorTypes)) {
                  lines.push(`  ${type}: ${count}`);
                }
                return lines;
              }
            }
            return null;
          }
        }
      }
    },
    scales: {
      x: {
        grid: { color: gridColor, drawBorder: false },
        ticks: { color: textMuted }
      },
      y: {
        grid: { color: gridColor, drawBorder: false },
        ticks: { color: textMuted, precision: 0 },
        beginAtZero: true
      }
    }
  };
});

watch(() => route.query.account, () => {
  handleRefresh();
});

const clearFilter = () => {
  router.replace({ name: 'metrics' });
};

// --- EMAIL HIDING AND MAPPING ---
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

// --- SORTING AND ERROR-FILTERING LOGIC ---
type SortKey = 'requests' | 'time';
type SortOrder = 'asc' | 'desc';

const sortKey = ref<SortKey>('time'); // Sort by time by default
const sortOrder = ref<SortOrder>('desc');

const toggleSort = (key: SortKey) => {
  if (sortKey.value === key) {
    sortOrder.value = sortOrder.value === 'asc' ? 'desc' : 'asc';
  } else {
    sortKey.value = key;
    sortOrder.value = 'desc';
  }
};

const buildStatusFilter = ref<'all' | 'ready' | 'not_ready'>('all');
const totalErrorsFilter = ref<'all' | 'last_ok' | 'without_success' | 'with_success'>('all');
const authFilter = ref<'any' | 'last' | 'with' | 'without'>('any');
const geminiFilter = ref<'any' | 'last' | 'with' | 'without'>('any');
const rateFilter = ref<'any' | 'last' | 'with' | 'without'>('any');
const lambdaFilter = ref<'any' | 'last' | 'with' | 'without'>('any');

const isAuthError = (t: string) => t.toLowerCase().includes('auth');
const isGeminiError = (t: string) => t.toLowerCase().includes('gemini');
const isRateError = (t: string) => t.includes('429') || t.toLowerCase().includes('rate') || t.toLowerCase().includes('quota');
const isLambdaError = (t: string) => t.toLowerCase().includes('lambda');

const sortedMetrics = computed(() => {
  let result = metrics.value;
  
  // 1. Build Status
  if (buildStatusFilter.value !== 'all') {
    result = result.filter(m => {
      const acc = accounts.value.find(a => String(a.id) === String(m.accountId));
      const isReady = acc && acc.buildStatus === BuildStatus.Ready;
      return buildStatusFilter.value === 'ready' ? isReady : !isReady;
    });
  }

  if (totalErrorsFilter.value === 'without_success') {
    result = result.filter(m => m.success === 0);
  } else if (totalErrorsFilter.value === 'with_success') {
    result = result.filter(m => m.success > 0);
  }

  // Combine all 'last' states into a single OR filter if ANY of them are active
  const isLastOk = totalErrorsFilter.value === 'last_ok';
  const isLastAuth = authFilter.value === 'last';
  const isLastGemini = geminiFilter.value === 'last';
  const isLastRate = rateFilter.value === 'last';
  const isLastLambda = lambdaFilter.value === 'last';
  
  if (isLastOk || isLastAuth || isLastGemini || isLastRate || isLastLambda) {
    result = result.filter(m => {
      const isOk = !m.lastErrorType;
      
      if (isLastOk && isOk) return true;
      if (!isOk) {
        if (isLastAuth && isAuthError(m.lastErrorType)) return true;
        if (isLastGemini && isGeminiError(m.lastErrorType)) return true;
        if (isLastRate && isRateError(m.lastErrorType)) return true;
        if (isLastLambda && isLambdaError(m.lastErrorType)) return true;
      }
      
      return false;
    });
  }

  // Handle 'with' / 'without' filters using AND logic
  if (authFilter.value === 'with') {
    result = result.filter(m => Object.keys(m.errorTypes).some(isAuthError));
  } else if (authFilter.value === 'without') {
    result = result.filter(m => !Object.keys(m.errorTypes).some(isAuthError));
  }

  if (geminiFilter.value === 'with') {
    result = result.filter(m => Object.keys(m.errorTypes).some(isGeminiError));
  } else if (geminiFilter.value === 'without') {
    result = result.filter(m => !Object.keys(m.errorTypes).some(isGeminiError));
  }

  if (rateFilter.value === 'with') {
    result = result.filter(m => Object.keys(m.errorTypes).some(isRateError));
  } else if (rateFilter.value === 'without') {
    result = result.filter(m => !Object.keys(m.errorTypes).some(isRateError));
  }

  if (lambdaFilter.value === 'with') {
    result = result.filter(m => Object.keys(m.errorTypes).some(isLambdaError));
  } else if (lambdaFilter.value === 'without') {
    result = result.filter(m => !Object.keys(m.errorTypes).some(isLambdaError));
  }

  return [...result].sort((a, b) => {
    if (sortKey.value === 'requests') {
      return sortOrder.value === 'asc' ? a.total - b.total : b.total - a.total;
    } else { // time
      const timeA = a.lastRequestTime ? new Date(a.lastRequestTime).getTime() : 0;
      const timeB = b.lastRequestTime ? new Date(b.lastRequestTime).getTime() : 0;
      return sortOrder.value === 'asc' ? timeA - timeB : timeB - timeA;
    }
  });
});

// --- LOGS MODAL AND FILTERING LOGIC ---
const isLogModalOpen = ref(false);
const activeLogAccountId = ref('');
const activeErrorType = ref<string>('All'); // Selected error type

// Compute unique error types for the filter buttons
const uniqueErrorTypes = computed(() => {
  const types = new Set(errorLogs.value.map(log => log.errorType));
  return ['All', ...Array.from(types).sort()];
});

// Filter the logs based on the selected button
const filteredErrorLogs = computed(() => {
  if (activeErrorType.value === 'All') return errorLogs.value;
  return errorLogs.value.filter(log => log.errorType === activeErrorType.value);
});

// The modal open function now accepts an error type
const openErrorLogs = (accountId: string, clickedType?: string) => {
  activeLogAccountId.value = accountId;
  activeErrorType.value = clickedType || 'All'; // Set the desired filter right away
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
    fetchAccounts(); // Load the list of emails from the DB
  }
  handleRefresh();
});
</script>

<template>
  <div class="page-layout">
    <header class="page-header">
      <div class="header-container">

        <!-- HEADER-LEFT WRAPPER FOR PROPER ALIGNMENT -->
        <div class="header-left">
          <BaseButton variant="ghost" class="back-link" @click="router.push('/')">
            <ArrowLeft :size="16" />
            <span>Back to Chat</span>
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

            <div class="filters-group" style="display: flex; gap: 0.5rem; margin-left: 1rem; flex-wrap: wrap;">
              <div class="advanced-filter" style="width: 14rem;">
                <BaseDropdownWithCustomContent label="Filter Accounts">
                  
                  <div class="filter-section">
                    <span class="filter-title">Build Status</span>
                    <div class="filter-options">
                      <BaseRadio v-model="buildStatusFilter" value="all" label="All Statuses" name="build_status" />
                      <BaseRadio v-model="buildStatusFilter" value="ready" label="Ready (Built)" name="build_status" />
                      <BaseRadio v-model="buildStatusFilter" value="not_ready" label="Not Ready" name="build_status" />
                    </div>
                  </div>

                  <div class="filter-section">
                    <span class="filter-title">General Errors</span>
                    <div class="filter-options">
                      <BaseRadio v-model="totalErrorsFilter" value="all" label="Show All" name="total_errors" />
                      <BaseRadio v-model="totalErrorsFilter" value="last_ok" label="Last is OK" name="total_errors" />
                      <BaseRadio v-model="totalErrorsFilter" value="with_success" label="With Success" name="total_errors" />
                      <BaseRadio v-model="totalErrorsFilter" value="without_success" label="Without Success" name="total_errors" />
                    </div>
                  </div>

                  <div class="filter-section">
                    <span class="filter-title">Auth Errors</span>
                    <div class="filter-options">
                      <BaseRadio v-model="authFilter" value="any" label="Any" name="auth_error" />
                      <BaseRadio v-model="authFilter" value="last" label="Last is Auth" name="auth_error" />
                      <BaseRadio v-model="authFilter" value="with" label="With Auth Error" name="auth_error" />
                      <BaseRadio v-model="authFilter" value="without" label="Without Auth Error" name="auth_error" />
                    </div>
                  </div>

                  <div class="filter-section">
                    <span class="filter-title">Gemini Errors</span>
                    <div class="filter-options">
                      <BaseRadio v-model="geminiFilter" value="any" label="Any" name="gemini_error" />
                      <BaseRadio v-model="geminiFilter" value="last" label="Last is Gemini" name="gemini_error" />
                      <BaseRadio v-model="geminiFilter" value="with" label="With Gemini Error" name="gemini_error" />
                      <BaseRadio v-model="geminiFilter" value="without" label="Without Gemini Error" name="gemini_error" />
                    </div>
                  </div>

                  <div class="filter-section">
                    <span class="filter-title">Rate Limit Errors</span>
                    <div class="filter-options">
                      <BaseRadio v-model="rateFilter" value="any" label="Any" name="rate_error" />
                      <BaseRadio v-model="rateFilter" value="last" label="Last is Rate Limit" name="rate_error" />
                      <BaseRadio v-model="rateFilter" value="with" label="With Rate Limit Error" name="rate_error" />
                      <BaseRadio v-model="rateFilter" value="without" label="Without Rate Limit Error" name="rate_error" />
                    </div>
                  </div>

                  <div class="filter-section">
                    <span class="filter-title">Lambda Errors</span>
                    <div class="filter-options">
                      <BaseRadio v-model="lambdaFilter" value="any" label="Any" name="lambda_error" />
                      <BaseRadio v-model="lambdaFilter" value="last" label="Last is Lambda" name="lambda_error" />
                      <BaseRadio v-model="lambdaFilter" value="with" label="With Lambda Error" name="lambda_error" />
                      <BaseRadio v-model="lambdaFilter" value="without" label="Without Lambda Error" name="lambda_error" />
                    </div>
                  </div>

                </BaseDropdownWithCustomContent>
              </div>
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

          <div class="card chart-card" v-if="timeSeries.length > 0 || isTimeSeriesLoading">
            <div class="card-header">
              <h3 style="margin: 0;">Traffic Overview</h3>
            </div>
            <div class="chart-container">
              <div v-if="isTimeSeriesLoading" class="chart-loading">
                <BaseSpinner size="md" color="var(--accent-color)" />
                <span>Loading chart data...</span>
              </div>
              <Line v-else :data="chartData" :options="(chartOptions as any)" />
            </div>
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
                  <th style="width: 60px;"># (ID)</th>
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

                <tr v-for="(metric, index) in sortedMetrics" :key="metric.accountId">
                  <td>
                    <div style="display: flex; flex-direction: column; align-items: center; line-height: 1.2;">
                      <span class="font-mono text-sm">{{ index + 1 }}</span>
                      <span style="font-size: 0.7rem; color: var(--color-text-muted);">id:{{ metric.accountId }}</span>
                    </div>
                  </td>
                  <!-- EMAIL WITH MASKING -->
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
                      <!-- PASS String(type) ON CLICK -->
                      <div
                          v-for="(count, type) in metric.errorTypes"
                          :key="type"
                          class="clickable-badge-wrapper"
                          :class="{'last-error-badge': type === metric.lastErrorType}"
                          @click="openErrorLogs(metric.accountId, String(type))"
                          :title="type === metric.lastErrorType ? 'Most recent error for this account. Click to view error history.' : 'Click to view error history'"
                      >
                        <BaseBadge variant="error" size="sm" class="hover-badge">
                          {{ type }}: {{ count }}
                          <span v-if="type === metric.lastErrorType" style="margin-left: 4px; font-size: 0.8em; opacity: 0.8;">(Last)</span>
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

    <!-- ERROR MODAL WINDOW -->
    <BaseModal :is-open="isLogModalOpen" max-width="40.625rem" @close="isLogModalOpen = false">
      <template #header>
        <h3 style="margin: 0; color: var(--color-text-primary);">Error History ({{ getAccountLabel(activeLogAccountId) }})</h3>
      </template>

      <template #default>
        <div style="display: flex; flex-direction: column; gap: 1rem; max-height: 65vh;">

          <!-- BUTTON PANEL FOR FILTERING -->
          <div v-if="!isLogsLoading && errorLogs.length > 0" class="error-filters" style="display: flex; gap: 0.5rem; flex-wrap: wrap; padding-bottom: 0.5rem; border-bottom: 0.0625rem solid var(--color-border);">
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

          <!-- ERROR LIST -->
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
              <!-- USE filteredErrorLogs INSTEAD OF errorLogs -->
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

.page-layout { display: flex; flex-direction: column; height: 100%; width: 100%; background-color: var(--color-background); color: var(--color-text-primary); overflow: hidden; }

/* FIXED HEADER STYLES */
.page-header { background-color: var(--color-sidebar); border-bottom: 0.0625rem solid var(--color-border); padding: 1rem 0; flex-shrink: 0; }

.header-container {
  max-width: 68.75rem; margin: 0 auto; padding: 0 2rem;
  display: flex; flex-direction: row; align-items: center; justify-content: flex-start; gap: 1.5rem;
  @media (max-width: 48rem) { flex-direction: column; align-items: flex-start; gap: 1rem; padding: 0 1.25rem; }
}

.header-left {
  display: flex; align-items: center; gap: 1.5rem;
  @media (max-width: 48rem) { flex-direction: column; align-items: flex-start; gap: 1rem; }
}

.back-link { color: var(--color-text-muted); padding: 0.5rem 1rem 0.5rem 0.75rem; border-radius: 0.5rem; white-space: nowrap; &:hover { color: var(--color-text-primary); background: rgba(var(--accent-rgb), 0.1); } }

.title-section {
  display: flex; align-items: center; gap: 1rem; flex-wrap: wrap;
  @media (max-width: 48rem) { flex-direction: column; align-items: flex-start; gap: 0.375rem; }
  h1 { margin: 0; font-size: 1.25rem; font-weight: 700; color: var(--color-text-primary); white-space: nowrap; }
  .subtitle {
    margin: 0; color: var(--color-text-muted); font-size: 0.85rem; border-left: 0.0625rem solid var(--color-border); padding-left: 1rem;
    @media (max-width: 48rem) { border-left: none; padding-left: 0; }
  }
}

.page-content { flex: 1; overflow-y: auto; padding: 2rem 0; }
.content-container { max-width: 68.75rem; margin: 0 auto; padding: 0 2rem; display: flex; flex-direction: column; gap: 1.5rem; }

.controls-row { display: flex; align-items: center; .time-filter { width: 15.625rem; } }

.active-filter-badge {
  display: flex; align-items: center; background: rgba(var(--accent-rgb), 0.1); border: 0.0625rem solid rgba(var(--accent-rgb), 0.3); padding: 0.375rem 0.75rem; border-radius: 0.5rem; gap: 0.5rem; margin-left: 1rem;
  .filter-label { font-size: 0.75rem; color: var(--color-text-secondary); text-transform: uppercase; font-weight: 600; }
  .filter-value { font-size: 0.85rem; color: var(--accent-color); font-weight: 700; font-family: 'Fira Code', monospace; }
  .filter-clear-btn { display: flex; align-items: center; justify-content: center; background: rgba(var(--accent-rgb), 0.1); color: var(--color-error); border: none; border-radius: var(--radius-sm); padding: 0.25rem; margin-left: 0.25rem; cursor: pointer; transition: all var(--transition-normal); &:hover { background: rgba(255, 107, 107, 0.3); color: var(--color-text-primary); } }
}
.fade-enter-active, .fade-leave-active { transition: opacity var(--transition-normal); } .fade-enter-from, .fade-leave-to { opacity: 0; }

.card { background: var(--color-card); border: 0.0625rem solid var(--color-border); border-radius: 1rem; padding: 1.5rem; box-shadow: 0 0.5rem 1.5rem rgba(0,0,0,0.2); }
.error-banner { background: rgba(var(--accent-rgb), 0.1); color: var(--color-error); padding: 0.875rem 1.25rem; border-radius: var(--radius-xl); border: 0.0625rem solid rgba(255, 107, 107, 0.2); display: flex; align-items: center; gap: 0.75rem; }

.card-header { display: flex; justify-content: space-between; align-items: center; border-bottom: 0.0625rem solid var(--color-border); padding-bottom: 1rem; margin-bottom: 1rem; h3 { margin: 0; color: var(--color-text-primary); } }

.chart-card { margin-bottom: 1.5rem; }
.chart-container { position: relative; height: 300px; width: 100%; display: flex; justify-content: center; align-items: center; }
.chart-loading { display: flex; flex-direction: column; align-items: center; gap: 0.5rem; color: var(--color-text-muted); }

/* EMAIL HIDE BUTTON */
.visibility-btn {
  background: none; border: none; padding: 0.25rem; cursor: pointer; color: var(--color-text-muted);
  display: flex; align-items: center; justify-content: center; border-radius: var(--radius-sm); transition: all var(--transition-normal);
  &:hover { color: var(--color-text-primary); background: rgba(var(--accent-rgb), 0.1); }
}

.table-container { overflow-x: auto; }
.data-table {
  width: 100%; border-collapse: collapse;
  th { text-align: left; padding: 0.75rem 1rem; color: var(--color-text-muted); font-size: 0.75rem; text-transform: uppercase; border-bottom: 0.0625rem solid var(--color-border); }
  td { padding: 1rem; border-bottom: 0.0625rem solid var(--color-input); }
  tr:hover td { background: rgba(var(--accent-rgb), 0.04); }
}

/* SORTING STYLES */
.sortable-th {
  cursor: pointer; user-select: none; transition: background var(--transition-normal), color 0.2s; border-radius: var(--radius-md) 0.375rem 0 0;
  &:hover { background: var(--color-background-soft); color: var(--color-text-secondary); .sort-icon.inactive { opacity: 0.5; } }
  .th-content { display: flex; align-items: center; gap: 0.375rem; }
  .sort-icon { color: var(--accent-color); &.inactive { color: var(--color-text-muted); opacity: 0; transition: opacity var(--transition-normal); } }
}

/* TIME STYLE IN A CELL */
.time-cell { display: flex; align-items: center; gap: 0.5rem; font-family: 'Fira Code', monospace; font-size: 0.85rem; color: var(--color-text-secondary); }

.font-bold { font-weight: bold; color: var(--color-text-primary); }
.font-mono { font-family: 'Fira Code', monospace; font-size: 0.9rem; }
.text-red { color: var(--color-error); }
.text-green { color: var(--color-success); }
.text-dim { color: var(--color-text-muted); }

.success-rate {
  display: flex; flex-direction: column; gap: 0.375rem; width: 7.5rem;
  .rate-text { font-size: 0.85rem; font-weight: 600; color: var(--color-text-muted); }
  .mini-progress { height: 0.25rem; background: var(--color-border); border-radius: 0.125rem; overflow: hidden; }
  .mini-fill { height: 100%; background: var(--color-success); transition: width 0.3s ease; }
}

.badges-row { display: flex; flex-wrap: wrap; gap: 0.375rem; }
.clickable-badge-wrapper {
  cursor: pointer;
  &.last-error-badge .hover-badge { box-shadow: 0 0 0 2px rgba(255, 107, 107, 0.4); border-color: var(--color-error); }
  .hover-badge { transition: all var(--transition-normal) ease; &:hover { background: rgba(255, 107, 107, 0.25); border-color: rgba(255, 107, 107, 0.6); transform: translateY(-0.0625rem); } }
}

.empty-state { display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; padding: 5rem 1.25rem; background: var(--color-background-soft); border-radius: 1.25rem; border: 0.0625rem dashed var(--color-border); .empty-icon { color: var(--color-text-muted); margin-bottom: 1.25rem; } h2 { margin: 0 0 0.625rem; color: var(--color-text-primary); } p { color: var(--color-text-muted); max-width: 20rem; margin-bottom: 1.5rem; } }
.empty-list { text-align: center; padding: 3.75rem 1.25rem; color: var(--color-text-muted); display: flex; flex-direction: column; align-items: center; }

/* SCROLL FOR THE ERROR HISTORY */
.logs-scroll-area { max-height: 60vh; overflow-y: auto; padding-right: 0.5rem; margin-right: -0.5rem; &::-webkit-scrollbar { width: 0.375rem; } &::-webkit-scrollbar-thumb { background: var(--color-border-hover); border-radius: var(--radius-lg); &:hover { background: var(--color-text-muted); } } }
.logs-loading { display: flex; flex-direction: column; align-items: center; gap: 0.75rem; padding: 2.5rem; color: var(--color-text-muted); }
.logs-empty { text-align: center; padding: 1.875rem; color: var(--color-text-muted); font-style: italic; }

.logs-timeline {
  display: flex; flex-direction: column; gap: 1rem; padding: 0.625rem 0;
  .log-item { background: var(--color-background-mute); border-left: 0.1875rem solid var(--color-error); border-radius: var(--radius-sm) 0.5rem 0.5rem 0.25rem; padding: 0.75rem 1rem; display: flex; flex-direction: column; gap: 0.5rem; }
  .log-time { display: flex; align-items: center; gap: 0.375rem; font-size: 0.8rem; color: var(--color-text-muted); font-family: 'Fira Code', monospace; .time-icon { color: var(--color-text-muted); } }
  .log-content { display: flex; flex-direction: column; gap: 0.5rem; }
  .log-header { display: flex; align-items: center; gap: 0.75rem; .status-code { font-size: 0.8rem; font-weight: 600; color: var(--color-warning); background: rgba(var(--color-warning-rgb), 0.1); padding: 0.125rem 0.375rem; border-radius: var(--radius-sm); font-family: 'Fira Code', monospace; } }
  .log-message { font-size: 0.85rem; color: var(--color-text-secondary); background: var(--color-sidebar); padding: 0.5rem 0.75rem; border-radius: var(--radius-md); border: 0.0625rem solid var(--color-border); font-family: 'Fira Code', monospace; white-space: pre-wrap; word-break: break-all; }
}
</style>
<style scoped lang="scss">
.filter-section {
  padding-bottom: 0.75rem;
  margin-bottom: 0.75rem;
  border-bottom: 0.0625rem solid var(--color-border);
  
  &:last-child {
    border-bottom: none;
    margin-bottom: 0;
    padding-bottom: 0;
  }
}

.filter-title {
  display: block;
  font-size: 0.75rem;
  font-weight: 600;
  color: var(--color-text-muted);
  text-transform: uppercase;
  margin-bottom: 0.5rem;
  letter-spacing: 0.05em;
}

.filter-options {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
}
</style>
