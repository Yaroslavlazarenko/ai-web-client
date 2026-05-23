<!-- src/views/StatsView.vue -->
<script setup lang="ts">
import { ref, computed } from 'vue';
import { useRouter } from 'vue-router';
import { useStatsStore } from '../stores/stats';
import { useUIStore } from '../stores/ui';
import BaseButton from '../components/ui/BaseButton.vue';
import { ArrowLeft, TrendingUp, Download, Upload, Calendar, Activity } from 'lucide-vue-next';

// --- Импорты для графика (Line Chart) ---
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

// --- СОСТОЯНИЕ ФИЛЬТРА ---
const timeFilter = ref<'7d' | '30d' | 'all'>('7d'); // По умолчанию ставим 7d, чтобы график смотрелся логичнее

const hasAnyData = computed(() => Object.keys(statsStore.dailyStats).length > 0);

// Вспомогательная функция для получения YYYY-MM-DD в локальной таймзоне
const getLocalISODate = (date: Date) => {
  const offset = date.getTimezoneOffset() * 60000;
  return (new Date(date.getTime() - offset)).toISOString().split('T')[0];
};

// --- НЕПРЕРЫВНАЯ ЛИНИЯ ДЛЯ ГРАФИКА (ЗАПОЛНЯЕМ НУЛЯМИ) ---
const chartTimeline = computed(() => {
  const today = new Date();
  let startDate = new Date();

  if (timeFilter.value === '7d') {
    startDate.setDate(today.getDate() - 6); // 7 дней включая сегодня
  } else if (timeFilter.value === '30d') {
    startDate.setDate(today.getDate() - 29); // 30 дней включая сегодня
  } else {
    // Для 'all' ищем самую старую дату в базе
    const existingDates = Object.keys(statsStore.dailyStats).sort();
    if (existingDates.length > 0) {
      startDate = new Date(existingDates[0]);
    }
  }

  const datesStr = [];
  let currentDate = new Date(startDate);

  // Генерируем массив дат от start до today
  while (currentDate <= today) {
    datesStr.push(getLocalISODate(currentDate));
    currentDate.setDate(currentDate.getDate() + 1);
  }

  return datesStr;
});

// --- ЛОГИКА ФИЛЬТРАЦИИ ДЛЯ СУММ И ТАБЛИЦЫ (ТОЛЬКО СУЩЕСТВУЮЩИЕ ДАННЫЕ) ---
const filteredDates = computed(() => {
  const dates = Object.keys(statsStore.dailyStats).sort((a, b) => b.localeCompare(a));
  if (timeFilter.value === 'all') return dates;

  const daysToKeep = timeFilter.value === '7d' ? 7 : 30;
  const cutoffDate = new Date();
  cutoffDate.setDate(cutoffDate.getDate() - daysToKeep);
  const cutoffString = getLocalISODate(cutoffDate);

  return dates.filter(date => date >= cutoffString);
});

// --- ДИНАМИЧЕСКИЕ ДАННЫЕ ДЛЯ КАРТОЧЕК ---
const displayTotals = computed(() => {
  if (timeFilter.value === 'all') return statsStore.totalSaved;

  return filteredDates.value.reduce((acc, date) => {
    const day = statsStore.dailyStats[date];
    acc.total += day.total;
    acc.input += day.input;
    acc.output += day.output;
    acc.requests += (day.requests || 0);
    return acc;
  }, { total: 0, input: 0, output: 0, requests: 0 });
});

// --- ДАННЫЕ ДЛЯ ТАБЛИЦЫ ---
const sortedDays = computed(() => {
  return filteredDates.value.map(date => ({
    date,
    data: statsStore.dailyStats[date]
  })).reverse(); // Сортируем от новых к старым
});

// --- ДАННЫЕ ДЛЯ ГРАФИКА (ДВЕ ЛИНИИ С ЗАПОЛНЕНИЕМ НУЛЯМИ) ---
const chartData = computed(() => {
  const timeline = chartTimeline.value; // Используем непрерывную шкалу времени (слева направо)

  return {
    labels: timeline,
    datasets: [
      {
        label: 'Daily Cost ($)',
        // Берем данные, если их нет — подставляем 0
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
        // Берем данные, если их нет — подставляем 0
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

// --- НАСТРОЙКИ ГРАФИКА ---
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
      x: { grid: { color: gridColor }, ticks: { color: textColor, maxTicksLimit: 14 } }, // maxTicksLimit чтобы даты не слипались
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
        suggestedMax: 5, // Чтобы шкала запросов не прилипала к 1, если запросов мало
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

        <!-- ДИНАМИЧЕСКИЕ КАРТОЧКИ СУММЫ -->
        <div class="overview-grid">
          <div class="stat-card highlight">
            <div class="card-icon"><TrendingUp :size="24" /></div>
            <div class="card-info">
              <span class="label">Total Saved</span>
              <span class="value">{{ formatCost(displayTotals.total) }}</span>
            </div>
          </div>
          <div class="stat-card">
            <div class="card-icon input-icon"><Upload :size="24" /></div>
            <div class="card-info">
              <span class="label">Input & Cache</span>
              <span class="value">{{ formatCost(displayTotals.input) }}</span>
            </div>
          </div>
          <div class="stat-card">
            <div class="card-icon output-icon"><Download :size="24" /></div>
            <div class="card-info">
              <span class="label">Output</span>
              <span class="value">{{ formatCost(displayTotals.output) }}</span>
            </div>
          </div>
          <!-- НОВАЯ КАРТОЧКА ДЛЯ КОЛИЧЕСТВА ЗАПРОСОВ -->
          <div class="stat-card">
            <div class="card-icon request-icon"><Activity :size="24" /></div>
            <div class="card-info">
              <span class="label">Total Requests</span>
              <span class="value">{{ displayTotals.requests || 0 }}</span>
            </div>
          </div>
        </div>

        <!-- ГЛОБАЛЬНАЯ ПРОВЕРКА ДАННЫХ -->
        <div v-if="!hasAnyData" class="empty-state">
          No data yet. Start chatting to see your savings!
        </div>

        <template v-else>
          <!-- ЗАГОЛОВОК С ФИЛЬТРАМИ -->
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

          <!-- ЕСЛИ ДЛЯ ВЫБРАННОГО ПЕРИОДА НЕТ ДАННЫХ -->
          <div v-if="sortedDays.length === 0" class="empty-state">
            No data found for the selected period.
          </div>

          <!-- БЛОК С ГРАФИКОМ (Line Chart) -->
          <div v-if="sortedDays.length > 0" class="chart-wrapper">
            <Line :data="chartData" :options="chartOptions" />
          </div>

          <!-- ДЕТАЛИЗАЦИЯ ПО ДНЯМ -->
          <h2 v-if="sortedDays.length > 0" class="section-title mt-40">Daily Breakdown</h2>
          <div v-if="sortedDays.length > 0" class="days-list">
            <div v-for="day in sortedDays" :key="day.date" class="day-block">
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
                    <th class="num-col">Output</th>
                    <th class="num-col">Total</th>
                  </tr>
                  </thead>
                  <tbody>
                  <tr v-for="(modelData, modelName) in day.data.models" :key="modelName">
                    <td class="model-name-col">{{ modelName }}</td>
                    <td class="num-col text-dim">{{ modelData.requests || 0 }}</td>
                    <td class="num-col text-dim">{{ formatCost(modelData.input) }}</td>
                    <td class="num-col text-dim">{{ formatCost(modelData.output) }}</td>
                    <td class="num-col font-bold">{{ formatCost(modelData.total) }}</td>
                  </tr>
                  </tbody>
                </table>
              </div>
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
  max-width: 62.5rem; /* Немного расширил для 4-х карточек */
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

/* --- КАРТОЧКИ --- */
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
    &.request-icon { color: var(--color-info); background: rgba(var(--color-info-rgb), 0.1); } /* Синий для запросов */
  }

  .card-info {
    display: flex; flex-direction: column;
    .label { font-size: 0.8rem; color: var(--color-text-muted); text-transform: uppercase; font-weight: 600; letter-spacing: 0.0313rem; }
    .value { font-size: 1.5rem; font-weight: 800; font-family: 'Fira Code', monospace; margin-top: 0.25rem; }
  }
}

/* --- БЛОК ЗАГОЛОВКА С ФИЛЬТРАМИ --- */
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

/* --- ГРАФИК --- */
.chart-wrapper {
  background: var(--color-card); border: 0.0625rem solid var(--color-border); border-radius: 1rem;
  padding: 1.25rem; margin-bottom: 2.5rem; height: 20rem; /* Слегка увеличил высоту для двух линий */
  box-shadow: 0 0.5rem 1.5rem rgba(0,0,0,0.1);
}

/* --- СПИСОК ПО ДНЯМ --- */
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
</style>