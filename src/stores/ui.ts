// src/stores/ui.ts
//
// UI store — all presentation state that isn't chat data: sidebar open/width state,
// the theme system (light/dark/system, accent + custom CSS variables, background
// image, saved custom themes), read mode, glassmorphism and haptics toggles, the
// Subway Surfers easter-egg settings, and the modal/dialog slots with their save
// callbacks. Every field mirrors to localStorage via watchers. Theme is applied
// synchronously at store creation (not onMounted) to avoid a flash of wrong colors.
import { defineStore } from 'pinia';
import { ref, watch, computed, onMounted } from 'vue';
import type { Attachment } from '../types/chat';
import { plainCopy } from '../utils/plainCopy';

export type SnowVariant = 'soft' | 'crystals' | 'minimal' | 'blizzard' | 'bokeh' | 'interactive';

const VALID_SNOW_VARIANTS: readonly SnowVariant[] = [
    'soft',
    'crystals',
    'minimal',
    'blizzard',
    'bokeh',
    'interactive'
];

function parseSnowVariant(value: string | null): SnowVariant {
    if (value && (VALID_SNOW_VARIANTS as readonly string[]).includes(value)) {
        return value as SnowVariant;
    }
    return 'soft';
}

function parseSnowOpacity(value: string | null): number {
    if (value === null) return 0.75;
    const parsed = Number(value);
    if (Number.isFinite(parsed) && parsed >= 0.05 && parsed <= 1) {
        return parsed;
    }
    return 0.75;
}

/** Per-theme appearance: accent color, custom CSS-variable overrides, and an
 *  optional background image with opacity/blur/size. */
interface ThemeSettings {
    accentColor: string;
    customColors: Record<string, string>;
    backgroundImage?: string;
    backgroundOpacity?: number;
    backgroundBlur?: number;
    backgroundSize?: 'cover' | 'contain' | 'auto';
}

interface CustomTheme extends ThemeSettings {
    id: string;
    name: string;
    isDark: boolean;
}

const defaultLightSettings: ThemeSettings = {
    accentColor: '#d32f2f',
    customColors: {},
    backgroundImage: '',
    backgroundOpacity: 0.15,
    backgroundBlur: 0,
    backgroundSize: 'cover'
};

const defaultDarkSettings: ThemeSettings = {
    accentColor: '#b3204d',
    customColors: {},
    backgroundImage: '',
    backgroundOpacity: 0.15,
    backgroundBlur: 0,
    backgroundSize: 'cover'
};

export const useUIStore = defineStore('ui', () => {
    // --- PANELS ---
    const savedLeftOpen = localStorage.getItem('gemini_ui_left_open');
    const isLeftSidebarOpen = ref(savedLeftOpen !== null ? savedLeftOpen === 'true' : window.innerWidth >= 768);
    const isRightSidebarOpen = ref(localStorage.getItem('gemini_ui_right_open') === 'true');
    const leftSidebarWidth = ref(Number(localStorage.getItem('gemini_ui_left_width')) || 260);
    const rightSidebarWidth = ref(Number(localStorage.getItem('gemini_ui_right_width')) || 320);


    // True as soon as the composer has text or attachments (set without the draft-save
    // debounce), so "is the current chat still empty?" checks don't lag behind typing.
    const composerHasContent = ref(false);

    // Left sidebar tab: all chats, or only favorites. Lives in the store (not the sidebar
    // component) so new chats created while "Favorites" is open can be favorited.
    const sidebarTab = ref<'all' | 'favorites'>('all');

    // Left sidebar view: chats list or artifacts gallery.
    const sidebarView = ref<'chats' | 'artifacts'>('chats');

    // --- OVERLAY CLICK GUARD ---
    // Briefly suppresses message-tap menu after an overlay is dismissed,
    // so the same click/tap doesn't open the mobile action sheet.
    const _clickSuppressedUntil = ref(0);
    const isClickSuppressed = () => Date.now() < _clickSuppressedUntil.value;
    const suppressNextClick = () => { _clickSuppressedUntil.value = Date.now() + 350; };

    // --- SUBWAY SURFERS ---
    const isSubwaySurfersMode = ref(localStorage.getItem('gemini_ui_subwaysurfers') === 'true');
    const subwaySurfersVisibility = ref(localStorage.getItem('gemini_ui_subwaysurfers_vis') || 'generating');
    const subwaySurfersSpeed = ref(Number(localStorage.getItem('gemini_ui_subwaysurfers_speed')) || 1.0);

    watch(isSubwaySurfersMode, (val) => localStorage.setItem('gemini_ui_subwaysurfers', String(val)));
    watch(subwaySurfersVisibility, (val) => localStorage.setItem('gemini_ui_subwaysurfers_vis', String(val)));
    watch(subwaySurfersSpeed, (val) => localStorage.setItem('gemini_ui_subwaysurfers_speed', String(val)));

    // --- SNOW OVERLAY ---
    const isSnowEnabled = ref(localStorage.getItem('gemini_ui_snow_enabled') === 'true');
    const snowVariant = ref<SnowVariant>(parseSnowVariant(localStorage.getItem('gemini_ui_snow_variant')));
    const snowOpacity = ref<number>(parseSnowOpacity(localStorage.getItem('gemini_ui_snow_opacity')));

    watch(isSnowEnabled, (val) => localStorage.setItem('gemini_ui_snow_enabled', String(val)));
    watch(snowVariant, (val) => localStorage.setItem('gemini_ui_snow_variant', val));
    watch(snowOpacity, (val) => localStorage.setItem('gemini_ui_snow_opacity', String(val)));

    // --- READ MODE ---
    const isReadMode = ref(localStorage.getItem('gemini_ui_is_read_mode') === 'true');
    const preReadModeLeftOpen = ref(false);
    const preReadModeRightOpen = ref(false);

    watch(isReadMode, (val) => {
        localStorage.setItem('gemini_ui_is_read_mode', String(val));
        if (val) {
            // Remember the sidebar state before entering read mode
            preReadModeLeftOpen.value = isLeftSidebarOpen.value;
            preReadModeRightOpen.value = isRightSidebarOpen.value;

            isLeftSidebarOpen.value = false;
            isRightSidebarOpen.value = false;
        } else {
            // Restore the sidebar state on exit
            isLeftSidebarOpen.value = preReadModeLeftOpen.value;
            isRightSidebarOpen.value = preReadModeRightOpen.value;
        }
        syncBrowserThemeColor();
    });

    // --- GLASS / INTERFACE TRANSPARENCY ---
    const isGlassEnabledSaved = localStorage.getItem('gemini_ui_glassmorphism');
    const isGlassmorphismEnabled = ref(isGlassEnabledSaved !== null ? isGlassEnabledSaved === 'true' : true);

    watch(isGlassmorphismEnabled, (val, oldVal) => {
        localStorage.setItem('gemini_ui_glassmorphism', String(val));
        if (val) {
            document.documentElement.classList.remove('opaque-interface');
        } else {
            document.documentElement.classList.add('opaque-interface');
        }
        if (oldVal !== undefined) {
            syncBrowserThemeColor();
        }
    }, { immediate: true });

    // --- HAPTIC FEEDBACK (VIBRATION) ---
    const isHapticFeedbackEnabled = ref(localStorage.getItem('ai_client_haptic_feedback') !== 'false');

    watch(isHapticFeedbackEnabled, (val) => {
        localStorage.setItem('ai_client_haptic_feedback', String(val));
    });

    // --- EMAIL MASKING (Google Drive panels) ---
    const isEmailVisible = ref(localStorage.getItem('gemini_email_visible') === 'true');

    watch(isEmailVisible, (val) => {
        localStorage.setItem('gemini_email_visible', String(val));
    });

    // --- THEMES (CORE) ---
    const savedMode = localStorage.getItem('gemini_ui_theme_mode');
    const legacyDark = localStorage.getItem('gemini_ui_theme');
    
    const themeMode = ref<'light' | 'dark' | 'system'>(
        (savedMode as any) || (legacyDark !== null ? (legacyDark === 'false' ? 'light' : 'dark') : 'system')
    );

    const isSystemDark = ref(window.matchMedia('(prefers-color-scheme: dark)').matches);
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (e) => {
        isSystemDark.value = e.matches;
    });

    const isDark = computed(() => {
        if (themeMode.value === 'system') return isSystemDark.value;
        return themeMode.value === 'dark';
    });

    // Settings for the light theme
    const lightSettings = ref<ThemeSettings>({
        ...defaultLightSettings,
        ...JSON.parse(localStorage.getItem('gemini_ui_light_settings') || '{}')
    });

    // Settings for the dark theme
    const darkSettings = ref<ThemeSettings>({
        ...defaultDarkSettings,
        ...JSON.parse(localStorage.getItem('gemini_ui_dark_settings') || '{}')
    });

    // List of user-defined themes
    const customThemes = ref<CustomTheme[]>(JSON.parse(localStorage.getItem('gemini_ui_custom_themes') || '[]'));

    // Getters for the currently active settings
    const currentSettings = computed(() => isDark.value ? darkSettings.value : lightSettings.value);

    const currentBgAverageColor = ref<{r: number, g: number, b: number} | null>(null);

    /** Sample the dominant color of a background image by drawing it onto a 1×1
     *  canvas. Feeds `isBackgroundLight` so the UI can pick readable text contrast.
     *  Resets to null on CORS/load failure. */
    function updateBgAverageColor(src?: string) {
        if (!src) {
            currentBgAverageColor.value = null;
            return;
        }
        const img = new Image();
        img.crossOrigin = "Anonymous";
        img.onload = () => {
            const canvas = document.createElement('canvas');
            canvas.width = 1;
            canvas.height = 1;
            const ctx = canvas.getContext('2d');
            if (!ctx) return;
            ctx.drawImage(img, 0, 0, 1, 1);
            try {
                const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
                currentBgAverageColor.value = { r, g, b };
            } catch (e) {
                console.error("Error getting image average color:", e);
                currentBgAverageColor.value = null;
            }
        };
        img.onerror = () => {
            currentBgAverageColor.value = null;
        };
        img.src = src;
    }

    watch(() => currentSettings.value?.backgroundImage, (newVal) => {
        updateBgAverageColor(newVal);
    }, { immediate: true });

    /** Whether the *effective* background (image blended with the theme base color at
     *  its opacity) is light, via a luminance threshold — used to flip text contrast.
     *  Null when there's no background image. */
    const isBackgroundLight = computed(() => {
        const bgImg = currentSettings.value?.backgroundImage;
        if (!bgImg) return null; // No background image
        
        const opacity = currentSettings.value?.backgroundOpacity ?? 0.15;
        
        // Solid background colors of dark vs light theme
        const baseBg = isDark.value ? { r: 34, g: 34, b: 34 } : { r: 255, g: 255, b: 255 };
        
        // If we don't have the image average color yet, default to the solid background brightness
        const imgColor = currentBgAverageColor.value || (isDark.value ? { r: 0, g: 0, b: 0 } : { r: 255, g: 255, b: 255 });
        
        // Blend colors
        const rBlend = imgColor.r * opacity + baseBg.r * (1 - opacity);
        const gBlend = imgColor.g * opacity + baseBg.g * (1 - opacity);
        const bBlend = imgColor.b * opacity + baseBg.b * (1 - opacity);
        
        // Luminance formula
        const luminance = 0.299 * rBlend + 0.587 * gBlend + 0.114 * bBlend;
        
        // Threshold: > 140 is light
        return luminance > 140;
    });
    
    // Convenience writable computeds for reactive use in components
    const accentColor = computed({
        get: () => currentSettings.value.accentColor,
        set: (val) => {
            if (isDark.value) darkSettings.value.accentColor = val;
            else lightSettings.value.accentColor = val;
        }
    });

    const customColors = computed(() => currentSettings.value.customColors);

    // --- WATCHERS ---
    watch(isLeftSidebarOpen, (val) => localStorage.setItem('gemini_ui_left_open', String(val)));
    watch(isRightSidebarOpen, (val) => localStorage.setItem('gemini_ui_right_open', String(val)));
    watch(leftSidebarWidth, (val) => localStorage.setItem('gemini_ui_left_width', String(val)));
    watch(rightSidebarWidth, (val) => localStorage.setItem('gemini_ui_right_width', String(val)));

    watch(themeMode, (val) => {
        localStorage.setItem('gemini_ui_theme_mode', val);
    });

    // Colours only: moving a slider of the background picture does not touch the theme
    watch(() => JSON.stringify([accentColor.value, customColors.value]), () => applyThemeInTurn());
    watch(isDark, () => applyFullTheme());

    // The settings can hold a picture of a megabyte, and a slider or the colour picker changes
    // them with every movement of the mouse: save once they rest.
    const unsaved = new Map<string, () => unknown>();
    let saveTimer: ReturnType<typeof setTimeout> | undefined;
    const saveSettings = () => {
        clearTimeout(saveTimer);
        for (const [key, value] of [...unsaved]) {
            unsaved.delete(key);
            try {
                localStorage.setItem(key, JSON.stringify(value()));
            } catch (err) {
                console.error(`Could not save ${key}, probably the storage is full:`, err);
            }
        }
    };
    const saveSoon = (key: string, value: () => unknown) => {
        unsaved.set(key, value);
        clearTimeout(saveTimer);
        saveTimer = setTimeout(saveSettings, 250);
    };
    window.addEventListener('pagehide', saveSettings);
    document.addEventListener('visibilitychange', saveSettings);

    watch(lightSettings, () => saveSoon('gemini_ui_light_settings', () => lightSettings.value), { deep: true });
    watch(darkSettings, () => saveSoon('gemini_ui_dark_settings', () => darkSettings.value), { deep: true });
    watch(customThemes, () => saveSoon('gemini_ui_custom_themes', () => customThemes.value), { deep: true });

    // --- applying styles to the document ---

    /** Without this every element with a colour transition fades to the new theme on its
     *  own, which repaints the whole page on each frame. The class stays while colours keep
     *  changing: adding or removing it restyles every element once more. */
    let switchingTimer: ReturnType<typeof setTimeout> | undefined;
    function switchColorsAtOnce() {
        const root = document.documentElement;
        root.classList.add('theme-switching');
        clearTimeout(switchingTimer);
        switchingTimer = setTimeout(() => root.classList.remove('theme-switching'), 300);
    }

    /** A new colour restyles the whole page, which can take several frames, while the colour
     *  picker asks for one on every movement of the mouse. Spend at most a third of the time
     *  on it, so that the picker itself keeps up; the last colour is always applied. */
    let themeTimer: ReturnType<typeof setTimeout> | undefined;
    let nextThemeAt = 0;
    function applyThemeInTurn() {
        clearTimeout(themeTimer);
        const wait = nextThemeAt - performance.now();
        if (wait > 0) {
            themeTimer = setTimeout(applyThemeInTurn, wait);
            return;
        }
        applyFullTheme();
        nextThemeAt = performance.now() + 100; // until the time it takes is known
        requestAnimationFrame(start => setTimeout(() => {
            const now = performance.now();
            nextThemeAt = now + 2 * (now - start);
        }));
    }

    /** Apply the active theme to `<html>`: the theme class, the accent color and every custom
     *  CSS variable (each also as an `-rgb` triple for rgba() usage). */
    let themeVariables = new Set<string>();
    function applyFullTheme() {
        const dark = isDark.value;
        switchColorsAtOnce();
        // 1. Theme class
        if (dark) {
            document.documentElement.classList.add('dark-theme');
            document.documentElement.classList.remove('light-theme');
        } else {
            document.documentElement.classList.add('light-theme');
            document.documentElement.classList.remove('dark-theme');
        }

        // 2. Accent color and custom variables
        const variables = new Map<string, string>();
        const addColor = (name: string, rgbName: string, color: string) => {
            variables.set(name, color);
            const rgb = hexToRgb(color);
            if (rgb) variables.set(rgbName, `${rgb.r}, ${rgb.g}, ${rgb.b}`);
        };
        addColor('--accent-color', '--accent-rgb', accentColor.value);
        Object.entries(customColors.value).forEach(([key, value]) => addColor(key, `${key}-rgb`, value));

        const { style } = document.documentElement;
        themeVariables.forEach(name => { if (!variables.has(name)) style.removeProperty(name); });
        variables.forEach((value, name) => style.setProperty(name, value));
        themeVariables = new Set(variables.keys());

        syncBrowserThemeColor();
    }

    function parseCssColor(raw: string): { r: number; g: number; b: number; a: number } | null {
        const val = (raw || '').trim();
        if (!val) return null;
        if (val.startsWith('#')) {
            const hex = val.slice(1);
            if (hex.length === 3 || hex.length === 4) {
                const r = parseInt(hex[0] + hex[0], 16);
                const g = parseInt(hex[1] + hex[1], 16);
                const b = parseInt(hex[2] + hex[2], 16);
                const a = hex.length === 4 ? parseInt(hex[3] + hex[3], 16) / 255 : 1;
                if ([r, g, b, a].every(Number.isFinite)) return { r, g, b, a };
            } else if (hex.length === 6 || hex.length === 8) {
                const r = parseInt(hex.slice(0, 2), 16);
                const g = parseInt(hex.slice(2, 4), 16);
                const b = parseInt(hex.slice(4, 6), 16);
                const a = hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1;
                if ([r, g, b, a].every(Number.isFinite)) return { r, g, b, a };
            }
            return null;
        }
        const rgbMatch = /^rgba?\(\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*[,\s]\s*([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/i.exec(val);
        if (rgbMatch) {
            const r = Math.max(0, Math.min(255, Math.round(Number(rgbMatch[1]))));
            const g = Math.max(0, Math.min(255, Math.round(Number(rgbMatch[2]))));
            const b = Math.max(0, Math.min(255, Math.round(Number(rgbMatch[3]))));
            let a = 1;
            if (rgbMatch[4] !== undefined) {
                a = rgbMatch[4].endsWith('%')
                    ? parseFloat(rgbMatch[4]) / 100
                    : parseFloat(rgbMatch[4]);
            }
            if ([r, g, b, a].every(Number.isFinite)) {
                return { r, g, b, a: Math.max(0, Math.min(1, a)) };
            }
        }
        return null;
    }

    function toOpaqueHex(fg: { r: number; g: number; b: number; a: number }, bg: { r: number; g: number; b: number }): string {
        const a = fg.a;
        const r = Math.round(fg.r * a + bg.r * (1 - a));
        const g = Math.round(fg.g * a + bg.g * (1 - a));
        const b = Math.round(fg.b * a + bg.b * (1 - a));
        const toHex = (n: number) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0');
        return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
    }

    /** Keep Android Chrome/PWA (`meta[name="theme-color"]`) and iOS Safari/PWA top status bars
     *  matched to the active theme (light/dark, opaque/glass, read mode, and custom theme colors). */
    function syncBrowserThemeColor() {
        if (typeof document === 'undefined') return;
        const dark = isDark.value;
        const custom = customColors.value || {};
        const fallbackBg = dark ? { r: 34, g: 34, b: 34, a: 1 } : { r: 255, g: 255, b: 255, a: 1 };
        const bgParsed = parseCssColor(custom['--color-background'] || '') || fallbackBg;

        let resolvedHex: string;
        if (isReadMode.value) {
            resolvedHex = toOpaqueHex(bgParsed, fallbackBg);
        } else if (!isGlassmorphismEnabled.value) {
            const softRaw = custom['--color-background-soft'] || (dark ? '#2a2a2a' : '#f8f8f8');
            const softParsed = parseCssColor(softRaw) || bgParsed;
            resolvedHex = toOpaqueHex(softParsed, bgParsed);
        } else {
            const headerRaw = custom['--color-header'] || (dark ? 'rgba(34, 34, 34, 0.85)' : 'rgba(255, 255, 255, 0.8)');
            const headerParsed = parseCssColor(headerRaw) || bgParsed;
            // ChatHeader applies `color-mix(in srgb, var(--color-header) 65%, transparent)` over background
            const headerEffective = { ...headerParsed, a: headerParsed.a * 0.65 };
            resolvedHex = toOpaqueHex(headerEffective, bgParsed);
        }

        let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
        if (!meta) {
            meta = document.createElement('meta');
            meta.name = 'theme-color';
            document.head.appendChild(meta);
        }
        if (meta.content !== resolvedHex) {
            meta.setAttribute('content', resolvedHex);
        }
    }

    function hexToRgb(hex: string) {
        const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
        return result ? {
            r: parseInt(result[1], 16),
            g: parseInt(result[2], 16),
            b: parseInt(result[3], 16)
        } : null;
    }

    // Initialize on load (immediately, not in onMounted, to guarantee it runs)
    applyFullTheme();

    // --- ACTIONS ---
    const updateCustomColor = (variable: string, value: string) => {
        if (isDark.value) darkSettings.value.customColors[variable] = value;
        else lightSettings.value.customColors[variable] = value;
    };

    const resetToDefaults = () => {
        if (isDark.value) {
            darkSettings.value = { accentColor: '#b3204d', customColors: {} };
        } else {
            lightSettings.value = { accentColor: '#d32f2f', customColors: {} };
        }
    };

    const saveCurrentAsTheme = (name: string) => {
        const newTheme: CustomTheme = {
            id: Date.now().toString(),
            name,
            isDark: isDark.value,
            accentColor: accentColor.value,
            customColors: plainCopy(customColors.value)
        };
        customThemes.value.push(newTheme);
    };

    const applyCustomTheme = (theme: CustomTheme) => {
        themeMode.value = theme.isDark ? 'dark' : 'light';
        if (theme.isDark) {
            darkSettings.value = {
                accentColor: theme.accentColor,
                customColors: plainCopy(theme.customColors)
            };
        } else {
            lightSettings.value = {
                accentColor: theme.accentColor,
                customColors: plainCopy(theme.customColors)
            };
        }
    };

    const deleteTheme = (id: string) => {
        customThemes.value = customThemes.value.filter(t => t.id !== id);
    };

    /** Flush all active UI preferences to localStorage before export. */
    const syncToLocalStorage = () => {
        localStorage.setItem('gemini_ui_left_open', String(isLeftSidebarOpen.value));
        localStorage.setItem('gemini_ui_right_open', String(isRightSidebarOpen.value));
        localStorage.setItem('gemini_ui_left_width', String(leftSidebarWidth.value));
        localStorage.setItem('gemini_ui_right_width', String(rightSidebarWidth.value));
        localStorage.setItem('gemini_ui_theme_mode', themeMode.value);
        localStorage.setItem('gemini_ui_light_settings', JSON.stringify(lightSettings.value));
        localStorage.setItem('gemini_ui_dark_settings', JSON.stringify(darkSettings.value));
        localStorage.setItem('gemini_ui_custom_themes', JSON.stringify(customThemes.value));
        localStorage.setItem('gemini_ui_glassmorphism', String(isGlassmorphismEnabled.value));
        localStorage.setItem('ai_client_haptic_feedback', String(isHapticFeedbackEnabled.value));
        localStorage.setItem('gemini_ui_is_read_mode', String(isReadMode.value));
        localStorage.setItem('gemini_ui_subwaysurfers', String(isSubwaySurfersMode.value));
        localStorage.setItem('gemini_ui_subwaysurfers_vis', subwaySurfersVisibility.value);
        localStorage.setItem('gemini_ui_subwaysurfers_speed', String(subwaySurfersSpeed.value));
        localStorage.setItem('gemini_ui_snow_enabled', String(isSnowEnabled.value));
        localStorage.setItem('gemini_ui_snow_variant', snowVariant.value);
        localStorage.setItem('gemini_ui_snow_opacity', String(snowOpacity.value));
        localStorage.setItem('gemini_email_visible', String(isEmailVisible.value));
    };

    /** Re-read all theme, appearance, and layout settings from localStorage and apply them */
    const reloadFromLocalStorage = () => {
        unsaved.clear(); // what is stored now is newer
        const savedMode = localStorage.getItem('gemini_ui_theme_mode');
        const legacyDark = localStorage.getItem('gemini_ui_theme');
        if (savedMode === 'light' || savedMode === 'dark' || savedMode === 'system') {
            themeMode.value = savedMode;
        } else if (legacyDark !== null) {
            themeMode.value = legacyDark === 'true' ? 'dark' : 'light';
        } else {
            themeMode.value = 'system';
        }

        const savedLight = localStorage.getItem('gemini_ui_light_settings');
        if (savedLight) {
            try {
                lightSettings.value = { ...defaultLightSettings, ...JSON.parse(savedLight) };
            } catch {
                lightSettings.value = { ...defaultLightSettings };
            }
        } else {
            lightSettings.value = { ...defaultLightSettings };
        }

        const savedDark = localStorage.getItem('gemini_ui_dark_settings');
        if (savedDark) {
            try {
                darkSettings.value = { ...defaultDarkSettings, ...JSON.parse(savedDark) };
            } catch {
                darkSettings.value = { ...defaultDarkSettings };
            }
        } else {
            darkSettings.value = { ...defaultDarkSettings };
        }

        const savedCustom = localStorage.getItem('gemini_ui_custom_themes');
        if (savedCustom) {
            try {
                const parsed = JSON.parse(savedCustom);
                customThemes.value = Array.isArray(parsed) ? parsed : [];
            } catch {
                customThemes.value = [];
            }
        } else {
            customThemes.value = [];
        }

        const savedGlass = localStorage.getItem('gemini_ui_glassmorphism');
        isGlassmorphismEnabled.value = savedGlass !== null ? savedGlass === 'true' : true;

        isHapticFeedbackEnabled.value = localStorage.getItem('ai_client_haptic_feedback') !== 'false';
        isEmailVisible.value = localStorage.getItem('gemini_email_visible') === 'true';

        isSubwaySurfersMode.value = localStorage.getItem('gemini_ui_subwaysurfers') === 'true';
        subwaySurfersVisibility.value = localStorage.getItem('gemini_ui_subwaysurfers_vis') || 'generating';
        subwaySurfersSpeed.value = Number(localStorage.getItem('gemini_ui_subwaysurfers_speed')) || 1.0;

        isSnowEnabled.value = localStorage.getItem('gemini_ui_snow_enabled') === 'true';
        snowVariant.value = parseSnowVariant(localStorage.getItem('gemini_ui_snow_variant'));
        snowOpacity.value = parseSnowOpacity(localStorage.getItem('gemini_ui_snow_opacity'));

        leftSidebarWidth.value = Number(localStorage.getItem('gemini_ui_left_width')) || 260;
        rightSidebarWidth.value = Number(localStorage.getItem('gemini_ui_right_width')) || 320;

        const savedLeftOpen = localStorage.getItem('gemini_ui_left_open');
        const nextLeftOpen = savedLeftOpen !== null ? savedLeftOpen === 'true' : window.innerWidth >= 768;
        const nextRightOpen = localStorage.getItem('gemini_ui_right_open') === 'true';
        const nextReadMode = localStorage.getItem('gemini_ui_is_read_mode') === 'true';

        // Prime pre-read-mode snapshots so transitioning isReadMode doesn't clobber restored sidebar states
        preReadModeLeftOpen.value = nextLeftOpen;
        preReadModeRightOpen.value = nextRightOpen;
        isLeftSidebarOpen.value = nextReadMode ? false : nextLeftOpen;
        isRightSidebarOpen.value = nextReadMode ? false : nextRightOpen;
        isReadMode.value = nextReadMode;

        applyFullTheme();
    };

    // --- MODALS ---
    const viewingFile = ref<Attachment | null>(null);
    const fullScreenImage = ref<Attachment | null>(null);
    const activeImageGallery = ref<Attachment[] | null>(null);
    const editingFile = ref<Attachment | null>(null);
    const editingImageFile = ref<Attachment | null>(null);
    const isLinkModalOpen = ref(false);
    const isCameraModalOpen = ref(false);
    const isChatFilesModalOpen = ref(false);
    const isBackupModalOpen = ref(false);
    const backupModalTab = ref<'export' | 'import'>('export');
    const isConfigShareModalOpen = ref(false);
    const isCategoryModalOpen = ref(false);
    const editingCategory = ref<any | null>(null);
    const renamingSessionId = ref<string | null>(null);
    const isPrinting = ref(false);
    const errorMessage = ref<string | null>(null);
    const onFileSave = ref<((content: string, regenerate: boolean) => void) | null>(null);
    const onImageSave = ref<((content: string) => void) | null>(null);
    const onLinkAttach = ref<((data: any) => void) | null>(null);
    const onCameraCapture = ref<((files: File[]) => void) | null>(null);

    const openBackupModal = (tab: 'export' | 'import' = 'export') => {
        backupModalTab.value = tab;
        isBackupModalOpen.value = true;
    };

    const openConfigShareModal = () => {
        isConfigShareModalOpen.value = true;
    };

    const openCategoryModal = (cat?: any | null) => {
        editingCategory.value = cat ? { ...cat } : null;
        isCategoryModalOpen.value = true;
    };

    const showError = (msg: string) => { errorMessage.value = msg; };

    /** Open an attachment in the appropriate viewer, routing by type: Word docs →
     *  Google Docs Viewer (if a public URL exists), PDFs → a browser tab (URL or a
     *  blob built from base64), images → the fullscreen lightbox, everything else →
     *  the in-app text/file viewer. */
    const viewMedia = (file: Attachment, gallery?: Attachment[]) => {
        if (gallery && gallery.length > 0) {
            activeImageGallery.value = gallery;
        } else {
            activeImageGallery.value = null;
        }
        const nameLower = file.name?.toLowerCase() || '';
        const isWordDoc = nameLower.endsWith('.docx') || nameLower.endsWith('.doc');

        if (isWordDoc) {
            // If there's a public URL (attached manually), open it in Google Docs Viewer
            const publicUrl = file.url;
            if (publicUrl) {
                window.open(`https://docs.google.com/viewer?url=${encodeURIComponent(publicUrl)}`, '_blank', 'noopener,noreferrer');
                return;
            }
            // Otherwise, fall through to open it locally in the standard text viewer modal
        }

        if (file.type === 'pdf' || nameLower.endsWith('.pdf')) {
            if (file.url) {
                window.open(file.url, '_blank', 'noopener,noreferrer');
                return;
            } else if (file.content) {
                try {
                    const byteCharacters = atob(file.content);
                    const byteNumbers = new Array(byteCharacters.length);
                    for (let i = 0; i < byteCharacters.length; i++) {
                        byteNumbers[i] = byteCharacters.charCodeAt(i);
                    }
                    const byteArray = new Uint8Array(byteNumbers);
                    const blob = new Blob([byteArray], { type: 'application/pdf' });
                    const url = URL.createObjectURL(blob);
                    window.open(url, '_blank', 'noopener,noreferrer');
                    setTimeout(() => URL.revokeObjectURL(url), 60000);
                    return;
                } catch (e) {
                    console.error('Failed to open PDF in new tab', e);
                }
            }
        }
        if (file.type === 'image') fullScreenImage.value = file;
        else viewingFile.value = file;
    };
    const openFileEditor = (file: Attachment, onSave: (content: string, regenerate: boolean) => void) => {
        editingFile.value = { ...file };
        onFileSave.value = onSave;
    };
    const openImageEditor = (file: Attachment, onSave: (content: string) => void) => {
        editingImageFile.value = { ...file };
        onImageSave.value = onSave;
    };
    const openLinkModal = (onAttach: (data: any) => void) => {
        isLinkModalOpen.value = true;
        onLinkAttach.value = onAttach;
    };
    const openCameraModal = (onCapture: (files: File[]) => void) => {
        isCameraModalOpen.value = true;
        onCameraCapture.value = onCapture;
    };

    const toggleLeft = () => { isLeftSidebarOpen.value = !isLeftSidebarOpen.value; };
    const toggleRight = () => { isRightSidebarOpen.value = !isRightSidebarOpen.value; };
    const closeAll = () => { isLeftSidebarOpen.value = false; isRightSidebarOpen.value = false; };

    return {
        isLeftSidebarOpen, isRightSidebarOpen, isSubwaySurfersMode, subwaySurfersVisibility, subwaySurfersSpeed,
        isSnowEnabled, snowVariant, snowOpacity,
        themeMode, isDark, accentColor, customColors, customThemes,
        leftSidebarWidth, rightSidebarWidth, isClickSuppressed, suppressNextClick, composerHasContent, sidebarTab, sidebarView,
        viewingFile, fullScreenImage, activeImageGallery, editingFile, editingImageFile, isLinkModalOpen, isCameraModalOpen, isChatFilesModalOpen, isBackupModalOpen, backupModalTab, isConfigShareModalOpen, isCategoryModalOpen, editingCategory, renamingSessionId, isPrinting, errorMessage,
        onFileSave, onImageSave, onLinkAttach, onCameraCapture,
        showError, viewMedia, openFileEditor, openImageEditor, openLinkModal, openCameraModal, openBackupModal, openConfigShareModal, openCategoryModal,
        toggleLeft, toggleRight, closeAll, updateCustomColor, resetToDefaults,
        saveCurrentAsTheme, applyCustomTheme, deleteTheme, applyFullTheme, syncToLocalStorage, reloadFromLocalStorage,
        currentSettings, lightSettings, darkSettings,
        isReadMode, isBackgroundLight, isGlassmorphismEnabled, isHapticFeedbackEnabled, isEmailVisible
    };
});