import { defineStore } from 'pinia';
import { ref, watch } from 'vue';

export const useUIStore = defineStore('ui', () => {
    const LS_LEFT_KEY = 'ui_left_sidebar_open';
    const LS_RIGHT_KEY = 'ui_right_sidebar_open';
    const LS_LEFT_WIDTH = 'ui_left_sidebar_width';   // <--- НОВОЕ
    const LS_RIGHT_WIDTH = 'ui_right_sidebar_width'; // <--- НОВОЕ

    const isMobile = window.innerWidth < 768;

    const getStoredState = (key: string, defaultValue: boolean) => {
        const saved = localStorage.getItem(key);
        if (saved === null) return isMobile ? false : defaultValue;
        return saved === 'true';
    };

    const isPrinting = ref(false);

    const isLeftSidebarOpen = ref(getStoredState(LS_LEFT_KEY, true));
    const isRightSidebarOpen = ref(getStoredState(LS_RIGHT_KEY, true));

    // --- НОВОЕ: Состояние ширины (с дефолтными значениями 260 и 320) ---
    const leftSidebarWidth = ref(Number(localStorage.getItem(LS_LEFT_WIDTH)) || 260);
    const rightSidebarWidth = ref(Number(localStorage.getItem(LS_RIGHT_WIDTH)) || 320);

    watch(isLeftSidebarOpen, (val) => localStorage.setItem(LS_LEFT_KEY, String(val)));
    watch(isRightSidebarOpen, (val) => localStorage.setItem(LS_RIGHT_KEY, String(val)));

    let leftTimeout: ReturnType<typeof setTimeout>;
    watch(leftSidebarWidth, (val) => {
        clearTimeout(leftTimeout);
        leftTimeout = setTimeout(() => localStorage.setItem(LS_LEFT_WIDTH, String(val)), 300);
    });

    let rightTimeout: ReturnType<typeof setTimeout>;
    watch(rightSidebarWidth, (val) => {
        clearTimeout(rightTimeout);
        rightTimeout = setTimeout(() => localStorage.setItem(LS_RIGHT_WIDTH, String(val)), 300);
    });

    function toggleLeft() {
        isLeftSidebarOpen.value = !isLeftSidebarOpen.value;
        if (isLeftSidebarOpen.value && window.innerWidth < 768) {
            isRightSidebarOpen.value = false;
        }
    }

    function toggleRight() {
        isRightSidebarOpen.value = !isRightSidebarOpen.value;
        if (isRightSidebarOpen.value && window.innerWidth < 768) {
            isLeftSidebarOpen.value = false;
        }
    }

    function closeAll() {
        if (window.innerWidth < 768) {
            isLeftSidebarOpen.value = false;
            isRightSidebarOpen.value = false;
        }
    }

    return {
        isLeftSidebarOpen,
        isRightSidebarOpen,
        leftSidebarWidth,
        rightSidebarWidth,
        isPrinting, // <--- ЭКСПОРТ
        toggleLeft,
        toggleRight,
        closeAll
    };
});