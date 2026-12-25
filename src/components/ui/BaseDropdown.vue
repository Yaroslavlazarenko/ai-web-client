<!-- src/components/ui/BaseDropdown.vue -->
<script setup lang="ts">
/**
 * BaseDropdown — single-select dropdown built from a list of `DropdownOption`s.
 * Renders a trigger button showing the selected label, plus a popover menu with
 * optional per-option descriptions and a check mark on the active item.
 * Closes on outside click / backdrop tap. Use with `v-model` bound to the option value.
 */
import { ref, onMounted, onUnmounted, computed } from 'vue';

export interface DropdownOption {
  value: string | number;
  label: string;
  description?: string; // Optional description under the label
}

const props = defineProps<{
  modelValue: string | number; // Currently selected option value (v-model)
  options: DropdownOption[]; // Selectable options
  placeholder?: string; // Trigger text shown when nothing is selected
  disabled?: boolean; // Disables opening the menu
}>();

// Emitted with the chosen option's value when an item is selected
const emit = defineEmits(['update:modelValue']);

const isOpen = ref(false);
const dropdownRef = ref<HTMLElement | null>(null);

// Resolve the full option object matching the current modelValue (for the trigger label)
const selectedOption = computed(() =>
    props.options.find(opt => opt.value === props.modelValue)
);

const toggle = () => {
  if (!props.disabled) isOpen.value = !isOpen.value;
};

const select = (value: string | number) => {
  emit('update:modelValue', value);
  isOpen.value = false;
};

// Close the menu when a click lands outside the component root
const handleClickOutside = (e: MouseEvent) => {
  if (dropdownRef.value && !dropdownRef.value.contains(e.target as Node)) {
    isOpen.value = false;
  }
};

onMounted(() => document.addEventListener('click', handleClickOutside));
onUnmounted(() => document.removeEventListener('click', handleClickOutside));
</script>

<template>
  <div class="base-dropdown" ref="dropdownRef" :class="{ 'is-disabled': disabled }">
    <!-- Trigger (button) -->
    <button
        type="button"
        class="dropdown-trigger"
        :class="{ 'is-active': isOpen }"
        @click="toggle"
    >
      <span class="selected-label">
        {{ selectedOption ? selectedOption.label : (placeholder || 'Select...') }}
      </span>
      <svg class="chevron" :class="{ 'is-rotated': isOpen }" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <polyline points="6 9 12 15 18 9"></polyline>
      </svg>
    </button>

    <div v-if="isOpen" class="dropdown-backdrop" @click.stop="isOpen = false" @touchstart.stop.prevent="isOpen = false"></div>

    <!-- Dropdown menu -->
    <Transition name="dropdown-fade">
      <div v-if="isOpen" class="dropdown-menu">
        <div class="menu-scroll">
          <button
              v-for="opt in options"
              :key="opt.value"
              type="button"
              class="dropdown-item"
              :class="{ 'is-selected': opt.value === modelValue }"
              @click="select(opt.value)"
          >
            <div class="item-content">
              <span class="item-label">{{ opt.label }}</span>
              <span v-if="opt.description" class="item-desc">{{ opt.description }}</span>
            </div>
            <svg v-if="opt.value === modelValue" class="check-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <polyline points="20 6 9 17 4 12"></polyline>
            </svg>
          </button>
        </div>
      </div>
    </Transition>
  </div>
</template>

<style scoped lang="scss">
.base-dropdown {
  position: relative;
  width: 100%;

  &.is-disabled {
    opacity: 0.5;
    pointer-events: none;
  }
}

.dropdown-trigger {
  width: 100%;
  background: var(--color-input);
  border: 0.0625rem solid rgba(var(--color-text-muted-rgb, 120, 120, 120), 0.3);
  color: var(--color-text-primary);
  padding: 0.625rem 0.875rem;
  border-radius: var(--radius-lg);
  font-size: 0.85rem;
  display: flex;
  justify-content: space-between;
  align-items: center;
  cursor: pointer;
  transition: var(--transition-ui);

  &:hover { background: var(--color-border); border-color: var(--color-text-muted); }
  &.is-active {
    background: var(--color-background-soft);
    border-color: var(--accent-color);
    box-shadow: 0 0 0 0.1875rem rgba(var(--accent-rgb), 0.15);
  }
}

.dropdown-backdrop {
  position: fixed;
  inset: 0;
  z-index: 99;
  background: transparent;
  cursor: default;
}

.selected-label {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.chevron {
  color: var(--color-text-muted);
  transition: transform var(--transition-normal) var(--ease-out);
  flex-shrink: 0;
  &.is-rotated { transform: rotate(180deg); }
}

.dropdown-menu {
  position: absolute;
  top: calc(100% + 0.25rem);
  left: 0;
  right: 0;
  background: var(--color-card);
  border: 0.0625rem solid var(--color-border);
  border-radius: var(--radius-lg);
  box-shadow: 0 0.625rem 1.5625rem rgba(0, 0, 0, 0.5);
  z-index: var(--z-dropdown);
  padding: 0.25rem;
}

.menu-scroll {
  max-height: 15.625rem;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 0.125rem;

  &::-webkit-scrollbar { width: 0.25rem; }
  &::-webkit-scrollbar-thumb { background: #444; border-radius: var(--radius-sm); }
}

.dropdown-item {
  width: 100%;
  background: transparent;
  border: none;
  color: var(--color-text-secondary);
  padding: 0.625rem 0.75rem;
  text-align: left;
  border-radius: var(--radius-md);
  cursor: pointer;
  display: flex;
  justify-content: space-between;
  align-items: center;
  transition: var(--transition-ui);

  &:hover { background: var(--color-border); color: var(--color-text-primary); }
  &.is-selected {
    background: rgba(var(--accent-rgb), 0.15);
    color: var(--accent-color);
  }

  .item-content { display: flex; flex-direction: column; gap: 0.125rem; }
  .item-label { font-size: 0.85rem; font-weight: 500; }
  .item-desc { font-size: 0.7rem; color: var(--color-text-muted); }
  .check-icon { color: var(--accent-color); flex-shrink: 0; }
}

.dropdown-menu { transform-origin: top center; }
.dropdown-fade-enter-active { animation: motion-drop-in var(--motion-in) var(--ease-out) var(--motion-lead) both; }
.dropdown-fade-leave-active { animation: motion-drop-out var(--motion-out) ease-out var(--motion-lead) both; }
</style>