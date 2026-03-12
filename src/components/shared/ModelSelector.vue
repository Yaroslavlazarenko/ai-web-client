<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue';
import type { GeminiModel } from '../../types/chat';
import BaseSpinner from '../ui/BaseSpinner.vue';
import BaseButton from '../ui/BaseButton.vue';

// 1. ИМПОРТИРУЕМ ВСЕ НУЖНЫЕ ИКОНКИ (Добавили Copy)
import { Sparkles, Zap, ChevronDown, Check, RefreshCw, Copy } from 'lucide-vue-next';

const props = defineProps<{
  modelValue: string;
  models: GeminiModel[];
  isLoading: boolean;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void;
  (e: 'refresh'): void;
}>();

const isOpen = ref(false);
const selectorRef = ref<HTMLElement | null>(null);
const copiedModelId = ref<string | null>(null); // Стейт для скопированной модели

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

// Функция копирования
const copyModelId = async (name: string) => {
  try {
    // Очищаем название от префикса 'models/' для удобства
    const cleanName = name.replace('models/', '');
    await navigator.clipboard.writeText(cleanName);

    // Показываем галочку
    copiedModelId.value = name;
    setTimeout(() => {
      if (copiedModelId.value === name) {
        copiedModelId.value = null;
      }
    }, 2000);
  } catch (err) {
    console.error('Failed to copy model ID:', err);
  }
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
          <BaseSpinner size="sm" color="var(--accent-color)" />
          <span class="model-label">Loading models...</span>
        </template>

        <template v-else-if="selectedModelData">
          <span class="model-type-icon">
            <Sparkles v-if="selectedModelData.name.includes('pro')" :size="14" />
            <Zap v-else :size="14" />
          </span>
          <span class="model-label" :title="selectedModelData.displayName">
            {{ selectedModelData.displayName }}
          </span>
        </template>

        <template v-else>
          <span class="model-label">Select Model</span>
        </template>
      </div>

      <span class="chevron" :class="{ 'is-rotated': isOpen }">
        <ChevronDown :size="16" />
      </span>
    </button>

    <!-- Выпадающее меню -->
    <Transition name="slide-fade">
      <div v-if="isOpen" class="dropdown-menu">

        <!-- Шапка меню с кнопкой обновления -->
        <div class="dropdown-header">
          <span class="models-count">{{ models.length }} models available</span>
          <BaseButton
              variant="ghost"
              size="icon"
              @click.stop="emit('refresh')"
              :disabled="isLoading"
              title="Refresh models list"
              class="refresh-btn"
          >
            <RefreshCw :size="14" :class="{ 'spinning': isLoading }" />
          </BaseButton>
        </div>

        <!-- Список моделей -->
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
                <Check v-if="model.name === modelValue" class="check-icon" :size="14" />
              </div>

              <!-- НИЖНЯЯ СТРОКА: ID и Кнопка Копирования -->
              <div class="option-sub">
                <div class="option-id">{{ model.name.replace('models/', '') }}</div>

                <!-- Используем .stop чтобы клик не выбирал модель и не закрывал меню -->
                <div
                    class="copy-id-btn"
                    title="Copy model ID"
                    @click.stop="copyModelId(model.name)"
                >
                  <Check v-if="copiedModelId === model.name" :size="12" style="color: #4caf50" />
                  <Copy v-else :size="12" />
                </div>
              </div>
            </div>
          </button>
        </div>
      </div>
    </Transition>

  </div>
</template>

<style lang="scss" scoped>
@keyframes spin { to { transform: rotate(360deg); } }
.spinning { animation: spin 1s linear infinite; }

.model-selector { position: relative; width: 100%; }

/* --- Кнопка --- */
.selector-trigger {
  width: 100%; background: #252525; border: 1px solid #333; border-radius: 10px;
  padding: 8px 12px; display: flex; align-items: center; justify-content: space-between; gap: 8px;
  cursor: pointer; transition: all 0.2s ease; color: #ddd;

  &:hover:not(:disabled) { border-color: #555; background: #2a2a2a; }
  &.is-active { border-color: var(--accent-color); background: #1a1a1a; box-shadow: 0 0 0 3px rgba(var(--accent-rgb), 0.1); }
}

/* --- Внутренности кнопки --- */
.current-info {
  display: flex; align-items: center; gap: 8px; min-width: 0; flex: 1;
  font-size: 0.9rem; font-weight: 500;
  @media (max-width: 600px) { font-size: 0.8rem; gap: 6px; }
}

.model-label {
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; display: block;
}

/* Защищаем иконки от сплющивания flexbox'ом */
.model-type-icon, .chevron {
  flex-shrink: 0; display: flex; align-items: center; justify-content: center;
}

.model-type-icon { color: var(--accent-color); }
.chevron { transition: transform 0.3s ease; color: #888; &.is-rotated { transform: rotate(180deg); } }

/* --- Выпадающее меню --- */
.dropdown-menu {
  position: absolute; top: calc(100% + 8px); left: 0; right: 0;
  background: #1e1e1e; border: 1px solid #333; border-radius: 12px;
  box-shadow: 0 10px 25px rgba(0, 0, 0, 0.4); z-index: 100; overflow: hidden;
  display: flex; flex-direction: column;

  @media (max-width: 600px) { min-width: 250px; right: 0; left: auto; }
}

.dropdown-header {
  display: flex; justify-content: space-between; align-items: center;
  padding: 8px 12px; background: #1a1a1a; border-bottom: 1px solid #2a2a2a;
}

.models-count { font-size: 0.7rem; font-weight: 600; color: #666; text-transform: uppercase; letter-spacing: 0.5px; @media (max-width: 600px) { font-size: 0.65rem; } }

.refresh-btn { width: 24px !important; height: 24px !important; padding: 0 !important; color: #888 !important; &:hover:not(:disabled) { color: var(--accent-color) !important; background: rgba(var(--accent-rgb), 0.1) !important; } }

.menu-scroll-area {
  max-height: 280px; overflow-y: auto; padding: 6px;
  &::-webkit-scrollbar { width: 4px; } &::-webkit-scrollbar-thumb { background: #333; border-radius: 4px; }
}

/* --- Опции в списке --- */
.model-option {
  width: 100%; text-align: left; background: transparent; border: none; border-radius: 8px;
  padding: 10px 12px; cursor: pointer; transition: background-color 0.2s; margin-bottom: 2px;

  &:hover {
    background: #2a2a2a;
    .copy-id-btn { opacity: 1; } /* Показываем кнопку копирования при наведении */
  }

  &.is-selected { background: rgba(var(--accent-rgb), 0.1); }

  .option-main { display: flex; justify-content: space-between; align-items: center; }
  .option-name { color: #fff; font-size: 0.85rem; font-weight: 500; @media (max-width: 600px) { font-size: 0.8rem; } }
  .check-icon { color: var(--accent-color); display: flex; }

  /* Новый блок для выравнивания ID и кнопки */
  .option-sub {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-top: 2px;
  }

  .option-id { font-size: 0.7rem; color: #666; }

  /* Стили кнопки копирования */
  .copy-id-btn {
    display: flex;
    align-items: center;
    justify-content: center;
    color: #888;
    padding: 4px;
    border-radius: 4px;
    opacity: 0; /* Скрыта по умолчанию */
    transition: all 0.2s ease;

    &:hover {
      background: rgba(255, 255, 255, 0.1);
      color: #fff;
    }
  }
}

/* --- Анимации --- */
.slide-fade-enter-active { transition: all 0.2s ease-out; }
.slide-fade-leave-active { transition: all 0.2s cubic-bezier(1, 0.5, 0.8, 1); }
.slide-fade-enter-from, .slide-fade-leave-to { transform: translateY(-10px); opacity: 0; }
</style>