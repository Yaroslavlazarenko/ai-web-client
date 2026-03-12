<!-- src/views/StatsView.vue -->
<script setup lang="ts">
import { computed } from 'vue';
import { useRouter } from 'vue-router';
import { useStatsStore } from '../stores/stats';
import BaseButton from '../components/ui/BaseButton.vue';
import { ArrowLeft, TrendingUp, Download, Upload, Calendar } from 'lucide-vue-next';

const router = useRouter();
const statsStore = useStatsStore();

const formatCost = (val: number) => '$' + val.toFixed(4);

// Сортируем дни по убыванию (сначала новые)
const sortedDays = computed(() => {
  return Object.keys(statsStore.dailyStats)
      .sort((a, b) => b.localeCompare(a))
      .map(date => ({
        date,
        data: statsStore.dailyStats[date]
      }));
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
          <p class="subtitle">Global cost estimation over all time</p>
        </div>
      </div>
    </header>

    <main class="page-content">
      <div class="content-container">

        <!-- ГЛОБАЛЬНЫЕ СУММЫ (КРУПНЫЕ КАРТОЧКИ) -->
        <div class="overview-grid">
          <div class="stat-card highlight">
            <div class="card-icon"><TrendingUp :size="24" /></div>
            <div class="card-info">
              <span class="label">Total Saved</span>
              <span class="value">{{ formatCost(statsStore.totalSaved.total) }}</span>
            </div>
          </div>
          <div class="stat-card">
            <div class="card-icon input-icon"><Upload :size="24" /></div>
            <div class="card-info">
              <span class="label">Input & Cache</span>
              <span class="value">{{ formatCost(statsStore.totalSaved.input) }}</span>
            </div>
          </div>
          <div class="stat-card">
            <div class="card-icon output-icon"><Download :size="24" /></div>
            <div class="card-info">
              <span class="label">Output</span>
              <span class="value">{{ formatCost(statsStore.totalSaved.output) }}</span>
            </div>
          </div>
        </div>

        <!-- ДЕТАЛИЗАЦИЯ ПО ДНЯМ -->
        <h2 class="section-title">Daily Breakdown</h2>

        <div v-if="sortedDays.length === 0" class="empty-state">
          No data yet. Start chatting to see your savings!
        </div>

        <div class="days-list">
          <div v-for="day in sortedDays" :key="day.date" class="day-block">
            <div class="day-header">
              <div class="day-title">
                <Calendar :size="16" />
                <span>{{ day.date }}</span>
              </div>
              <div class="day-total">{{ formatCost(day.data.total) }}</div>
            </div>

            <div class="table-wrapper">
              <table class="stats-table">
                <thead>
                <tr>
                  <th>Model</th>
                  <th class="num-col">Input</th>
                  <th class="num-col">Output</th>
                  <th class="num-col">Total</th>
                </tr>
                </thead>
                <tbody>
                <tr v-for="(modelData, modelName) in day.data.models" :key="modelName">
                  <td class="model-name-col">{{ modelName }}</td>
                  <td class="num-col text-dim">{{ formatCost(modelData.input) }}</td>
                  <td class="num-col text-dim">{{ formatCost(modelData.output) }}</td>
                  <td class="num-col font-bold">{{ formatCost(modelData.total) }}</td>
                </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>

      </div>
    </main>
  </div>
</template>

<style scoped lang="scss">
.page-layout {
  display: flex; flex-direction: column; height: 100%; width: 100%;
  background-color: #121212; color: #fff; overflow: hidden;
}

.page-header {
  background-color: #171717; border-bottom: 1px solid #2a2a2a; padding: 16px 0; flex-shrink: 0;
}

.header-container {
  max-width: 900px; margin: 0 auto; padding: 0 32px; display: flex; align-items: center; gap: 24px;
}

.back-link {
  color: #888; padding: 8px 16px 8px 12px; border-radius: 8px; white-space: nowrap;
  &:hover { color: #fff; background: rgba(255, 255, 255, 0.1); }
}

.title-section {
  display: flex; align-items: center; gap: 16px; flex-wrap: wrap;
  h1 { margin: 0; font-size: 1.25rem; font-weight: 700; color: #fff; }
  .subtitle { margin: 0; color: #666; font-size: 0.85rem; border-left: 1px solid #333; padding-left: 16px; }
}

.page-content {
  flex: 1; overflow-y: auto; padding: 32px 0;
  &::-webkit-scrollbar { width: 8px; }
  &::-webkit-scrollbar-thumb { background: #333; border-radius: 10px; &:hover { background: #444; } }
}

.content-container {
  max-width: 900px; margin: 0 auto; padding: 0 32px;
}

/* --- КАРТОЧКИ --- */
.overview-grid {
  display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 20px; margin-bottom: 40px;
}

.stat-card {
  background: #1e1e1e; border: 1px solid #2a2a2a; border-radius: 16px; padding: 20px;
  display: flex; align-items: center; gap: 16px; box-shadow: 0 8px 24px rgba(0,0,0,0.1);

  &.highlight {
    border-color: rgba(46, 204, 113, 0.4);
    background: linear-gradient(145deg, #1e1e1e 0%, rgba(46, 204, 113, 0.05) 100%);
    .card-icon { color: #2ecc71; background: rgba(46, 204, 113, 0.1); }
    .value { color: #2ecc71; }
  }

  .card-icon {
    display: flex; align-items: center; justify-content: center;
    width: 48px; height: 48px; border-radius: 12px;
    background: rgba(255, 255, 255, 0.05); color: #aaa;
    &.input-icon { color: #3498db; background: rgba(52, 152, 219, 0.1); }
    &.output-icon { color: #e74c3c; background: rgba(231, 76, 60, 0.1); }
  }

  .card-info {
    display: flex; flex-direction: column;
    .label { font-size: 0.8rem; color: #888; text-transform: uppercase; font-weight: 600; letter-spacing: 0.5px; }
    .value { font-size: 1.5rem; font-weight: 800; font-family: 'Fira Code', monospace; margin-top: 4px; }
  }
}

/* --- СПИСОК ПО ДНЯМ --- */
.section-title {
  font-size: 1.1rem; color: #fff; margin-bottom: 20px; border-bottom: 1px solid #333; padding-bottom: 10px;
}

.empty-state { text-align: center; padding: 40px; color: #666; font-style: italic; }

.days-list { display: flex; flex-direction: column; gap: 24px; }

.day-block {
  background: #1a1a1a; border: 1px solid #252525; border-radius: 12px; overflow: hidden;
}

.day-header {
  display: flex; justify-content: space-between; align-items: center;
  background: #222; padding: 12px 20px; border-bottom: 1px solid #333;

  .day-title { display: flex; align-items: center; gap: 8px; font-weight: 600; color: #ddd; }
  .day-total { font-weight: 700; color: #2ecc71; font-family: 'Fira Code', monospace; }
}

.table-wrapper { overflow-x: auto; }

.stats-table {
  width: 100%; border-collapse: collapse; font-size: 0.9rem;

  th { text-align: left; padding: 12px 20px; color: #888; font-weight: 500; font-size: 0.8rem; text-transform: uppercase; border-bottom: 1px solid #2a2a2a; }
  td { padding: 12px 20px; border-bottom: 1px solid #252525; vertical-align: middle; }
  tr:last-child td { border-bottom: none; }
  tr:hover td { background: rgba(255,255,255,0.02); }

  .model-name-col { font-weight: 500; color: #ccc; }
  .num-col { text-align: right; font-family: 'Fira Code', monospace; }
  .text-dim { color: #777; }
  .font-bold { font-weight: 600; color: #fff; }
}

@media (max-width: 768px) {
  .header-container { flex-direction: column; align-items: flex-start; gap: 12px; padding: 0 20px; }
  .content-container { padding: 0 16px; }
  .title-section .subtitle { border-left: none; padding-left: 0; }
  .stats-table { th, td { padding: 10px 12px; } }
}
</style>