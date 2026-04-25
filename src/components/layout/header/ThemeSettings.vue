<script setup lang="ts">
import { ref, onMounted, onUnmounted, reactive, nextTick } from 'vue';
import { useUIStore } from '../../../stores/ui';
import { Sun, Moon, Palette, Check, RotateCcw, ChevronDown, ChevronUp, Pipette, X, Layout, Type, AlertCircle, Code, Save, Trash2 } from 'lucide-vue-next';
import BaseButton from '../../ui/BaseButton.vue';

const ui = useUIStore();
const isOpen = ref(false);
const activeVar = ref<string | null>(null);
const dropdownRef = ref<HTMLElement | null>(null);
const triggerRef = ref<any>(null);
const dropdownStyle = reactive({
  top: '0px',
  left: 'auto',
  right: 'auto',
  width: '18rem'
});

const toggleDropdown = async () => { 
  isOpen.value = !isOpen.value; 
  if (isOpen.value) {
    await nextTick();
    updateDropdownPosition();
  }
};

const updateDropdownPosition = () => {
  if (!triggerRef.value) return;
  
  // BaseButton is a component, so we need .$el
  const el = triggerRef.value.$el || triggerRef.value;
  if (!el || typeof el.getBoundingClientRect !== 'function') return;

  const rect = el.getBoundingClientRect();
  const dropdownWidth = 288; // 18rem * 16px
  
  // If rect is all zeros, the element might be hidden or not in DOM
  if (rect.width === 0 && rect.height === 0) return;

  dropdownStyle.top = `${rect.bottom + 8}px`;
  
  // Align right by default
  let left = rect.right - dropdownWidth;
  
  // If goes out of left boundary
  if (left < 10) {
    left = 10;
  }
  
  // If goes out of right boundary
  if (left + dropdownWidth > window.innerWidth - 10) {
    left = window.innerWidth - dropdownWidth - 10;
  }
  
  dropdownStyle.left = `${left}px`;
  dropdownStyle.right = 'auto';
};

const closeDropdown = (e: MouseEvent) => {
  if (dropdownRef.value && !dropdownRef.value.contains(e.target as Node) && 
      triggerRef.value && !triggerRef.value.contains(e.target as Node)) {
    isOpen.value = false;
    activeVar.value = null;
    showSaveInput.value = false;
  }
};

onMounted(() => { 
  window.addEventListener('mousedown', closeDropdown);
  window.addEventListener('scroll', () => isOpen.value && updateDropdownPosition(), true);
  window.addEventListener('resize', () => isOpen.value && updateDropdownPosition());
});
onUnmounted(() => { 
  window.removeEventListener('mousedown', closeDropdown);
  window.removeEventListener('scroll', () => isOpen.value && updateDropdownPosition(), true);
  window.removeEventListener('resize', () => isOpen.value && updateDropdownPosition());
});
const hsv = reactive({ h: 0, s: 100, v: 100 });

// Состояние для сохранения темы
const newThemeName = ref('');
const showSaveInput = ref(false);

const variableGroups = [
  {
    name: 'Layout & Surfaces',
    icon: Layout,
    vars: [
      { label: 'Main Background', var: '--color-background' },
      { label: 'Deep Background', var: '--color-background-deep' },
      { label: 'Soft Surface', var: '--color-background-soft' },
      { label: 'Mute Surface', var: '--color-background-mute' },
      { label: 'Sidebar', var: '--color-sidebar' },
      { label: 'Header', var: '--color-header' },
      { label: 'Card Background', var: '--color-card' },
    ]
  },
  {
    name: 'Typography',
    icon: Type,
    vars: [
      { label: 'Headings', var: '--color-heading' },
      { label: 'Primary Text', var: '--color-text-primary' },
      { label: 'Secondary Text', var: '--color-text-secondary' },
      { label: 'Muted Text', var: '--color-text-muted' },
      { label: 'Text on Accent', var: '--color-on-accent' },
    ]
  },
  {
    name: 'Borders & States',
    icon: Palette,
    vars: [
      { label: 'Base Border', var: '--color-border' },
      { label: 'Hover Border', var: '--color-border-hover' },
      { label: 'Active Item Bg', var: '--color-active-item-bg' },
      { label: 'Input Background', var: '--color-input' },
    ]
  },
  {
    name: 'Feedback & System',
    icon: AlertCircle,
    vars: [
      { label: 'Success', var: '--color-success' },
      { label: 'Error', var: '--color-error' },
      { label: 'Warning', var: '--color-warning' },
      { label: 'Info', var: '--color-info' },
      { label: 'Secondary Color', var: '--color-secondary' },
    ]
  },
  {
    name: 'Code & Editor',
    icon: Code,
    vars: [
      { label: 'Code Block Bg', var: '--color-code-bg' },
      { label: 'Code Header Bg', var: '--color-code-header-bg' },
      { label: 'Code Header Text', var: '--color-code-header-text' },
      { label: 'Token Border', var: '--color-token-border' },
    ]
  }
];

const expandedGroups = ref<Record<string, boolean>>({
  'Layout & Surfaces': false,
  'Custom Themes': true
});

const toggleGroup = (name: string) => {
  expandedGroups.value[name] = !expandedGroups.value[name];
};

const getVarValue = (variable: string) => {
  if (ui.customColors[variable]) return ui.customColors[variable];
  return getComputedStyle(document.documentElement).getPropertyValue(variable).trim() || '#000000';
};

const openPicker = (variable: string) => {
  activeVar.value = variable;
  const val = variable === 'accent' ? ui.accentColor : getVarValue(variable);
  const hex = val.startsWith('#') ? val : '#000000';
  const { h, s, v } = hexToHsv(hex);
  hsv.h = h; hsv.s = s; hsv.v = v;
};

const isDraggingSV = ref(false);
const isDraggingH = ref(false);

const handleMouseMove = (e: MouseEvent) => {
  if (isDraggingSV.value) {
    const rect = document.querySelector('.sv-space')?.getBoundingClientRect();
    if (rect) {
      hsv.s = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
      hsv.v = Math.max(0, Math.min(100, (1 - (e.clientY - rect.top) / rect.height) * 100));
      updateColor();
    }
  }
  if (isDraggingH.value) {
    const rect = document.querySelector('.h-slider')?.getBoundingClientRect();
    if (rect) {
      hsv.h = Math.max(0, Math.min(360, ((e.clientX - rect.left) / rect.width) * 360));
      updateColor();
    }
  }
};

const stopDragging = () => { isDraggingSV.value = false; isDraggingH.value = false; };

onMounted(() => {
  window.addEventListener('mousemove', handleMouseMove);
  window.addEventListener('mouseup', stopDragging);
});

const updateColor = () => {
  const hex = hsvToHex(hsv.h, hsv.s, hsv.v);
  if (activeVar.value === 'accent') ui.accentColor = hex;
  else if (activeVar.value) ui.updateCustomColor(activeVar.value, hex);
};

const saveTheme = () => {
  if (!newThemeName.value.trim()) return;
  ui.saveCurrentAsTheme(newThemeName.value.trim());
  newThemeName.value = '';
  showSaveInput.value = false;
};

function hexToHsv(hex: string) {
  let r = parseInt(hex.slice(1, 3), 16) / 255;
  let g = parseInt(hex.slice(3, 5), 16) / 255;
  let b = parseInt(hex.slice(5, 7), 16) / 255;
  let max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h, s, v = max, d = max - min;
  s = max === 0 ? 0 : d / max;
  if (max === min) h = 0;
  else {
    switch (max) {
      case r: h = (g - b) / d + (g < b ? 6 : 0); break;
      case g: h = (b - r) / d + 2; break;
      case b: h = (r - g) / d + 4; break;
      default: h = 0;
    }
    h /= 6;
  }
  return { h: h * 360, s: s * 100, v: v * 100 };
}

function hsvToHex(h: number, s: number, v: number) {
  s /= 100; v /= 100;
  let i = Math.floor(h / 60) % 6;
  let f = h / 60 - i;
  let p = v * (1 - s);
  let q = v * (1 - f * s);
  let t = v * (1 - (1 - f) * s);
  let r, g, b;
  switch (i) {
    case 0: r = v; g = t; b = p; break;
    case 1: r = q; g = v; b = p; break;
    case 2: r = p; g = v; b = t; break;
    case 3: r = p; g = q; b = v; break;
    case 4: r = t; g = p; b = v; break;
    case 5: r = v; g = p; b = q; break;
    default: r=0; g=0; b=0;
  }
  const toHex = (x: number) => Math.round(x * 255).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}
</script>

<template>
  <div class="theme-settings">
    <BaseButton ref="triggerRef" class="settings-trigger" @click="toggleDropdown" :class="{ 'active': isOpen }">
      <Palette :size="20" />
    </BaseButton>

    <Teleport to="body">
      <Transition name="fade-slide">
        <div v-if="isOpen" class="settings-dropdown" ref="dropdownRef" :style="dropdownStyle">
          
          <!-- PICKER VIEW -->
          <div v-if="activeVar" class="advanced-picker">
            <div class="picker-header">
              <span class="picker-title">Pick Color</span>
              <button class="close-picker" @click="activeVar = null"><X :size="16" /></button>
            </div>
            <div class="picker-body">
              <div class="sv-space" :style="{ backgroundColor: `hsl(${hsv.h}, 100%, 50%)` }" @mousedown="isDraggingSV = true">
                <div class="sv-white"></div><div class="sv-black"></div>
                <div class="sv-cursor" :style="{ left: hsv.s + '%', top: (100 - hsv.v) + '%' }"></div>
              </div>
              <div class="h-slider" @mousedown="isDraggingH = true">
                <div class="h-cursor" :style="{ left: (hsv.h / 3.6) + '%' }"></div>
              </div>
              <div class="picker-footer">
                <div class="preview-circle" :style="{ backgroundColor: hsvToHex(hsv.h, hsv.s, hsv.v) }"></div>
                <span class="hex-text">{{ hsvToHex(hsv.h, hsv.s, hsv.v).toUpperCase() }}</span>
              </div>
            </div>
          </div>

        <!-- MAIN LIST VIEW -->
        <template v-else>
          <div class="settings-scroll-area">
            <!-- Theme Mode -->
            <div class="settings-section">
              <div class="section-label">Theme Mode</div>
              <div class="theme-toggle-group">
                <button class="theme-btn" :class="{ 'active': !ui.isDark }" @click="ui.isDark = false">
                  <Sun :size="16" /> <span>Light</span>
                </button>
                <button class="theme-btn" :class="{ 'active': ui.isDark }" @click="ui.isDark = true">
                  <Moon :size="16" /> <span>Dark</span>
                </button>
              </div>
            </div>

            <div class="settings-divider"></div>

            <!-- Custom Themes Section -->
            <div class="variable-group">
              <div class="group-header" @click="toggleGroup('Custom Themes')">
                <Save :size="14" />
                <span>My Themes</span>
                <ChevronDown :size="14" :class="{ 'rotated': expandedGroups['Custom Themes'] }" />
              </div>
              
              <div v-if="expandedGroups['Custom Themes']" class="group-content theme-list">
                <div v-for="theme in ui.customThemes" :key="theme.id" class="theme-item">
                  <div class="theme-info" @click="ui.applyCustomTheme(theme)">
                    <div class="theme-preview" :style="{ background: theme.accentColor }">
                      <Moon v-if="theme.isDark" :size="10" color="white" />
                      <Sun v-else :size="10" color="white" />
                    </div>
                    <span class="theme-name">{{ theme.name }}</span>
                  </div>
                  <button class="delete-theme" @click.stop="ui.deleteTheme(theme.id)">
                    <Trash2 :size="14" />
                  </button>
                </div>

                <div v-if="!showSaveInput" class="save-current-action">
                  <button class="action-btn" @click="showSaveInput = true">
                    <Save :size="14" />
                    <span>Save Current State</span>
                  </button>
                </div>
                
                <div v-else class="save-theme-form">
                  <input v-model="newThemeName" type="text" placeholder="Theme name..." @keyup.enter="saveTheme" autofocus />
                  <div class="form-actions">
                    <button class="confirm-btn" @click="saveTheme" :disabled="!newThemeName.trim()">Save</button>
                    <button class="cancel-btn" @click="showSaveInput = false">Cancel</button>
                  </div>
                </div>
              </div>
            </div>

            <div class="settings-divider"></div>

            <!-- Accent Color -->
            <div class="settings-section">
              <div class="section-label">Current Accent</div>
              <div class="accent-row" @click="openPicker('accent')">
                <div class="current-color-preview" :style="{ backgroundColor: ui.accentColor }"></div>
                <span class="color-name">Primary Accent</span>
                <span class="hex-badge">{{ ui.accentColor }}</span>
              </div>
            </div>

            <div class="settings-divider"></div>

            <!-- Grouped Full Space -->
            <div v-for="group in variableGroups" :key="group.name" class="variable-group">
              <div class="group-header" @click="toggleGroup(group.name)">
                <component :is="group.icon" :size="14" />
                <span>{{ group.name }}</span>
                <ChevronDown :size="14" :class="{ 'rotated': expandedGroups[group.name] }" />
              </div>
              
              <div v-if="expandedGroups[group.name]" class="group-content">
                <div v-for="item in group.vars" :key="item.var" class="advanced-item" @click="openPicker(item.var)">
                  <span class="var-label">{{ item.label }}</span>
                  <div class="var-preview-wrapper">
                    <div class="mini-preview" :style="{ backgroundColor: getVarValue(item.var) }"></div>
                    <span class="hex-value">{{ getVarValue(item.var) }}</span>
                  </div>
                </div>
              </div>
            </div>

            <div class="settings-divider"></div>

            <button class="reset-btn" @click="ui.resetToDefaults">
              <RotateCcw :size="14" />
              <span>Reset Mode to Default</span>
            </button>
          </div>
        </template>
      </div>
    </Transition>
  </Teleport>
  </div>
</template>

<style scoped lang="scss">
.theme-settings { position: relative; display: flex; align-items: center; }
.settings-trigger {
  background: transparent !important; border: none !important; color: var(--color-text-muted) !important;
  padding: 0.5rem !important; border-radius: 0.5rem !important; transition: all 0.2s;
  &:hover, &.active { background: var(--color-background-soft) !important; color: var(--accent-color) !important; }
}

.settings-dropdown {
  position: fixed; width: 18rem;
  background: var(--color-background); border: 1px solid var(--color-border);
  border-radius: 1rem; box-shadow: 0 10px 30px -5px rgba(0, 0, 0, 0.4);
  padding: 1rem; z-index: 10001;
  max-height: 85vh; display: flex; flex-direction: column;
}

.settings-scroll-area { overflow-y: auto; overflow-x: hidden; scrollbar-width: thin; padding-right: 4px; }

/* PICKER */
.advanced-picker { display: flex; flex-direction: column; gap: 0.75rem; }
.picker-header { display: flex; align-items: center; justify-content: space-between; .picker-title { font-size: 0.85rem; font-weight: 700; } .close-picker { background: transparent; border: none; color: var(--color-text-muted); cursor: pointer; } }
.sv-space { position: relative; height: 10rem; border-radius: 0.5rem; overflow: hidden; cursor: crosshair; .sv-white { position: absolute; inset: 0; background: linear-gradient(to right, #fff, transparent); } .sv-black { position: absolute; inset: 0; background: linear-gradient(to top, #000, transparent); } .sv-cursor { position: absolute; width: 0.75rem; height: 0.75rem; border: 2px solid white; border-radius: 50%; transform: translate(-50%, -50%); pointer-events: none; box-shadow: 0 0 4px rgba(0,0,0,0.5); } }
.h-slider { position: relative; height: 0.75rem; margin-top: 0.5rem; border-radius: 1rem; background: linear-gradient(to right, red 0%, #ff0 17%, #0f0 33%, #0ff 50%, #00f 67%, #f0f 83%, red 100%); cursor: pointer; .h-cursor { position: absolute; top: 50%; width: 0.8rem; height: 0.8rem; background: white; border: 2px solid #ddd; border-radius: 50%; transform: translate(-50%, -50%); pointer-events: none; box-shadow: 0 1px 3px rgba(0,0,0,0.4); } }
.picker-footer { display: flex; align-items: center; gap: 0.75rem; .preview-circle { width: 1.5rem; height: 1.5rem; border-radius: 50%; border: 1px solid var(--color-border); } .hex-text { font-family: monospace; font-size: 0.8rem; font-weight: 600; } }

/* GROUPS */
.variable-group { margin-bottom: 0.25rem; }
.group-header {
  display: flex; align-items: center; gap: 0.5rem; padding: 0.6rem; 
  background: var(--color-background-soft); border-radius: 0.5rem;
  cursor: pointer; font-size: 0.8rem; font-weight: 600; color: var(--color-text-primary);
  transition: all 0.2s;
  span { flex: 1; }
  svg { opacity: 0.6; transition: transform 0.3s; &.rotated { transform: rotate(180deg); } }
  &:hover { background: var(--color-background-mute); }
}
.group-content { padding: 0.4rem 0.2rem 0.6rem 0.2rem; display: flex; flex-direction: column; gap: 0.35rem; }

/* THEME LIST */
.theme-list {
  gap: 0.5rem;
  .theme-item {
    display: flex; align-items: center; justify-content: space-between; padding: 0.5rem;
    background: var(--color-background-soft); border: 1px solid var(--color-border); border-radius: 0.5rem;
    cursor: pointer; transition: all 0.2s;
    &:hover { border-color: var(--accent-color); }
    .theme-info { display: flex; align-items: center; gap: 0.75rem; flex: 1; }
    .theme-preview { width: 1.5rem; height: 1.5rem; border-radius: 50%; display: flex; align-items: center; justify-content: center; }
    .theme-name { font-size: 0.8rem; font-weight: 500; }
    .delete-theme { background: transparent; border: none; color: var(--color-text-muted); cursor: pointer; padding: 0.25rem; &:hover { color: var(--color-error); } }
  }
}

.save-current-action {
  .action-btn {
    width: 100%; display: flex; align-items: center; justify-content: center; gap: 0.5rem;
    padding: 0.5rem; background: transparent; border: 1px dashed var(--color-border);
    border-radius: 0.5rem; color: var(--accent-color); font-size: 0.75rem; font-weight: 600; cursor: pointer;
    &:hover { background: var(--color-background-soft); border-color: var(--accent-color); }
  }
}

.save-theme-form {
  display: flex; flex-direction: column; gap: 0.5rem; padding: 0.5rem;
  background: var(--color-background-soft); border-radius: 0.5rem;
  input { background: var(--color-background); border: 1px solid var(--color-border); border-radius: 0.4rem; padding: 0.4rem; font-size: 0.8rem; color: var(--color-text-primary); width: 100%; }
  .form-actions {
    display: flex; gap: 0.5rem;
    button { flex: 1; padding: 0.35rem; border-radius: 0.4rem; border: none; font-size: 0.75rem; cursor: pointer; font-weight: 600; }
    .confirm-btn { background: var(--accent-color); color: white; &:disabled { opacity: 0.5; cursor: not-allowed; } }
    .cancel-btn { background: var(--color-background-mute); color: var(--color-text-muted); }
  }
}

/* ITEMS */
.advanced-item {
  display: flex; align-items: center; justify-content: space-between; padding: 0.4rem 0.6rem;
  border-radius: 0.4rem; cursor: pointer; border: 1px solid transparent; transition: all 0.2s;
  &:hover { background: var(--color-background-soft); border-color: var(--color-border); }
}
.var-label { font-size: 0.75rem; color: var(--color-text-secondary); }
.var-preview-wrapper { display: flex; align-items: center; gap: 0.5rem; }
.mini-preview { width: 0.8rem; height: 0.8rem; border-radius: 0.15rem; border: 1px solid var(--color-border); }
.hex-value { font-family: monospace; font-size: 0.65rem; color: var(--color-text-muted); text-transform: uppercase; }

/* COMMON */
.section-label { font-size: 0.7rem; font-weight: 700; text-transform: uppercase; color: var(--color-text-muted); margin-bottom: 0.5rem; }
.theme-toggle-group { display: grid; grid-template-columns: 1fr 1fr; background: var(--color-background-soft); padding: 0.2rem; border-radius: 0.5rem; gap: 0.2rem; }
.theme-btn { display: flex; align-items: center; justify-content: center; gap: 0.4rem; padding: 0.4rem; border: none; background: transparent; color: var(--color-text-muted); border-radius: 0.35rem; cursor: pointer; font-size: 0.8rem; &.active { background: var(--color-background); color: var(--accent-color); box-shadow: 0 1px 3px rgba(0,0,0,0.1); } }
.accent-row { display: flex; align-items: center; gap: 0.75rem; cursor: pointer; padding: 0.5rem; background: var(--color-background-soft); border-radius: 0.5rem; border: 1px solid var(--color-border); .current-color-preview { width: 1.5rem; height: 1.5rem; border-radius: 50%; border: 1px solid rgba(0,0,0,0.1); } .color-name { flex: 1; font-size: 0.8rem; font-weight: 500; } .hex-badge { font-family: monospace; font-size: 0.7rem; color: var(--color-text-muted); } }
.settings-divider { height: 1px; background: var(--color-border); margin: 0.75rem 0; }
.reset-btn { width: 100%; display: flex; align-items: center; justify-content: center; gap: 0.5rem; padding: 0.6rem; border: 1px solid var(--color-border); background: transparent; color: var(--color-text-muted); border-radius: 0.5rem; font-size: 0.75rem; cursor: pointer; transition: all 0.2s; &:hover { color: var(--color-error); border-color: var(--color-error); background: rgba(var(--color-error-rgb), 0.05); } }

.fade-slide-enter-active, .fade-slide-leave-active { transition: all 0.2s ease; }
.fade-slide-enter-from, .fade-slide-leave-to { opacity: 0; transform: translateY(-10px); }
</style>