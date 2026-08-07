<!-- src/components/layout/sidebar-right/PanelChatFiles.vue -->
<script setup lang="ts">
/**
 * PanelChatFiles — right-sidebar panel with a single button that opens the Chat Files
 * modal (lists all files attached across the current chat). Toggles `ui.isChatFilesModalOpen`.
 */
import { useUIStore } from '../../../stores/ui';
import BaseButton from '../../ui/BaseButton.vue';
import { Paperclip } from 'lucide-vue-next';

const ui = useUIStore();
</script>

<template>
  <div class="settings-group">
    <label class="group-label">Chat Content & Files</label>
    <BaseButton variant="secondary" size="md" @click="ui.isChatFilesModalOpen = true" style="justify-content: space-between; width: 100%;">
      <div style="display: flex; align-items: center; gap: 0.5rem;">
        <Paperclip :size="16" />
        View Chat Files
      </div>
    </BaseButton>
  </div>
</template>

<style scoped lang="scss">
.settings-group { 
  display: flex; 
  flex-direction: column; 

  :deep(.base-button) {
    background: var(--color-card) !important;
    border: 0.0625rem solid rgba(var(--color-text-muted-rgb, 120, 120, 120), 0.3) !important;
    &:hover {
      background: var(--color-background) !important;
      border-color: var(--color-text-muted) !important;
    }
  }
}
.group-label { font-size: 0.8rem; color: var(--color-text-muted); font-weight: 600; margin-bottom: 0.5rem; }
</style>
