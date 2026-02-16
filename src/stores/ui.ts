import { defineStore } from 'pinia';
import { ref, watch } from 'vue';

export const useUIStore = defineStore('ui', () => {
    // Ключи для localStorage
    const LS_LEFT_KEY = 'ui_left_sidebar_open';
    const LS_RIGHT_KEY = 'ui_right_sidebar_open';

    // Определяем, мобильное ли устройство
    const isMobile = window.innerWidth < 768;

    // Вспомогательная функция для получения булева значения из LS
    const getStoredState = (key: string, defaultValue: boolean) => {
        const saved = localStorage.getItem(key);
        // Если в LS ничего нет, возвращаем дефолт (на мобилках всегда закрыто по умолчанию)
        if (saved === null) return isMobile ? false : defaultValue;
        return saved === 'true';
    };

    // Инициализация состояния из localStorage
    const isLeftSidebarOpen = ref(getStoredState(LS_LEFT_KEY, true));
    const isRightSidebarOpen = ref(getStoredState(LS_RIGHT_KEY, true));

    // Следим за изменениями и сохраняем в localStorage
    watch(isLeftSidebarOpen, (val) => {
        localStorage.setItem(LS_LEFT_KEY, String(val));
    });

    watch(isRightSidebarOpen, (val) => {
        localStorage.setItem(LS_RIGHT_KEY, String(val));
    });

    // --- Методы ---

    function toggleLeft() {
        isLeftSidebarOpen.value = !isLeftSidebarOpen.value;
        // На мобилках закрываем правую, если открыли левую
        if (isLeftSidebarOpen.value && window.innerWidth < 768) {
            isRightSidebarOpen.value = false;
        }
    }

    function toggleRight() {
        isRightSidebarOpen.value = !isRightSidebarOpen.value;
        // На мобилках закрываем левую, если открыли правую
        if (isRightSidebarOpen.value && window.innerWidth < 768) {
            isLeftSidebarOpen.value = false;
        }
    }

    function closeAll() {
        // На мобилках закрываем всё
        if (window.innerWidth < 768) {
            isLeftSidebarOpen.value = false;
            isRightSidebarOpen.value = false;
        }
    }

    return {
        isLeftSidebarOpen,
        isRightSidebarOpen,
        toggleLeft,
        toggleRight,
        closeAll
    };
});