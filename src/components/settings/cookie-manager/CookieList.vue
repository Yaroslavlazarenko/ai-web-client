<!-- src/components/settings/cookie-manager/CookieList.vue -->
<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import { useRouter } from 'vue-router';
import { type AccountItem, type UpdateAccountPayload, BuildStatus } from '../../../composables/useCookieManager';

import BaseButton from '../../ui/BaseButton.vue';
import BaseBadge from '../../ui/BaseBadge.vue';
import BaseModal from '../../ui/BaseModal.vue';
import BaseInput from '../../ui/BaseInput.vue';
import BaseCheckbox from '../../ui/BaseCheckbox.vue';
import ConfirmButton from '../../ui/ConfirmButton.vue';

import {
  Clock, RefreshCw, CheckCircle2, AlertTriangle,
  Edit2, ChevronUp, ChevronDown, Activity, Eye, EyeOff
} from 'lucide-vue-next';

const props = defineProps<{
  accounts: AccountItem[];
  isLoading: boolean;
  isSubmitting: boolean;
}>();

const emit = defineEmits<{
  (e: 'refresh'): void;
  (e: 'toggle', account: AccountItem): void;
  (e: 'delete', id: number): void;
  (e: 'update-cookies', id: number, payload: UpdateAccountPayload, onSuccess: () => void): void;
}>();

const router = useRouter();

// --- СКРЫТИЕ ПОЧТЫ (ГЛОБАЛЬНОЕ СОСТОЯНИЕ) ---
const isEmailVisible = ref(localStorage.getItem('gemini_email_visible') === 'true');
watch(isEmailVisible, (val) => localStorage.setItem('gemini_email_visible', String(val)));

const getDisplayedEmail = (email: string) => {
  if (!email) return 'Unknown';
  if (isEmailVisible.value) return email;

  const parts = email.split('@');
  if (parts.length === 2) {
    return `${parts[0][0]}••••••@${parts[1]}`;
  }
  return '••••••••••••';
};

const viewAccountMetrics = (accountId: number) => {
  router.push({ name: 'metrics', query: { account: accountId.toString() } });
};

const isEditModalOpen = ref(false);
const editingAccount = ref<AccountItem | null>(null);
const editPapisid = ref('');
const editPsid = ref('');
const editSoftUpdate = ref(true);

const openEditModal = (account: AccountItem) => {
  editingAccount.value = account;
  editPapisid.value = '';
  editPsid.value = '';
  editSoftUpdate.value = true;
  isEditModalOpen.value = true;
};

const closeEditModal = () => {
  isEditModalOpen.value = false;
  editingAccount.value = null;
};

const submitEdit = () => {
  if (!editingAccount.value || !editPapisid.value || !editPsid.value) return;

  emit('update-cookies', editingAccount.value.id, {
    papisid: editPapisid.value.trim(),
    psid: editPsid.value.trim(),
    softUpdate: editSoftUpdate.value
  }, () => {
    closeEditModal();
  });
};

const sortDirection = ref<'asc' | 'desc'>('asc');

const toggleSort = () => {
  sortDirection.value = sortDirection.value === 'asc' ? 'desc' : 'asc';
};

const sortedAccounts = computed(() => {
  return [...props.accounts].sort((a, b) => {
    const comparison = a.email.localeCompare(b.email);
    return sortDirection.value === 'asc' ? comparison : -comparison;
  });
});
</script>

<template>
  <div class="card list-card">
    <div class="card-header list-header">
      <div style="display: flex; align-items: center; gap: 12px;">
        <h3>Managed Accounts ({{ accounts.length }})</h3>
        <button class="visibility-btn" @click="isEmailVisible = !isEmailVisible" title="Toggle email visibility">
          <Eye v-if="!isEmailVisible" :size="16" />
          <EyeOff v-else :size="16" />
        </button>
      </div>
      <BaseButton variant="secondary" size="sm" :disabled="isLoading" @click="emit('refresh')">
        <RefreshCw :size="16" :class="{ 'spinning': isLoading }" /> Refresh
      </BaseButton>
    </div>

    <div class="table-container">
      <table class="data-table">
        <thead>
        <tr>
          <th class="col-index">#</th>

          <th class="col-name sortable" @click="toggleSort" title="Sort by Email">
            <div class="th-content">
              Account Email
              <span class="sort-icon">
                <ChevronUp v-if="sortDirection === 'asc'" :size="14" />
                <ChevronDown v-else :size="14" />
              </span>
            </div>
          </th>

          <th class="col-status">Build Status</th>
          <th class="col-activity">Activity</th>
          <th class="col-actions"></th>
        </tr>
        </thead>
        <tbody>
        <tr v-for="(account, index) in sortedAccounts" :key="account.id">

          <td class="col-index" data-label="#">
            {{ index + 1 }}
          </td>

          <td class="col-name" data-label="Account Email">
            <div class="name-wrapper">
              <!-- Применяем маскировку почты -->
              <span class="account-name" :title="isEmailVisible ? account.email : 'Hidden'">
                {{ getDisplayedEmail(account.email) }}
              </span>
            </div>
          </td>

          <td class="col-status" data-label="Build Status">
            <BaseBadge v-if="account.buildStatus === BuildStatus.Pending" variant="warning" size="md">
              <template #icon><Clock :size="14" /></template> Pending
            </BaseBadge>

            <BaseBadge v-else-if="account.buildStatus === BuildStatus.Building" variant="info" size="md">
              <template #icon><RefreshCw :size="14" class="spinning" /></template> Building
            </BaseBadge>

            <BaseBadge v-else-if="account.buildStatus === BuildStatus.Ready" variant="success" size="md">
              <template #icon><CheckCircle2 :size="14" /></template> Ready
            </BaseBadge>

            <BaseBadge v-else-if="account.buildStatus === BuildStatus.Error" variant="error" size="md">
              <template #icon><AlertTriangle :size="14" /></template> Error
            </BaseBadge>

            <BaseBadge v-else variant="default" size="md">
              Unknown
            </BaseBadge>
          </td>

          <td class="col-activity" data-label="Activity">
            <BaseButton
                :variant="account.isActive ? 'secondary' : 'ghost'"
                size="sm"
                class="status-toggle-btn"
                :class="{ 'is-active': account.isActive }"
                @click="emit('toggle', account)"
            >
              {{ account.isActive ? 'Active' : 'Inactive' }}
            </BaseButton>
          </td>

          <td class="col-actions" data-label="">
            <div class="actions-group">
              <BaseButton
                  variant="ghost"
                  size="sm"
                  @click="viewAccountMetrics(account.id)"
                  title="View Telemetry"
              >
                <Activity :size="16" style="color: var(--accent-color);" />
              </BaseButton>

              <BaseButton
                  variant="ghost"
                  size="sm"
                  @click="openEditModal(account)"
                  title="Update Cookies"
              >
                <Edit2 :size="16" />
              </BaseButton>

              <ConfirmButton
                  :id="account.id"
                  size="sm"
                  @confirm="emit('delete', account.id)"
                  title="Delete Account"
              />
            </div>
          </td>

        </tr>
        </tbody>
      </table>

      <div v-if="accounts.length === 0 && !isLoading" class="empty-list">
        No proxy accounts added yet.
      </div>
    </div>

    <!-- МОДАЛКА ОБНОВЛЕНИЯ КУКИСОВ -->
    <BaseModal :is-open="isEditModalOpen" max-width="480px" @close="closeEditModal">
      <template #header>
        <h3 style="margin: 0; color: #fff;">Update Cookies</h3>
      </template>

      <template #default>
        <div style="margin-bottom: 20px; color: #aaa; font-size: 0.9rem;">
          Updating credentials for <strong>{{ getDisplayedEmail(editingAccount?.email || '') }}</strong>
        </div>

        <div class="edit-form-grid">
          <BaseInput v-model="editPapisid" type="password" label="New PAPISID" placeholder="Secure-1PAPISID" />
          <BaseInput v-model="editPsid" type="password" label="New PSID" placeholder="Secure-1PSID" />

          <div class="checkbox-group">
            <BaseCheckbox v-model="editSoftUpdate" label="Soft Update (Background Rebuild)" />

            <p class="update-hint">
              <template v-if="editSoftUpdate">
                <strong>Zero Downtime:</strong> Account remains active and usable in the proxy pool while rebuilding. The URL will swap seamlessly once ready.
              </template>
              <template v-else>
                <strong>Hard Reset:</strong> Account is immediately pulled from the active pool until the rebuild finishes. Best for dead/broken accounts.
              </template>
            </p>
          </div>
        </div>
      </template>

      <template #footer>
        <BaseButton variant="ghost" @click="closeEditModal">Cancel</BaseButton>
        <BaseButton
            variant="primary"
            :loading="isSubmitting"
            :disabled="!editPapisid || !editPsid"
            @click="submitEdit"
        >
          Save & Rebuild
        </BaseButton>
      </template>
    </BaseModal>

  </div>
</template>

<style scoped lang="scss">
@keyframes spin { to { transform: rotate(360deg); } }
.spinning { animation: spin 1.5s linear infinite; }

.card {
  background: #1e1e1e; border: 1px solid #2a2a2a; border-radius: 16px; padding: 24px; box-shadow: 0 8px 24px rgba(0, 0, 0, 0.2);
  @media (max-width: 768px) { padding: 16px; }
}

.list-header {
  display: flex; align-items: center; border-bottom: 1px solid #2a2a2a;
  justify-content: space-between; position: sticky; top: -40px; background: rgba(30, 30, 30, 0.95); backdrop-filter: blur(10px);
  z-index: 20; margin: -24px -24px 24px -24px; padding: 24px 24px 16px 24px; border-radius: 16px 16px 0 0;
  h3 { margin: 0; font-size: 1.1rem; font-weight: 600; color: #fff; }
  @media (max-width: 768px) { margin: -16px -16px 16px -16px; padding: 16px; }
}

/* Кнопка скрытия/отображения почты */
.visibility-btn {
  background: none;
  border: none;
  padding: 4px;
  cursor: pointer;
  color: #888;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 4px;
  transition: all 0.2s;
  &:hover {
    color: #fff;
    background: rgba(255, 255, 255, 0.1);
  }
}

.table-container { width: 100%; overflow-x: auto; }

.data-table {
  width: 100%;
  border-collapse: collapse;
  table-layout: fixed;

  th {
    text-align: left; color: #777; font-size: 0.75rem; text-transform: uppercase;
    padding: 0 16px 16px 16px; border-bottom: 1px solid #333; font-weight: 600;
  }

  th.sortable {
    cursor: pointer;
    transition: color 0.2s;
    user-select: none;

    .th-content {
      display: flex;
      align-items: center;
      gap: 6px;
    }

    .sort-icon {
      display: flex;
      color: #555;
      transition: color 0.2s, transform 0.2s;
    }

    &:hover {
      color: #fff;
      .sort-icon {
        color: var(--accent-color);
      }
    }
  }

  td { padding: 16px; border-bottom: 1px solid #252525; vertical-align: middle; }
  tr:last-child td { border-bottom: none; }

  .col-index { width: 45px; text-align: center; color: #666; font-family: 'Fira Code', monospace; }
  .col-name { width: 40%; }
  .col-status { width: 150px; }
  .col-activity { width: 120px; }
  .col-actions { width: 130px; } /* РАСШИРЕНО С 100px до 130px ДЛЯ НОВОЙ КНОПКИ */

  @media (max-width: 768px) {
    display: block; width: 100%; thead { display: none; } tbody { display: block; width: 100%; }
    tr { display: grid; grid-template-columns: 1fr 1fr; grid-template-areas: "name name" "status activity" "actions actions"; background: #252525; border: 1px solid #333; border-radius: 12px; padding: 16px; margin-bottom: 16px; gap: 16px; }
    td { display: flex; flex-direction: column; align-items: flex-start; padding: 0; border: none; width: 100% !important; &[data-label]::before { content: attr(data-label); font-size: 0.65rem; color: #888; text-transform: uppercase; font-weight: 600; margin-bottom: 8px; } }

    .col-index { display: none !important; }
    .col-name { grid-area: name; border-bottom: 1px solid #333; padding-bottom: 16px !important; &::before { display: none; } }
    .col-status { grid-area: status; }
    .col-activity { grid-area: activity; }
    .col-actions { grid-area: actions; margin-top: 8px; align-items: stretch !important; &::before { display: none; } }
  }
}

.name-wrapper { display: flex; align-items: flex-start; gap: 12px; width: 100%; .account-name { flex: 1; min-width: 0; color: #fff; font-weight: 500; font-size: 0.95rem; word-break: break-all; } }

.status-toggle-btn {
  width: 84px;
  &.is-active {
    color: var(--accent-color) !important;
    border-color: rgba(var(--accent-rgb), 0.3) !important;
    background: rgba(var(--accent-rgb), 0.1) !important;

    &:hover {
      background: rgba(var(--accent-rgb), 0.15) !important;
      border-color: rgba(var(--accent-rgb), 0.5) !important;
    }
  }
}

.actions-group {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 4px;
}

.empty-list { text-align: center; padding: 40px; color: #666; font-style: italic; font-size: 0.9rem; }

.edit-form-grid {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.checkbox-group {
  background: rgba(var(--accent-rgb), 0.05);
  border: 1px solid rgba(var(--accent-rgb), 0.15);
  padding: 16px;
  border-radius: 12px;
  margin-top: 8px;
}

.update-hint {
  margin: 10px 0 0 0;
  font-size: 0.8rem;
  line-height: 1.4;
  color: #aaa;

  strong {
    color: #eee;
  }
}
</style>