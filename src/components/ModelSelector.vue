<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue';
import type { GeminiModel } from '../types/chat';

const props = defineProps<{
  modelValue: string;
  models: GeminiModel[];
  isLoading: boolean;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void
}>();

// Состояние: открыт ли список
const isOpen = ref(false);
const selectorRef = ref<HTMLElement | null>(null);

// Находим данные текущей выбранной модели для отображения в "шапке"
const selectedModelData = computed(() =>
    props.models.find(m => m.name === props.modelValue)
);

const toggleDropdown = () => {
  if (!props.isLoading) {
    isOpen.value = !isOpen.value;
  }
};

const selectModel = (name: string) => {
  emit('update:modelValue', name);
  isOpen.value = false; // Закрываем после выбора
};

// Закрытие при клике вне компонента
const handleClickOutside = (event: MouseEvent) => {
  if (selectorRef.value && !selectorRef.value.contains(event.target as Node)) {
    isOpen.value = false;
  }
};

onMounted(() => document.addEventListener('click', handleClickOutside));
onUnmounted(() => document.removeEventListener('click', handleClickOutside));
</script>

<template>
  <div class="model-selector" ref="selectorRef">
    <!-- Кнопка-триггер (показывает текущую модель) -->
    <button
        class="selector-trigger"
        :class="{ active: isOpen }"
        @click="toggleDropdown"
        :disabled="isLoading"
    >
      <template v-if="isLoading">
        <div class="spinner"></div>
        <span>Loading models...</span>
      </template>

      <template v-else-if="selectedModelData">
        <div class="model-info">
          <span class="model-icon">
            <svg v-if="selectedModelData.name.includes('pro')" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"/></svg>
            <svg v-else width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/></svg>
          </span>
          <div class="details">
            <div class="name">{{ selectedModelData.displayName }}</div>
          </div>
        </div>
        <span class="chevron" :class="{ rotated: isOpen }">▼</span>
      </template>
    </button>

    <!-- Выпадающий список -->
    <Transition name="fade-slide">
      <div v-if="isOpen" class="dropdown-menu">
        <div class="models-grid">
          <button
              v-for="m in models"
              :key="m.name"
              :class="['model-card', { active: modelValue === m.name }]"
              @click="selectModel(m.name)"
          >
            <div class="model-info">
              <span class="model-icon">
                <svg v-if="m.name.includes('pro')" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"/></svg>
                <svg v-else width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/></svg>
              </span>
              <div class="details">
                <div class="name">{{ m.displayName }}</div>
                <div class="id">{{ m.name.replace('models/', '') }}</div>
              </div>
            </div>
            <div class="active-dot" v-if="modelValue === m.name"></div>
          </button>
        </div>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.model-selector {
  position: relative; /* Для абсолютного позиционирования меню */
  width: 100%;
}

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
  color: #ccc;
  transition: all 0.2s;
}

.selector-trigger:hover {
  background: #2a2a2a;
  border-color: #444;
}

.selector-trigger.active {
  border-color: #4facfe;
  background: #1a1a1a;
}

.chevron {
  font-size: 0.6rem;
  transition: transform 0.3s ease;
  color: #666;
}

.chevron.rotated {
  transform: rotate(180deg);
}

.dropdown-menu {
  position: absolute;
  top: calc(100% + 8px);
  left: 0;
  right: 0;
  background: #1e1e1e;
  border: 1px solid #333;
  border-radius: 12px;
  box-shadow: 0 10px 25px rgba(0,0,0,0.5);
  z-index: 100;
  max-height: 400px;
  overflow-y: auto;
  padding: 8px;
}

.models-grid {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.model-card {
  background: transparent;
  border: 1px solid transparent;
  border-radius: 8px;
  padding: 10px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  color: #aaa;
  transition: all 0.2s;
}

.model-card:hover {
  background: #252525;
  color: #fff;
}

.model-card.active {
  background: rgba(79, 172, 254, 0.1);
  border-color: rgba(79, 172, 254, 0.3);
  color: #4facfe;
}

.model-info {
  display: flex;
  align-items: center;
  gap: 10px;
}

.model-icon {
  width: 28px;
  height: 28px;
  background: #1a1a1a;
  border-radius: 6px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #4facfe;
  flex-shrink: 0;
}

.details .name {
  font-weight: 500;
  font-size: 0.85rem;
}

.details .id {
  font-size: 0.7rem;
  color: #555;
}

/* Анимация появления */
.fade-slide-enter-active,
.fade-slide-leave-active {
  transition: all 0.2s ease-out;
}

.fade-slide-enter-from,
.fade-slide-leave-to {
  opacity: 0;
  transform: translateY(-10px);
}

.spinner {
  width: 14px;
  height: 14px;
  border: 2px solid #333;
  border-top-color: #4facfe;
  border-radius: 50%;
  animation: spin 1s linear infinite;
  margin-right: 8px;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

.active-dot {
  width: 6px;
  height: 6px;
  background: #4facfe;
  border-radius: 50%;
}
</style>