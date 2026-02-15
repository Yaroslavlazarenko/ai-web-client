import { defineStore } from 'pinia';
import { ref } from 'vue';

export const useUIStore = defineStore('ui', () => {
    // Определяем, мобильное ли устройство (ширина < 768px)
    const isMobile = window.innerWidth < 768;

    // На мобильном по умолчанию закрыто, на десктопе открыто
    const isLeftSidebarOpen = ref(!isMobile);
    const isRightSidebarOpen = ref(!isMobile);

    function toggleLeft() {
        isLeftSidebarOpen.value = !isLeftSidebarOpen.value;
        // Если открываем левое меню на мобильном, закрываем правое
        if (isLeftSidebarOpen.value && window.innerWidth < 768) {
            isRightSidebarOpen.value = false;
        }
    }

    function toggleRight() {
        isRightSidebarOpen.value = !isRightSidebarOpen.value;
        // Если открываем правое меню на мобильном, закрываем левое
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
        toggleLeft,
        toggleRight,
        closeAll
    };
});