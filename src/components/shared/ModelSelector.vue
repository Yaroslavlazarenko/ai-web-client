<!-- src/components/shared/ModelSelector.vue -->
<script setup lang="ts">
// ModelSelector — the model-picker dropdown with a scrollable provider/tab strip,
// usage-sorted models, pricing/copy affordances and a refresh button. Two-way binds the
// selected model id.
// Props: modelValue — selected model id (v-model); models — available models;
//        isLoading — whether the model list is currently being fetched.
// Emits: update:modelValue — a model was picked; refresh — user requested a re-fetch.
import { ref, computed, watch, onMounted, onUnmounted } from 'vue';
import type { GeminiModel } from '../../types/chat';
import { useClipboard } from '../../composables/useClipboard';
import { useConfigStore } from '../../stores/config';
import { useUIStore } from '../../stores/ui';
import { formatModelDisplayName } from '../../utils/modelUtils';

import BaseSpinner from '../ui/BaseSpinner.vue';
import BaseButton from '../ui/BaseButton.vue';
import { Sparkles, Zap, ChevronDown, Check, RefreshCw, Copy, Layers, ChevronLeft, ChevronRight } from 'lucide-vue-next';

const props = defineProps<{
  modelValue: string;
  models: GeminiModel[];
  isLoading: boolean;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void;
  (e: 'refresh'): void;
}>();

const config = useConfigStore();
const ui = useUIStore();
const isOpen = ref(false);
const selectorRef = ref<HTMLElement | null>(null);
const tabsContainerRef = ref<HTMLElement | null>(null);
const showLeftArrow = ref(false);
const showRightArrow = ref(false);

const checkScroll = () => {
  if (!tabsContainerRef.value) return;
  const { scrollLeft, scrollWidth, clientWidth } = tabsContainerRef.value;
  showLeftArrow.value = scrollLeft > 0;
  showRightArrow.value = Math.ceil(scrollLeft + clientWidth) < scrollWidth;
};

const scrollTabs = (direction: 'left' | 'right') => {
  if (!tabsContainerRef.value) return;
  const scrollAmount = 150;
  const currentScroll = tabsContainerRef.value.scrollLeft;
  tabsContainerRef.value.scrollTo({
    left: direction === 'left' ? currentScroll - scrollAmount : currentScroll + scrollAmount,
    behavior: 'smooth'
  });
};

const activeTab = ref<string>('all'); // 'all' or provider ID
const searchQuery = ref('');
const isRefreshingProvider = ref(false);

// Handle refresh click — delegates to the right target based on the active tab.
const handleRefresh = async () => {
  if (activeTab.value === 'all') {
    isRefreshingProvider.value = true;
    try {
      await config.refreshCustomProviders();
    } catch (err) {
      console.error('Refresh custom providers error:', err);
    } finally {
      isRefreshingProvider.value = false;
    }
  } else {
    isRefreshingProvider.value = true;
    try {
      await config.refreshCustomProvider(activeTab.value);
    } catch (err) {
      console.error('Refresh provider models error:', err);
    } finally {
      isRefreshingProvider.value = false;
    }
  }
};

const isRefreshing = computed(() => props.isLoading || isRefreshingProvider.value || config.isRefreshingCustomProviders);

const getModelUsage = (model: GeminiModel): number => {
  if (config.modelUsageStats[model.name]) {
    return config.modelUsageStats[model.name];
  }
  if (model.displayName && config.modelUsageStats[model.displayName]) {
    return config.modelUsageStats[model.displayName];
  }
  const cleanName = model.name.replace(/^models\//, '');
  if (config.modelUsageStats[cleanName]) {
    return config.modelUsageStats[cleanName];
  }
  return 0;
};

const sortModelsByUsage = (modelsList: GeminiModel[]): GeminiModel[] => {
  return [...modelsList].sort((a, b) => {
    const usageA = getModelUsage(a);
    const usageB = getModelUsage(b);

    if (usageB !== usageA) {
      return usageB - usageA;
    }
    return (a.displayName || a.name).localeCompare(b.displayName || b.name);
  });
};

const currentProviderModels = computed(() => {
  let modelsToFilter: GeminiModel[] = [];

  if (activeTab.value === 'all') {
    // Combine custom provider models
    const customModelsList: GeminiModel[] = [];
    config.customProviders.forEach(p => {
      if (p.models) {
        const pModels = p.models.split(',').map(m => m.trim()).filter(Boolean);
        pModels.forEach(m => {
          customModelsList.push({
            name: `${p.id}::${m}`,
            displayName: m,
            description: `${p.name} (${p.type})`
          });
        });
      }
    });
    if (config.customProviders.length === 0) {
      modelsToFilter = sortModelsByUsage(props.models);
    } else {
      modelsToFilter = sortModelsByUsage(customModelsList);
    }
  } else {
    // Find provider by ID
    const provider = config.customProviders.find(p => p.id === activeTab.value);
    if (provider && provider.models) {
      const providerModels = provider.models.split(',').map(m => m.trim()).filter(Boolean).map(m => ({
        name: `${provider.id}::${m}`,
        displayName: m,
        description: `${provider.name} (${provider.type})`
      }));
      modelsToFilter = sortModelsByUsage(providerModels);
    }
  }

  if (!searchQuery.value.trim()) return modelsToFilter;

  const lowerQuery = searchQuery.value.toLowerCase();
  return modelsToFilter.filter(m => 
    m.displayName.toLowerCase().includes(lowerQuery) || 
    m.name.toLowerCase().includes(lowerQuery) ||
    (m.description && m.description.toLowerCase().includes(lowerQuery))
  );
});

// Hook up our new composable (it manages the ID state!)
const { copiedId: copiedModelId, copy } = useClipboard();

const selectedModelData = computed(() => {
  const currentVal = props.modelValue;
  // If it's a custom provider model
  if (currentVal && currentVal.includes('::')) {
    const [providerId, modelName] = currentVal.split('::');
    const provider = config.customProviders.find(p => p.id === providerId);
    return {
      name: currentVal,
      displayName: modelName,
      description: provider ? `${provider.name} (${provider.type})` : 'Custom Provider'
    };
  }
  const found = props.models.find(m => m.name === props.modelValue);
  if (found) return found;
  if (props.modelValue) {
    return {
      name: props.modelValue,
      displayName: formatModelDisplayName(props.modelValue),
      description: ''
    };
  }
  return undefined;
});

const hasAnyModels = computed(() => {
  if (props.models && props.models.length > 0) return true;
  return config.customProviders.some(p => p.models && p.models.trim().length > 0);
});

const toggleDropdown = () => {
  // Allow opening if we have models (base Google or custom providers),
  // or if custom providers are configured, even when base URL failed to load.
  if (hasAnyModels.value || config.customProviders.length > 0 || !props.isLoading) {
    isOpen.value = !isOpen.value;
    if (isOpen.value) {
      setTimeout(checkScroll, 50); // check after transition
    }
  }
};

const selectModel = (name: string) => {
  emit('update:modelValue', name);
  isOpen.value = false;
};

// Copy function using useClipboard
const copyModelId = (name: string) => {
  const cleanName = formatModelDisplayName(name);
  // Pass the text to copy and the original ID (for highlighting)
  copy(cleanName, name);
};

const handleClickOutside = (event: MouseEvent) => {
  if (selectorRef.value && !selectorRef.value.contains(event.target as Node)) {
    if (isOpen.value) ui.suppressNextClick();
    isOpen.value = false;
  }
};

onMounted(() => {
  document.addEventListener('click', handleClickOutside, true);
  window.addEventListener('resize', checkScroll);
});

onUnmounted(() => {
  document.removeEventListener('click', handleClickOutside, true);
  window.removeEventListener('resize', checkScroll);
});

// --- Swipe to close on mobile ---
const touchStartY = ref(0);
const touchCurrentY = ref(0);

const dropdownTransform = computed(() => {
  if (touchStartY.value === 0) return {};
  const delta = touchCurrentY.value - touchStartY.value;
  if (delta > 0) {
    return { transform: `translateY(${delta}px)`, transition: 'none' };
  }
  return {};
});

const onTouchStart = (e: TouchEvent) => {
  // Make sure this is the mobile version
  if (window.innerWidth > 600) return;
  touchStartY.value = e.touches[0].clientY;
  touchCurrentY.value = e.touches[0].clientY;
};

const onTouchMove = (e: TouchEvent) => {
  if (!touchStartY.value) return;
  const currentY = e.touches[0].clientY;
  if (currentY > touchStartY.value) {
    touchCurrentY.value = currentY;
    e.preventDefault(); // block scrolling inside the menu when dragging down by the header
  }
};

const onTouchEnd = () => {
  if (!touchStartY.value) return;
  const delta = touchCurrentY.value - touchStartY.value;
  // A closing sheet keeps its place under the finger, the leave animation goes on from there
  if (delta > 80) isOpen.value = false;
  else endSwipe();
};

const endSwipe = () => {
  touchStartY.value = 0;
  touchCurrentY.value = 0;
};

// ModelSelector dropdown close is handled via clicks outside, close buttons, and swipe-to-close gestures.
// No dummy history pushState is used to avoid native back-swipe page-dragging on mobile.
</script>

<template>
  <div class="model-selector" ref="selectorRef">

    <!-- Trigger button -->
    <button
        class="selector-trigger"
        :class="{ 'is-active': isOpen, 'is-loading': isLoading && !hasAnyModels }"
        @click="toggleDropdown"
        type="button"
    >
      <div class="current-info">
        <template v-if="isLoading && !hasAnyModels">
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

    <!-- Dropdown menu -->
    <!-- Transparent/dimmed backdrop to prevent clicks from passing through -->
    <div v-if="isOpen" class="dropdown-backdrop" @click.stop="isOpen = false" @touchstart.stop.prevent="isOpen = false"></div>

    <Transition name="slide-fade" @after-leave="endSwipe">
      <div v-if="isOpen" class="dropdown-menu" :class="{ 'dragging': touchStartY !== 0 }" :style="dropdownTransform">

        <!-- Drag handle for swiping on mobile -->
        <div class="drag-handle-container"
             @touchstart="onTouchStart"
             @touchmove="onTouchMove"
             @touchend="onTouchEnd"
             @touchcancel="onTouchEnd">
          <div class="drag-handle"></div>
        </div>
        
        <div class="search-container">
          <input 
            type="text" 
            v-model="searchQuery" 
            placeholder="Search models..." 
            class="model-search-input"
            @click.stop
          />
        </div>

        <div class="dropdown-header"
             @touchstart="onTouchStart"
             @touchmove="onTouchMove"
             @touchend="onTouchEnd"
             @touchcancel="onTouchEnd">
             
          <div class="provider-tabs-wrapper">
            <button v-if="showLeftArrow" class="tab-scroll-btn left" @click.stop="scrollTabs('left')">
              <ChevronLeft :size="14" />
            </button>
            <div class="provider-tabs" ref="tabsContainerRef" @scroll="checkScroll">
              <button 
                class="provider-tab" 
                :class="{ active: activeTab === 'all' }" 
                @click.stop="activeTab = 'all'"
              >
                All
              </button>
              <button 
                v-for="provider in config.customProviders" 
                :key="provider.id"
                class="provider-tab" 
                :class="{ active: activeTab === provider.id }" 
                @click.stop="activeTab = provider.id"
              >
                {{ provider.name }}
              </button>
            </div>
            <button v-if="showRightArrow" class="tab-scroll-btn right" @click.stop="scrollTabs('right')">
              <ChevronRight :size="14" />
            </button>
          </div>
          
          <BaseButton
              variant="ghost"
              size="icon"
              @click.stop="handleRefresh"
              :disabled="isRefreshing"
              title="Refresh models list"
              class="refresh-btn"
          >
            <RefreshCw :size="14" :class="{ 'spinning': isRefreshing }" />
          </BaseButton>
        </div>

        <div class="menu-scroll-area">
          <button
              v-for="model in currentProviderModels"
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

              <div class="option-sub">
                <div class="option-header">
                  <div class="option-id">{{ formatModelDisplayName(model.name) }}</div>
                  <div v-if="model.supportedActions && model.supportedActions.length > 0" class="model-action-tags">
                    <span v-if="model.supportedActions.some((a: string) => a.includes('embed'))" class="action-tag embed-tag">Embed</span>
                    <span v-if="model.supportedActions.some((a: string) => a.includes('bidi'))" class="action-tag live-tag">Live</span>
                    <span v-if="model.name.includes('tts') || model.supportedActions.some((a: string) => a.includes('speech'))" class="action-tag audio-tag">Audio</span>
                  </div>
                </div>

                <div
                    class="copy-id-btn"
                    title="Copy model ID"
                    @click.stop="copyModelId(model.name)"
                >
                  <!-- copiedModelId is reactively updated from the composable -->
                  <Check v-if="copiedModelId === model.name" :size="12" style="color: var(--color-success)" />
                  <Copy v-else :size="12" />
                </div>
              </div>
            </div>
          </button>

          <div v-if="currentProviderModels.length === 0" class="empty-models-notice">
            <span v-if="isLoading">Loading models...</span>
            <span v-else>
              No models available for this tab. Check your provider settings or click refresh.
            </span>
          </div>
        </div>
      </div>
    </Transition>

  </div>
</template>


<style lang="scss" scoped>
@keyframes spin { to { transform: rotate(360deg); } }
.spinning { animation: spin 1s linear infinite; }

.empty-models-notice {
  padding: 2rem 1rem;
  text-align: center;
  color: var(--color-text-secondary);
  font-size: 0.85rem;
  line-height: 1.4;
  opacity: 0.85;
}

.model-selector { position: relative; width: 100%; min-width: 0; }

/* --- Button --- */
.selector-trigger {
  width: 100%; max-width: 100%; min-width: 0; overflow: hidden; background: var(--color-input); border: 0.0625rem solid rgba(var(--color-text-muted-rgb, 120, 120, 120), 0.3); border-radius: var(--radius-lg);
  padding: 0.5rem 0.75rem; display: flex; align-items: center; justify-content: space-between; gap: 0.5rem;
  cursor: pointer; transition: var(--transition-ui); color: var(--color-text-primary);

  &:hover:not(:disabled) { border-color: var(--color-text-muted); background: var(--color-border); }
  &.is-active { border-color: var(--accent-color); background: var(--color-background-soft); box-shadow: 0 0 0 0.1875rem rgba(var(--accent-rgb), 0.1); }
}

/* --- Button internals --- */
.current-info {
  display: flex; align-items: center; gap: 0.5rem; min-width: 0; width: 100%;
  font-size: 0.9rem; font-weight: 500; overflow: hidden;
  @media (max-width: 37.5rem) { width: auto; justify-content: center; overflow: visible; }
}

.model-label {
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; display: block;
  min-width: 0;
  flex: 1; /* Allows text to shrink */
  text-align: left;
}

/* Protect the icons from being squashed by flexbox */
.model-type-icon { color: var(--accent-color); flex-shrink: 0; display: flex; align-items: center; justify-content: center; }
.chevron { flex-shrink: 0; display: flex; align-items: center; justify-content: center; transition: transform var(--transition-normal) var(--ease-out); color: var(--color-text-muted); &.is-rotated { transform: rotate(180deg); } }

/* --- Dropdown menu --- */
.dropdown-backdrop {
  position: fixed;
  inset: 0;
  z-index: 99;
  background: transparent;
  cursor: pointer; /* Element is clickable for iOS/Safari */
  
  @media (max-width: 37.5rem) {
    z-index: 9998;
    background: rgba(0, 0, 0, 0.5);
    backdrop-filter: blur(2px);
  }
}

.dropdown-menu {
  position: absolute; top: calc(100% + 0.5rem); left: 0; right: 0;
  background: var(--color-card); border: 0.0625rem solid var(--color-border); border-radius: var(--radius-xl);
  box-shadow: 0 0.625rem 1.5625rem rgba(0, 0, 0, 0.4); z-index: var(--z-dropdown); overflow: hidden;
  display: flex; flex-direction: column;

  @media (max-width: 37.5rem) {
    position: fixed !important;
    top: auto !important;
    bottom: 0 !important;
    left: 0 !important;
    right: 0 !important;
    height: 50vh !important;
    min-width: unset;
    border-radius: var(--radius-xl) var(--radius-xl) 0 0;
    border: none;
    border-top: 0.0625rem solid var(--color-border);
    box-shadow: 0 -0.5rem 1.5rem rgba(0, 0, 0, 0.2);
    z-index: var(--z-overlay);
    transition: transform 0.2s ease-out; /* Smooth return when the swipe is released */
  }

  &.dragging {
    transition: none !important; /* Disable the transition during swipe for responsiveness */
  }
}

.drag-handle-container {
  display: none;
  width: 100%;
  padding: 0.5rem 0;
  cursor: grab;
  touch-action: none; // Important for swiping
  align-items: center;
  justify-content: center;
  background: var(--color-background-soft);
  flex-shrink: 0;

  @media (max-width: 37.5rem) {
    display: flex;
  }
}

.drag-handle {
  width: 2.5rem;
  height: 0.25rem;
  background: var(--color-border);
  border-radius: var(--radius-round);
}

.search-container {
  padding: 0.5rem 0.75rem;
  background: var(--color-background-soft);
  border-bottom: 0.0625rem solid var(--color-border);
}

.model-search-input {
  width: 100%;
  padding: 0.4rem 0.75rem;
  background: var(--color-input);
  border: 0.0625rem solid var(--color-border);
  border-radius: var(--radius-md);
  color: var(--color-text-primary);
  font-size: 0.8rem;
  outline: none;
  transition: border-color var(--transition-normal);
  
  &:focus {
    border-color: var(--accent-color);
  }
}

.dropdown-header {
  display: flex; justify-content: space-between; align-items: center;
  padding: 0.5rem 0.75rem; background: var(--color-background-soft); border-bottom: 0.0625rem solid var(--color-border);
}

.provider-tabs-wrapper {
  display: flex;
  align-items: center;
  position: relative;
  max-width: calc(100% - 2rem); /* Leave space for refresh button */
}

.tab-scroll-btn {
  background: var(--color-background-soft);
  border: none;
  color: var(--color-text-muted);
  cursor: pointer;
  padding: 0.25rem;
  border-radius: var(--radius-sm);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 2;
  box-shadow: 0 0 4px rgba(0,0,0,0.1);
  
  &:hover {
    color: var(--color-text-primary);
    background: var(--color-border);
  }
  
  &.left {
    margin-right: 0.25rem;
  }
  
  &.right {
    margin-left: 0.25rem;
  }
}

.provider-tabs {
  display: flex;
  gap: 0.25rem;
  overflow-x: auto;
  scrollbar-width: none;
  scroll-behavior: smooth;
  &::-webkit-scrollbar { display: none; }
}

.provider-tab {
  background: transparent;
  border: none;
  padding: 0.25rem 0.5rem;
  font-size: 0.75rem;
  font-weight: 500;
  color: var(--color-text-muted);
  border-radius: var(--radius-sm);
  cursor: pointer;
  white-space: nowrap;
  
  &:hover {
    background: var(--color-border);
    color: var(--color-text-primary);
  }
  
  &.active {
    background: var(--color-background);
    color: var(--accent-color);
    box-shadow: 0 1px 2px rgba(0,0,0,0.1);
  }
}

.models-count { font-size: 0.7rem; font-weight: 600; color: var(--color-text-muted); text-transform: uppercase; letter-spacing: 0.0313rem; @media (max-width: 37.5rem) { font-size: 0.65rem; } }

.refresh-btn { width: 1.5rem !important; height: 1.5rem !important; padding: 0 !important; color: var(--color-text-muted) !important; &:hover:not(:disabled) { color: var(--accent-color) !important; background: rgba(var(--accent-rgb), 0.1) !important; } }

.menu-scroll-area {
  max-height: 17.5rem; overflow-y: auto; padding: 0.375rem;
  &::-webkit-scrollbar { width: 0.25rem; } &::-webkit-scrollbar-thumb { background: var(--color-border); border-radius: var(--radius-sm); }
  
  @media (max-width: 37.5rem) {
    max-height: none;
    flex: 1;
    min-height: 0;
  }
}

/* --- Options in the list --- */
.model-option {
  width: 100%; text-align: left; background: transparent; border: none; border-radius: 0.5rem;
  padding: 0.625rem 0.75rem; cursor: pointer; transition: background-color var(--transition-normal); margin-bottom: 0.125rem;

  &:hover {
    background: var(--color-border);
    .copy-id-btn { opacity: 1; } /* Show the copy button on hover */
  }

  &.is-selected { background: rgba(var(--accent-rgb), 0.1); }

  .option-main { display: flex; justify-content: space-between; align-items: center; gap: 0.5rem; min-width: 0; }
  .option-name { color: var(--color-text-primary); font-size: 0.85rem; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; flex: 1 1 0%; text-align: left; @media (max-width: 37.5rem) { font-size: 0.8rem; } }
  .check-icon { color: var(--accent-color); display: flex; flex-shrink: 0; }

  /* New block for aligning the ID and the button */
  .option-sub {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-top: 0.125rem;
  }

  .option-id { font-size: 0.7rem; color: var(--color-text-muted); }

  .option-header {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    flex-wrap: wrap;
  }

  .model-action-tags {
    display: inline-flex;
    gap: 0.25rem;
    align-items: center;
  }

  .action-tag {
    font-size: 0.6rem;
    font-weight: 600;
    padding: 0.05rem 0.35rem;
    border-radius: 0.25rem;
    text-transform: uppercase;
    letter-spacing: 0.02em;

    &.audio-tag {
      background: rgba(236, 72, 153, 0.15);
      color: rgb(244, 114, 182);
      border: 1px solid rgba(236, 72, 153, 0.3);
    }

    &.live-tag {
      background: rgba(59, 130, 246, 0.15);
      color: rgb(96, 165, 250);
      border: 1px solid rgba(59, 130, 246, 0.3);
    }

    &.embed-tag {
      background: rgba(168, 85, 247, 0.15);
      color: rgb(192, 132, 252);
      border: 1px solid rgba(168, 85, 247, 0.3);
    }
  }

  /* Copy button styles */
  .copy-id-btn {
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--color-text-muted);
    padding: 0.25rem;
    border-radius: var(--radius-sm);
    opacity: 0; /* Hidden by default */
    transition: var(--transition-ui);

    &:hover {
      background: rgba(var(--accent-rgb), 0.1);
      color: var(--color-text-primary);
    }
  }
}

/* --- Animations --- */
.slide-fade-enter-active { animation: motion-drop-in var(--motion-in) var(--ease-out) var(--motion-lead) both; }
.slide-fade-leave-active { animation: motion-drop-out var(--motion-out) ease-out var(--motion-lead) both; }
.input-model-selector {
  .slide-fade-enter-active { animation: motion-rise-in var(--motion-in) var(--ease-out) var(--motion-lead) both; }
  .slide-fade-leave-active { animation: motion-rise-out var(--motion-out) ease-out var(--motion-lead) both; }
}
@media (max-width: 37.5rem) {
  .model-selector .slide-fade-enter-active { animation: motion-sheet-in var(--motion-sheet) var(--ease-out) var(--motion-lead) both; }
  .model-selector .slide-fade-leave-active { animation: motion-sheet-out var(--motion-in) ease-out var(--motion-lead) both; }
}
</style>