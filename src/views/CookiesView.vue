<!-- src/views/CookiesView.vue -->
<script setup lang="ts">
import { useAuthStore } from '../stores/auth';
import { useRouter } from 'vue-router';
import CookieManager from '../components/settings/CookieManager.vue';
import BaseButton from '../components/ui/BaseButton.vue';
import { ArrowLeft, LockKeyhole, Info, Activity } from 'lucide-vue-next';

const auth = useAuthStore();
const router = useRouter();
</script>

<template>
  <div class="page-layout">
    <header class="page-header">
      <div class="header-container">

        <div class="header-left">
          <BaseButton variant="ghost" class="back-link" @click="router.push('/')">
            <ArrowLeft :size="16" />
            <span>Back to Chat</span>
          </BaseButton>

          <div class="title-section">
            <h1>Proxy Configuration</h1>
            <p class="subtitle">Manage Gemini Cookie Accounts</p>
          </div>
        </div>

        <!-- КНОПКА ПЕРЕХОДА К СТАТИСТИКЕ -->
        <BaseButton variant="secondary" class="metrics-btn" @click="router.push('/metrics')">
          <Activity :size="16" style="color: var(--accent-color)" />
          <span>View Telemetry</span>
        </BaseButton>

      </div>
    </header>

    <main class="page-content">
      <div class="content-container">
        <template v-if="auth.apiKey">
          <div class="info-alert">
            <Info :size="18" />
            <p>These accounts are used by the proxy bridge to bypass standard API limitations.</p>
          </div>
          <CookieManager />
        </template>

        <div v-else class="empty-state">
          <LockKeyhole class="empty-icon" :size="48" />
          <h2>Authentication Required</h2>
          <p>Please configure your API Key in the main chat settings before managing proxy cookies.</p>
          <BaseButton variant="primary" size="lg" @click="router.push('/')">Go to Chat</BaseButton>
        </div>
      </div>
    </main>
  </div>
</template>

<style lang="scss" scoped>
.page-layout {
  display: flex;
  flex-direction: column;
  height: 100%;
  width: 100%;
  background-color: #121212;
  color: #fff;
  overflow: hidden;
}

.page-header {
  background-color: #171717;
  border-bottom: 1px solid #2a2a2a;
  padding: 16px 0;
  flex-shrink: 0;
}

.header-container {
  max-width: 1000px;
  margin: 0 auto;
  padding: 0 32px;
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: space-between; /* Разносит заголовок и кнопку по краям */
  gap: 24px;

  @media (max-width: 768px) {
    flex-direction: column;
    align-items: flex-start;
    gap: 16px;
    padding: 0 20px;
  }
}

.header-left {
  display: flex;
  align-items: center;
  gap: 24px;

  @media (max-width: 768px) {
    flex-direction: column;
    align-items: flex-start;
    gap: 16px;
  }
}

.back-link {
  color: #888;
  padding: 8px 16px 8px 12px;
  border-radius: 8px;
  white-space: nowrap;

  &:hover {
    color: #fff;
    background: rgba(255, 255, 255, 0.1);
  }
}

.title-section {
  display: flex;
  align-items: center;
  gap: 16px;
  flex-wrap: wrap;

  @media (max-width: 768px) {
    flex-direction: column;
    align-items: flex-start;
    gap: 6px;
  }

  h1 {
    margin: 0;
    font-size: 1.25rem;
    font-weight: 700;
    color: #fff;
    white-space: nowrap;
  }

  .subtitle {
    margin: 0;
    color: #666;
    font-size: 0.85rem;
    border-left: 1px solid #333;
    padding-left: 16px;

    @media (max-width: 768px) {
      border-left: none;
      padding-left: 0;
    }
  }
}

.metrics-btn {
  @media (max-width: 768px) {
    width: 100%;
  }
}

.page-content {
  flex: 1;
  overflow-y: auto;
  padding: 32px 0;

  &::-webkit-scrollbar { width: 8px; }
  &::-webkit-scrollbar-track { background: transparent; }
  &::-webkit-scrollbar-thumb { background: #333; border-radius: 10px; &:hover { background: #444; } }
}

.content-container {
  max-width: 1000px;
  margin: 0 auto;
  padding: 0 32px;

  @media (max-width: 768px) {
    padding: 0 20px;
  }
}

.info-alert {
  display: flex;
  align-items: center;
  gap: 12px;
  background: rgba(var(--accent-rgb), 0.05);
  border: 1px solid rgba(var(--accent-rgb), 0.2);
  padding: 14px 20px;
  border-radius: 12px;
  margin-bottom: 24px;
  color: var(--accent-color);
  font-size: 0.85rem;

  p { margin: 0; }
}

.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  padding: 80px 20px;
  background: #1a1a1a;
  border-radius: 20px;
  border: 1px dashed #333;

  .empty-icon {
    color: #444;
    margin-bottom: 20px;
  }

  h2 { margin: 0 0 10px; color: #fff; }
  p { color: #666; max-width: 320px; margin-bottom: 24px; }
}
</style>