<!-- src/components/layout/sidebar/right/PanelSystemPrompt.vue -->
<script setup lang="ts">
import { useConfigStore } from '../../../stores/config';
import BaseTextarea from '../../ui/BaseTextarea.vue';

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
  </div>
</template>

<style scoped lang="scss">
.settings-group { display: flex; flex-direction: column; }
</style>