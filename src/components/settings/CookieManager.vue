<!-- src/components/settings/CookieManager.vue -->
<script setup lang="ts">
import { useCookieManager } from '../../composables/useCookieManager';
import CookieAddForm from './cookie-manager/CookieAddForm.vue';
import CookieList from './cookie-manager/CookieList.vue';

const {
  accounts,
  isLoading,
  isSubmitting,
  errorMsg,
  fetchAccounts,
  addAccount,
  updateCookies,
  toggleActive,
  deleteAccount
} = useCookieManager();
</script>

<template>
  <div class="manager-container">

    <!-- Баннер с ошибкой -->
    <div v-if="errorMsg" class="error-banner">
      {{ errorMsg }}
    </div>

    <!-- Форма добавления -->
    <CookieAddForm
        :is-submitting="isSubmitting"
        @submit="addAccount"
    />

    <!-- Список аккаунтов -->
    <CookieList
        :accounts="accounts"
        :is-loading="isLoading"
        :is-submitting="isSubmitting"
        @refresh="fetchAccounts"
        @toggle="toggleActive"
        @delete="deleteAccount"
        @update-cookies="updateCookies"
    />

  </div>
</template>

<style scoped lang="scss">
.manager-container {
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
  width: 100%;
}

.error-banner {
  background: rgba(var(--accent-rgb), 0.1);
  color: var(--color-error);
  padding: 0.875rem 1.25rem;
  border-radius: var(--radius-xl);
  border: 0.0625rem solid rgba(255, 107, 107, 0.2);
  font-size: 0.9rem;
  font-weight: 500;
}
</style>