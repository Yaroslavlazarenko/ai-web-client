// src/stores/ui.ts
import { defineStore } from 'pinia';
import { ref } from 'vue';

export const useUIStore = defineStore('ui', () => {
    const isLeftSidebarOpen = ref(true);
    const isRightSidebarOpen = ref(true);

    function toggleLeft() {
        isLeftSidebarOpen.value = !isLeftSidebarOpen.value;
    }

    function toggleRight() {
        isRightSidebarOpen.value = !isRightSidebarOpen.value;
    }

    return { isLeftSidebarOpen, isRightSidebarOpen, toggleLeft, toggleRight };
});