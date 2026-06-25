<!-- src/components/settings/cookie-manager/CookieList.vue -->
<script setup lang="ts">
/**
 * CookieList — table of managed proxy accounts with status badges, activity
 * toggle, telemetry link, cookie-update modal, and delete confirmation.
 * Supports email masking (persisted in localStorage), status filtering, and
 * email sorting. Purely presentational re. data: all mutations are emitted up
 * to the parent (`refresh` / `toggle` / `delete` / `update-cookies`).
 */
import { ref, computed, watch } from 'vue';
import { useRouter } from 'vue-router';
import { type AccountItem, type UpdateAccountPayload, BuildStatus } from '../../../composables/useCookieManager';

import BaseButton from '../../ui/BaseButton.vue';
import BaseBadge from '../../ui/BaseBadge.vue';
import BaseModal from '../../ui/BaseModal.vue';
import BaseInput from '../../ui/BaseInput.vue';
import BaseCheckbox from '../../ui/BaseCheckbox.vue';
import ConfirmButton from '../../ui/ConfirmButton.vue';
import BaseDropdown from '../../ui/BaseDropdown.vue';

import {
  Clock, RefreshCw, CheckCircle2, AlertTriangle,
  Edit2, ChevronUp, ChevronDown, Activity, Eye, EyeOff
} from 'lucide-vue-next';

const props = defineProps<{
  accounts: AccountItem[]; // Proxy accounts to display
  isLoading: boolean; // True while the list is (re)loading; disables refresh and spins the icon
  isSubmitting: boolean; // True while a cookie-update request is in flight (modal save button)
}>();

const emit = defineEmits<{
  (e: 'refresh'): void; // Request a reload of the account list
  (e: 'toggle', account: AccountItem): void; // Toggle the account's active state
  (e: 'delete', id: number): void; // Delete the account by id (after confirm)
  // Update an account's cookies; `onSuccess` is called by the parent to close the modal
  (e: 'update-cookies', id: number, payload: UpdateAccountPayload, onSuccess: () => void): void;
}>();

const router = useRouter();

// --- EMAIL HIDING (GLOBAL STATE) ---
const isEmailVisible = ref(localStorage.getItem('gemini_email_visible') === 'true');
watch(isEmailVisible, (val) => localStorage.setItem('gemini_email_visible', String(val)));

// Return the email as-is when visible, otherwise a masked form (first char + domain)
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

// Open the cookie-update modal for an account, resetting the edit fields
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

// Validate and emit the cookie update for the account being edited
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
const statusFilter = ref<BuildStatus | 'all'>('all');

const toggleSort = () => {
  sortDirection.value = sortDirection.value === 'asc' ? 'desc' : 'asc';
};

const statusOptions = [
  { value: 'all', label: 'All Statuses' },
  { value: BuildStatus.Pending, label: 'Pending' },
  { value: BuildStatus.Building, label: 'Building' },
  { value: BuildStatus.Ready, label: 'Ready' },
  { value: BuildStatus.Error, label: 'Error' },
];

// Apply the status filter, then sort by email in the chosen direction
const sortedAccounts = computed(() => {
  let filtered = props.accounts;
  
  if (statusFilter.value !== 'all') {
    filtered = filtered.filter(a => a.buildStatus === statusFilter.value);
  }

  return [...filtered].sort((a, b) => {
    const comparison = a.email.localeCompare(b.email);
    return sortDirection.value === 'asc' ? comparison : -comparison;
  });
});
</script>

<template>
  <div class="card list-card">
    <div class="card-header list-header">
      <div style="display: flex; align-items: center; gap: 0.75rem;">
        <h3>Managed Accounts ({{ sortedAccounts.length }}{{ statusFilter !== 'all' ? ` / ${accounts.length}` : '' }})</h3>
        <button class="visibility-btn" @click="isEmailVisible = !isEmailVisible" title="Toggle email visibility">
          <Eye v-if="!isEmailVisible" :size="16" />
          <EyeOff v-else :size="16" />
        </button>
      </div>
      <div class="header-actions" style="display: flex; align-items: center; gap: 0.75rem;">
        <div style="width: 150px;">
          <BaseDropdown
            v-model="statusFilter"
            :options="statusOptions"
          />
        </div>
        <BaseButton variant="secondary" size="sm" :disabled="isLoading" @click="emit('refresh')">
          <RefreshCw :size="16" :class="{ 'spinning': isLoading }" /> Refresh
        </BaseButton>
      </div>
    </div>

    <div class="table-container">
      <table class="data-table">
        <thead>
        <tr>
          <th class="col-index"># (ID)</th>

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

          <td class="col-index" data-label="# (ID)">
            <div style="display: flex; flex-direction: column; align-items: center; line-height: 1.2;">
              <span>{{ index + 1 }}</span>
              <span style="font-size: 0.75rem; color: var(--color-text-muted);">id:{{ account.id }}</span>
            </div>
          </td>

          <td class="col-name" data-label="Account Email">
            <div class="name-wrapper">
              <!-- Apply email masking -->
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

    <!-- COOKIE UPDATE MODAL -->
    <BaseModal :is-open="isEditModalOpen" max-width="30rem" @close="closeEditModal">
      <template #header>
        <h3 style="margin: 0; color: var(--color-text-primary);">Update Cookies</h3>
      </template>

      <template #default>
        <div style="margin-bottom: 1.25rem; color: var(--color-text-secondary); font-size: 0.9rem;">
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
  background: var(--color-card); border: 0.0625rem solid var(--color-border); border-radius: 1rem; padding: 1.5rem; box-shadow: 0 0.5rem 1.5rem rgba(0, 0, 0, 0.2);
  @media (max-width: 48rem) { padding: 1rem; }
}

.list-header {
  display: flex; align-items: center; border-bottom: 0.0625rem solid var(--color-border);
  justify-content: space-between; position: sticky; top: -2.5rem; background: var(--color-card); backdrop-filter: blur(0.625rem);
  z-index: 20; margin: -1.5rem -1.5rem 1.5rem -1.5rem; padding: 1.5rem 1.5rem 1rem 1.5rem; border-radius: 1rem 1rem 0 0;
  h3 { margin: 0; font-size: 1.1rem; font-weight: 600; color: var(--color-text-primary); }
  @media (max-width: 48rem) { margin: -1rem -1rem 1rem -1rem; padding: 1rem; }
}

/* Email hide/show button */
.visibility-btn {
  background: none;
  border: none;
  padding: 0.25rem;
  cursor: pointer;
  color: var(--color-text-muted);
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--radius-sm);
  transition: all var(--transition-normal);
  &:hover {
    color: var(--color-text-primary);
    background: rgba(var(--accent-rgb), 0.1);
  }
}

.table-container { width: 100%; overflow-x: auto; }

.data-table {
  width: 100%;
  border-collapse: collapse;
  table-layout: fixed;

  th {
    text-align: left; color: var(--color-text-muted); font-size: 0.75rem; text-transform: uppercase;
    padding: 0 1rem 1rem 1rem; border-bottom: 0.0625rem solid var(--color-border); font-weight: 600;
  }

  th.sortable {
    cursor: pointer;
    transition: color var(--transition-normal);
    user-select: none;

    .th-content {
      display: flex;
      align-items: center;
      gap: 0.375rem;
    }

    .sort-icon {
      display: flex;
      color: var(--color-text-muted);
      transition: color var(--transition-normal), transform 0.2s;
    }

    &:hover {
      color: var(--color-text-primary);
      .sort-icon {
        color: var(--accent-color);
      }
    }
  }

  td { padding: 1rem; border-bottom: 0.0625rem solid var(--color-input); vertical-align: middle; }
  tr:last-child td { border-bottom: none; }

  .col-index { width: 2.8125rem; text-align: center; color: var(--color-text-muted); font-family: 'Fira Code', monospace; }
  .col-name { width: 40%; }
  .col-status { width: 9.375rem; }
  .col-activity { width: 7.5rem; }
  .col-actions { width: 8.125rem; } /* EXPANDED FROM 6.25rem TO 8.125rem FOR THE NEW BUTTON */

  @media (max-width: 48rem) {
    display: block; width: 100%; thead { display: none; } tbody { display: block; width: 100%; }
    tr { display: grid; grid-template-columns: 1fr 1fr; grid-template-areas: "name name" "status activity" "actions actions"; background: var(--color-input); border: 0.0625rem solid var(--color-border); border-radius: var(--radius-xl); padding: 1rem; margin-bottom: 1rem; gap: 1rem; }
    td { display: flex; flex-direction: column; align-items: flex-start; padding: 0; border: none; width: 100% !important; &[data-label]::before { content: attr(data-label); font-size: 0.65rem; color: var(--color-text-muted); text-transform: uppercase; font-weight: 600; margin-bottom: 0.5rem; } }

    .col-index { display: none !important; }
    .col-name { grid-area: name; border-bottom: 0.0625rem solid var(--color-border); padding-bottom: 1rem !important; &::before { display: none; } }
    .col-status { grid-area: status; }
    .col-activity { grid-area: activity; }
    .col-actions { grid-area: actions; margin-top: 0.5rem; align-items: stretch !important; &::before { display: none; } }
  }
}

.name-wrapper { display: flex; align-items: flex-start; gap: 0.75rem; width: 100%; .account-name { flex: 1; min-width: 0; color: var(--color-text-primary); font-weight: 500; font-size: 0.95rem; word-break: break-all; } }

.status-toggle-btn {
  width: 5.25rem;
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
  gap: 0.25rem;
}

.empty-list { text-align: center; padding: 2.5rem; color: var(--color-text-muted); font-style: italic; font-size: 0.9rem; }

.edit-form-grid {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.checkbox-group {
  background: rgba(var(--accent-rgb), 0.05);
  border: 0.0625rem solid rgba(var(--accent-rgb), 0.15);
  padding: 1rem;
  border-radius: var(--radius-xl);
  margin-top: 0.5rem;
}

.update-hint {
  margin: 0.625rem 0 0 0;
  font-size: 0.8rem;
  line-height: 1.4;
  color: var(--color-text-secondary);

  strong {
    color: var(--color-text-primary);
  }
}
</style>