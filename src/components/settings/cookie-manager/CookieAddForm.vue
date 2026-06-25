<!-- src/components/settings/cookie-manager/CookieAddForm.vue -->
<script setup lang="ts">
/**
 * CookieAddForm — form card for registering a new proxy account
 * (email + PAPISID/PSID Google cookies + activate flag).
 * Validates that all three fields are present, then emits `submit` with the
 * payload and a success callback the parent invokes to reset the form.
 */
import { ref } from 'vue';
import BaseInput from '../../ui/BaseInput.vue';
import BaseCheckbox from '../../ui/BaseCheckbox.vue';
import BaseButton from '../../ui/BaseButton.vue';
import { Plus } from 'lucide-vue-next';
import type { AddAccountPayload } from '../../../composables/useCookieManager';

defineProps<{ isSubmitting: boolean }>(); // Disables/loads the submit button while a request is in flight

const emit = defineEmits<{
  // Fired on valid submit; `onSuccess` is called by the parent to clear the form
  (e: 'submit', payload: AddAccountPayload, onSuccess: () => void): void
}>();

const formEmail = ref('');
const formPapisid = ref('');
const formPsid = ref('');
const formIsActivated = ref(true);

// Validate required fields, build the payload, and emit with a reset callback
const handleSubmit = () => {
  if (!formEmail.value || !formPapisid.value || !formPsid.value) return;

  const payload: AddAccountPayload = {
    email: formEmail.value.trim(),
    papisid: formPapisid.value.trim(),
    psid: formPsid.value.trim(),
    isActivated: formIsActivated.value
  };

  emit('submit', payload, () => {
    // This callback is invoked by the parent on a successful response from the server
    formEmail.value = '';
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
      <BaseInput v-model="formEmail" label="Account Email" placeholder="e.g. account@gmail.com" />
      <BaseInput v-model="formPapisid" type="password" label="PAPISID" placeholder="Secure-1PAPISID" />
      <BaseInput v-model="formPsid" type="password" label="PSID" placeholder="Secure-1PSID" />

      <div class="input-group align-bottom pb-2">
        <BaseCheckbox v-model="formIsActivated" label="Activate immediately" />
      </div>

      <div class="input-group align-bottom">
        <BaseButton
            variant="primary"
            size="lg"
            :loading="isSubmitting"
            :disabled="!formEmail || !formPapisid || !formPsid"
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
  background: var(--color-card); border: 0.0625rem solid var(--color-border); border-radius: 1rem; padding: 1.5rem; box-shadow: 0 0.5rem 1.5rem rgba(0, 0, 0, 0.2);
  @media (max-width: 48rem) { padding: 1rem; }
}

.card-header {
  display: flex; align-items: center; gap: 0.75rem; margin-bottom: 1.5rem; padding-bottom: 1rem; border-bottom: 0.0625rem solid var(--color-border);
  h3 { margin: 0; font-size: 1.1rem; font-weight: 600; color: var(--color-text-primary); }
  .icon-plus { color: var(--accent-color); background: rgba(var(--accent-rgb), 0.1); padding: 0.375rem; border-radius: 0.5rem; display: flex; }
}

.form-grid {
  display: grid; grid-template-columns: repeat(auto-fit, minmax(12.5rem, 1fr)); gap: 1.25rem;
  @media (max-width: 48rem) { grid-template-columns: 1fr; gap: 1rem; }
}

.input-group { display: flex; flex-direction: column; gap: 0.5rem; &.align-bottom { justify-content: flex-end; } }
.pb-2 { padding-bottom: 0.5rem; }
</style>