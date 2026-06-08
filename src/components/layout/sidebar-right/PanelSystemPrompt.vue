<!-- src/components/layout/sidebar/right/PanelSystemPrompt.vue -->
<script setup lang="ts">
import { useConfigStore } from '../../../stores/config';
import BaseTextarea from '../../ui/BaseTextarea.vue';
import BaseCheckbox from '../../ui/BaseCheckbox.vue';

const config = useConfigStore();
</script>

<template>
  <div class="settings-group">
    <BaseTextarea
        v-model="config.systemPrompt"
        label="System Instructions"
        placeholder="e.g. You are a helpful assistant..."
        hint="Defines how the model should behave."
        :rows="5"
        auto-resize
    />
    <BaseCheckbox
        v-model="config.includeCurrentTime"
        label="Include current date & timezone"
        class="time-checkbox"
    />
    <BaseCheckbox
        v-model="config.includeMessageTime"
        label="Include message send time"
        class="time-checkbox"
    />
  </div>
</template>

<style scoped lang="scss">
.settings-group { display: flex; flex-direction: column; }
.time-checkbox { margin-top: 0.5rem; }
</style>