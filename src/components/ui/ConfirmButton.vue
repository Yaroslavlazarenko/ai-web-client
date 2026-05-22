<!-- src/components/ui/ConfirmButton.vue -->
<script setup lang="ts">
import { computed } from 'vue';
import { useConfirm } from '../../composables/useConfirm';
import BaseButton from './BaseButton.vue';
import { Trash2, Check } from 'lucide-vue-next';

const props = withDefaults(defineProps<{
  id: string | number;
  size?: 'sm' | 'md' | 'lg' | 'icon';
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  title?: string;
  confirmTitle?: string;
  disabled?: boolean;
}>(), {
  size: 'icon',
  variant: 'ghost',
  title: 'Delete',
  confirmTitle: 'Click again to confirm',
  disabled: false
});

const emit = defineEmits(['confirm', 'click']);
const { confirmingId, trigger } = useConfirm();

const showConfirm = computed(() => confirmingId.value === props.id);

const handleClick = (e: Event) => {
  e.preventDefault();
  e.stopPropagation();
  emit('click', e); // Прокидываем клик дальше, если родителю нужно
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