<!-- src/views/StatsView.vue -->
<script setup lang="ts">
// StatsView — the /stats route: the API cost dashboard. Summary cards, time-range
// tabs (7/30/all days), a dual-axis cost-vs-requests trend chart, a per-day/per-model
// breakdown table with pagination, and a custom per-model pricing manager that
// triggers stats.recalculateAllStats().
import { ref, computed, watch } from 'vue';
import { useRouter } from 'vue-router';
import { useStatsStore } from '../stores/stats';
import { useUIStore } from '../stores/ui';
import BaseButton from '../components/ui/BaseButton.vue';
import ConfirmButton from '../components/ui/ConfirmButton.vue';
import { 
  ArrowLeft, TrendingUp, Download, Upload, Calendar, Activity, 
  Plus, Edit3, Check, Settings2, Trash2 
} from 'lucide-vue-next';
import { getCustomPricing, type ModelPricing } from '../utils/pricing';
import { formatModelDisplayName } from '../utils/modelUtils';

// --- Imports for the chart (Line Chart) ---
import { Line } from 'vue-chartjs';
import {
  Chart as ChartJS,
  Title,
  Tooltip,
  Legend,
  LineElement,
  PointElement,
  CategoryScale,
  LinearScale,
  Filler,
  type ChartOptions
} from 'chart.js';

ChartJS.register(Title, Tooltip, Legend, LineElement, PointElement, CategoryScale, LinearScale, Filler);

const router = useRouter();
const statsStore = useStatsStore();
const uiStore = useUIStore();

const formatCost = (val: number) => '$' + val.toFixed(4);

const formatTokens = (val?: number) => {
  if (val === undefined || val === 0) return '0';
  if (val >= 1_000_000) return (val / 1_000_000).toFixed(2) + 'M';
  if (val >= 1_000) return (val / 1_000).toFixed(1) + 'k';
  return val.toString();
};

// --- MODEL PRICING MANAGEMENT ---
const editingModelId = ref<string | null>(null);
const editInputPrice = ref<number>(0);
const editCachePrice = ref<number>(0);
const editOutputPrice = ref<number>(0);

const newModelId = ref('');
const newModelInput = ref<number>(0);
const newModelCache = ref<number>(0);
const newModelOutput = ref<number>(0);
const showAddForm = ref(false);

const allModelsList = computed(() => {
  const usedModels = new Set<string>();
  
  // Collect all models used in the history
  Object.values(statsStore.dailyStats).forEach(day => {
    if (day.models) {
      Object.keys(day.models).forEach(m => usedModels.add(m));
    }
  });

  return Array.from(usedModels).sort();
});

const getModelDisplayPricing = (modelId: string): ModelPricing => {
  const custom = getCustomPricing();
  return custom[modelId] || { input1M: 0, cache1M: 0, output1M: 0 };
};

const startEditModel = (modelId: string) => {
  editingModelId.value = modelId;
  const pricing = getModelDisplayPricing(modelId);
  
  editInputPrice.value = pricing.input1M;
  editCachePrice.value = pricing.cache1M;
  editOutputPrice.value = pricing.output1M;
};

const saveModelPricing = (modelId: string) => {
  const custom = getCustomPricing();
  custom[modelId] = {
    input1M: editInputPrice.value,
    cache1M: editCachePrice.value,
    output1M: editOutputPrice.value
  };
  localStorage.setItem('gemini_custom_model_pricing', JSON.stringify(custom));
  
  // Recalculate all statistics based on the new rates
  statsStore.recalculateAllStats();
  
  editingModelId.value = null;
};

const hasCustomPricing = (modelId: string): boolean => {
  if (typeof window === 'undefined') return false;
  const saved = localStorage.getItem('gemini_custom_model_pricing');
  if (!saved) return false;
  try {
    const custom = JSON.parse(saved);
    return !!custom[modelId];
  } catch (e) {
    return false;
  }
};

const addCustomModel = () => {
  if (!newModelId.value.trim()) return;
  const id = newModelId.value.trim().toLowerCase();
  
  const custom = getCustomPricing();
  custom[id] = {
    input1M: newModelInput.value,
    cache1M: newModelCache.value,
    output1M: newModelOutput.value
  };
  localStorage.setItem('gemini_custom_model_pricing', JSON.stringify(custom));
  
  statsStore.recalculateAllStats();
  
  newModelId.value = '';
  newModelInput.value = 0;
  newModelCache.value = 0;
  newModelOutput.value = 0;
  showAddForm.value = false;
};

// --- FILTER STATE ---
const timeFilter = ref<'7d' | '30d' | 'all'>('7d'); // Default to 7d so the chart looks more sensible

const hasAnyData = computed(() => Object.keys(statsStore.dailyStats).length > 0);

// Helper function to get YYYY-MM-DD in the local timezone
const getLocalISODate = (date: Date) => {
  const offset = date.getTimezoneOffset() * 60000;
  return (new Date(date.getTime() - offset)).toISOString().split('T')[0];
};

// --- CONTINUOUS LINE FOR THE CHART (FILL WITH ZEROS) ---
const chartTimeline = computed(() => {
  const today = new Date();
  let startDate = new Date();

  if (timeFilter.value === '7d') {
    startDate.setDate(today.getDate() - 6); // 7 days including today
  } else if (timeFilter.value === '30d') {
    startDate.setDate(today.getDate() - 29); // 30 days including today
  } else {
    // For 'all', find the oldest date in the database
    const existingDates = Object.keys(statsStore.dailyStats).sort();
    if (existingDates.length > 0) {
      startDate = new Date(existingDates[0]);
    }
  }

  const datesStr = [];
  let currentDate = new Date(startDate);

  // Generate an array of dates from start to today
  while (currentDate <= today) {
    datesStr.push(getLocalISODate(currentDate));
    currentDate.setDate(currentDate.getDate() + 1);
  }

  return datesStr;
});

// --- FILTERING LOGIC FOR TOTALS AND THE TABLE (ONLY EXISTING DATA) ---
const filteredDates = computed(() => {
  const dates = Object.keys(statsStore.dailyStats).sort((a, b) => b.localeCompare(a));
  if (timeFilter.value === 'all') return dates;

  const daysToKeep = timeFilter.value === '7d' ? 7 : 30;
  const cutoffDate = new Date();
  cutoffDate.setDate(cutoffDate.getDate() - daysToKeep);
  const cutoffString = getLocalISODate(cutoffDate);

  return dates.filter(date => date >= cutoffString);
});

// --- DYNAMIC DATA FOR THE CARDS ---
const displayTotals = computed(() => {
  if (timeFilter.value === 'all') return statsStore.totalSaved;

  return filteredDates.value.reduce((acc, date) => {
    const day = statsStore.dailyStats[date];
    if (day) {
      acc.total += day.total;
      acc.input += day.input;
      acc.output += day.output;
      acc.requests += (day.requests || 0);
      acc.inputTokens += (day.inputTokens || 0);
      acc.outputTokens += (day.outputTokens || 0);
      acc.cachedTokens += (day.cachedTokens || 0);
    }
    return acc;
  }, { total: 0, input: 0, output: 0, requests: 0, inputTokens: 0, outputTokens: 0, cachedTokens: 0 });
});

// --- DATA FOR THE TABLE ---
const sortedDays = computed(() => {
  return filteredDates.value.map(date => ({
    date,
    data: statsStore.dailyStats[date]
  })).reverse(); // Sort from newest to oldest
});

// --- PAGINATION FOR DAILY BREAKDOWN ---
const currentPage = ref(1);
const itemsPerPage = ref(5); // Show 5 days per page to avoid cluttering the interface

watch([timeFilter, filteredDates], () => {
  currentPage.value = 1;
});

const totalPages = computed(() => {
  return Math.max(1, Math.ceil(sortedDays.value.length / itemsPerPage.value));
});

const paginatedDays = computed(() => {
  const start = (currentPage.value - 1) * itemsPerPage.value;
  const end = start + itemsPerPage.value;
  return sortedDays.value.slice(start, end);
});

// --- DATA FOR THE CHART (TWO LINES FILLED WITH ZEROS) ---
const chartData = computed(() => {
  const timeline = chartTimeline.value; // Use a continuous time scale (left to right)

  return {
    labels: timeline,
    datasets: [
      {
        label: 'Daily Cost ($)',
        // Take the data, or substitute 0 if it's missing
        data: timeline.map(date => statsStore.dailyStats[date]?.total || 0),
        borderColor: '#2ecc71',
        backgroundColor: 'rgba(46, 204, 113, 0.1)',
        borderWidth: 2,
        pointBackgroundColor: 'var(--color-card)',
        pointBorderColor: '#2ecc71',
        pointHoverBackgroundColor: '#2ecc71',
        pointHoverBorderColor: '#fff',
        pointRadius: 4,
        pointHoverRadius: 6,
        fill: true,
        tension: 0.3,
        yAxisID: 'y'
      },
      {
        label: 'Successful Requests',
        // Take the data, or substitute 0 if it's missing
        data: timeline.map(date => statsStore.dailyStats[date]?.requests || 0),
        borderColor: '#3498db',
        backgroundColor: 'rgba(52, 152, 219, 0.1)',
        borderWidth: 2,
        pointBackgroundColor: 'var(--color-card)',
        pointBorderColor: '#3498db',
        pointHoverBackgroundColor: '#3498db',
        pointHoverBorderColor: '#fff',
        pointRadius: 4,
        pointHoverRadius: 6,
        fill: true,
        tension: 0.3,
        yAxisID: 'y1'
      }
    ]
  };
});

// --- CHART SETTINGS ---
const chartOptions = computed<ChartOptions<'line'>>(() => {
  const isDark = uiStore.isDark;

  const textColor = isDark ? '#aaaaaa' : '#7a7a7a';
  const gridColor = isDark ? '#383838' : '#e2e2e2';
  const tooltipBg = isDark ? 'rgba(20, 20, 20, 0.95)' : 'rgba(255, 255, 255, 0.95)';
  const tooltipTitle = isDark ? '#ffffff' : '#1a1a1a';
  const tooltipBody = isDark ? '#cccccc' : '#4a4a4a';
  const successColor = isDark ? '#10b981' : '#059669';
  const infoColor = isDark ? '#2196f3' : '#0288d1';

  return {
    responsive: true,
    maintainAspectRatio: false,
    interaction: {
      mode: 'index',
      intersect: false,
    },
    scales: {
      x: { grid: { color: gridColor }, ticks: { color: textColor, maxTicksLimit: 14 } }, // maxTicksLimit so the dates don't crowd together
      y: {
        type: 'linear',
        display: true,
        position: 'left',
        beginAtZero: true,
        grid: { color: gridColor },
        ticks: {
          color: successColor,
          callback: (value: string | number) => '$' + Number(value).toFixed(3)
        }
      },
      y1: {
        type: 'linear',
        display: true,
        position: 'right',
        beginAtZero: true,
        suggestedMax: 5, // So the requests axis doesn't stick to 1 when there are few requests
        grid: { drawOnChartArea: false },
        ticks: {
          color: infoColor,
          stepSize: 1,
          callback: (value: string | number) => Number(value).toFixed(0)
        }
      }
    },
    plugins: {
      legend: { display: false },
      tooltip: {
        backgroundColor: tooltipBg,
        titleColor: tooltipTitle,
        bodyColor: tooltipBody,
        borderColor: gridColor,
        borderWidth: 1,
        padding: 12,
        titleFont: { size: 14, family: "'Fira Code', monospace" },
        bodyFont: { size: 13, family: "'Fira Code', monospace" },
        displayColors: true,
        boxPadding: 4,
        callbacks: {
          title: (context: any) => context[0].label,
          label: (context: any) => {
            if (context.dataset.yAxisID === 'y1') {
              return ` Requests : ${context.raw}`;
            }
            return ` Cost     : $${Number(context.raw).toFixed(4)}`;
          },
          afterLabel: (context: any) => {
            if (context.dataset.yAxisID !== 'y') return '';

            const date = context.label;
            const dayData = statsStore.dailyStats[date];
            if (dayData) {
              return [
                `   Input  : $${dayData.input.toFixed(4)}`,
                `   Output : $${dayData.output.toFixed(4)}`
              ];
            }
            return '';
          }
        }
      }
    }
  };
});
</script>

<template>
  <div class="page-layout">
    <header class="page-header">
      <div class="header-container">
        <BaseButton variant="ghost" class="back-link" @click="router.push('/')">
          <ArrowLeft :size="16" />
          <span>Back to Chat</span>
        </BaseButton>

        <div class="title-section">
          <h1>API Savings Dashboard</h1>
          <p class="subtitle">
            <span v-if="timeFilter === 'all'">Global cost estimation over all time</span>
            <span v-else-if="timeFilter === '30d'">Cost estimation for the last 30 days</span>
            <span v-else>Cost estimation for the last 7 days</span>
          </p>
        </div>
      </div>
    </header>

    <main class="page-content">
      <div class="content-container">

        <!-- DYNAMIC TOTAL CARDS -->
        <div class="overview-grid">
          <div class="stat-card highlight">
            <div class="card-icon"><TrendingUp :size="24" /></div>
            <div class="card-info">
              <span class="label">Total Saved</span>
              <span class="value" style="font-size: 1.5rem;">{{ formatCost(displayTotals.total) }}</span>
              <span class="sub-value" style="font-size: 0.75rem; opacity: 0.7;">
                {{ formatTokens((displayTotals.inputTokens || 0) + (displayTotals.cachedTokens || 0) + (displayTotals.outputTokens || 0)) }} tokens total
              </span>
            </div>
          </div>
          <div class="stat-card">
            <div class="card-icon input-icon"><Upload :size="24" /></div>
            <div class="card-info">
              <span class="label">Input & Cache</span>
              <span class="value" style="font-size: 1.5rem;">{{ formatCost(displayTotals.input) }}</span>
              <span class="sub-value" style="font-size: 0.75rem; opacity: 0.7;">
                {{ formatTokens(displayTotals.inputTokens) }} in <span v-if="displayTotals.cachedTokens">/ {{ formatTokens(displayTotals.cachedTokens) }} cache</span>
              </span>
            </div>
          </div>
          <div class="stat-card">
            <div class="card-icon output-icon"><Download :size="24" /></div>
            <div class="card-info">
              <span class="label">Output</span>
              <span class="value" style="font-size: 1.5rem;">{{ formatCost(displayTotals.output) }}</span>
              <span class="sub-value" style="font-size: 0.75rem; opacity: 0.7;">
                {{ formatTokens(displayTotals.outputTokens) }} out
              </span>
            </div>
          </div>
          <!-- NEW CARD FOR THE REQUEST COUNT -->
          <div class="stat-card">
            <div class="card-icon request-icon"><Activity :size="24" /></div>
            <div class="card-info">
              <span class="label">Total Requests</span>
              <span class="value">{{ displayTotals.requests || 0 }}</span>
            </div>
          </div>
        </div>

        <!-- GLOBAL DATA CHECK -->
        <div v-if="!hasAnyData" class="empty-state">
          No data yet. Start chatting to see your savings!
        </div>

        <template v-else>
          <!-- HEADER WITH FILTERS -->
          <div class="section-header">
            <h2 class="section-title">Cost & Usage Trend</h2>
            <div class="time-filters">
              <button
                  class="filter-btn"
                  :class="{ active: timeFilter === '7d' }"
                  @click="timeFilter = '7d'">7 Days</button>
              <button
                  class="filter-btn"
                  :class="{ active: timeFilter === '30d' }"
                  @click="timeFilter = '30d'">30 Days</button>
              <button
                  class="filter-btn"
                  :class="{ active: timeFilter === 'all' }"
                  @click="timeFilter = 'all'">All Time</button>
            </div>
          </div>

          <!-- IF THERE IS NO DATA FOR THE SELECTED PERIOD -->
          <div v-if="sortedDays.length === 0" class="empty-state">
            No data found for the selected period.
          </div>

          <!-- CHART BLOCK (Line Chart) -->
          <div v-if="sortedDays.length > 0" class="chart-wrapper">
            <Line :data="chartData" :options="chartOptions" />
          </div>

          <!-- DAILY BREAKDOWN -->
          <h2 v-if="sortedDays.length > 0" class="section-title mt-40">Daily Breakdown</h2>
          <div v-if="sortedDays.length > 0" class="days-list">
            <div v-for="day in paginatedDays" :key="day.date" class="day-block">
              <div class="day-header">
                <div class="day-title">
                  <Calendar :size="16" />
                  <span>{{ day.date }}</span>
                  <span class="text-dim" style="font-size: 0.8em; margin-left: 0.5rem;">({{ day.data.requests || 0 }} requests)</span>
                </div>
                <div class="day-total">{{ formatCost(day.data.total) }}</div>
              </div>

              <div class="table-wrapper">
                <table class="stats-table">
                  <thead>
                  <tr>
                    <th>Model</th>
                    <th class="num-col">Reqs</th>
                    <th class="num-col">Input</th>
                    <th class="num-col">Cache</th>
                    <th class="num-col">Output</th>
                    <th class="num-col">Total</th>
                  </tr>
                  </thead>
                  <tbody>
                  <tr v-for="(modelData, modelName) in day.data.models" :key="modelName">
                    <td class="model-name-col" style="font-weight: 600;">{{ formatModelDisplayName(modelName as string) }}</td>
                    <td class="num-col text-dim" style="vertical-align: middle;">{{ modelData.requests || 0 }}</td>
                    <td class="num-col text-dim">
                      <div style="font-weight: 500; color: var(--color-text-primary);">{{ modelData.input > 0 ? formatCost(modelData.input) : '—' }}</div>
                      <div class="token-sub-col" style="font-size: 0.725rem; opacity: 0.7; font-weight: normal;">
                        {{ formatTokens(modelData.inputTokens) }} in
                      </div>
                    </td>
                    <td class="num-col text-dim">
                      <div style="font-weight: 500; color: var(--color-text-primary);">{{ modelData.cache > 0 ? formatCost(modelData.cache) : '—' }}</div>
                      <div class="token-sub-col" style="font-size: 0.725rem; opacity: 0.7; font-weight: normal; color: var(--color-success) !important;">
                        {{ formatTokens(modelData.cachedTokens) }} c
                      </div>
                    </td>
                    <td class="num-col text-dim">
                      <div style="font-weight: 500; color: var(--color-text-primary);">{{ modelData.output > 0 ? formatCost(modelData.output) : '—' }}</div>
                      <div class="token-sub-col" style="font-size: 0.725rem; opacity: 0.7; font-weight: normal;">
                        {{ formatTokens(modelData.outputTokens) }} out
                      </div>
                    </td>
                    <td class="num-col font-bold">
                      <div style="color: var(--color-text-primary);">{{ modelData.total > 0 ? formatCost(modelData.total) : '—' }}</div>
                      <div class="token-sub-col" style="font-size: 0.725rem; opacity: 0.7; font-weight: normal;">
                        {{ formatTokens((modelData.inputTokens || 0) + (modelData.cachedTokens || 0) + (modelData.outputTokens || 0)) }}
                      </div>
                    </td>
                  </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <!-- Pagination of the days list -->
          <div v-if="totalPages > 1" class="pagination-container">
            <BaseButton 
              variant="ghost" 
              size="sm" 
              :disabled="currentPage === 1" 
              @click="currentPage--"
              style="gap: 0.25rem !important; padding: 0.375rem 0.625rem !important;"
            >
              <ChevronLeft :size="14" />
              <span>Prev</span>
            </BaseButton>
            
            <div class="page-numbers">
              <button 
                v-for="page in totalPages" 
                :key="page" 
                class="page-num-btn" 
                :class="{ active: page === currentPage }"
                @click="currentPage = page"
              >
                {{ page }}
              </button>
            </div>

            <BaseButton 
              variant="ghost" 
              size="sm" 
              :disabled="currentPage === totalPages" 
              @click="currentPage++"
              style="gap: 0.25rem !important; padding: 0.375rem 0.625rem !important;"
            >
              <span>Next</span>
              <ChevronRight :size="14" />
            </BaseButton>
          </div>

          <!-- MODEL PRICING MANAGER -->
          <div class="pricing-manager-section mt-40">
            <div class="section-header-row">
              <h2 class="section-title" style="border: none; padding: 0; margin: 0; display: flex; align-items: center; gap: 0.5rem;">
                <Settings2 :size="18" />
                <span>Model Pricing Manager</span>
              </h2>
              <BaseButton 
                variant="ghost" 
                size="sm" 
                class="add-model-btn" 
                @click="showAddForm = !showAddForm"
                style="gap: 0.375rem !important; padding: 0.375rem 0.75rem !important;"
              >
                <Plus :size="14" />
                <span>Add Custom Model</span>
              </BaseButton>
            </div>

            <!-- Form to add a new custom model -->
            <div v-if="showAddForm" class="add-model-form-card">
              <h3>Configure Custom Model Pricing</h3>
              <div class="form-grid">
                <div class="form-group">
                  <label>Model ID (exact or substring, e.g. gpt-4o)</label>
                  <input v-model="newModelId" type="text" placeholder="e.g. gpt-4o or claude-3-5" class="form-input" />
                </div>
                <div class="form-group">
                  <label>Input Price (per 1M tokens) USD</label>
                  <input v-model.number="newModelInput" type="number" step="0.0001" min="0" class="form-input" />
                </div>
                <div class="form-group">
                  <label>Cache Price (per 1M tokens) USD</label>
                  <input v-model.number="newModelCache" type="number" step="0.0001" min="0" class="form-input" />
                </div>
                <div class="form-group">
                  <label>Output Price (per 1M tokens) USD</label>
                  <input v-model.number="newModelOutput" type="number" step="0.0001" min="0" class="form-input" />
                </div>
              </div>
              <div class="form-actions">
                <BaseButton variant="ghost" size="sm" @click="showAddForm = false">Cancel</BaseButton>
                <BaseButton variant="primary" size="sm" @click="addCustomModel">Save Pricing</BaseButton>
              </div>
            </div>

            <!-- List of model rates -->
            <div v-if="allModelsList.length > 0" class="table-wrapper">
              <table class="stats-table pricing-table">
                <thead>
                  <tr>
                    <th>Model Name / Pattern</th>
                    <th class="num-col">Input / 1M</th>
                    <th class="num-col">Cache / 1M</th>
                    <th class="num-col">Output / 1M</th>
                    <th class="action-col">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="modelId in allModelsList" :key="modelId" :class="{ 'editing-row': editingModelId === modelId }">
                    <td class="model-name-col font-bold">
                      <div class="model-id-label" style="font-size: 0.95rem; color: var(--color-text-primary);">{{ formatModelDisplayName(modelId) }}</div>
                      <div v-if="hasCustomPricing(modelId)" class="pricing-badge custom">Pricing Set</div>
                      <div v-else class="pricing-badge warning">No pricing set (Tokens only)</div>
                    </td>

                    <!-- Price input / editing -->
                    <td class="num-col" style="vertical-align: middle;">
                      <div v-if="editingModelId === modelId" class="edit-cell">
                        <span class="currency-symbol">$</span>
                        <input v-model.number="editInputPrice" type="number" step="0.0001" min="0" class="cell-input" />
                      </div>
                      <div v-else class="price-val" style="font-family: 'Fira Code', monospace; font-size: 0.85rem;">
                        {{ getModelDisplayPricing(modelId).input1M > 0 ? '$' + getModelDisplayPricing(modelId).input1M.toFixed(4) : '—' }}
                      </div>
                    </td>

                    <td class="num-col" style="vertical-align: middle;">
                      <div v-if="editingModelId === modelId" class="edit-cell">
                        <span class="currency-symbol">$</span>
                        <input v-model.number="editCachePrice" type="number" step="0.0001" min="0" class="cell-input" />
                      </div>
                      <div v-else class="price-val" style="font-family: 'Fira Code', monospace; font-size: 0.85rem;">
                        {{ getModelDisplayPricing(modelId).cache1M > 0 ? '$' + getModelDisplayPricing(modelId).cache1M.toFixed(4) : '—' }}
                      </div>
                    </td>

                    <td class="num-col" style="vertical-align: middle;">
                      <div v-if="editingModelId === modelId" class="edit-cell">
                        <span class="currency-symbol">$</span>
                        <input v-model.number="editOutputPrice" type="number" step="0.0001" min="0" class="cell-input" />
                      </div>
                      <div v-else class="price-val" style="font-family: 'Fira Code', monospace; font-size: 0.85rem;">
                        {{ getModelDisplayPricing(modelId).output1M > 0 ? '$' + getModelDisplayPricing(modelId).output1M.toFixed(4) : '—' }}
                      </div>
                    </td>

                    <!-- Control buttons -->
                    <td class="action-col" style="vertical-align: middle; padding-right: 1rem;">
                      <div v-if="editingModelId === modelId" class="row-actions" style="display: flex; gap: 0.25rem; justify-content: flex-end;">
                        <BaseButton variant="primary" size="icon" class="save-row-btn" @click="saveModelPricing(modelId)" title="Save" style="padding: 0.25rem !important;">
                          <Check :size="14" />
                        </BaseButton>
                        <BaseButton variant="ghost" size="icon" class="cancel-row-btn" @click="editingModelId = null" title="Cancel" style="padding: 0.25rem !important;">
                          <X :size="14" />
                        </BaseButton>
                      </div>
                      <div v-else class="row-actions" style="display: flex; gap: 0.25rem; justify-content: flex-end;">
                        <BaseButton variant="ghost" size="icon" class="edit-row-btn" @click="startEditModel(modelId)" title="Edit Tariff" style="padding: 0.25rem !important;">
                          <Edit3 :size="14" />
                        </BaseButton>
                        <ConfirmButton 
                          :id="modelId"
                          variant="ghost" 
                          size="icon" 
                          class="delete-row-btn" 
                          @confirm="statsStore.deleteModelStats(modelId)" 
                          title="Delete model and metrics from history"
                          confirm-title="Click again to delete"
                          style="padding: 0.25rem !important;"
                        />
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div v-else-if="!showAddForm" class="empty-pricing-state" style="text-align: center; padding: 2.5rem; background: var(--color-background-soft); border-radius: var(--radius-xl); border: 0.0625rem dashed var(--color-border); color: var(--color-text-muted); font-style: italic;">
              All used models have default prices set. No custom model overrides needed!
            </div>
          </div>
        </template>

      </div>
    </main>
  </div>
</template>

<style scoped lang="scss">
.page-layout {
  display: flex; flex-direction: column; height: 100%; width: 100%;
  background-color: var(--color-background); color: var(--color-text-primary); overflow: hidden;
}

.page-header {
  background-color: var(--color-sidebar); border-bottom: 0.0625rem solid var(--color-border); padding: 1rem 0; flex-shrink: 0;
}

.header-container {
  max-width: 62.5rem; /* Slightly widened for four cards */
  margin: 0 auto; padding: 0 2rem; display: flex; align-items: center; gap: 1.5rem;
}

.back-link {
  color: var(--color-text-muted); padding: 0.5rem 1rem 0.5rem 0.75rem; border-radius: 0.5rem; white-space: nowrap;
  &:hover { color: var(--color-text-primary); background: rgba(var(--accent-rgb), 0.1); }
}

.title-section {
  display: flex; align-items: center; gap: 1rem; flex-wrap: wrap;
  h1 { margin: 0; font-size: 1.25rem; font-weight: 700; color: var(--color-text-primary); }
  .subtitle { margin: 0; color: var(--color-text-muted); font-size: 0.85rem; border-left: 0.0625rem solid var(--color-border); padding-left: 1rem; }
}

.page-content {
  flex: 1; overflow-y: auto; padding: 2rem 0;
  &::-webkit-scrollbar { width: 0.5rem; }
  &::-webkit-scrollbar-thumb { background: var(--color-border); border-radius: var(--radius-lg); &:hover { background: var(--color-border-hover); } }
}

.content-container {
  max-width: 62.5rem; margin: 0 auto; padding: 0 2rem;
}

/* --- CARDS --- */
.overview-grid {
  display: grid; grid-template-columns: repeat(auto-fit, minmax(13.125rem, 1fr)); gap: 1.25rem; margin-bottom: 2.5rem;
}

.stat-card {
  background: var(--color-card); border: 0.0625rem solid var(--color-border); border-radius: 1rem; padding: 1.25rem;
  display: flex; align-items: center; gap: 1rem; box-shadow: 0 0.5rem 1.5rem rgba(0,0,0,0.1);

  &.highlight {
    border-color: rgba(var(--color-success-rgb), 0.4);
    background: linear-gradient(145deg, var(--color-card) 0%, rgba(var(--color-success-rgb), 0.05) 100%);
    .card-icon { color: var(--color-success); background: rgba(var(--color-success-rgb), 0.1); }
    .value { color: var(--color-success); }
  }

  .card-icon {
    display: flex; align-items: center; justify-content: center;
    width: 3rem; height: 3rem; border-radius: var(--radius-xl);
    background: var(--color-background-soft); color: var(--color-text-secondary);
    &.input-icon { color: var(--color-warning); background: rgba(var(--color-warning-rgb), 0.1); }
    &.output-icon { color: var(--color-error); background: rgba(var(--color-error-rgb), 0.1); }
    &.request-icon { color: var(--color-info); background: rgba(var(--color-info-rgb), 0.1); } /* Blue for requests */
  }

  .card-info {
    display: flex; flex-direction: column;
    .label { font-size: 0.8rem; color: var(--color-text-muted); text-transform: uppercase; font-weight: 600; letter-spacing: 0.0313rem; }
    .value { font-size: 1.5rem; font-weight: 800; font-family: 'Fira Code', monospace; margin-top: 0.25rem; }
  }
}

/* --- HEADER BLOCK WITH FILTERS --- */
.section-header {
  display: flex; justify-content: space-between; align-items: center;
  margin-bottom: 1.25rem; border-bottom: 0.0625rem solid var(--color-border); padding-bottom: 0.625rem;

  .section-title { margin: 0; border: none; padding: 0; }
}

.time-filters {
  display: flex; gap: 0.25rem; background: var(--color-background-soft); padding: 0.25rem;
  border-radius: 0.5rem; border: 0.0625rem solid var(--color-border);
}

.filter-btn {
  background: transparent; border: none; color: var(--color-text-muted);
  padding: 0.375rem 0.75rem; border-radius: var(--radius-md); font-size: 0.8rem;
  font-weight: 600; cursor: pointer; transition: all var(--transition-normal);

  &.active { background: var(--color-border); color: var(--color-text-primary); }
  &:hover:not(.active) { color: var(--color-text-secondary); }
}

/* --- CHART --- */
.chart-wrapper {
  background: var(--color-card); border: 0.0625rem solid var(--color-border); border-radius: 1rem;
  padding: 1.25rem; margin-bottom: 2.5rem; height: 20rem; /* Slightly taller to fit two lines */
  box-shadow: 0 0.5rem 1.5rem rgba(0,0,0,0.1);
}

/* --- PER-DAY LIST --- */
.section-title {
  font-size: 1.1rem; color: var(--color-text-primary); margin-bottom: 1.25rem; border-bottom: 0.0625rem solid var(--color-border); padding-bottom: 0.625rem;
}

.mt-40 { margin-top: 2.5rem; }
.empty-state { text-align: center; padding: 2.5rem; color: var(--color-text-muted); font-style: italic; }
.days-list { display: flex; flex-direction: column; gap: 1.5rem; }

.day-block {
  background: var(--color-background-soft); border: 0.0625rem solid var(--color-input); border-radius: var(--radius-xl); overflow: hidden;
}

.day-header {
  display: flex; justify-content: space-between; align-items: center;
  background: var(--color-background-mute); padding: 0.75rem 1.25rem; border-bottom: 0.0625rem solid var(--color-border);

  .day-title { display: flex; align-items: center; gap: 0.5rem; font-weight: 600; color: var(--color-text-primary); }
  .day-total { font-weight: 700; color: var(--color-success); font-family: 'Fira Code', monospace; }
}

.table-wrapper { overflow-x: auto; }

.stats-table {
  width: 100%; border-collapse: collapse; font-size: 0.9rem;

  th { text-align: left; padding: 0.75rem 1.25rem; color: var(--color-text-muted); font-weight: 500; font-size: 0.8rem; text-transform: uppercase; border-bottom: 0.0625rem solid var(--color-border); }
  td { padding: 0.75rem 1.25rem; border-bottom: 0.0625rem solid var(--color-input); vertical-align: middle; }
  tr:last-child td { border-bottom: none; }
  tr:hover td { background: rgba(var(--accent-rgb), 0.02); }

  .model-name-col { font-weight: 500; color: var(--color-text-secondary); }
  .num-col { text-align: right; font-family: 'Fira Code', monospace; }
  .text-dim { color: var(--color-text-muted); }
  .font-bold { font-weight: 600; color: var(--color-text-primary); }
}

@media (max-width: 48rem) {
  .header-container { flex-direction: column; align-items: flex-start; gap: 0.75rem; padding: 0 1.25rem; }
  .content-container { padding: 0 1rem; }
  .title-section .subtitle { border-left: none; padding-left: 0; }
  .stats-table { th, td { padding: 0.625rem 0.75rem; } }
  .chart-wrapper { height: 16.25rem; }
  .section-header { flex-direction: column; align-items: flex-start; gap: 1rem; }
}

/* --- PRICING MANAGER MANAGER --- */
.section-header-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 1.25rem;
  border-bottom: 0.0625rem solid var(--color-border);
  padding-bottom: 0.625rem;

  .section-title {
    margin: 0;
    border: none;
    padding: 0;
  }
}

.add-model-form-card {
  background: var(--color-card);
  border: 0.0625rem solid var(--color-border);
  border-radius: 1rem;
  padding: 1.5rem;
  margin-bottom: 1.5rem;
  box-shadow: 0 0.5rem 1.5rem rgba(0,0,0,0.1);

  h3 {
    margin: 0 0 1rem 0;
    font-size: 1rem;
    font-weight: 700;
    color: var(--color-text-primary);
  }

  .form-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(11rem, 1fr));
    gap: 1rem;
    margin-bottom: 1.25rem;
  }

  .form-group {
    display: flex;
    flex-direction: column;
    gap: 0.375rem;

    label {
      font-size: 0.75rem;
      font-weight: 600;
      color: var(--color-text-muted);
    }

    .form-input {
      background: var(--color-background-soft);
      border: 0.0625rem solid var(--color-border);
      border-radius: var(--radius-md);
      padding: 0.5rem;
      font-size: 0.85rem;
      color: var(--color-text-primary);
      font-family: inherit;
      outline: none;

      &:focus {
        border-color: var(--accent-color);
      }
    }
  }

  .form-actions {
    display: flex;
    justify-content: flex-end;
    gap: 0.5rem;
  }
}

.pricing-table {
  .pricing-badge {
    display: inline-block;
    font-size: 0.65rem;
    font-weight: 700;
    text-transform: uppercase;
    padding: 0.125rem 0.375rem;
    border-radius: var(--radius-sm);
    margin-top: 0.25rem;

    &.custom {
      background: rgba(var(--color-success-rgb), 0.1);
      color: var(--color-success);
    }
    &.default {
      background: rgba(var(--color-info-rgb), 0.1);
      color: var(--color-info);
    }
    &.warning {
      background: rgba(var(--color-warning-rgb), 0.1);
      color: var(--color-warning);
    }
  }

  .edit-cell {
    display: flex;
    align-items: center;
    gap: 0.25rem;
    background: var(--color-background-soft);
    border: 0.0625rem solid var(--color-border);
    border-radius: var(--radius-sm);
    padding: 0.125rem 0.25rem;
    max-width: 6rem;
    margin-left: auto;

    .currency-symbol {
      font-size: 0.75rem;
      color: var(--color-text-muted);
      font-weight: bold;
    }

    .cell-input {
      background: transparent;
      border: none;
      outline: none;
      color: var(--color-text-primary);
      width: 100%;
      font-family: 'Fira Code', monospace;
      font-size: 0.8rem;
      text-align: right;
    }
  }

  .action-col {
    text-align: right;
    width: 6rem;
  }

  .row-actions {
    display: flex;
    justify-content: flex-end;
    gap: 0.25rem;
  }

  .editing-row {
    background: rgba(var(--accent-rgb), 0.02) !important;
  }
}

/* --- PAGINATION CONTROLS --- */
.pagination-container {
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 1rem;
  margin-top: 1.5rem;
  margin-bottom: 2rem;
}

.page-numbers {
  display: flex;
  align-items: center;
  gap: 0.375rem;
}

.page-num-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 2rem;
  height: 2rem;
  border: 0.0625rem solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-card);
  color: var(--color-text-primary);
  font-size: 0.85rem;
  font-weight: 600;
  cursor: pointer;
  transition: all var(--transition-fast) ease;

  &:hover {
    background: var(--color-background-soft);
    border-color: var(--color-border-hover);
  }

  &.active {
    background: var(--accent-color);
    color: var(--color-on-accent, #fff);
    border-color: var(--accent-color);
  }
}
</style>