<script setup lang="ts">
/**
 * BaseDropdownWithCustomContent — a dropdown whose menu body is fully
 * caller-supplied via the default slot (unlike BaseDropdown, which renders
 * a fixed option list). The trigger only shows a static `label`.
 * Closes on outside click / backdrop tap. Use for filters, custom panels, etc.
 */
import { ref, onMounted, onUnmounted } from 'vue';

const props = defineProps<{
  label: string; // Static text shown on the trigger button
  disabled?: boolean; // Disables opening the menu
}>();

const isOpen = ref(false);
const dropdownRef = ref<HTMLElement | null>(null);

const toggle = () => {
  if (!props.disabled) isOpen.value = !isOpen.value;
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
  <div class="base-dropdown-custom" ref="dropdownRef" :class="{ 'is-disabled': disabled }">
    <button
        type="button"
        class="dropdown-trigger"
        :class="{ 'is-active': isOpen }"
        @click="toggle"
    >
      <span class="selected-label">{{ label }}</span>
      <svg class="chevron" :class="{ 'is-rotated': isOpen }" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <polyline points="6 9 12 15 18 9"></polyline>
      </svg>
    </button>

    <div v-if="isOpen" class="dropdown-backdrop" @click.stop="isOpen = false" @touchstart.stop.prevent="isOpen = false"></div>

    <Transition name="dropdown-fade">
      <div v-if="isOpen" class="dropdown-menu-custom">
        <slot></slot>
      </div>
    </Transition>
  </div>
</template>

<style scoped lang="scss">
.base-dropdown-custom {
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
  border: 0.0625rem solid var(--color-border);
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
  &.is-rotated { transform: rotate(180deg); color: var(--accent-color); }
}

.dropdown-menu-custom {
  position: absolute;
  top: calc(100% + 0.375rem);
  left: 0;
  min-width: 15rem;
  max-height: 25rem;
  overflow-y: auto;
  background: var(--color-card);
  border: 0.0625rem solid var(--color-border);
  border-radius: var(--radius-lg);
  box-shadow: 0 0.5rem 1.5rem rgba(0, 0, 0, 0.2);
  z-index: var(--z-dropdown);
  padding: 1rem;
  
  &::-webkit-scrollbar {
    width: 0.375rem;
  }
  &::-webkit-scrollbar-track {
    background: transparent;
  }
  &::-webkit-scrollbar-thumb {
    background: var(--color-border-hover);
    border-radius: var(--radius-xl);
  }
  &::-webkit-scrollbar-thumb:hover {
    background: var(--color-text-muted);
  }
}

.dropdown-menu-custom { transform-origin: top center; }
.dropdown-fade-enter-active { animation: motion-drop-in var(--motion-in) var(--ease-out) var(--motion-lead) both; }
.dropdown-fade-leave-active { animation: motion-drop-out var(--motion-out) ease-out var(--motion-lead) both; }
</style>