<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue';
import type { GeminiModel } from '../../types/chat';

const props = defineProps<{
  modelValue: string;
  models: GeminiModel[];
  isLoading: boolean;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void;
  (e: 'refresh'): void; // <--- Новое событие
}>();

const isOpen = ref(false);
const selectorRef = ref<HTMLElement | null>(null);

const selectedModelData = computed(() =>
    props.models.find(m => m.name === props.modelValue)
);

const toggleDropdown = () => {
  if (!props.isLoading && props.models.length > 0) {
    isOpen.value = !isOpen.value;
  }
};

const selectModel = (name: string) => {
  emit('update:modelValue', name);
  isOpen.value = false;
};

const handleClickOutside = (event: MouseEvent) => {
  if (selectorRef.value && !selectorRef.value.contains(event.target as Node)) {
    isOpen.value = false;
  }
};

onMounted(() => {
  document.addEventListener('click', handleClickOutside);
});

onUnmounted(() => {
  document.removeEventListener('click', handleClickOutside);
});
</script>

<template>
  <div class="model-selector" ref="selectorRef">
    <!-- Кнопка-триггер -->
    <button
        class="selector-trigger"
        :class="{ 'is-active': isOpen, 'is-loading': isLoading }"
        @click="toggleDropdown"
        type="button"
    >
      <div class="current-info">
        <template v-if="isLoading">
          <div class="spinner-small"></div>
          <span>Loading models...</span>
        </template>

        <template v-else-if="selectedModelData">
          <span class="model-type-icon">
            <svg v-if="selectedModelData.name.includes('pro')" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"/>
            </svg>
            <svg v-else width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/>
            </svg>
          </span>
          <span class="model-label">{{ selectedModelData.displayName }}</span>
        </template>

        <template v-else>
          <span>Select Model</span>
        </template>
      </div>

      <span class="chevron" :class="{ 'is-rotated': isOpen }">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3">
          <path d="M6 9l6 6 6-6"/>
        </svg>
      </span>
    </button>

    <!-- Выпадающее меню -->
    <Transition name="slide-fade">
      <div v-if="isOpen" class="dropdown-menu">

        <!-- НОВАЯ ШАПКА МЕНЮ С КНОПКОЙ ОБНОВЛЕНИЯ -->
        <div class="dropdown-header">
          <span class="models-count">{{ models.length }} models available</span>
          <button
              class="refresh-btn"
              @click.stop="emit('refresh')"
              :disabled="isLoading"
              title="Refresh models list"
          >
            <svg :class="{ 'spinning': isLoading }" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M23 4v6h-6M1 20v-6h6M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>
            </svg>
          </button>
        </div>

        <div class="menu-scroll-area">
          <button
              v-for="model in models"
              :key="model.name"
              class="model-option"
              :class="{ 'is-selected': model.name === modelValue }"
              @click="selectModel(model.name)"
          >
            <div class="option-content">
              <div class="option-main">
                <span class="option-name">{{ model.displayName }}</span>
                <span v-if="model.name === modelValue" class="check-icon">✓</span>
              </div>
              <div class="option-id">{{ model.name.replace('models/', '') }}</div>
            </div>
          </button>
        </div>
      </div>
    </Transition>
  </div>
</template>

<style lang="scss" scoped>
// --- Анимации ---
@keyframes spin {
  to { transform: rotate(360deg); }
}

// --- Основной контейнер ---
.model-selector {
  position: relative;
  width: 100%;
}

// --- Кнопка-триггер ---
.selector-trigger {
  width: 100%;
  background: #252525;
  border: 1px solid #333;
  border-radius: 10px;
  padding: 10px 14px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  cursor: pointer;
  transition: all 0.2s ease;
  color: #ddd;

  &:hover:not(:disabled) {
    border-color: #555;
    background: #2a2a2a;
  }

  &.is-active {
    border-color: var(--accent-color);
    background: #1a1a1a;
    box-shadow: 0 0 0 3px rgba(var(--accent-rgb), 0.1);
  }

  @media (max-width: 600px) {
    padding: 8px 10px;
  }
}

// --- Содержимое кнопки ---
.current-info {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 0.9rem;
  font-weight: 500;

  @media (max-width: 600px) {
    gap: 6px;
    font-size: 0.8rem;
  }
}

.model-label {
  @media (max-width: 600px) {
    max-width: 110px; /* Чтобы текст не толкал кнопку отправки */
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
}

.model-type-icon {
  color: var(--accent-color);
  display: flex;
}

.chevron {
  transition: transform 0.3s ease;
  color: #666;
  display: flex;

  &.is-rotated {
    transform: rotate(180deg);
  }
}

// --- Выпадающее меню ---
.dropdown-menu {
  position: absolute;
  top: calc(100% + 8px);
  left: 0;
  right: 0;
  background: #1e1e1e;
  border: 1px solid #333;
  border-radius: 12px;
  box-shadow: 0 10px 25px rgba(0, 0, 0, 0.4);
  z-index: 100;
  overflow: hidden;
  display: flex;
  flex-direction: column;

  /* Меню выравнивается по правому краю, чтобы не вылезти за пределы экрана слева,
     а его фиксированная ширина гарантирует, что названия моделей не обрежутся */
  @media (max-width: 600px) {
    min-width: 250px;
    right: 0;
    left: auto;
  }
}

// --- Шапка меню ---
.dropdown-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 8px 12px;
  background: #1a1a1a;
  border-bottom: 1px solid #2a2a2a;
}

.models-count {
  font-size: 0.7rem;
  font-weight: 600;
  color: #666;
  text-transform: uppercase;
  letter-spacing: 0.5px;

  @media (max-width: 600px) {
    font-size: 0.65rem;
  }
}

.refresh-btn {
  background: transparent;
  border: none;
  color: #888;
  padding: 4px;
  border-radius: 6px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.2s;

  &:hover:not(:disabled) {
    background: rgba(var(--accent-rgb), 0.1);
    color: var(--accent-color);
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
}

// --- Область скролла списка ---
.menu-scroll-area {
  max-height: 280px;
  overflow-y: auto;
  padding: 6px;

  &::-webkit-scrollbar {
    width: 4px;
  }

  &::-webkit-scrollbar-thumb {
    background: #333;
    border-radius: 4px;
  }
}

// --- Элементы списка моделей ---
.model-option {
  width: 100%;
  text-align: left;
  background: transparent;
  border: none;
  border-radius: 8px;
  padding: 10px 12px;
  cursor: pointer;
  transition: background-color 0.2s;
  margin-bottom: 2px;

  &:hover {
    background: #2a2a2a;
  }

  &.is-selected {
    background: rgba(var(--accent-rgb), 0.1);
  }

  .option-main {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }

  .option-name {
    color: #fff;
    font-size: 0.85rem;
    font-weight: 500;

    @media (max-width: 600px) {
      font-size: 0.8rem;
    }
  }

  .option-id {
    font-size: 0.7rem;
    color: #666;
    margin-top: 2px;
  }

  .check-icon {
    color: var(--accent-color);
    font-weight: bold;
  }
}

// --- Утилиты и анимации ---
.spinning {
  animation: spin 1s linear infinite;
}

.spinner-small {
  width: 14px;
  height: 14px;
  border: 2px solid #333;
  border-top-color: var(--accent-color);
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

// --- Vue Transition (slide-fade) ---
.slide-fade {
  &-enter-active {
    transition: all 0.2s ease-out;
  }

  &-leave-active {
    transition: all 0.2s cubic-bezier(1, 0.5, 0.8, 1);
  }

  &-enter-from,
  &-leave-to {
    transform: translateY(-10px);
    opacity: 0;
  }
}
</style>