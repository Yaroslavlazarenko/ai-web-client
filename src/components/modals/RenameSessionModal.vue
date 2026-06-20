<!-- src/components/modals/RenameSessionModal.vue -->
<script setup lang="ts">
import { ref, watch } from 'vue';
import { useUIStore } from '../../stores/ui';
import { useSessionStore } from '../../stores/sessions';
import BaseModal from '../ui/BaseModal.vue';
import BaseInput from '../ui/BaseInput.vue';
import BaseButton from '../ui/BaseButton.vue';

const ui = useUIStore();
const sessionStore = useSessionStore();
const inputTitle = ref('');

watch(() => ui.renamingSessionId, (newId) => {
  if (newId) {
    const session = sessionStore.sessions.find(s => s.id === newId);
    inputTitle.value = session ? session.title : '';
  }
}, { immediate: true });

const handleSave = () => {
  const title = inputTitle.value.trim();
  if (title && ui.renamingSessionId) {
    const session = sessionStore.sessions.find(s => s.id === ui.renamingSessionId);
    if (session) {
      session.title = title.substring(0, 50);
      sessionStore.triggerSave(session.id);
      sessionStore.triggerCloudSync(session.id);
    }
    ui.renamingSessionId = null;
  }
};
</script>

<template>
  <BaseModal 
    :is-open="!!ui.renamingSessionId" 
    max-width="25rem" 
    @close="ui.renamingSessionId = null"
  >
    <template #header>
      <h2 style="margin: 0; font-size: 1.25rem; font-weight: 700; color: var(--color-text-primary);">Rename Chat</h2>
    </template>

    <template #default>
      <div style="padding: 0.25rem 0;" @keydown.enter="handleSave">
        <BaseInput v-model="inputTitle" label="Chat Title" placeholder="Enter new chat title..." />
      </div>
    </template>

    <template #footer>
      <div style="display: flex; gap: 0.5rem; justify-content: flex-end; width: 100%;">
        <BaseButton variant="ghost" size="sm" @click="ui.renamingSessionId = null">Cancel</BaseButton>
        <BaseButton variant="primary" size="sm" @click="handleSave">Save</BaseButton>
      </div>
    </template>
  </BaseModal>
</template>
