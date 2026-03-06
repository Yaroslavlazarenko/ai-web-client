<!-- src/components/settings/cookie-manager/CookieAddForm.vue -->
<script setup lang="ts">
import { ref } from 'vue';
import BaseInput from '../../ui/BaseInput.vue';
import BaseCheckbox from '../../ui/BaseCheckbox.vue';
import BaseButton from '../../ui/BaseButton.vue';
import { Plus } from 'lucide-vue-next';
import type { NewCookiePayload } from '../../../composables/useCookieManager';

defineProps<{ isSubmitting: boolean }>();

const emit = defineEmits<{
  (e: 'submit', payload: NewCookiePayload, onSuccess: () => void): void
}>();

const formName = ref('');
const formPapisid = ref('');
const formPsid = ref('');
const formIsActive = ref(true);

const handleSubmit = () => {
  if (!formName.value || !formPapisid.value || !formPsid.value) return;

  const payload: NewCookiePayload = {
    name: formName.value.trim(),
    google_papisid: formPapisid.value.trim(),
    google_psid: formPsid.value.trim(),
    is_active: formIsActive.value
  };

  emit('submit', payload, () => {
    // Этот коллбэк вызовется из родителя при успешном ответе от сервера
    formName.value = '';
    formPapisid.value = '';
    formPsid.value = '';
  });
};
</script>

<template>
  <div class="card form-card">
    <div class="card-header">
      <div class="icon-plus"><Plus :size="20" stroke-width="3" /></div>
      <h3>Add Proxy Account</h3>
    </div>

    <div class="form-grid">
      <BaseInput v-model="formName" label="Account Name" placeholder="e.g. account@gmail.com" />
      <BaseInput v-model="formPapisid" type="password" label="PAPISID" placeholder="Secure-1PAPISID" />
      <BaseInput v-model="formPsid" type="password" label="PSID" placeholder="Secure-1PSID" />

      <div class="input-group align-bottom pb-2">
        <BaseCheckbox v-model="formIsActive" label="Enabled by default" />
      </div>

      <div class="input-group align-bottom">
        <BaseButton
            variant="primary"
            size="lg"
            :loading="isSubmitting"
            :disabled="!formName || !formPapisid || !formPsid"
            @click="handleSubmit"
            style="width: 100%;"
        >
          Add Account
        </BaseButton>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.card {
  background: #1e1e1e; border: 1px solid #2a2a2a; border-radius: 16px; padding: 24px; box-shadow: 0 8px 24px rgba(0, 0, 0, 0.2);
  @media (max-width: 768px) { padding: 16px; }
}

.card-header {
  display: flex; align-items: center; gap: 12px; margin-bottom: 24px; padding-bottom: 16px; border-bottom: 1px solid #2a2a2a;
  h3 { margin: 0; font-size: 1.1rem; font-weight: 600; color: #fff; }
  .icon-plus { color: var(--accent-color); background: rgba(var(--accent-rgb), 0.1); padding: 6px; border-radius: 8px; display: flex; }
}

.form-grid {
  display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 20px;
  @media (max-width: 768px) { grid-template-columns: 1fr; gap: 16px; }
}

.input-group { display: flex; flex-direction: column; gap: 8px; &.align-bottom { justify-content: flex-end; } }
.pb-2 { padding-bottom: 8px; }
</style>