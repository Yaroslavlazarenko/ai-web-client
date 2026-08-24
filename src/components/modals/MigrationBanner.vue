<!-- src/components/modals/MigrationBanner.vue -->
<script setup lang="ts">
/**
 * MigrationBanner — one-time modal informing users that the site has moved
 * from gateway.example.com to gateway.example.com.
 * Shows on every page load while on the OLD domain. On the NEW domain it
 * never appears. Users can dismiss it, but it will reappear next visit
 * to the old domain (intentionally — they need to migrate).
 */
import { ref, onMounted } from 'vue';
import BaseModal from '../ui/BaseModal.vue';
import BaseButton from '../ui/BaseButton.vue';
import { ArrowRightCircle, AlertTriangle, Download } from 'lucide-vue-next';
import { useUIStore } from '../../stores/ui';

const ui = useUIStore();

const isOpen = ref(false);

const OLD_DOMAIN = 'chat.example.com';
const NEW_URL = 'https://chat.example.com';

onMounted(() => {
  // Only show on the old domain
  if (window.location.hostname === OLD_DOMAIN) {
    isOpen.value = true;
  }
});

const openBackup = () => {
  isOpen.value = false;
  ui.backupModalTab = 'export';
  ui.isBackupModalOpen = true;
};

const goToNewSite = () => {
  window.open(NEW_URL, '_blank');
};

const dismiss = () => {
  isOpen.value = false;
};
</script>

<template>
  <BaseModal
    :is-open="isOpen"
    max-width="30rem"
    @close="dismiss"
  >
    <template #header>
      <div class="migration-header">
        <div class="icon-circle warning">
          <AlertTriangle :size="22" />
        </div>
        <div>
          <h2>We're moving! 📦</h2>
          <p>gateway.example.com is shutting down</p>
        </div>
      </div>
    </template>

    <template #default>
      <div class="migration-body">
        <p class="main-text">
          This domain will stop working soon. We've moved to a new address:
        </p>

        <a :href="NEW_URL" target="_blank" class="new-domain-link">
          chat.example.com
          <ArrowRightCircle :size="16" />
        </a>

        <div class="warning-box">
          <AlertTriangle :size="16" />
          <span>
            Your chats are stored locally in this browser and <strong>will not transfer automatically</strong>.
            Please export a backup before switching. 🙏
          </span>
        </div>

        <div class="steps">
          <div class="step">
            <span class="step-num">1</span>
            <span>Export your data using the <strong>Backup</strong> button below</span>
          </div>
          <div class="step">
            <span class="step-num">2</span>
            <span>Go to the new site and import your backup there</span>
          </div>
        </div>

        <div class="actions">
          <BaseButton variant="ghost" @click="openBackup" class="action-btn">
            <Download :size="16" />
            <span>Backup My Data</span>
          </BaseButton>

          <BaseButton variant="primary" @click="goToNewSite" class="action-btn">
            <ArrowRightCircle :size="16" />
            <span>Go to New Site</span>
          </BaseButton>
        </div>
      </div>
    </template>
  </BaseModal>
</template>

<style scoped lang="scss">
.migration-header {
  display: flex;
  align-items: center;
  gap: 0.875rem;
  width: 100%;

  .icon-circle {
    width: 2.5rem;
    height: 2.5rem;
    border-radius: var(--radius-md);
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;

    &.warning {
      background: rgba(245, 158, 11, 0.12);
      color: #f59e0b;
    }
  }

  h2 {
    margin: 0;
    font-size: 1.25rem;
    font-weight: 600;
    color: var(--color-text-primary);
  }

  p {
    margin: 0.125rem 0 0 0;
    font-size: 0.8rem;
    color: var(--color-text-muted);
  }
}

.migration-body {
  display: flex;
  flex-direction: column;
  gap: 1rem;

  .main-text {
    margin: 0;
    font-size: 0.9rem;
    color: var(--color-text-secondary);
    line-height: 1.5;
  }
}

.new-domain-link {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  padding: 0.75rem 1rem;
  background: rgba(var(--accent-rgb), 0.08);
  border: 0.0625rem solid rgba(var(--accent-rgb), 0.25);
  border-radius: var(--radius-lg);
  color: var(--accent-color);
  font-size: 1.05rem;
  font-weight: 600;
  text-decoration: none;
  transition: all var(--transition-normal);

  &:hover {
    background: rgba(var(--accent-rgb), 0.15);
    border-color: rgba(var(--accent-rgb), 0.4);
  }
}

.warning-box {
  display: flex;
  align-items: flex-start;
  gap: 0.625rem;
  padding: 0.75rem 1rem;
  background: rgba(245, 158, 11, 0.08);
  border: 0.0625rem solid rgba(245, 158, 11, 0.2);
  border-radius: var(--radius-md);
  font-size: 0.825rem;
  color: var(--color-text-secondary);
  line-height: 1.5;

  svg {
    color: #f59e0b;
    flex-shrink: 0;
    margin-top: 0.125rem;
  }
}

.steps {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;

  .step {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    font-size: 0.85rem;
    color: var(--color-text-secondary);

    .step-num {
      width: 1.5rem;
      height: 1.5rem;
      border-radius: var(--radius-round);
      background: var(--color-background-soft);
      color: var(--accent-color);
      font-size: 0.75rem;
      font-weight: 700;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
  }
}

.actions {
  display: flex;
  gap: 0.75rem;
  margin-top: 0.25rem;

  .action-btn {
    flex: 1;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.5rem;
    font-size: 0.85rem;
  }
}
</style>
