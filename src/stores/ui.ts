import { defineStore } from 'pinia';
import { ref, watch, computed, onMounted } from 'vue';
import type { Attachment } from '../types/chat';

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
    // --- ПАНЕЛИ ---
    const savedLeftOpen = localStorage.getItem('gemini_ui_left_open');
    const isLeftSidebarOpen = ref(savedLeftOpen !== null ? savedLeftOpen === 'true' : window.innerWidth >= 768);
    const isRightSidebarOpen = ref(localStorage.getItem('gemini_ui_right_open') === 'true');
    const leftSidebarWidth = ref(Number(localStorage.getItem('gemini_ui_left_width')) || 260);
    const rightSidebarWidth = ref(Number(localStorage.getItem('gemini_ui_right_width')) || 320);

    const isDraggingLeft = ref(false);
    const isDraggingRight = ref(false);

    // --- SUBWAY SURFERS ---
    const isSubwaySurfersMode = ref(localStorage.getItem('gemini_ui_subwaysurfers') === 'true');
    const subwaySurfersVisibility = ref(localStorage.getItem('gemini_ui_subwaysurfers_vis') || 'generating');
    const subwaySurfersSpeed = ref(Number(localStorage.getItem('gemini_ui_subwaysurfers_speed')) || 1.0);

    watch(isSubwaySurfersMode, (val) => localStorage.setItem('gemini_ui_subwaysurfers', String(val)));
    watch(subwaySurfersVisibility, (val) => localStorage.setItem('gemini_ui_subwaysurfers_vis', String(val)));
    watch(subwaySurfersSpeed, (val) => localStorage.setItem('gemini_ui_subwaysurfers_speed', String(val)));

    // --- РЕЖИМ ЧТЕНИЯ ---
    const isReadMode = ref(localStorage.getItem('gemini_ui_is_read_mode') === 'true');
    const preReadModeLeftOpen = ref(false);
    const preReadModeRightOpen = ref(false);

    watch(isReadMode, (val) => {
        localStorage.setItem('gemini_ui_is_read_mode', String(val));
        if (val) {
            // Запоминаем состояние сайдбаров перед входом в режим чтения
            preReadModeLeftOpen.value = isLeftSidebarOpen.value;
            preReadModeRightOpen.value = isRightSidebarOpen.value;

            isLeftSidebarOpen.value = false;
            isRightSidebarOpen.value = false;
        } else {
            // Восстанавливаем состояние сайдбаров при выходе
            isLeftSidebarOpen.value = preReadModeLeftOpen.value;
            isRightSidebarOpen.value = preReadModeRightOpen.value;
        }
    });

    // --- СТЕКЛО / ПРОЗРАЧНОСТЬ ИНТЕРФЕЙСА ---
    const isGlassEnabledSaved = localStorage.getItem('gemini_ui_glassmorphism');
    const isGlassmorphismEnabled = ref(isGlassEnabledSaved !== null ? isGlassEnabledSaved === 'true' : true);

    watch(isGlassmorphismEnabled, (val) => {
        localStorage.setItem('gemini_ui_glassmorphism', String(val));
        if (val) {
            document.documentElement.classList.remove('opaque-interface');
        } else {
            document.documentElement.classList.add('opaque-interface');
        }
    }, { immediate: true });

    // --- ТАКТИЛЬНЫЙ ОТКЛИК (ВИБРАЦИЯ) ---
    const isHapticFeedbackEnabled = ref(localStorage.getItem('ai_client_haptic_feedback') !== 'false');

    watch(isHapticFeedbackEnabled, (val) => {
        localStorage.setItem('ai_client_haptic_feedback', String(val));
    });

    // --- ТЕМЫ (ОСНОВНОЕ) ---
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

    // Настройки для светлой темы
    const lightSettings = ref<ThemeSettings>({
        ...defaultLightSettings,
        ...JSON.parse(localStorage.getItem('gemini_ui_light_settings') || '{}')
    });

    // Настройки для темной темы
    const darkSettings = ref<ThemeSettings>({
        ...defaultDarkSettings,
        ...JSON.parse(localStorage.getItem('gemini_ui_dark_settings') || '{}')
    });

    // Список пользовательских тем
    const customThemes = ref<CustomTheme[]>(JSON.parse(localStorage.getItem('gemini_ui_custom_themes') || '[]'));

    // Геттеры для текущих активных настроек
    const currentSettings = computed(() => isDark.value ? darkSettings.value : lightSettings.value);

    const currentBgAverageColor = ref<{r: number, g: number, b: number} | null>(null);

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
    
    // Вспомогательные сокращения для реактивности в компонентах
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

    watch(isDark, () => {
        applyFullTheme();
    });

    watch(lightSettings, (val) => {
        localStorage.setItem('gemini_ui_light_settings', JSON.stringify(val));
        if (!isDark.value) applyFullTheme();
    }, { deep: true });

    watch(darkSettings, (val) => {
        localStorage.setItem('gemini_ui_dark_settings', JSON.stringify(val));
        if (isDark.value) applyFullTheme();
    }, { deep: true });

    watch(customThemes, (val) => {
        localStorage.setItem('gemini_ui_custom_themes', JSON.stringify(val));
    }, { deep: true });

    // --- ПРИМЕНЕНИЕ СТИЛЕЙ ---
    function applyFullTheme() {
        const dark = isDark.value;
        // 1. Класс темы
        if (dark) {
            document.documentElement.classList.add('dark-theme');
            document.documentElement.classList.remove('light-theme');
        } else {
            document.documentElement.classList.add('light-theme');
            document.documentElement.classList.remove('dark-theme');
        }

        // 2. Очистка старых инлайновых стилей перед применением новых
        document.documentElement.removeAttribute('style');

        // 3. Акцент
        applyAccentColor(accentColor.value);

        // 4. Кастомные переменные
        Object.entries(customColors.value).forEach(([key, value]) => {
            document.documentElement.style.setProperty(key, value);
            const rgb = hexToRgb(value);
            if (rgb) document.documentElement.style.setProperty(`${key}-rgb`, `${rgb.r}, ${rgb.g}, ${rgb.b}`);
        });
    }

    function applyAccentColor(color: string) {
        document.documentElement.style.setProperty('--accent-color', color);
        const rgb = hexToRgb(color);
        if (rgb) document.documentElement.style.setProperty('--accent-rgb', `${rgb.r}, ${rgb.g}, ${rgb.b}`);
    }

    function hexToRgb(hex: string) {
        const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
        return result ? {
            r: parseInt(result[1], 16),
            g: parseInt(result[2], 16),
            b: parseInt(result[3], 16)
        } : null;
    }

    // Инициализация при загрузке (сразу, без onMounted, чтобы гарантированно работало)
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
            customColors: JSON.parse(JSON.stringify(customColors.value))
        };
        customThemes.value.push(newTheme);
    };

    const applyCustomTheme = (theme: CustomTheme) => {
        themeMode.value = theme.isDark ? 'dark' : 'light';
        if (theme.isDark) {
            darkSettings.value = {
                accentColor: theme.accentColor,
                customColors: JSON.parse(JSON.stringify(theme.customColors))
            };
        } else {
            lightSettings.value = {
                accentColor: theme.accentColor,
                customColors: JSON.parse(JSON.stringify(theme.customColors))
            };
        }
    };

    const deleteTheme = (id: string) => {
        customThemes.value = customThemes.value.filter(t => t.id !== id);
    };

    // --- МОДАЛКИ (ОСТАВЛЯЕМ БЕЗ ИЗМЕНЕНИЙ) ---
    const viewingFile = ref<Attachment | null>(null);
    const fullScreenImage = ref<Attachment | null>(null);
    const editingFile = ref<Attachment | null>(null);
    const editingImageFile = ref<Attachment | null>(null);
    const isLinkModalOpen = ref(false);
    const isChatFilesModalOpen = ref(false);
    const renamingSessionId = ref<string | null>(null);
    const isPrinting = ref(false);
    const errorMessage = ref<string | null>(null);
    const onFileSave = ref<((content: string, regenerate: boolean) => void) | null>(null);
    const onImageSave = ref<((content: string) => void) | null>(null);
    const onLinkAttach = ref<((data: any) => void) | null>(null);

    const showError = (msg: string) => { errorMessage.value = msg; };

    const viewMedia = (file: Attachment) => {
        const nameLower = file.name?.toLowerCase() || '';
        const isWordDoc = nameLower.endsWith('.docx') || nameLower.endsWith('.doc');

        if (isWordDoc) {
            // Если есть публичный URL (загруженный в GCS или прикрепленный вручную), открываем в Google Docs Viewer
            const publicUrl = file.gcsUri || file.url;
            if (publicUrl) {
                window.open(`https://docs.google.com/viewer?url=${encodeURIComponent(publicUrl)}`, '_blank', 'noopener,noreferrer');
                return;
            }
            // Иначе — открываем локально в стандартном модальном окне просмотра текста (просто падаем ниже)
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

    const toggleLeft = () => { isLeftSidebarOpen.value = !isLeftSidebarOpen.value; };
    const toggleRight = () => { isRightSidebarOpen.value = !isRightSidebarOpen.value; };
    const closeAll = () => { isLeftSidebarOpen.value = false; isRightSidebarOpen.value = false; };

    return {
        isLeftSidebarOpen, isRightSidebarOpen, isSubwaySurfersMode, subwaySurfersVisibility, subwaySurfersSpeed, themeMode, isDark, accentColor, customColors, customThemes,
        leftSidebarWidth, rightSidebarWidth, isDraggingLeft, isDraggingRight,
        viewingFile, fullScreenImage, editingFile, editingImageFile, isLinkModalOpen, isChatFilesModalOpen, renamingSessionId, isPrinting, errorMessage,
        onFileSave, onImageSave, onLinkAttach,
        showError, viewMedia, openFileEditor, openImageEditor, openLinkModal,
        toggleLeft, toggleRight, closeAll, updateCustomColor, resetToDefaults,
        saveCurrentAsTheme, applyCustomTheme, deleteTheme,
        currentSettings, lightSettings, darkSettings,
        isReadMode, isBackgroundLight, isGlassmorphismEnabled, isHapticFeedbackEnabled
    };
});