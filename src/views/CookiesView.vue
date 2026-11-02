<!-- src/views/CookiesView.vue -->
<script setup lang="ts">
// DEPRECATED / CANDIDATE FOR REMOVAL: Hidden from sidebar; may be removed in future cleanups.
// CookiesView — the /cookies route: manage the proxy's Google accounts via
// CookieManager. Gated behind an API key (shows a locked state otherwise), with a
// back link to the chat.
import { useAuthStore } from '../stores/auth';
import { useRouter } from 'vue-router';
import CookieManager from '../components/settings/CookieManager.vue';
import BaseButton from '../components/ui/BaseButton.vue';
import { ArrowLeft, LockKeyhole, Info } from 'lucide-vue-next';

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
  background-color: var(--color-background);
  color: var(--color-text-primary);
  overflow: hidden;
}

.page-header {
  background-color: var(--color-sidebar);
  border-bottom: 0.0625rem solid var(--color-border);
  padding: 1rem 0;
  flex-shrink: 0;
}

.header-container {
  max-width: 62.5rem;
  margin: 0 auto;
  padding: 0 2rem;
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: space-between; /* Spreads the title and button to opposite edges */
  gap: 1.5rem;

  @media (max-width: 48rem) {
    flex-direction: column;
    align-items: flex-start;
    gap: 1rem;
    padding: 0 1.25rem;
  }
}

.header-left {
  display: flex;
  align-items: center;
  gap: 1.5rem;

  @media (max-width: 48rem) {
    flex-direction: column;
    align-items: flex-start;
    gap: 1rem;
  }
}

.back-link {
  color: var(--color-text-muted);
  padding: 0.5rem 1rem 0.5rem 0.75rem;
  border-radius: 0.5rem;
  white-space: nowrap;

  &:hover {
    color: var(--color-text-primary);
    background: rgba(var(--accent-rgb), 0.1);
  }
}

.title-section {
  display: flex;
  align-items: center;
  gap: 1rem;
  flex-wrap: wrap;

  @media (max-width: 48rem) {
    flex-direction: column;
    align-items: flex-start;
    gap: 0.375rem;
  }

  h1 {
    margin: 0;
    font-size: 1.25rem;
    font-weight: 700;
    color: var(--color-text-primary);
    white-space: nowrap;
  }

  .subtitle {
    margin: 0;
    color: var(--color-text-muted);
    font-size: 0.85rem;
    border-left: 0.0625rem solid var(--color-border);
    padding-left: 1rem;

    @media (max-width: 48rem) {
      border-left: none;
      padding-left: 0;
    }
  }
}

.metrics-btn {
  background: var(--color-card) !important;
  border: 0.0625rem solid rgba(var(--color-text-muted-rgb, 120, 120, 120), 0.3) !important;
  &:hover {
    background: var(--color-background) !important;
    border-color: var(--color-text-muted) !important;
  }
  @media (max-width: 48rem) {
    width: 100%;
  }
}

.page-content {
  flex: 1;
  overflow-y: auto;
  padding: 2rem 0;

  &::-webkit-scrollbar { width: 0.5rem; }
  &::-webkit-scrollbar-track { background: transparent; }
  &::-webkit-scrollbar-thumb { background: var(--color-border); border-radius: var(--radius-lg); &:hover { background: var(--color-border-hover); } }
}

.content-container {
  max-width: 62.5rem;
  margin: 0 auto;
  padding: 0 2rem;

  @media (max-width: 48rem) {
    padding: 0 1.25rem;
  }
}

.info-alert {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  background: rgba(var(--accent-rgb), 0.05);
  border: 0.0625rem solid rgba(var(--accent-rgb), 0.2);
  padding: 0.875rem 1.25rem;
  border-radius: var(--radius-xl);
  margin-bottom: 1.5rem;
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
  padding: 5rem 1.25rem;
  background: var(--color-background-soft);
  border-radius: 1.25rem;
  border: 0.0625rem dashed var(--color-border);

  .empty-icon {
    color: var(--color-text-muted);
    margin-bottom: 1.25rem;
  }

  h2 { margin: 0 0 0.625rem; color: var(--color-text-primary); }
  p { color: var(--color-text-muted); max-width: 20rem; margin-bottom: 1.5rem; }
}
</style>