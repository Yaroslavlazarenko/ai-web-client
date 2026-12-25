<script setup lang="ts">
/**
 * ThemeSettings — a draggable theme-customization modal (teleported to body). Lets the
 * user pick theme mode (light/dark/system), glassmorphism vs. opaque, haptics, a custom
 * HSV accent/CSS-variable color picker, per-mode chat background image, and save/apply/
 * delete custom themes. All theme state lives in the `ui` store; colors are converted
 * between hex and HSV locally for the picker.
 */
import { ref, onMounted, onUnmounted, reactive, nextTick } from 'vue';
import { useUIStore } from '../../../stores/ui';
import { Sun, Moon, Monitor, Palette, Check, RotateCcw, ChevronDown, ChevronUp, Pipette, X, Layout, Type, AlertCircle, Code, Save, Trash2, Image, Zap, ZapOff } from 'lucide-vue-next';
import BaseButton from '../../ui/BaseButton.vue';
import { useEscapeKey } from '../../../composables/useEscapeKey';

const ui = useUIStore();
const isOpen = ref(false);
const activeVar = ref<string | null>(null);
const dropdownRef = ref<HTMLElement | null>(null);

const modalPos = reactive({ x: 0, y: 0 });
const isDraggingModal = ref(false);
let dragStartX = 0;
let dragStartY = 0;
let initialModalX = 0;
let initialModalY = 0;

const triggerRef = ref<any>(null);

const toggleDropdown = async () => { 
  isOpen.value = !isOpen.value; 
  if (isOpen.value) {
    modalPos.x = 0;
    modalPos.y = 0;
  }
};

// Begin dragging the modal by its header (ignored when clicking a button inside it).
const startModalDrag = (e: MouseEvent) => {
  if ((e.target as HTMLElement).closest('button')) return;
  isDraggingModal.value = true;
  dragStartX = e.clientX;
  dragStartY = e.clientY;
  initialModalX = modalPos.x;
  initialModalY = modalPos.y;
};

// Close the modal/picker on Escape or an outside click (but not while dragging, and not
// when the click originates from inside the modal or its trigger button).
const closeDropdown = (e?: MouseEvent | KeyboardEvent) => {
  if (isDraggingModal.value) return;
  
  if (e && e.type === 'mousedown') {
    const target = e.target as Node;
    if (dropdownRef.value && dropdownRef.value.contains(target)) return;
    const triggerEl = triggerRef.value?.$el || triggerRef.value;
    if (triggerEl && triggerEl.contains(target)) return;
  }
  
  isOpen.value = false;
  activeVar.value = null;
  showSaveInput.value = false;
};

useEscapeKey(() => closeDropdown(), () => isOpen.value);

const hsv = reactive({ h: 0, s: 100, v: 100 });

// State for saving the theme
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

// Resolve a CSS variable's current value: prefer the user's override, else the computed style.
const getVarValue = (variable: string) => {
  if (ui.customColors[variable]) return ui.customColors[variable];
  return getComputedStyle(document.documentElement).getPropertyValue(variable).trim() || '#000000';
};

// Open the color picker for a given variable (or 'accent'), seeding HSV from its hex.
const openPicker = (variable: string) => {
  activeVar.value = variable;
  const val = variable === 'accent' ? ui.accentColor : getVarValue(variable);
  const hex = val.startsWith('#') ? val : '#000000';
  const { h, s, v } = hexToHsv(hex);
  hsv.h = h; hsv.s = s; hsv.v = v;
};

const isDraggingSV = ref(false);
const isDraggingH = ref(false);

// Global mouse-move handler: drives modal dragging and the SV-square / hue-slider pickers.
const handleMouseMove = (e: MouseEvent) => {
  if (isDraggingModal.value) {
    modalPos.x = initialModalX + (e.clientX - dragStartX);
    modalPos.y = initialModalY + (e.clientY - dragStartY);
    return;
  }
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

const stopDragging = () => { isDraggingSV.value = false; isDraggingH.value = false; isDraggingModal.value = false; };

onMounted(() => {
  window.addEventListener('mousemove', handleMouseMove);
  window.addEventListener('mouseup', stopDragging);
  window.addEventListener('mousedown', closeDropdown);
});

onUnmounted(() => {
  window.removeEventListener('mousemove', handleMouseMove);
  window.removeEventListener('mouseup', stopDragging);
  window.removeEventListener('mousedown', closeDropdown);
});

// Read a chosen background image as a base64 data URL and store it on the active mode's settings.
const handleBgImageUpload = (e: Event) => {
  const file = (e.target as HTMLInputElement).files?.[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = (event) => {
    const base64 = event.target?.result as string;
    if (base64) {
      if (ui.isDark) {
        ui.darkSettings.backgroundImage = base64;
      } else {
        ui.lightSettings.backgroundImage = base64;
      }
    }
  };
  reader.readAsDataURL(file);
};

const removeBgImage = () => {
  if (ui.isDark) {
    ui.darkSettings.backgroundImage = '';
  } else {
    ui.lightSettings.backgroundImage = '';
  }
};

const updateBgOpacity = (val: number) => {
  if (ui.isDark) {
    ui.darkSettings.backgroundOpacity = val;
  } else {
    ui.lightSettings.backgroundOpacity = val;
  }
};

const updateBgBlur = (val: number) => {
  if (ui.isDark) {
    ui.darkSettings.backgroundBlur = val;
  } else {
    ui.lightSettings.backgroundBlur = val;
  }
};

const updateBgSize = (val: 'cover' | 'contain' | 'auto') => {
  if (ui.isDark) {
    ui.darkSettings.backgroundSize = val;
  } else {
    ui.lightSettings.backgroundSize = val;
  }
};

// Push the current HSV picker value back into the accent color or the active CSS variable.
const updateColor = () => {
  const hex = hsvToHex(hsv.h, hsv.s, hsv.v);
  if (activeVar.value === 'accent') ui.accentColor = hex;
  else if (activeVar.value) ui.updateCustomColor(activeVar.value, hex);
};

// Apply a manually typed hex value (when valid), syncing both the HSV picker and the store.
const handleManualHexInput = (e: Event) => {
  let val = (e.target as HTMLInputElement).value.trim();
  if (!val.startsWith('#')) val = '#' + val;
  if (/^#[0-9A-Fa-f]{6}$/.test(val)) {
    const { h, s, v } = hexToHsv(val);
    hsv.h = h; hsv.s = s; hsv.v = v;
    if (activeVar.value === 'accent') ui.accentColor = val;
    else if (activeVar.value) ui.updateCustomColor(activeVar.value, val);
  }
};

const saveTheme = () => {
  if (!newThemeName.value.trim()) return;
  ui.saveCurrentAsTheme(newThemeName.value.trim());
  newThemeName.value = '';
  showSaveInput.value = false;
};

// Convert a #rrggbb hex string to HSV (h: 0-360, s/v: 0-100) for the picker.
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

// Convert HSV (h: 0-360, s/v: 0-100) back to a #rrggbb hex string.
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
    <BaseButton ref="triggerRef" variant="secondary" size="md" class="settings-trigger" @click="toggleDropdown" :class="{ 'active': isOpen }">
      <div style="display: flex; align-items: center; gap: 0.5rem;">
        <Palette :size="16" class="palette-icon" />
        Customize Theme
      </div>
    </BaseButton>

    <Teleport to="body">
      <Transition name="fade-slide">
        <div v-if="isOpen" class="settings-dropdown" ref="dropdownRef" :style="{ transform: `translate(calc(-50% + ${modalPos.x}px), calc(-50% + ${modalPos.y}px))` }">
            
            <div class="modal-header" @mousedown="startModalDrag">
              <span>Theme Settings</span>
              <button @click="isOpen = false"><X :size="16" /></button>
            </div>

            <div class="modal-body-scroll">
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
                    <input type="text" class="hex-text hex-input" :value="hsvToHex(hsv.h, hsv.s, hsv.v).toUpperCase()" @input="handleManualHexInput" maxlength="7" />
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
                <button class="theme-btn" :class="{ 'active': ui.themeMode === 'light' }" @click="ui.themeMode = 'light'">
                  <Sun :size="16" /> <span>Light</span>
                </button>
                <button class="theme-btn" :class="{ 'active': ui.themeMode === 'system' }" @click="ui.themeMode = 'system'">
                  <Monitor :size="16" /> <span>Auto</span>
                </button>
                <button class="theme-btn" :class="{ 'active': ui.themeMode === 'dark' }" @click="ui.themeMode = 'dark'">
                  <Moon :size="16" /> <span>Dark</span>
                </button>
              </div>
            </div>

            <div class="settings-divider"></div>

            <!-- Interface Style -->
            <div class="settings-section">
              <div class="section-label">Interface Style</div>
              <div class="theme-toggle-group">
                <button class="theme-btn" :class="{ 'active': ui.isGlassmorphismEnabled }" @click="ui.isGlassmorphismEnabled = true">
                  <Layout :size="16" /> <span>Transparent</span>
                </button>
                <button class="theme-btn" :class="{ 'active': !ui.isGlassmorphismEnabled }" @click="ui.isGlassmorphismEnabled = false">
                  <Layout :size="16" style="opacity: 0.5" /> <span>Opaque</span>
                </button>
              </div>
            </div>

            <div class="settings-divider"></div>

            <!-- System / Haptic Settings -->
            <div class="settings-section">
              <div class="section-label">System / Haptics</div>
              <div class="theme-toggle-group">
                <button class="theme-btn" :class="{ 'active': ui.isHapticFeedbackEnabled }" @click="ui.isHapticFeedbackEnabled = true">
                  <Zap :size="16" /> <span>Haptic Feedback</span>
                </button>
                <button class="theme-btn" :class="{ 'active': !ui.isHapticFeedbackEnabled }" @click="ui.isHapticFeedbackEnabled = false">
                  <ZapOff :size="16" style="opacity: 0.5" /> <span>Disabled</span>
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

            <!-- Custom Background Section -->
            <div class="variable-group">
              <div class="group-header" @click="toggleGroup('Chat Background')">
                <Image :size="14" />
                <span>Chat Background</span>
                <ChevronDown :size="14" :class="{ 'rotated': expandedGroups['Chat Background'] }" />
              </div>
              
              <div v-if="expandedGroups['Chat Background']" class="group-content custom-bg-section">
                <!-- File Upload / Uploaded Image Preview -->
                <div v-if="ui.currentSettings.backgroundImage" class="bg-preview-container">
                  <img :src="ui.currentSettings.backgroundImage" class="bg-mini-preview-img" />
                  <button class="remove-bg-btn" @click="removeBgImage" title="Remove Background">
                    <Trash2 :size="14" />
                  </button>
                </div>
                
                <div v-else class="upload-bg-action">
                  <label class="upload-label">
                    <Image :size="16" />
                    <span>Upload Image or GIF</span>
                    <input type="file" accept="image/png, image/jpeg, image/webp, image/gif" class="bg-file-input" @change="handleBgImageUpload" />
                  </label>
                </div>

                <!-- Settings Controls if Background Image Exists -->
                <template v-if="ui.currentSettings.backgroundImage">
                  <!-- Opacity Slider -->
                  <div class="control-row">
                    <span class="control-label">Opacity ({{ Math.round((ui.currentSettings.backgroundOpacity ?? 0.15) * 100) }}%)</span>
                    <input 
                        type="range" 
                        min="0.01" 
                        max="1.0" 
                        step="0.01" 
                        :value="ui.currentSettings.backgroundOpacity ?? 0.15" 
                        @input="e => updateBgOpacity(Number((e.target as HTMLInputElement).value))" 
                        class="bg-slider-range" 
                    />
                  </div>

                  <!-- Blur Slider -->
                  <div class="control-row">
                    <span class="control-label">Blur ({{ ui.currentSettings.backgroundBlur ?? 0 }}px)</span>
                    <input 
                        type="range" 
                        min="0" 
                        max="30" 
                        step="1" 
                        :value="ui.currentSettings.backgroundBlur ?? 0" 
                        @input="e => updateBgBlur(Number((e.target as HTMLInputElement).value))" 
                        class="bg-slider-range" 
                    />
                  </div>

                  <!-- Background Size Selector -->
                  <div class="control-row flex-row">
                    <span class="control-label">Size</span>
                    <select 
                        :value="ui.currentSettings.backgroundSize ?? 'cover'" 
                        @change="e => updateBgSize((e.target as HTMLSelectElement).value as any)" 
                        class="bg-select"
                    >
                      <option value="cover">Cover (Fill)</option>
                      <option value="contain">Contain (Fit)</option>
                      <option value="auto">Original</option>
                    </select>
                  </div>
                </template>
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
          </div>
      </Transition>
    </Teleport>
  </div>
</template>

<style scoped lang="scss">
.theme-settings { position: relative; width: 100%; display: block; }
.settings-trigger {
  width: 100%; justify-content: space-between;
  color: var(--color-text-primary) !important;
  /* Match the sidebar's other card-style buttons (Accounts group) */
  background: var(--color-card) !important;
  border: 0.0625rem solid rgba(var(--color-text-muted-rgb, 120, 120, 120), 0.3) !important;
  &:hover, &.active {
    background: var(--color-background) !important;
    border-color: var(--color-text-muted) !important;
  }
  .dropdown-icon { transition: transform var(--transition-normal) var(--ease-out); &.rotated { transform: rotate(180deg); } }
}

.settings-dropdown {
  position: absolute; width: 20rem; top: 50%; left: 50%;
  background: var(--color-background); border: 1px solid var(--color-border);
  border-radius: 1rem; box-shadow: 0 10px 40px -10px rgba(0, 0, 0, 0.5);
  display: flex; flex-direction: column; overflow: hidden;
  max-height: 85vh;
}

.modal-header {
  display: flex; justify-content: space-between; align-items: center;
  padding: 0.75rem 1rem; background: var(--color-input);
  border-bottom: 1px solid var(--color-border);
  cursor: grab; user-select: none;
  &:active { cursor: grabbing; }
  span { font-weight: 600; font-size: 0.85rem; color: var(--color-text-primary); pointer-events: none; }
  button { background: transparent; border: none; color: var(--color-text-muted); cursor: pointer; padding: 0.25rem; border-radius: 0.25rem; display: flex; align-items: center; justify-content: center; &:hover { background: var(--color-background-soft); color: var(--color-text-primary); } }
}

.modal-body-scroll {
  padding: 1rem;
  overflow-y: auto; overflow-x: hidden; scrollbar-width: thin;
}

.settings-scroll-area { display: flex; flex-direction: column; }

/* PICKER */
.advanced-picker { display: flex; flex-direction: column; gap: 0.75rem; }
.picker-header { display: flex; align-items: center; justify-content: space-between; .picker-title { font-size: 0.85rem; font-weight: 700; } .close-picker { background: transparent; border: none; color: var(--color-text-muted); cursor: pointer; } }
.sv-space { position: relative; height: 10rem; border-radius: 0.5rem; overflow: hidden; cursor: crosshair; .sv-white { position: absolute; inset: 0; background: linear-gradient(to right, #fff, transparent); } .sv-black { position: absolute; inset: 0; background: linear-gradient(to top, #000, transparent); } .sv-cursor { position: absolute; width: 0.75rem; height: 0.75rem; border: 2px solid white; border-radius: 50%; transform: translate(-50%, -50%); pointer-events: none; box-shadow: 0 0 4px rgba(0,0,0,0.5); } }
.h-slider { position: relative; height: 0.75rem; margin-top: 0.5rem; border-radius: 1rem; background: linear-gradient(to right, red 0%, #ff0 17%, #0f0 33%, #0ff 50%, #00f 67%, #f0f 83%, red 100%); cursor: pointer; .h-cursor { position: absolute; top: 50%; width: 0.8rem; height: 0.8rem; background: white; border: 2px solid #ddd; border-radius: 50%; transform: translate(-50%, -50%); pointer-events: none; box-shadow: 0 1px 3px rgba(0,0,0,0.4); } }
.picker-footer { display: flex; align-items: center; gap: 0.75rem; .preview-circle { width: 1.5rem; height: 1.5rem; border-radius: 50%; border: 1px solid var(--color-border); } .hex-text { font-family: monospace; font-size: 0.8rem; font-weight: 600; } .hex-input { background: var(--color-input); color: var(--color-text-primary); border: 1px solid var(--color-border); border-radius: 0.3rem; padding: 0.2rem 0.4rem; outline: none; width: 5.5rem; text-align: center; &:focus { border-color: var(--accent-color); } } }

/* GROUPS */
.variable-group { margin-bottom: 0.25rem; }
.group-header {
  display: flex; align-items: center; gap: 0.5rem; padding: 0.6rem; 
  background: var(--color-background-soft); border-radius: 0.5rem;
  cursor: pointer; font-size: 0.8rem; font-weight: 600; color: var(--color-text-primary);
  transition: var(--transition-ui);
  span { flex: 1; }
  svg { opacity: 0.6; transition: transform var(--transition-normal) var(--ease-out); &.rotated { transform: rotate(180deg); } }
  &:hover { background: var(--color-background-mute); }
}
.group-content { padding: 0.4rem 0.2rem 0.6rem 0.2rem; display: flex; flex-direction: column; gap: 0.35rem; }

/* THEME LIST */
.theme-list {
  gap: 0.5rem;
  .theme-item {
    display: flex; align-items: center; justify-content: space-between; padding: 0.5rem;
    background: var(--color-background-soft); border: 1px solid var(--color-border); border-radius: 0.5rem;
    cursor: pointer; transition: var(--transition-ui);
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
  border-radius: 0.4rem; cursor: pointer; border: 1px solid transparent; transition: var(--transition-ui);
  &:hover { background: var(--color-background-soft); border-color: var(--color-border); }
}
.var-label { font-size: 0.75rem; color: var(--color-text-secondary); }
.var-preview-wrapper { display: flex; align-items: center; gap: 0.5rem; }
.mini-preview { width: 0.8rem; height: 0.8rem; border-radius: 0.15rem; border: 1px solid var(--color-border); }
.hex-value { font-family: monospace; font-size: 0.65rem; color: var(--color-text-muted); text-transform: uppercase; }

/* COMMON */
.section-label { font-size: 0.7rem; font-weight: 700; text-transform: uppercase; color: var(--color-text-muted); margin-bottom: 0.5rem; }
.theme-toggle-group { display: grid; grid-template-columns: repeat(3, 1fr); background: var(--color-input); padding: 0.25rem; border-radius: 0.75rem; gap: 0.25rem; border: 0.0625rem solid var(--color-border); }
.theme-btn { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 0.375rem; padding: 0.5rem; border: none; background: transparent; color: var(--color-text-muted); border-radius: 0.5rem; cursor: pointer; font-size: 0.7rem; font-weight: 600; transition: var(--transition-ui); &.active { background: var(--color-card); color: var(--accent-color); box-shadow: 0 0.125rem 0.5rem rgba(0,0,0,0.1); border: 0.0625rem solid var(--color-border); } &:hover:not(.active) { color: var(--color-text-primary); } }
.accent-row { display: flex; align-items: center; gap: 0.75rem; cursor: pointer; padding: 0.5rem; background: var(--color-background-soft); border-radius: 0.5rem; border: 1px solid var(--color-border); .current-color-preview { width: 1.5rem; height: 1.5rem; border-radius: 50%; border: 1px solid rgba(0,0,0,0.1); } .color-name { flex: 1; font-size: 0.8rem; font-weight: 500; } .hex-badge { font-family: monospace; font-size: 0.7rem; color: var(--color-text-muted); } }
.settings-divider { height: 1px; background: var(--color-border); margin: 0.75rem 0; }
.reset-btn { width: 100%; display: flex; align-items: center; justify-content: center; gap: 0.5rem; padding: 0.6rem; border: 1px solid var(--color-border); background: transparent; color: var(--color-text-muted); border-radius: 0.5rem; font-size: 0.75rem; cursor: pointer; transition: var(--transition-ui); &:hover { color: var(--color-error); border-color: var(--color-error); background: rgba(var(--color-error-rgb), 0.05); } }

.fade-slide-enter-active { animation: motion-fade-in var(--motion-in) var(--ease-out) var(--motion-lead) both; }
.fade-slide-leave-active { animation: motion-fade-out var(--motion-out) ease-out var(--motion-lead) both; }

/* CUSTOM BACKGROUND SECTION */
.custom-bg-section {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  padding: 0.5rem;
}

.bg-preview-container {
  position: relative;
  width: 100%;
  height: 5.5rem;
  border-radius: 0.4rem;
  overflow: hidden;
  border: 1px solid var(--color-border);

  .bg-mini-preview-img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .remove-bg-btn {
    position: absolute;
    top: 0.35rem;
    right: 0.35rem;
    background: rgba(0, 0, 0, 0.6);
    border: none;
    color: white;
    padding: 0.35rem;
    border-radius: var(--radius-sm);
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    transition: background 0.2s;

    &:hover {
      background: #ff4d4d;
    }
  }
}

.upload-bg-action {
  width: 100%;

  .upload-label {
    width: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0.5rem;
    padding: 0.625rem;
    background: transparent;
    border: 1px dashed var(--color-border);
    border-radius: 0.5rem;
    color: var(--accent-color);
    font-size: 0.75rem;
    font-weight: 600;
    cursor: pointer;
    transition: var(--transition-ui);

    &:hover {
      background: var(--color-background-soft);
      border-color: var(--accent-color);
    }
  }

  .bg-file-input {
    display: none;
  }
}

.control-row {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;

  &.flex-row {
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
  }

  .control-label {
    font-size: 0.7rem;
    font-weight: 700;
    color: var(--color-text-secondary);
  }

  .bg-slider-range {
    width: 100%;
    height: 0.25rem;
    border-radius: 0.5rem;
    background: var(--color-input);
    accent-color: var(--accent-color);
    outline: none;
    cursor: pointer;

    &::-webkit-slider-thumb {
      width: 0.75rem;
      height: 0.75rem;
      border-radius: 50%;
      background: var(--accent-color);
    }
  }

  .bg-select {
    background: var(--color-input);
    color: var(--color-text-primary);
    border: 1px solid var(--color-border);
    border-radius: 0.35rem;
    padding: 0.25rem 0.5rem;
    font-size: 0.75rem;
    outline: none;
    cursor: pointer;

    &:focus {
      border-color: var(--accent-color);
    }
  }
}
</style>