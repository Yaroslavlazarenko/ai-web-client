<!-- src/components/settings/CookieManager.vue -->
<script setup lang="ts">
import { useCookieManager } from '../../composables/useCookieManager';
import CookieAddForm from './cookie-manager/CookieAddForm.vue';
import CookieList from './cookie-manager/CookieList.vue';

const {
  cookies,
  isLoading,
  isSubmitting,
  errorMsg,
  fetchCookies,
  addCookie,
  toggleActive,
  deleteCookie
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
        @submit="addCookie"
    />

    <!-- Список аккаунтов -->
    <CookieList
        :cookies="cookies"
        :is-loading="isLoading"
        @refresh="fetchCookies"
        @toggle="toggleActive"
        @delete="deleteCookie"
    />

  </div>
</template>

<style scoped lang="scss">
.manager-container {
  display: flex;
  flex-direction: column;
  gap: 24px;
  width: 100%;
}

.error-banner {
  background: rgba(255, 107, 107, 0.1);
  color: #ff6b6b;
  padding: 14px 20px;
  border-radius: 12px;
  border: 1px solid rgba(255, 107, 107, 0.2);
  font-size: 0.9rem;
  font-weight: 500;
}
</style>