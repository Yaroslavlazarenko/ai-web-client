<!-- src/components/ui/ConfirmButton.vue -->
<script setup lang="ts">
/**
 * ConfirmButton — two-tap destructive action button (built on BaseButton).
 * First tap arms the confirm state (switches to the danger variant + check icon);
 * a second tap within the `useConfirm` window emits `confirm`. Confirm state is
 * keyed by `id` so only one button is armed at a time. Defaults to an icon-sized
 * trash button. Use for delete/destructive actions that need a guard.
 */
import { computed } from 'vue';
import { useConfirm } from '../../composables/useConfirm';
import BaseButton from './BaseButton.vue';
import { Trash2, Check } from 'lucide-vue-next';

const props = withDefaults(defineProps<{
  id: string | number; // Unique key identifying this button in the shared confirm state
  size?: 'sm' | 'md' | 'lg' | 'icon'; // Underlying BaseButton size
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger'; // Variant used in the un-armed (idle) state
  title?: string; // Tooltip shown in the idle state
  confirmTitle?: string; // Tooltip shown while armed (awaiting the confirming tap)
  disabled?: boolean; // Disables the button
}>(), {
  size: 'icon',
  variant: 'ghost',
  title: 'Delete',
  confirmTitle: 'Click again to confirm',
  disabled: false
});

// `confirm` fires on the second (confirming) tap; `click` forwards every raw click
const emit = defineEmits(['confirm', 'click']);
const { confirmingId, trigger } = useConfirm();

// True when this button is the currently-armed one (awaiting confirmation)
const showConfirm = computed(() => confirmingId.value === props.id);

// Forward the click, then arm/confirm via the shared confirm controller
const handleClick = (e: Event) => {
  e.preventDefault();
  e.stopPropagation();
  emit('click', e); // Forward the click in case the parent needs it
  trigger(props.id, () => emit('confirm'));
};
</script>

<template>
  <BaseButton
      class="confirm-btn"
      :class="{ 'confirm-state': showConfirm }"
      :variant="showConfirm ? 'danger' : variant"
      :size="size"
      :disabled="disabled"
      @click="handleClick"
      :title="showConfirm ? confirmTitle : title"
  >
    <Check v-if="showConfirm" :size="14" />
    <Trash2 v-else :size="14" class="trash-icon" />
    <slot></slot>
  </BaseButton>
</template>